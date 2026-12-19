# Hand rotation and gestures

The hand modules operate on the anatomical `leftHand` and `rightHand` parts. The five four-point chains start at 1, 5, 9, 13 and 17. Hand 0 anchors the wrist even when it differs from body 7 (left) or 4 (right). If hand 0 is absent, a supplied pivot or the matching body joint anchors the model without creating a landmark. A hand with no usable pivot, no points or no extent requires placement.

## Editing one hand

```js
import { fitHand, projectHand } from 'realpose/hand'
import { gesturePresets, gestureTarget } from 'realpose/gesture'
import { applyPatch } from 'realpose/adapters'

function point(doc, personId) {
  const {rig, warnings} = fitHand(doc, personId, 'rightHand', {facing:'palm'})
  if (!rig) return {doc, warnings}
  const angles = {yaw:0, pitch:0, roll:15}
  const gesture = gesturePresets.Point
  const preview = projectHand(rig, angles, doc, gesture)
  if (!preview.ok) return {doc, warnings:[preview.code]}
  return {
    doc:applyPatch(doc, personId, preview.patch),
    warnings:[...warnings, ...preview.warnings]
  }
}
```

In the editor, select **Hands**, choose a side and use **Rotation** or **Gesture**. In Gesture, drag a fingertip to reach a target. A slider change releases the target. For a custom control, capture the angles and gesture at pointer down, then pass the document-space pointer to `gestureTarget(rig, angles, gesture, 8, {x,y})` for the index finger. Merge the returned partial gesture with the original one for each preview. Use an optional sixth argument to override camera depth in wrist-to-middle-knuckle units. The saved target is local, so it travels with the hand after a turn or parent motion.

## Calibration and coordinate conventions

The original v1 template uses a palm-facing right hand with the thumb to image right. The wrist is the origin. A unit is the nominal longitudinal span to knuckle 9. Local y points up, x right and z toward the viewer. Handedness, reflection and facing are separate inputs. Choosing Back reverses the template normal and default curl direction. A manually supplied `bendDirection` of 1 bends toward positive local z and −1 bends away. A frontal hand can be explicitly calibrated with `frontal:true`. A known starting view accepts `baseline:{yaw,pitch,roll}` in degrees and an optional `scale` in pixels.

The measured across-palm axis is orthogonalized against the wrist-to-middle direction, with the centroid of reliable knuckles as a fallback. Only the wrist and reliable knuckles enter the robust shallow-palm fit. Finger positions never bias it. The model lifts measured image coordinates using estimated depth. Strongly shortened strokes can indicate a bend out of plane. Depth and joint lengths are estimates, and changing the calibration rebuilds the rig from the current pixels.

Both sides use the same local rotation order, first pitch about X, then yaw about Y, then clockwise roll in the projection. On a level palm, positive yaw moves a feature at positive depth rightward. Positive pitch moves it downward. Orientation changes are relative to the import. The normal delta range is ±30° for twist and bend, or ±15° on an approximate fit. An edge-on palm or insufficient knuckle coverage allows only roll until calibration. Roll accepts complete turns. A wrist offset and parent transform remain separate from this rotation.

Use `createHand(part, pivot, scale, mirror, facing)` to preview a new placement, or `repairHand(rig, false, angles)` for proposed missing slots. A complete replacement requires `true` as the second repair argument. These provide patch data for a creation command. The normal position-only patch API cannot add missing slots. Repairs use template proportions and need review, especially on curled imports.

## Articulation

- `gesturePresets` contains Open, Fist, Point, V sign, Thumbs up and Pinch. Apply one complete preset as a single transaction. Open targets extended fingers. `resetGesture` restores the measured shape, including a pre-existing fist.
- `intensity` blends the preset from 0 to 1. Signed `curl`, `spread`, `thumb`, `index`, `middle`, `ring`, `little` and `opposition` adjust it from −1 to 1. Keys such as `index1`, `index2` and `index3` add joint offsets in degrees. Use `gestureControls(rig)` for labels, bounds and availability.
- Each chain stores measured lengths, relative frames, rest rotations and limits. Changes accumulate from a fixed knuckle. The default curl curve is [65, 90, 55] degrees with limits [[−25, 90], [−10, 110], [−10, 80]]. Override via `curlCurve` and `jointLimits` when fitting. Limits expand to include the imported rest angle. The thumb has an independent opposition axis. All values are artwork defaults.
- `solveGesture` exposes local coordinates by landmark index, joint angles by finger, optional target distance and warnings. Pinch and drag use damped least squares with at most 12 passes and a 2% palm-width tolerance. The solver keeps the best legal iterate when contact is unreachable. It never stretches a segment. A simple 3D segment proximity test warns about possible contact. It cannot certify collision-free geometry.
- A missing chain stays rigid. An unavailable pinch or tip target reports `INCOMPLETE_PINCH` or `INCOMPLETE_FINGER`. Malformed controls return `INVALID_GESTURE`. Rotation outside the enabled range returns `ANGLE_LIMIT`. Any out-of-frame projected point rejects the whole preview with `OUT_OF_BOUNDS` and the affected references.

## Verification

Run `node --test tests/hand*.test.js`. Coverage includes both sides, reversed normals, mirrors, an independently rotated noisy-fingertip fixture, a hand-drawn splayed pose, projected length variation, exact reset, missing joints, blend interpolation, clenched imports, joint limits, unreachable contact and edge rejection. Session tests cover wrist offsets, forearm motion, repair under reflection, preset history, project restore and corrupted bone metadata. These tests use original synthetic landmarks. A single projected hand cannot establish the true depth of a bend or guarantee accurate contact on a photograph.
