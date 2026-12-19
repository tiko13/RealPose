# Unreleased

- Custom presets now use individual JSON files. The local server saves them to `local/presets/`. The standalone editor opens and downloads the same files.
- Added the Presets panel for combining a full pose, expression and separate hand gestures from built-ins, local photos, other people and saved presets. Includes live preview, single-step undo, offline face and hand close-up detection and a headless session API.

- Replaced the person selector with scrollable tabs. Dropping image files anywhere in the studio adds one editable person per detected pose. The standalone editor includes the MediaPipe runtime and model for offline use.

- Added Body mode, whole-figure and torso rotation, separate upper and lower limb controls, and a full-length demo. The session carries the head and hands with their parent joints and saves body rotations in editable projects.

# RealPose 1.0.0

First local distribution under MIT. This version includes four independently importable editing capabilities, a headless document API, transactional history, project recovery, Canvas 2D guides, the browser editor and host examples. Package publication is disabled.

- Head, hand and project formats start at version 1. For a plain OpenPose or DWPose file, declare the layout and units, import it, then export an editable project. Old clients can continue to use ordinary flattened landmarks.
- The [geometry review](docs/head.md) used the five-point reference from the implementation plan and original synthetic subjects. The templates and fixtures were authored for this project. The studio bundles [MediaPipe models](examples/editor/vision/README.md) for local photo detection.
- The [performance report](docs/performance.md) includes one and twenty people, fitting costs, drawing costs and machine details. The [visual review](docs/review.md) covers the motion sweeps, facial loops, sparse heads and hand gestures. Contact sheets and the developer tests are generated or run in the source checkout.
- Depth, finger lengths and bend direction are estimates. Large turns, missing anatomy, unusual silhouettes and ambiguous palms need visual review or manual calibration. No downstream generator or real-camera angle accuracy is claimed.
- The standalone demo stores drafts in memory. Export a project before closing. Source images, view state and undo stacks remain local and transient.
