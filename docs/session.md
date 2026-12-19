# Sessions and integration

A session has a full original, a calibrated rest for each fitted part and a current drawing. The current drawing includes the active preview. Session snapshots are frozen and share unchanged data. Use the person's stable string ID and one of `body`, `head`, `leftHand` or `rightHand`. Read `session.state(id, part)` for the fit, warnings, allowed axes, local angle deltas and control weights. An unavailable part has no rig.

## History and editing

```js
const session = createSession(doc, {historyLimit: 80})
const id = doc.people[0].id
const unsubscribe = session.subscribe(() => render(session.document))
const start = session.begin(id, 'head')
if (start.ok) {
  const result = session.preview({angles: {yaw: 10}})
  if (result.ok) session.commit()
  else session.cancel()
}
unsubscribe()
```

Call preview with absolute control values, optionally once per animation frame, and commit once on release. A rejected preview leaves the prior accepted values in place. In a long drag the user can move back or cancel. An unmodified commit creates no history entry. Escape, selection change and lost capture cancel the editor's draft. Undo and redo restore complete snapshots. For a single operation use `session.edit(id, part, changes)`. Each control group merges its supplied keys. Angles are always local deltas, even after reflection. The editor converts screen signs for sliders.

Use `historyLimit: 0` for external history, or pass `onCommit({before, after, revision})` to record immutable frames in the host stack. Call `session.restore(frame)` only with a trusted frame from the same document. For a different document use `session.replace(otherSession)`. Both abort active previews. `session.snapshot()` excludes drafts. Use `session.revision` to invalidate images, masks and descriptions that depend on the pose.

| Operation | Effect |
| --- | --- |
| `calibrate(id, part, options)` | Capture the current pixels as a new rest. Explicitly recalibrate a weak fit or pass `{confirmed:true}` for limited controls. |
| `reset()` | Restore the whole original including deleted people and canvas bounds. |
| `move`, `place`, `erase`, `visibility` | Use a reference such as `{part:'body',index:0}`. Move and place take x, y and an optional final boolean to allow off-frame positions. Visibility takes a boolean. Geometry edits rebase the affected part. A wrist move carries its hand. |
| `previewFace`, `previewHand`, `addFace`, `addHand` | Preview a patch, then apply an explicit creation or repair. Face accepts a replace boolean. Hand accepts side and placement options. |
| `transform(id, matrix, part, allowOutside = false)` | Apply a uniform similarity or reflection to a part or the default whole person. Use Canvas affine order [a,b,c,d,e,f]. |
| `mirror(id)`, `swing(id, degrees)`, `rotateForearm(id, part, degrees)` | Reflect across canvas center, swing at neck or rotate at elbow. |
| `rotateJoint(id, ref, degrees, allowOutside = false)` | Rotate the connected limb in the image plane. Positive values turn clockwise. Pass `true` to allow affected points beyond the canvas. |
| `crop(x, y, width, height, scale)` | Subtract the origin and apply uniform scale into the final dimensions. Any clipped point rejects the operation. |
| `add()`, `duplicate(id)`, `remove(id)`, `reorder(id,index)` | New people receive independent IDs. Reordering preserves edits and ownership. |

Inputs with no usable scale or anchors return `UNAVAILABLE` until placed or calibrated. Failed actions report `ok:false`, a code and, when available, limiting references. Examples include `OUT_OF_BOUNDS`, `MISSING_POINT`, `INVALID_TRANSFORM`, `INVALID_CALIBRATION`, `INVALID_CONTROL` and `NO_TRANSACTION`. Low-level adapters throw on invalid input. Check a projection's discriminant before calling `applyPatch`.

For interactive joint rotation, call `session.begin(id, 'person')` and send `session.preview({rotate: {ref: {part:'body',index:3}, degrees:30, allowOutside:false}})` for the right elbow. Each angle is relative to the pose at pointer down. Commit on release or cancel to restore the pose. The optional final boolean on `swing` and `rotateForearm` has the same effect. For positioning previews, pass the same boolean inside the move, reach or translate object, for example `session.preview({move:{ref, x:-10, y:80, allowOutside:true}})`. Bounds checks are on by default.

Use `session.edit(id, 'body', {size:{percent:80}})` or preview the same change in a body transaction. Size is the larger of the figure’s width and height as percentages of the canvas dimensions, including hidden points. The uniform transform preserves all rigs. To exceed 100% or keep the pivot fixed at the figure’s center near an edge, pass `allowOutside:true` alongside `size`.

## Body rotation

```js
const result = session.edit(id, 'body', {
  angles: {yaw: 16},
  segments: {torso: {yaw: -8}, leftArm: {roll: -10}, rightShin: {pitch: 25}}
})
if (!result.ok) console.warn(result.code, result.refs)
```

Read `session.state(id, 'body').rig?.segments` for available controls. The keys are `torso`, `leftArm`, `leftForearm`, `rightArm`, `rightForearm`, `leftThigh`, `leftShin`, `rightThigh` and `rightShin`. Segment fields merge independently. Each has yaw and pitch in the range ±90° and continuous roll. Set an angle to zero to clear that axis. Pass `allowOutside: true` alongside the controls to permit projection beyond the image. A rotation updates the skeleton and attached parts in a single transaction.

The body rig owns OpenPose slots 1 through 13. It uses the hip midpoint, one available hip, the neck, the shoulder midpoint or finally the observed center as its pivot. It keeps measured x and y and assigns shallow depth offsets relative to torso length. Each segment rotates in its parent's frame. Projection is orthographic. The calculated depth is an editing estimate and there is no automatic occlusion. Manual geometry edits to the skeleton capture the current drawing as the new body rest.

The low-level `fitBody(doc, id)` and `projectBody(rig, angles, bounds, segments, allowOutside)` functions are also exported from `realpose/body`. The patch covers the skeleton only. Use a session to carry the detailed head and hands, including their separate local controls. Projects without body controls open with the saved skeleton as the initial body rest.

## Composing presets

```js
import {bodyPresets, expressionPresets, gesturePresets} from 'realpose'

const mix = {
  body: bodyPresets.Wave,
  expression: {controls: expressionPresets.Wink},
  leftHand: {controls: gesturePresets['V sign']}
}
const preview = session.previewPreset(id, mix)
if (preview.ok) session.applyPreset(id, mix)
const saved = session.capturePreset(id)
if (saved.expression) session.applyPreset(otherId, {expression: saved.expression})
```

Omit any of the four fields to keep that part. The fourth field is `rightHand`. A body change carries attached parts and fits the figure to the canvas. Preview returns a candidate `document` without updating history. Applying the same selection validates the entire change before one commit. A failed operation leaves the committed drawing intact.

`capturePreset(id)` returns a JSON-compatible `PosePreset` with available fields. Store the whole object or just selected keys. Body poses contain 18 OpenPose slots in pixels. Edited expressions and gestures carry their slider values. For plain landmarks, `presetFromPerson(person)` captures measured shapes with 68 face or 21 hand slots. Each slot contains an x/y pair or null. Use the person from a decoded document, including the result of `readPoints` for local detections. See [mixing presets](editor.md#mixing-presets) for alignment and placement behavior.

## Save and reopen

Finish or cancel the live transaction before `saveProject(session)`. An active transaction raises `ACTIVE_TRANSACTION`. A project stores the original and current plain pose, canvas, IDs, layout, visibility and versioned calibrations. State includes local XYZ, input observations, parents, expressions and finger chains. `loadProject(project)` checks the metadata, reconstructs the fit from the recorded observations and requires agreement with the saved rig and projected points within 10⁻⁶ canvas pixels. Current points are authoritative. Invalid part records yield a warning and a fresh fit. Incompatible project metadata falls back to the 2D drawing when its layout, dimensions and units can be decoded. Keep the original file if you need to preserve unknown future fields. The checksums detect accidental changes and are unsuitable for authenticating a file.

The [schema](../schema/project-v1.json) describes the version 1 envelope. The loader also performs geometric checks that a schema cannot express. Project, template and package versions evolve independently. For a plain file call `readPose` and `createSession` first. This establishes a fresh zero. There is no older editable project version to migrate.

## Host-owned workflows

The [working browser example](../examples/host/main.js) demonstrates two local workflows.

- `applyReference(session, host)` freezes a revision and prepares a clean PNG and matching 2D and editable records. Supply `render(doc)`, `current()` and `stage(payload)`. Stage only to temporary storage. Return a synchronous `commit()` that checks the destination again and atomically installs the staged result, plus `discard()` for cleanup. If staging itself fails, the staging implementation cleans up its own partial write. A changed destination or revision rejects the save. Retain the session for retry.
- `sceneDraft(characters)` uses stable character IDs and a local-to-scene similarity per character. `edit(id)` opens one local session. Nested Apply updates only the scene draft. Outer Cancel discards it. Outer Apply returns the new editable records. `flatten(width,height)` applies placement once and returns canonical OpenPose pixels without editing data. Leave letterboxing and viewport transforms outside the rig.

A renderer can draw `session.document.people[i].parts` directly. Skip absent and hidden endpoints. Use `guideBounds(doc,id,padding)` to include the outline and fingertips in a mask. Body-only renderers cannot display facial expressions or individual fingers. The Canvas entry point can independently enable body, face and hands.
