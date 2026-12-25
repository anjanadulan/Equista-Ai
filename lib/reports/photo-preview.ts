import sharp from "sharp"

/** Longest side of the picture that is actually kept, in pixels. */
const KEPT_PIXELS = 8
const PREVIEW_PIXELS = 320

/**
 * A stand-in for a photo the viewer may not see yet. The photo is reduced to at most 8 by 8
 * grey dots and only those are enlarged, so nothing sharper exists in the bytes. Colour is
 * dropped as well: "What colour is it?" is a common ownership question.
 */
export async function blurredPreview(photo: Buffer) {
  const { data, info } = await sharp(photo, { limitInputPixels: 20_000_000 })
    .flatten({ background: "#808080" })
    .greyscale()
    .resize({ width: KEPT_PIXELS, height: KEPT_PIXELS, fit: "inside" })
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true })
  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  })
    .resize({
      width: PREVIEW_PIXELS,
      height: PREVIEW_PIXELS,
      fit: "inside",
      kernel: "cubic",
    })
    .webp({ quality: 60 })
    .toBuffer()
}
