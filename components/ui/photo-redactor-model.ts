/** Geometry and history of the areas a person covers. Positions are fractions of the photo. */
export type CoverBox = { id: number; x: number; y: number; w: number; h: number }
export type Point = { x: number; y: number }
export type Corner = "nw" | "ne" | "sw" | "se"

export const MIN_COVER = 0.05
/** Longest side of the photo we send. The server uses the same limit. */
export const MAX_PHOTO_SIDE = 2048

const between = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high)

/** Large enough to hold with a finger, and always inside the photo. */
export function fitBox({ id, x, y, w, h }: CoverBox): CoverBox {
  const width = between(w, MIN_COVER, 1)
  const height = between(h, MIN_COVER, 1)
  return {
    id,
    x: between(x, 0, 1 - width),
    y: between(y, 0, 1 - height),
    w: width,
    h: height,
  }
}

export function boxBetween(id: number, from: Point, to: Point): CoverBox {
  const [x1, x2] = [from.x, to.x].map((value) => between(value, 0, 1)).sort((a, b) => a - b)
  const [y1, y2] = [from.y, to.y].map((value) => between(value, 0, 1)).sort((a, b) => a - b)
  return fitBox({ id, x: x1, y: y1, w: x2 - x1, h: y2 - y1 })
}

export const boxAround = (id: number, { x, y }: Point, size = 0.24) =>
  fitBox({ id, x: x - size / 2, y: y - size / 2, w: size, h: size })

export const moveBox = (box: CoverBox, dx: number, dy: number) =>
  fitBox({ ...box, x: box.x + dx, y: box.y + dy })

/** Drags one corner while the opposite corner stays where it is. */
export function resizeBox(box: CoverBox, corner: Corner, dx: number, dy: number) {
  const right = box.x + box.w
  const bottom = box.y + box.h
  const west = corner === "nw" || corner === "sw"
  const north = corner === "nw" || corner === "ne"
  const x = west ? between(box.x + dx, 0, right - MIN_COVER) : box.x
  const y = north ? between(box.y + dy, 0, bottom - MIN_COVER) : box.y
  return fitBox({
    id: box.id,
    x,
    y,
    w: west ? right - x : Math.min(box.w + dx, 1 - box.x),
    h: north ? bottom - y : Math.min(box.h + dy, 1 - box.y),
  })
}

export type CoverHistory = { boxes: CoverBox[]; past: CoverBox[][] }
export type CoverChange =
  | { type: "put"; box: CoverBox }
  | { type: "remove"; id: number }
  | { type: "clear" }
  | { type: "undo" }

export const startCovers = (boxes: CoverBox[]): CoverHistory => ({ boxes, past: [] })

export function changeCovers(state: CoverHistory, change: CoverChange): CoverHistory {
  const { boxes, past } = state
  if (change.type === "undo")
    return past.length
      ? { boxes: past[past.length - 1], past: past.slice(0, -1) }
      : state
  let next: CoverBox[]
  if (change.type === "clear") next = []
  else if (change.type === "remove") next = boxes.filter(({ id }) => id !== change.id)
  else {
    const { box } = change
    next = boxes.some(({ id }) => id === box.id)
      ? boxes.map((current) => (current.id === box.id ? box : current))
      : [...boxes, box]
  }
  return next.length || boxes.length ? { boxes: next, past: [...past, boxes] } : state
}

export function photoSize(width: number, height: number, limit = MAX_PHOTO_SIDE) {
  const scale = Math.min(1, limit / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

type Painter = Pick<
  CanvasRenderingContext2D,
  "fillStyle" | "globalAlpha" | "drawImage" | "fillRect"
>

/**
 * Draws the photo and then paints every covered area over it in one solid colour. Edges are
 * rounded outwards, so no row of original pixels is left along the side of a cover.
 */
export function paintPhoto(
  context: Painter,
  photo: CanvasImageSource,
  boxes: CoverBox[],
  { width, height }: { width: number; height: number }
) {
  context.globalAlpha = 1
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, width, height)
  context.drawImage(photo, 0, 0, width, height)
  context.fillStyle = "#000000"
  for (const box of boxes) {
    const left = Math.floor(box.x * width)
    const top = Math.floor(box.y * height)
    context.fillRect(
      left,
      top,
      Math.ceil((box.x + box.w) * width) - left,
      Math.ceil((box.y + box.h) * height) - top
    )
  }
}
