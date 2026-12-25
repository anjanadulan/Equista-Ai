import {
  isEmpty,
  joinLines,
  planCovers,
  tiltsOf,
  turnBack,
  turnPhoto,
  type Area,
  type Finding,
  type ReadText,
} from "./photo-check-model"
import { photoSize } from "./photo-redactor-model"

/** Enough to read the small print on a card, and fast enough for a phone. */
const LONGEST_SIDE = 1600
/** With a slow connection or phone, the person checks the photo without help. */
const GIVE_UP_MS = 25_000

/** Finding with `complete` false when a part was not finished in time or is not supported. */
export type PhotoCheck = Finding & { complete: boolean }

/** Rejects as soon as the check is stopped, even when the work never answers. */
const unlessStopped = <T,>(signal: AbortSignal, stop: () => void, work: Promise<T>) =>
  new Promise<T>((resolve, reject) => {
    const end = () => {
      stop()
      reject(signal.reason)
    }
    if (signal.aborted) return end()
    signal.addEventListener("abort", end, { once: true })
    work.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", end)
      stop()
    })
  })

function findFaces(photo: ImageBitmap, signal: AbortSignal) {
  const worker = new Worker(new URL("./photo-check-faces.ts", import.meta.url), { type: "module" })
  const answer = new Promise<Area[]>((resolve, reject) => {
    worker.onerror = () => reject(new Error("The face check could not start"))
    worker.onmessage = ({ data }: MessageEvent<{ faces?: Area[] }>) =>
      data.faces ? resolve(data.faces) : reject(new Error("The face check failed"))
  })
  worker.postMessage(photo, [photo])
  return unlessStopped(signal, () => worker.terminate(), answer)
}

function smallCopy(photo: HTMLCanvasElement) {
  const small = document.createElement("canvas")
  Object.assign(small, photoSize(photo.width, photo.height, 500))
  const context = small.getContext("2d", { willReadFrequently: true })!
  // Otherwise straight edges become small steps, and their tilt is measured wrong.
  context.imageSmoothingQuality = "high"
  context.drawImage(photo, 0, 0, small.width, small.height)
  return context.getImageData(0, 0, small.width, small.height)
}

/**
 * Text is only read when it is upright and nearly level, so the photo is turned back by each
 * likely tilt, and then read in all four directions.
 */
function anglesOf(small: ImageData) {
  const tilts = tiltsOf(small.data, small)
  if (!tilts.length) tilts.push(0)
  return [0, 90, 270, 180].flatMap((turn) => tilts.map((tilt) => turn - tilt))
}

/** Adds every line to `lines` at once, so an unfinished check still has what it found. */
async function readText(photo: HTMLCanvasElement, angles: number[], lines: ReadText[], signal: AbortSignal) {
  const files = location.origin + "/photo-check"
  // Loading the code can stall as well, so it is part of the work that can be stopped.
  const loading = import("tesseract.js").then((module) => module.default)
  const starting = loading.then(({ createWorker, OEM }) => createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: files + "/worker.min.js",
    corePath: files,
    langPath: files,
    // The file is compressed, but not named so: download managers like IDM take away files
    // that end in .gz before the page gets them.
    gzip: false,
    workerBlobURL: false,
    cacheMethod: "none",
    errorHandler: () => {},
  }))
  const reading = starting.then(async (worker) => {
    const { PSM } = await loading
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      // Sauvola's method compares ink with the paper around it. The usual one compares it with
      // the whole photo and loses a light card on a dark table.
      thresholding_method: "2",
      thresholding_window_size: "0.15",
      thresholding_kfactor: "0.2",
    })
    for (const angle of angles) {
      const { data } = await worker.recognize(turnPhoto(photo, angle), {}, { blocks: true, text: false })
      const pieces = (data.blocks ?? []).flatMap(({ paragraphs }) =>
        paragraphs.flatMap((paragraph) =>
          paragraph.lines.map(({ text, bbox: { x0, y0, x1, y1 } }) => ({
            text: text.trim(),
            area: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
          }))
        )
      )
      for (const { text, area } of joinLines(pieces)) {
        const edge = area.h * 0.35
        const wider = { x: area.x - edge, y: area.y - edge, w: area.w + 2 * edge, h: area.h + 2 * edge }
        lines.push({ text, area: turnBack(wider, photo, angle) })
      }
    }
  })
  const stop = () => void starting.then((worker) => worker.terminate()).catch(() => {})
  return unlessStopped(signal, stop, reading)
}

/** Looks for faces and personal numbers. Everything happens on this device. */
export async function checkPhoto(file: Blob, stopped: AbortSignal): Promise<PhotoCheck> {
  const signal = AbortSignal.any([stopped, AbortSignal.timeout(GIVE_UP_MS)])
  const original = await createImageBitmap(file)
  const canvas = document.createElement("canvas")
  Object.assign(canvas, photoSize(original.width, original.height, LONGEST_SIDE))
  canvas.getContext("2d")!.drawImage(original, 0, 0, canvas.width, canvas.height)
  original.close()
  const small = smallCopy(canvas)
  if (isEmpty(small.data)) throw new Error("The browser could not draw this photo")
  const lines: ReadText[] = []
  const [faces, text] = await Promise.allSettled([
    // Not the original, because a phone may be unable to turn a photo of 48 megapixels.
    createImageBitmap(canvas).then((photo) => findFaces(photo, signal)),
    readText(canvas, anglesOf(small), lines, signal),
  ])
  return {
    ...planCovers(faces.status === "fulfilled" ? faces.value : [], lines),
    complete: faces.status === "fulfilled" && text.status === "fulfilled",
  }
}
