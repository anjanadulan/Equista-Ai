import sharp from "sharp"

import { MAX_PHOTO_BYTES } from "./model.ts"
import { photoInputError } from "./validation.ts"

const formatByType: Record<string, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
}

function isAnimatedPng(data: Buffer) {
  for (let offset = 8; offset + 12 <= data.length;) {
    const type = data.toString("ascii", offset + 4, offset + 8)
    if (type === "acTL") return true
    if (type === "IDAT" || type === "IEND") return false
    offset += data.readUInt32BE(offset) + 12
  }
  return false
}

export async function normalizeReportPhoto(file: File) {
  const invalidFile = photoInputError(file)
  if (invalidFile) throw new Error(invalidFile)

  const original = Buffer.from(await file.arrayBuffer())
  try {
    const image = sharp(original, {
      limitInputPixels: 20_000_000,
      failOn: "warning",
    })
    const metadata = await image.metadata()
    if (
      metadata.format !== formatByType[file.type] ||
      (metadata.pages ?? 1) > 1 ||
      (metadata.format === "png" && isAnimatedPng(original))
    ) {
      throw new Error("Unsupported image")
    }
    const normalized = await image
      .rotate()
      .resize({
        width: 2048,
        height: 2048,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 84 })
      .toBuffer()
    if (normalized.length <= MAX_PHOTO_BYTES) return normalized
  } catch {
    throw new Error(
      "Choose a valid still JPEG, PNG, or WebP photo up to 20 megapixels."
    )
  }
  throw new Error("The processed photo is too large. Choose a smaller image.")
}
