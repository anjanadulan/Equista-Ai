// Runs after `npm install`. Puts the files of the photo check on our own site, because a photo
// app must not load them from somebody else's server. The face model and the English word data
// are not in these packages, so they are kept in public/photo-check. See its README.
import { realpathSync } from "node:fs"
import { copyFile, mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const modules = new URL("../node_modules/", import.meta.url)
const target = new URL("../public/photo-check/", import.meta.url)

export const copiedFiles = {
  "vision_wasm_module_internal.js": "@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js",
  "vision_wasm_module_internal.wasm": "@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm",
  "worker.min.js": "tesseract.js/dist/worker.min.js",
  // The browser downloads one of these two, whichever its processor can use.
  "tesseract-core-simd-lstm.wasm.js": "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js": "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
}

// Node resolves links in its own address of this file, so a linked folder needs the same here.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await mkdir(target, { recursive: true })
  for (const [name, source] of Object.entries(copiedFiles))
    await copyFile(new URL(source, modules), new URL(name, target))
}
