import { paintPhoto, photoSize, type CoverBox } from "./photo-redactor-model"

/**
 * Makes the only version of a photo that is ever uploaded: turned upright, at most 2048 pixels
 * on its longest side, with the covered areas painted over. It is a new JPEG made from pixels,
 * so location and camera data of the original file are not in it. Runs in the browser.
 */
export async function coverPhoto(original: File, boxes: CoverBox[]) {
  const photo = await createImageBitmap(original)
  try {
    const size = photoSize(photo.width, photo.height)
    const canvas = document.createElement("canvas")
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Canvas is unavailable")
    paintPhoto(context, photo, boxes, size)
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", 0.9)
    )
    if (!blob) throw new Error("The photo could not be encoded")
    return new File([blob], "photo.jpg", { type: "image/jpeg" })
  } finally {
    photo.close()
  }
}
