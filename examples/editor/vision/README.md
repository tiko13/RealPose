# Local pose detector

The studio bundles [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 1.5.0. The offline build copies the browser bundle, WebAssembly loader and binary, [license](LICENSE) and [notices](NOTICE) from the locked development package.

The [Holistic Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker) uses Google's [float16 model, version 1](https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task). The SHA-256 digest of the included file is `e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8`.

The Presets dialog also includes two Google MediaPipe float16 models for close-ups. The [Face Landmarker model, version 1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) has SHA-256 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`. The [Hand Landmarker model, version 1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) has SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`.

The studio loads these assets from loopback or the embedded offline file. Both builds restrict network connections to prevent external requests, including SDK metrics. Inference normally runs in a worker. Browsers without OffscreenCanvas run it on the main thread. Switching detection modes releases the previous detector.
