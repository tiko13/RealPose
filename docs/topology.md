# Input and topology guide

## Supported files

Use `readPose(input, options)` with a JSON object containing `people`. A person can omit a part or supply an empty array. A populated part supplies flat x, y, confidence triples. A missing slot uses zero confidence. Negative confidence, values above 1 and non-finite fields are rejected. Zero x or y with positive confidence is a valid boundary point.

| Canonical part | Standard key | Populated length in triples |
| --- | --- | ---: |
| body | pose_keypoints_2d | 18 |
| face | face_keypoints_2d | 68 or 70 |
| leftHand | hand_left_keypoints_2d | 21 |
| rightHand | hand_right_keypoints_2d | 21 |

`topology: 'openpose18'` keeps all extra eye details independent. `'dwpose68plus2'` treats face 68 and 69 as aliases of body 14 and 15 only when the corresponding observations agree. A differing pair keeps its offset and the fit reports a warning. A missing slot stays missing. The head owns body 0 and 14–17 plus the entire face. Body 1 is the neck. Right wrist is 4 and left wrist is 7. These labels are anatomical even after reflection.

Supply `coordinates: 'pixels'`, `'normalized'` for [0,1] or `'signed'` for [−1,1]. Width and height in pixels come from options or `canvas_width` and `canvas_height`. Both are required. The document measures x from the left and y from the top. Projected edits stay within inclusive bounds by default. Cropped imports and joint rotations with `allowOutside` may contain outside points. The adapter preserves their coordinates, including normalized values beyond the usual range.

Default limits are 256 people, dimensions up to 32,768 and an input budget of 2,000,000 units. The budget counts tree nodes, key characters and string characters. Override with `limits: {maxPeople, maxDimension, maxValues}` when reading trusted data. For compatibility with the editor and project loader, keep saved files within the defaults. The core expects plain JSON data. `readPose` copies its input. `writePose` copies untouched metadata, confidence, missing slots and raw scalar values. It includes canvas keys when present in the input or when `includeDimensions: true` is requested. Set `flattenVisibility: true` only when the receiving application needs hidden slots zeroed. Use a project for editable visibility.

For canonical plain arrays, `readPoints({body, face}, {width, height, coordinates})` accepts [x,y], [x,y,confidence] or null slots and the same part sizes. `writePoints(doc, id)` outputs named arrays of triples and nulls. See [the minimal example](../examples/minimal/main.js).

## Describe another layout

Custom descriptors rename fields and permute the existing anatomical roles. Each permutation maps **canonical index to external index** and must include each index exactly once. Omitted maps use identity order. Face permutations have 70 entries. For a 68-point input the first 68 roles must map within that range.

```js
const order = Array.from({length: 18}, (_, i) => i)
;[order[14], order[15]] = [order[15], order[14]]
const topology = {
  id: 'my-body-v1',
  keys: {body: 'joints'},
  order: {body: order},
  eyeAliases: false
}
const doc = readPose(raw, {topology, coordinates: 'pixels', width: 1280, height: 720})
```

Use a new adapter for layouts with different slot counts such as BODY_25. Preserve a mapping to source positions and send the geometry layer only named canonical slots. Keep extra source arrays on the adapter side. The [adapter tests](../tests/adapters.test.js) illustrate the minimum fixture contract.

1. Prove exact no-op output with unknown keys, missing parts, boundaries, asymmetric labels, two people and duplicate source IDs.
2. Check both unit conversions on a non-square canvas. Preserve untouched raw numbers and confidences.
3. Prove that movement affects only declared editable slots and that rejected or malformed patches make no partial writes.
4. Verify visibility, extra-eye provenance, stable identity after reorder and a project round trip.
5. Reject wrong array lengths, ambiguous conventions, oversized data, non-finite values and invalid permutations.

Common import errors include `UNKNOWN_TOPOLOGY`, `UNKNOWN_COORDINATES`, `INVALID_DIMENSIONS`, `INVALID_LENGTH`, `INVALID_TRIPLET`, `INVALID_MAP`, `INVALID_IDS` and `INPUT_LIMIT`. Resolve the offending convention or field before retrying.
