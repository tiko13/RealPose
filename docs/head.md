# Head rotation and expressions

The head owns body 0 and 14–17 plus all present facial landmarks. Both layers share one rest frame. The neck and other body joints stay fixed. A hidden point still participates in projection. Missing points stay absent unless you opt into detection completion or place them manually.

## Preview a turn

```js
import {fitHead, projectHead} from 'realpose/head'
import {expressionPresets} from 'realpose/expression'
import {applyPatch} from 'realpose/adapters'

function smileAndTurn(doc, personId) {
  const {rig, warnings, axes} = fitHead(doc, personId)
  if (!rig || !axes.includes('yaw')) return {doc, warnings}
  const deltas = {yaw:Math.min(15, rig.limits.yaw[1]), pitch:0, roll:0}
  const result = projectHead(rig, deltas, doc, expressionPresets.Smile)
  if (!result.ok) return {doc, warnings:[result.code], refs:result.refs}
  return {doc:applyPatch(doc, personId, result.patch),
          warnings:[...warnings, ...result.warnings]}
}
```

Fit once, then vary absolute deltas and expression weights against that same rig. Use the returned patch as the preview. Commit it once when a gesture ends. The session API handles this lifecycle, independent resets and history. The fifth argument of `projectHead` accepts `{contour:true}` to widen the projected outline near the temples. The rigid projection is the default.

### Frame and fit

- The original v1 template uses half the frontal ear spacing as one unit. Local x points right, y up and z toward the viewer. The starting view provides the estimated depth of each landmark. Its measured x and y are preserved. Rotation order is pitch about X, yaw about Y, then clockwise roll in the projection. On a level head positive yaw turns right and positive pitch nods down.
- With `createSession(doc,{inferFaces:true})`, imported detections use a separate search up to ±90° in both yaw and pitch. Roll is free. The fitter compares reflected and unreflected views and uses one-sided eye and ear evidence to disambiguate profile views. Near a true profile it combines the coupled nod and tilt into tilt. When a one-sided fit is ambiguous, a level nod is preferred if it explains the measured points nearly as well. At least three sufficiently separated, non-collinear anchors are needed.
- Completion preserves measured positions. Missing slots use mirrored measurements and a 3D template. Inferred points have confidence 0.5 and their references are listed in `state.options.inferred`. Use the editable project to retain this provenance. A flat guide omits the far side. The estimate cannot recover individual details that the detector never saw.
- The ordinary fit searches ±60° yaw and ±40° pitch with 4°, 1° and 0.1° refinements. At each step a weighted similarity estimates tilt, scale and pivot. Reliable ears, eyes and nose take priority. Facial eye corners and nasal features provide fallback measurements. The default confidence threshold of 0.15 applies only to fitting. Set `minConfidence` to change it. `robust:false` disables the robust loss and reweighting.
- `mirror` specifies template parity without changing anatomical labels. Otherwise the fitter compares both parities, favoring a roll near the optional `orientation` reference in degrees, which defaults to upright. An explicit `frontal:true` uses the drawing's eye line and its own proportions. For manual calibration supply `pivot:{x,y}`, `scale` in pixels, `baseline:{yaw,pitch,roll}` in degrees and the intended `mirror`. This captures a fresh zero from the current pixels.
- The head can turn through ±180° and nod through ±90° in its local frame. Slider values are changes from the imported orientation. Roll supports unwrapped turns. For a limited fit the editor checks yaw and pitch separately. It compares the initial estimate with two robust fits using eye corners, the nose and lower weights for brows and the outline, with and without ears. Each supported axis opens independently. Inspect `axes` and `rig.limits`. Use `confirmed:true` to accept uncertain axes on a limited fit. Ambiguous, weak or near-collinear fits may offer only roll. Inspect the pivot before turning. If no stable frame exists, place separated anchors or supply manual calibration.
- Coincident inner and outer lip corners follow the same projected position during rotation. Separate corners retain independent depths. For a new overlap the editor compares interpolated depth at the intersection and hides a point on the farther segment. Turning the head also hides back-facing landmarks using estimated surface normals. The occlusion flag is separate from manual visibility and confidence.
- For large rotations the model gradually favors the 3D template and the opposite feature on the measured side. This estimates the side that was originally out of view. Returning to the starting angles restores the captured points. Missing slots can be filled explicitly with Add or restore face.
- The 2D fit cannot recover the true camera or reveal hidden anatomy. At extreme angles, unusual proportions or high asymmetry, verify the result visually. The editor keeps confidence and manual visibility separate. DWPose matching eye aliases follow their body anchors exactly. Diverged aliases retain their offsets and yield a warning. Independent extra slots do not control gaze.

### Expressions

`expressionControls(rig)` lists keys, bounds, anatomical side and availability. Each weight is relative to the imported expression. Values for `blinkLeft`, `blinkRight`, `purse` and `jaw` run from 0 to 1. Signed `browLeft`, `browRight`, `innerLeft`, `innerRight`, `smileLeft` and `smileRight` run from −1 to 1. Negative smile weights lower the mouth corners. `expressionPresets` provides Smile, Surprise, Wink and Frown as complete sets of weights. A missing pair disables its own operation. On a skeleton-only drawing, preview `createFace(rig, angles)` before calling `session.addFace(personId)`. Existing facial slots are preserved unless replacement is explicitly requested.

Eyelid pairs converge to the same 3D point at full closure, including after rotation. Brows retain a gap above the lids. Lip displacements use rest mouth width and jaw opening uses the lip-to-chin distance. All changes are recomputed from rest before projection. The body joints remain rigid during expression edits.

### Rejected previews

| Code | Recovery |
| --- | --- |
| `CALIBRATION_REQUIRED` | Confirm a limited fit or calibrate the frame manually. |
| `ANGLE_LIMIT` | Keep each delta inside `rig.limits`. |
| `INVALID_ANGLES`, `INVALID_EXPRESSION` | Supply finite degrees and weights within the advertised ranges. |
| `OUT_OF_BOUNDS` | Back off the edit, move the person or enlarge the canvas. |
| `INVALID_BOUNDS`, `NON_FINITE` | Verify canvas dimensions, transforms and calibration values. |

A failed preview has no patch. The crossing test compares against the captured input so existing contacts are allowed. It checks projected contour, eyelid and lip segments, including inner versus outer lips. It cannot certify anatomical plausibility.

## Reproducible review

Run `node --test tests/head.test.js tests/head-review.test.js` in the source checkout. The worked five-point example fits at yaw 5.7°, pitch 0.4°, tilt −6.68°, scale 137.49 px and 1.54 px RMS. The +20° turn moves the nose from (185, 170) to about (227, 165). All 32 seeded noiseless views recovered the orientation to within 0.1°. A 1° sweep across 2,501 combined yaw and pitch settings checks the frontal model with neutral, all four presets and an asymmetric expression. Separate tilted and mirrored sweeps check the contour option. The narrow-temple regression at yaw −30° and pitch +4° checks that the far temple disappears and the eye remains visible.

Three additional independently authored synthetic subjects in `tests/fixtures/head.js` vary proportions, depth and bilateral asymmetry. Their five views each include deterministic uniform noise of up to 2 px per anchor coordinate at a 320 px frontal ear span. None of the 15 noisy fits required calibration. Mean absolute orientation errors were 0.633° yaw, 1.140° pitch and 0.961° roll. Maximum errors were 2.200°, 3.300° and 2.676° respectively.

A separate cross-view check starts each subject at 12° tilt, fits a single clean frontal observation and applies known relative turns and nods. The table gives mean landmark error in percent of the frontal ear span. Ground truth comes from independent single-axis rotations of the authored points.

| Yaw | Pitch | Eyes | Nose | Ears | Rigid outline | Corrected outline |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| −25° | −15° | 0.735 | 1.525 | 0.147 | 0.634 | 2.031 |
| 0° | 0° | 0 | 0 | 0 | 0 | 0 |
| +20° | +15° | 0.649 | 1.304 | 0.164 | 0.534 | 1.255 |
| −20° | +10° | 0.589 | 1.175 | 0.133 | 0.492 | 1.332 |
| +15° | −15° | 0.572 | 1.111 | 0.124 | 0.460 | 0.787 |

The rigid outline performed better on these fixed 3D landmarks. A true visible silhouette changes which surface points it follows, so the contour option remains available for visual judgment. These fixtures are original artwork. No real-world angle accuracy, photometric quality or downstream generator performance is inferred from this small synthetic review.
