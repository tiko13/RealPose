# Landmark motion review

Run `node scripts/review.js` from the source checkout after installing the development dependencies and Playwright Chromium. The script starts a temporary loopback server, uses the editor's canvas renderer in a headless browser and writes eight PNGs under `artifacts/`. It requires no photos or remote data. The contact sheets use original, synthetic drawings. Their exact antialiasing and font metrics can vary by machine.

## Contact sheets

Five sheets each contain 45 views. Columns vary the turn from −30° through +30° at 15° intervals. Each tilt group contains three nods from −20° to +20°. The three groups vary tilt by −20°, 0° and +20° relative to the import. The highlighted center tile shows the clean guide. Other tiles use fine gray lines to inspect facial loops. The review uses a fixed neck and a constant drawing scale.

| Sheet | Observations |
| --- | --- |
| [Frontal rest](../artifacts/review-neutral.png) | The nose advances past the eye midpoint on a turn. Ear and eye spans contract, with the blue connector following the nose from the fixed orange neck. The far eye comes close to the temple at the turn limits. |
| [Tilted rest](../artifacts/review-tilted.png) | The initial +17° tilt remains at zero. Turn and nod follow the tilted axes. The jaw swings around the skull center while the neck remains below. |
| [Asymmetry](../artifacts/review-asymmetric.png) | The raised brow, asymmetric mouth corners and slight chin offset persist. The colored joints stay attached to the face. |
| [Sparse skeleton](../artifacts/review-sparse.png) | Five head landmarks give a readable turn. The projected far ear and eye nearly meet on a combined turn and downward nod. No facial detail appears automatically. |
| [Mirrored anatomy](../artifacts/review-mirrored.png) | Joint colors change sides while positive turn continues toward image right. |
| [Facial expressions](../artifacts/review-expressions.png) | The enlarged face-only view distinguishes unilateral closures on opposite sides, the pursed mouth and the lower chin of an open smile. The two lip loops remained ordered. |
| [Contour comparison](../artifacts/review-outline.png) | At ±30° the optional contour provides more temple clearance. The chin follows the same path. The correction stays off by default given the [independent rigid model measurements](head.md). |
| [Hands](../artifacts/review-hands.png) | Both sides and both facing choices keep the wrist fixed. Point and V sign separate the extended fingers. Pinch brings the thumb and index together. The original Thumbs up was hard to distinguish from Fist in a frontal projection. The revised thumb projects above and to the side of the folded fingers. |

## Trajectory checks

The same run evaluated **44,487** samples in one-degree steps. Five head models each used nine yaw sweeps over ±30°, fifteen pitch sweeps over ±20° and fifteen roll sweeps over ±180°. Each of six gestures on both hands and both facings used separate twist and bend sweeps over ±30° and a roll sweep over ±180°. The script stops on any rejected preview or any single landmark displacement reaching 0.05 local scale units between neighboring samples. The maximum measured step was **0.03788 or less**, with no rejected samples. The hand contact-sheet poses produced no warnings.

These observations apply to the supplied fixtures. At small display sizes the skeleton can cover delicate eyelid changes, and a palm facing the viewer can hide much of a finger bend in depth. Inspect a close view before exporting. A projected finger overlap alone does not establish a collision in three dimensions. These checks do not measure photographic pose accuracy or the behavior of downstream image generators.
