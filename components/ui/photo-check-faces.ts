// Web worker that finds faces in a photo with MediaPipe and the BlazeFace short-range model.
import { FaceDetector } from "@mediapipe/tasks-vision"

import { overlap, turnBack, turnPhoto, type Area } from "./photo-check-model"

const files = self.location.origin + "/photo-check"

// MediaPipe sends usage data to Google and has no switch for it (see NOTICE in its package).
// This worker holds an uncovered photo, so it can reach nothing but our own site.
const load = self.fetch.bind(self)
self.fetch = async (input, init) => {
  const address = new URL(input instanceof Request ? input.url : input, self.location.origin)
  if (address.origin !== self.location.origin)
    throw new TypeError("The photo check may not contact " + address.host)
  return load(input, init)
}

/**
 * The model only sees faces that fill about a fifth of its picture, so it also gets parts of
 * the photo: 1 is the whole photo, 2 is parts half as wide and high, and so on.
 */
const LEVELS = [1, 2, 4]
const MIN_SCORE = 0.85

function parts(level: number): Area[] {
  const size = 1 / level
  const starts = Array.from({ length: 2 * level - 1 }, (_, index) => (index * size) / 2)
  return starts.flatMap((y) => starts.map((x) => ({ x, y, w: size, h: size })))
}

async function findFaces(photo: ImageBitmap) {
  // Loaded here because MediaPipe cannot load its own loader from inside a bundled worker.
  await import(/* turbopackIgnore: true */ files + "/vision_wasm_module_internal.js")
  const detector = await FaceDetector.createFromOptions(
    {
      wasmLoaderPath: "",
      wasmBinaryPath: files + "/vision_wasm_module_internal.wasm",
    },
    {
      baseOptions: { modelAssetPath: files + "/blaze_face_short_range.tflite" },
      minDetectionConfidence: MIN_SCORE,
    }
  )
  const seen: { area: Area; score: number }[] = []
  // A card can lie sideways or upside down.
  for (const angle of [0, 90, 180, 270]) {
    const turned = turnPhoto(photo, angle)
    for (const level of LEVELS)
      for (const part of parts(level)) {
        const canvas = new OffscreenCanvas(turned.width / level, turned.height / level)
        const [left, top] = [part.x * turned.width, part.y * turned.height]
        canvas.getContext("2d")!.drawImage(turned, -left, -top)
        for (const { boundingBox: box, categories } of detector.detect(canvas).detections) {
          if (!box) continue
          const area = { x: left + box.originX, y: top + box.originY, w: box.width, h: box.height }
          seen.push({ score: categories[0]?.score ?? 0, area: turnBack(area, photo, angle) })
        }
      }
  }
  const faces: Area[] = []
  for (const { area } of seen.sort((a, b) => b.score - a.score))
    if (faces.every((face) => overlap(face, area) < 0.4)) faces.push(area)
  return faces
}

self.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  try {
    self.postMessage({ faces: await findFaces(data) })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
