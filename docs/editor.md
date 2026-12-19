# Using the editor

Run `npm start` in the project directory and open the local address it prints. The demo starts on an original full-face pose. Open the folder menu to import a JSON file or start a blank drawing. Export a project before opening another file or leaving the page. The demo keeps the current draft and undo history in memory.

## Working with the canvas

- Switch people with the tabs at the top left. Scroll across the tabs or use Left, Right, Home and End with a tab focused. Other people dim while editing and appear at full brightness in clean preview and exports.
- The adjacent buttons mirror the selected person and open options for duplication, ordering, transforms, cropping and reset. Use the transform dialog to separate overlapping people.
- Use the wheel to zoom around the pointer. The bottom toolbar has pan, zoom, fit and focus controls. You can also drag empty space or use the middle mouse button. With the canvas focused, hold Space to pan.
- The image button opens a local reference image stretched to the document bounds. Set opacity in the same dialog. The image stays out of saved files and is cleared by a crop or import.
- The grid and eye buttons toggle the grid and clean preview. Clean preview removes helper lines, selections, the reference image and grid. Dragging in this mode pans. Export PNG for the guide at document resolution.

## Add a pose from an image

Drop one or more local image files anywhere in the studio window. The studio processes the files in order, adds one person per successful detection and selects the newest tab. Each addition has its own Undo step. The current drawing, canvas dimensions and reference image stay in place.

Use a browser-decodable image such as a JPEG, PNG or WebP with a clear view of one person. In a group photo the detector chooses one subject. The studio fits the source image proportions inside the canvas, then maps the detected body, face and hands into that space. Small, obscured or cropped details may be missing. An unreadable image or a failed detection leaves the drawing unchanged. Use **Joints** to refine estimated positions.

The studio processes images locally. The detector starts on the first drop and releases its model after two idle minutes. The project saves the extracted landmarks and edits. The photo stays out of exports. To use a picture as a backdrop, choose **Reference image** instead.

## Mixing presets

Select the person you want to change and open **Presets** in the top bar. On small screens look for the four-square icon with a plus. The figure on the left previews the result. The smaller views show the face and both hands.

1. Pick any combination of **Full pose**, **Expression**, **Left hand** and **Right hand**. Leave other fields on **Keep current**. For example, combine Wave, Wink and a left V sign while keeping the right hand. To start from one source, choose it under **Use all available parts**, then adjust individual fields.
2. Each list includes built-ins, saved presets, other people on the canvas and any photos loaded in this dialog. A gesture can also be used on the opposite hand. The suffix on a cross-hand choice names the source hand.
3. Choose **Apply to person**. One Undo reverses the complete change. Closing the dialog discards the preview.

For a photo, choose **Person** for a figure, **Face** for an expression close-up or **Hands** for a hand close-up. Then click **Load photo**. You can load several photos in turn. Only detected parts become choices. If a hand is missing, try a clearer view that includes the wrist and all fingertips. Check left and right when using mirrored photos. Loading a photo here keeps the number of people unchanged. Dropping a file on the window still adds a person.

**Save a reusable preset** lets you name and store any subset, including your edits. Check the parts to save. For fields on Keep current, the editor captures the current person's controls or landmarks. Each JSON file contains a format version, name and selected preset parts. Original photos stay out of presets and project files.

- **Local server** saves one file per preset in `local/presets/`. The **Saved** group reloads when you reopen the dialog. Use a new name to save a variation. To delete a saved file, select it under **Use all available parts** and click the trash button twice. Check the filename shown before confirming. Files changed since the dialog opened require a refresh.
- **Standalone HTML** downloads a `*.preset.json` file when you choose **Save JSON**. Use **Open preset file** to reopen it, or copy it to the local server's preset folder. You can also open a file from outside the folder in the server editor. These entries appear under **Files** until you reload the page. Opening a file leaves the original unchanged.

Full poses fit the skeleton to the current hip position and torso length where possible. The head and hands follow their parent joints. If needed, the editor moves or scales the figure to fit the canvas. A full pose establishes a new body rest. Imported facial features and hand shapes align to the eye line and palm axis and establish a new rest for that part. They are 2D estimates, so check the preview on angled or cropped subjects. A selected expression or hand can fill missing points, including on an empty person. Built-in expressions and gestures remain adjustable with their usual sliders.

## Editing

**Pose scale.** In Body, drag the slider or enter a percentage to resize the selected person, including the face and both hands. The percentage measures the larger of the width and height relative to the frame. At 100% the figure fits along one edge. The center stays fixed unless the pose needs to move inward to fit. Enable **Allow outside the frame** to enlarge beyond the frame. Zoom only changes the view.

**Body.** Start with Whole body to turn the figure around the midpoint of the hips. Choose Torso to keep the legs planted. Select the neck, shoulder, elbow, hip or knee on the canvas or use the Rotate menu. The ring marks the pivot. Drag inside it horizontally to turn or vertically to pitch. Drag the edge to tilt. The small orange line with a hollow tip shows the projected forward direction. Shift snaps to 15°. Select Whole body from the menu to return to the full figure.

A shoulder carries the forearm and hand, and a hip carries the shin and ankle. The head and hands keep their own rotation, expression and gesture controls. **Reset rotation** clears only the selected part. **Reset all body rotations** clears the whole figure, torso and limbs together. Moving or rotating a skeleton joint in Joints mode captures the edited body geometry as the new zero. Undo restores the previous controls.

When you drop a photo or open a flat pose, the editor fits the visible face and estimates missing landmarks. Joints marks estimated points. Check expression and head direction on a profile. If too few landmarks are visible, place more points and use Calibrate. Opening an editable project preserves its previous controls.

Depth is estimated from a single view. Expect overlap at large turns. The editor keeps all landmarks, including hidden ones. Missing joints limit the available parts. Use Joints to add the points you need.

**Head.** Drag inside the ring to turn or nod. Drag along the ring to tilt. The arrow shows the up direction at the pivot. Roll can continue across a full revolution. Sliders show changes relative to the imported or last calibrated pose. Positive turn, nod and tilt correspond to right, down and clockwise for a level head. The starting points and experimental jaw correction are optional.

**Expression.** Apply a preset or adjust brows, eyes, mouth and jaw. Unlink the two sides for asymmetric edits. The Wink preset unlinks them automatically. Missing pairs can disable individual controls. To insert missing facial points, use Add or restore face and check the preview. Replacing existing points requires checking the replacement box.

**Hands.** Choose the person's anatomical left or right hand. Drag the palm to twist or bend, then use Rotate for a wrist turn. Switch to Gesture to apply a preset, adjust the blend, curl and spread the fingers or apply individual joint offsets. Drag a highlighted fingertip to reach a target while retaining its initial view depth. The last legal solution may fall short. Sliders release the target. Reset to import restores the current rest gesture, which may differ from Open. Missing chains need repair before articulation.

**Joints.** Click a landmark to reveal its orange ring. Drag the point to move it or drag anywhere along the ring to rotate. A shoulder carries the elbow, wrist and hand. An elbow carries the wrist and hand. A hip carries the knee and ankle. The neck swings the head, and selecting a facial landmark rotates the head around that point. On a finger, only the joints beyond the pivot turn. For an endpoint such as an ankle or fingertip, the ring appears around its nearest available parent. Hold Shift to snap to 15° or press Escape to cancel.

**Allow outside the frame** starts unchecked. Enable it in Body or Joints to move, place or rotate joints beyond the image. This includes arrow keys, Set coordinates, Move limb, moving a part or person, Forearm rotation and Neck swing. The view expands to include off-frame points. Press F to fit all landmarks after zooming or panning. The darkened area lies outside the image. Project and landmark files keep those coordinates, while the clean preview and PNG show only the image area. Turning the option off leaves existing positions unchanged.

For precise placement, choose a layer and landmark and use Set coordinates. For missing slots, use Place on canvas or enter coordinates. Hidden points remain available for editing. Removing a point erases the slot. Manual geometry edits to a fitted part establish a new zero for that part. A moved wrist carries the hand.

**Calibration.** On an approximate head fit, Turn and Nod become available independently when the face measurements agree. Each slider explains any restriction. Use approximate fit accepts the remaining uncertain axes. Calibrate to enable depth on a roll-only fit. Head view shows the local turn, nod and number of auto-hidden landmarks. The sliders show changes from the starting pose. Turn through a profile to see far features disappear and turn back to reveal them. Joints marks hidden points in gray. Manual hiding still applies after you turn back. Check the pivot and scale in document pixels, starting angles and mirror state. Frontal rest sets the starting turn and bend to zero. On hands, verify the palm or back hypothesis and finger bend direction. Changing the facing hypothesis updates the mirror and bend defaults to preserve the measured side. Calibration starts from the current pixels. Undo returns to the previous controls.

## Keyboard and transactions

| Input | Effect |
| --- | --- |
| Tab, Shift+Tab | Move between controls |
| Arrow keys on rotation slider | Adjust by 1° |
| Shift + arrow | Adjust by 5° |
| Shift while dragging | Snap angles to 15° |
| Enter in a numeric control | Commit a precise value |
| Escape during drag | Discard the current preview |
| F or C | Fit the canvas or focus the selected part |
| Ctrl/⌘ + Z | Undo |
| Ctrl/⌘ + Shift + Z, Ctrl + Y | Redo |

One drag, preset or held arrow-key sequence commits one change. Rejected positions keep the last valid preview. Move back toward the accepted range, or cancel. Selection changes, pointer cancellation and loss of capture discard the active preview.

## Files

Choose OpenPose 18 or DWPose 68+2 and the correct coordinate units for ordinary JSON. Supply pixel dimensions when the source has none. Project files use their own settings. The file picker accepts up to 64 MB. The library's limits on dimensions, points and people also apply.

- **Editable project** saves the original and current pose, rest geometry, visibility and editing controls. It excludes undo history and viewport state.
- **2D landmarks** writes the original layout and units with canvas dimensions. By default hidden points retain confidence. Opt into zero confidence for hidden points to flatten visibility.
- **Clean pose guide** writes a black-background PNG with visible landmarks. The editor caps PNG export at 64 megapixels. Some browsers impose smaller canvas limits.

## Embedding

Window-wide file drops and photo presets are opt-in for embedded editors. Supply an async `extractPose(image, doc, signal, mode)` option. It receives an ImageBitmap, the current document, a disposal signal and an optional mode. Default to `person` on drops. Set `photoDetails: true` if the callback also supports `face` and `hands`. Return canonical pixel arrays accepted by `session.add(points)` or `null` for no detection. The editor closes the bitmap after the callback settles. Embedded editors use preset JSON downloads and file selection by default. Set `localPresets: true` when using the bundled server's same-origin `/api/presets` endpoint. Set `files: false` to disable file operations, including the preset library.

```js
import { mountEditor } from 'realpose/controls'

const editor = mountEditor(container, session, {
  personId: session.document.people[0]?.id,
  part: 'head',
  files: false,
  grid: true,
  ghost: false,
  fit: true
})

editor.fit()
editor.select(session.document.people[0].id, 'leftHand')
const view = editor.getView()
editor.setView(view)
editor.focusPart()
// When unmounting the host view
editor.dispose()
```

Give the container a nonzero width and height. The editor appends one element with an open shadow root. Pass `files: false` to hide the open and export buttons. Use `fit: true` to start with the whole document. Available selections are `body`, `head`, `leftHand`, `rightHand` and `joints`. The third argument to `select` is a boolean controlling automatic focus on the selection. View coordinates use CSS pixels with `screenX = x + zoom * documentX`, likewise for Y. The view stays separate from pose transforms. Editors with host-owned history pass undo and redo shortcuts through. Dispose removes the mounted element, observer and subscriptions and cancels any in-progress interaction.

### Host-managed presets and scenes

Use `single: true` for one character and `fixedCanvas: true` to lock dimensions. The Body and Joints panels still offer the optional rotation setting for off-frame landmarks. Set `maxPeople` for multi-person hosts. Pass a cropped ImageBitmap to `editor.setBackground(bitmap, opacity)`. The editor closes the bitmap on replacement or disposal. Joints → Move limb uses two-bone inverse kinematics for wrists and ankles. Drag or use arrow keys, with Alt to reverse the bend.

Set `presetFiles: true` to allow preset file operations independently of document import. An async `presetProvider(method, data)` enables personal presets even with document files disabled. GET returns an object with an entries array. POST creates an entry with version 1, name and either preset (parts) or project (one isolated editable person). PUT also receives id and revision. Both return the saved entry with id and revision. DELETE receives id and revision. Reject failed writes with a user-facing error. The host owns storage and conflict handling. Apply a saved pose, edit, then reopen the dialog and choose Update to replace the selected entry. Complete poses fit the destination canvas and retain their controls.
