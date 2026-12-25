# Files for the photo check

The browser loads these when somebody chooses a photo, to find faces and personal numbers on
their own device. See `docs/photo-first-reporting.md`.

| File | From | Licence |
| --- | --- | --- |
| `blaze_face_short_range.tflite` | Google MediaPipe, `storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/` | Apache-2.0 |
| `eng.traineddata` (compressed with gzip) | npm `@tesseract.js-data/eng` 1.0.0, `4.0.0_best_int/eng.traineddata.gz` | MIT, as stated by that package |
| `vision_wasm_module_internal.*` | npm `@mediapipe/tasks-vision` 1.5.0 | Apache-2.0 |
| `worker.min.js`, `tesseract-core-*.wasm.js` | npm `tesseract.js` 7.0.0 and `tesseract.js-core` | Apache-2.0 |

The first two are kept in Git. The others are copied from `node_modules` after `npm install` by
`scripts/photo-check-files.mjs`.
