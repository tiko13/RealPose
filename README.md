# RealPose

**Position a 2D pose in 3D.** Turn the whole figure, twist the torso while the feet stay planted, or bend an arm toward the camera. The head and hands follow their joints as you move.

![Three animated examples of 3D rotation from 2D landmarks. The body turns with arms outstretched, the face turns and nods, and the left hand twists at the wrist.](docs/pose-rotation.gif)

[Quick start](#quick-start) · [Editor guide](docs/editor.md) · [JavaScript API](#use-the-javascript-api) · [File formats](docs/topology.md) · [MIT license](LICENSE)

Start with an OpenPose or DWPose file, drop in a photo, or use the included figure. RealPose estimates depth from a single view, rotates the landmarks in 3D, then projects them back onto the 2D canvas. You can export the new pose as JSON or a clean PNG guide.

> **Turn a profile toward the camera.** Even if a photo shows only one eye, RealPose can use the visible side and a 3D head model to estimate the other. As you turn the head, landmarks slip out of view and reappear automatically. [Try it with a photo](#work-from-a-photo).

## Quick start

With Git and Node.js installed, clone the repository and start the local studio. The editor and photo detector work directly from the checkout.

```sh
git clone https://github.com/tiko13/RealPose.git
cd RealPose
npm start
```

Open [RealPose on localhost](http://127.0.0.1:4173/). To use another port, run `npm start -- 4174`.

**Prefer a single offline file?** Open `artifacts/RealPose.html` if you have the Studio ZIP. From a source checkout, run `npm ci` and `npm run build` to create it.

## Try a 3D rotation

The studio opens with a sample figure. Try these moves before importing your own pose.

1. Choose **Body → Whole body** and set **Turn** to **45°**. Watch the shoulders and hips appear narrower as the figure turns.
2. Click **Reset rotation**. Choose **Torso** and turn it again. The shoulders move while the legs stay in place.
3. Select an elbow and drag inside the ring. The forearm pivots at the elbow and carries the hand with it. Drag the rim to tilt in the image plane.

For a closer look, reset all body rotations and choose **Head → Rotation**. Set **Turn** to **24°**, **Nod** to **−8°** and **Tilt** to **12°** to reproduce this view.

![RealPose showing a turned and tilted face, its rotation ring, and the Turn, Nod and Tilt controls.](docs/head-rotation.png)

Each rotation starts from the same reference landmarks. Return the angles to zero to recover the starting pose without accumulating drift. Use **Show starting points** to compare the two positions.

> **How accurate is the depth?** A single image leaves the distance to each joint uncertain. RealPose uses estimated depth to make the pose editable. At large angles, limbs may overlap and hidden features may need manual correction.

## Refine the pose

| Adjust | How |
| --- | --- |
| The stance or reach | Use **Body** to rotate the figure, torso, upper arms, forearms, thighs or shins. [Body controls](docs/editor.md#editing) |
| The direction the head faces | Use **Head** to turn, nod or tilt around the head pivot. [Head fitting](docs/head.md) |
| A smile, wink or raised brow | Use **Expression** to adjust the two sides together or independently. [Expressions](docs/head.md#expressions) |
| A wrist or fingertip | Use **Hands** to twist the palm, bend fingers, pinch or drag a fingertip toward a target. [Hand controls](docs/hand.md) |
| A misplaced or missing point | Use **Joints** to drag, place or hide a landmark. [Joint editing](docs/editor.md#editing) |

### Mix poses, expressions and gestures

Pick a body pose from one photo, an expression from another and a different gesture for each hand. **Presets** previews the combination on the selected person. Leave any part on **Keep current** to preserve it. **Apply to person** makes the entire change one undo step.

Try **Wave** with **Wink** and a left-hand **V sign**. The studio includes seven body poses, four expressions and six hand gestures. You can also borrow parts from another person on the canvas. [How to mix and save presets](docs/editor.md#mixing-presets)

### Work from a photo

Drop a photo into the studio. Try a side profile or a face at a steep angle. RealPose adds the detected person in a new tab. When it finds enough landmarks, it keeps the measured points and estimates the missing ones to complete a 70-point face.

1. Choose **Head → Rotation**. Drag **Turn** until **Head view** shows 0° turn. Watch the far eye appear.
2. Adjust **Nod** and **Tilt**, then turn past profile. The sliders show changes from the starting pose. **Head view** shows the resulting angle, with up to 180° of turn in either direction and 90° of nod up or down.
3. Open **Joints** to inspect or correct points marked **estimated**. Save an **Editable project** to keep the hidden points and continue rotating later.

To borrow only the face or hands, open **Presets**, set **Detect in photo** to **Face** or **Hands**, then click **Load photo**. Photo detection runs locally using the bundled [MediaPipe models](examples/editor/vision/README.md).

## Save your work

**Export an editable project before closing the page.** The current drawing and undo history live in memory.

| Choose | What you keep |
| --- | --- |
| **Editable project** | Original pose, current landmarks, calibration and editable controls. Reopen this file to keep adjusting the angles. |
| **2D landmarks** | The projected pose in the original layout and coordinate units, ready for another tool. |
| **Clean pose guide** | A PNG of the visible pose on black, without controls or the reference image. |
| **Save a reusable preset** | A separate `*.preset.json` file with any combination of body, expression and hands. |

The local server saves each custom preset under `local/presets/` and reloads the folder when you open **Presets**. The standalone editor uses **Save JSON** and **Open preset file**. Both use the same file format. Built-in presets live separately in [src/defaults](src/defaults/).

Git ignores `local/`, including `local/projects/`, `local/references/` and `local/exports/`. Choose one of these folders when saving personal files inside the checkout. Photos stay out of exports, but the landmark coordinates can still be personal.

## Use the JavaScript API

The headless library runs in Node.js without third-party dependencies. This example turns the sample figure 30° and twists the torso 15° back toward the viewer. Run it as an ES module from the project root.

```js
import { createSession, readPose, writePose } from './src/index.js'
import { fullBodyPose } from './examples/sample.js'

const pose = readPose(fullBodyPose(), {
  topology: 'openpose18',
  coordinates: 'pixels'
})
const session = createSession(pose, { frontal: true })
const id = pose.people[0].id

const result = session.edit(id, 'body', {
  angles: { yaw: 30 },
  segments: { torso: { yaw: -15 } }
})
if (!result.ok) throw new Error(result.code)

console.log(JSON.stringify(writePose(session.document)))
```

For your own data, replace `fullBodyPose()` with the parsed JSON and choose the matching [layout and coordinate units](docs/topology.md). Use `frontal: true` only for a known frontal starting pose. For a fresh detection, use `createSession(pose, { inferFaces: true })` to [estimate missing facial landmarks](docs/head.md#frame-and-fit).

- [Sessions and integration](docs/session.md) covers previews, undo, calibration and project serialization.
- [Embedding the editor](docs/editor.md#embedding) shows how to mount the controls in a browser app.
- [Headless example](examples/headless.js) turns the head in a file with `node examples/headless.js input.json 15`.
- [Five-point demo](http://127.0.0.1:4173/examples/minimal/) and [host integration demo](http://127.0.0.1:4173/examples/host/) run alongside the studio.

<details>
<summary><strong>Build, test and package</strong></summary>

Development and review used Node.js 24.18.0 on Windows.

```sh
npm ci
npx playwright install chromium
npm run verify
npm run review
npm run bench
```

`verify` checks project files, builds the offline editor and TypeScript declarations, runs the Node tests, installs the package in an isolated consumer and exercises the browser editor. The tarball goes into `artifacts/`. Install it in another project with `npm install /path/to/realpose-1.0.0.tgz`. Import the headless API from `realpose`, the editor from `realpose/controls` and the renderer from `realpose/canvas`.

The interaction suite uses Chromium and emulated touch. Install Playwright WebKit and set `WEBKIT=1` for additional host, minimal example and offline checks. To test detection on local photos, set `POSE_TEST_IMAGE`, `FACE_TEST_IMAGE` and `HAND_TEST_IMAGE` to paths for a single person, portrait and hand close-up.

</details>

<details>
<summary><strong>Keep personal files out of contributions</strong></summary>

Git ignores new paths unless explicitly listed in [.gitignore](.gitignore). When adding source files, review them and update the applicable lists in `.gitignore` and `package.json`. The server and npm package use exact file lists.

Run `npm run check:privacy` to check working files. The check compares default data, templates, fixtures, documentation images and bundled dependencies against [reviewed hashes](scripts/protected.json). Update hashes only for intentional, reviewed changes.

The local pre-commit hook runs `node scripts/privacy.js --staged`. Git hooks stay in each checkout. On a new clone, add that command to the pre-commit hook to enable the same check. Review the staged diff for personal content in existing files. Pattern checks cannot identify every private detail.

</details>

[Release notes](CHANGELOG.md) · [Visual review](docs/review.md) · [Performance](docs/performance.md) · [Project schema](schema/project-v1.json)
