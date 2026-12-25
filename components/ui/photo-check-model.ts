import { MIN_COVER, type CoverBox } from "./photo-redactor-model.ts"

/** An area of a photo in fractions of its width and height. */
export type Area = Pick<CoverBox, "x" | "y" | "w" | "h">
/** Text that was read from the photo, and where it is. */
export type ReadText = { text: string; area: Area }
export type Size = { width: number; height: number }
export type Finding = {
  faces: number
  numbers: number
  covers: Area[]
  /** Where an ID or bank card seems to be, when the photo looks like one. */
  card: Area | null
}

/** Letters that text recognition often puts where a digit is. */
const lookalikes: Record<string, string> = {
  O: "0", o: "0", Q: "0", D: "0", I: "1", l: "1", "|": "1", Z: "2", S: "5", B: "8",
}
/** Corrects the lookalikes in words that are mostly digits, so "0771Z34S67" is a number again. */
const readable = (text: string) =>
  text.normalize("NFKC").replace(/\S{4,}/gu, (word) =>
    (word.match(/\d/g)?.length ?? 0) * 2 >= word.length && !word.includes("@")
      ? word.replace(/[OoQDIl|ZSB]/g, (letter) => lookalikes[letter])
      : word
  )

const LABEL = "(?:student|staff|employee|registration|reg|index|enrol(?:l)?ment|nic|passport|licen[cs]e)"
// These start from the patterns in lib/matching/text.ts. That file also removes every long
// number, which here would cover serial numbers and barcodes that say nothing about a person.
const patterns = {
  /** Old Sri Lankan identity numbers: nine digits and V or X. */
  nic: /(?<![\dA-Z])\d{9}\s?[VX](?![A-Z0-9])/iu,
  phone:
    // An ISBN also has such a part after 978.
    /(?<![\p{L}\p{N}]|97[89][ -])(?:\(?(?:\+94|0094|94|0)\)?[ .-]*(?:\(?0\)?[ .-]*)?(?:\(?\d{2}\)?[ .-]*)\d(?:[ .-]*\d){6}|\+\d(?:[ .()\-]*\d){7,14}|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4})(?!\d)/u,
  student: new RegExp(
    String.raw`(?<!\w)${LABEL}\s*(?:id|no\.?|number|code|#|:)?\s*[:#.-]?\s*(?=[a-z0-9/_-]*\d{3})[a-z0-9]+(?:[-_/][a-z0-9]+)*|\b(?:cohnd|hnd|nibm)[-_/]?(?=[a-z0-9/_-]*\d)[a-z0-9]+(?:[-_/][a-z0-9]+)*`,
    "iu"
  ),
  email: /[\p{L}\p{N}._%+-]+\s?[@©]\s?[\p{L}\p{N}-]+(?:\s?\.\s?[\p{L}\p{N}-]+)+/u,
  /** Four groups of four digits, or 4-6-5 on some cards. */
  bankCard: /(?<!\d)(?:\d{4}(?:[ -]?\d{4}){3}|3[47]\d{2}[ -]?\d{6}[ -]?\d{5})(?!\d)/u,
}
export type NumberKind = keyof typeof patterns

/** New identity numbers: year of birth, day of the year (plus 500 for women) and five digits. */
function isNewNic(text: string) {
  return [...text.matchAll(/(?<!\d)(?:19|20)(?:\s?\d){10}(?!\s?\d)/gu)].some(([found]) => {
    const day = Number(found.replace(/\s/g, "").slice(4, 7)) % 500
    return day >= 1 && day <= 366
  })
}

/** What sort of personal number a line of text holds. These are rules, not AI. */
export function personalNumber(text: string): NumberKind | null {
  const line = readable(text)
  if (patterns.bankCard.test(line)) return "bankCard"
  if (isNewNic(line)) return "nic"
  return (
    (Object.keys(patterns) as NumberKind[]).find((kind) => patterns[kind].test(line)) ?? null
  )
}

const right = (area: Area) => area.x + area.w
const bottom = (area: Area) => area.y + area.h

export function around(areas: Area[]): Area {
  const x = Math.min(...areas.map((area) => area.x))
  const y = Math.min(...areas.map((area) => area.y))
  return {
    x,
    y,
    w: Math.max(...areas.map(right)) - x,
    h: Math.max(...areas.map(bottom)) - y,
  }
}

/** Grows an area on all sides and keeps it inside the photo, at least as large as a cover. */
export function grow(area: Area, dx: number, dy = dx): Area {
  const side = (start: number, size: number, by: number) => {
    const extra = Math.max(by, (MIN_COVER - size) / 2)
    const from = Math.max(0, start - extra)
    return [from, Math.min(1, start + size + extra) - from]
  }
  const [x, w] = side(area.x, area.w, dx)
  const [y, h] = side(area.y, area.h, dy)
  return { x, y, w, h }
}

/** How much of the smaller area lies inside the other one. */
export function overlap(a: Area, b: Area) {
  const w = Math.min(right(a), right(b)) - Math.max(a.x, b.x)
  const h = Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0
}

/** Puts pieces that stand beside each other in one line, like the four groups on a bank card. */
export function joinLines(pieces: ReadText[]): ReadText[] {
  const lines: ReadText[] = []
  for (const piece of [...pieces].sort((a, b) => a.area.x - b.area.x)) {
    const { area } = piece
    const line = lines.find(({ area: before }) => {
      const height = Math.min(before.h, area.h)
      const shared = Math.min(bottom(before), bottom(area)) - Math.max(before.y, area.y)
      return shared > height * 0.6 && area.x - right(before) < Math.max(before.h, area.h) * 3
    })
    if (line) {
      line.text += " " + piece.text
      line.area = around([line.area, area])
    } else lines.push({ ...piece })
  }
  return lines
}

/** The canvas that holds a photo of this size after it was turned by `angle` degrees. */
export function turnedSize({ width, height }: Size, angle: number): Size {
  const [cos, sin] = [Math.cos, Math.sin].map((of) => Math.abs(of((angle * Math.PI) / 180)))
  return {
    width: Math.round(width * cos + height * sin),
    height: Math.round(width * sin + height * cos),
  }
}

/** Works in a page and in a worker. */
export function turnPhoto(photo: HTMLCanvasElement | ImageBitmap, angle: number) {
  const { width, height } = turnedSize(photo, angle)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext("2d")!
  context.translate(width / 2, height / 2)
  context.rotate((angle * Math.PI) / 180)
  context.drawImage(photo, -photo.width / 2, -photo.height / 2)
  return canvas
}

/** Finds the place in the photo of an area, in pixels, that was read from the turned photo. */
export function turnBack({ x, y, w, h }: Area, photo: Size, angle: number): Area {
  const turned = turnedSize(photo, angle)
  const [cos, sin] = [Math.cos, Math.sin].map((of) => of((angle * Math.PI) / 180))
  const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([left, top]) => {
    const [dx, dy] = [left - turned.width / 2, top - turned.height / 2]
    return {
      x: (dx * cos + dy * sin) / photo.width + 0.5,
      y: (dy * cos - dx * sin) / photo.height + 0.5,
      w: 0,
      h: 0,
    }
  })
  return around(corners)
}

/** A canvas stays empty, without an error, when the photo is too large for the browser. */
export const isEmpty = (pixels: Uint8ClampedArray) =>
  !pixels.some((value, index) => index % 4 === 3 && value > 0)

/**
 * How far the things in a photo are tilted, in degrees from -45 to 45, the clearest first. Cards
 * and lines of text have long straight edges, so most edges of a card share one direction.
 */
export function tiltsOf(pixels: Uint8ClampedArray, { width, height }: Size, count = 2) {
  const grey = (at: number) => pixels[at * 4] + pixels[at * 4 + 1] * 2 + pixels[at * 4 + 2]
  const strength = new Float64Array(90)
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const [above, here, below] = [-1, 0, 1].map((row) =>
        [-1, 0, 1].map((column) => grey((y + row) * width + x + column))
      )
      const dx = above[2] + 2 * here[2] + below[2] - above[0] - 2 * here[0] - below[0]
      const dy = below[0] + 2 * below[1] + below[2] - above[0] - 2 * above[1] - above[2]
      // An edge and the one at a right angle to it count as the same tilt.
      const degrees = Math.round((Math.atan2(dy, dx) * 180) / Math.PI)
      strength[(degrees + 360) % 90] += dx * dx + dy * dy
    }
  const smooth = strength.map((_, degree) =>
    [-2, -1, 0, 1, 2].reduce((sum, by) => sum + strength[(degree + by + 90) % 90], 0)
  )
  const tilts: number[] = []
  const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 90 - Math.abs(a - b))
  for (const degree of [...smooth.keys()].sort((a, b) => smooth[b] - smooth[a])) {
    if (tilts.length === count || !smooth[degree]) break
    if (tilts.every((other) => apart(other, degree) > 6)) tilts.push(degree)
  }
  return tilts.map((degree) => (degree > 45 ? degree - 90 : degree))
}

/** Says whether a line holds nothing private besides the number that was read from another one. */
function addsNothing(line: string, known: string) {
  const letters = known.match(/[\p{L}\p{N}]/gu) ?? []
  const rest = line.replace(new RegExp(letters.join("[^\\p{L}\\p{N}]*"), "u"), " ")
  return rest !== line && !personalNumber(rest) && (rest.match(/\d/g)?.length ?? 0) < 4
}

/** Makes one cover of two that lie mostly on each other. */
function joinCovers(a: ReadText, b: ReadText): ReadText {
  const [small, large] = [a, b].sort((one, other) => one.area.w * one.area.h - other.area.w * other.area.h)
  // The same number, read again at a worse angle, has a cover that is much too large.
  if (overlap(small.area, large.area) > 0.95 && addsNothing(large.text, small.text)) return small
  // Two lines of a tilted card share much of their upright covers. Neither may be left out.
  return { text: a.text + " " + b.text, area: around([a.area, b.area]) }
}

/** Turns what was seen in the photo into covers. */
export function planCovers(faces: Area[], lines: ReadText[]): Finding {
  const kinds = new Set<NumberKind>()
  const numbers: ReadText[] = []
  for (const { text, area } of lines) {
    const kind = personalNumber(text)
    if (!kind) continue
    kinds.add(kind)
    const number = { text, area: grow(area, 0) }
    const near = numbers.findIndex((other) => overlap(other.area, number.area) > 0.5)
    if (near < 0) numbers.push(number)
    else numbers[near] = joinCovers(numbers[near], number)
  }
  const isCard = kinds.has("bankCard") || kinds.has("nic") || (faces.length > 0 && kinds.has("student"))
  return {
    faces: faces.length,
    numbers: numbers.length,
    covers: [
      // The detector marks eyes to mouth, so add the forehead, the chin and the ears.
      ...faces.map((face) => grow(face, face.w * 0.2, face.h * 0.3)),
      ...numbers.map(({ area }) => area),
    ],
    card: isCard
      ? grow(around([...faces, ...lines.filter(isText).map(({ area }) => area)]), 0.04)
      : null,
  }
}

/** Wood and cloth are often read as a few odd letters. Those must not make a card larger. */
const isText = ({ text }: ReadText) => /[\p{L}\p{N}]{4}/u.test(text)

export type CoverStatus = "automatic" | "own" | "uncovered" | "clear" | "unchecked"

/** What the app can truthfully say about a photo with these covers. */
export function coverStatus(check: (Finding & { complete: boolean }) | null, boxes: Area[]): CoverStatus {
  const found = check?.covers ?? []
  if (boxes.length)
    return found.some((cover) => boxes.some((box) => overlap(box, cover) > 0.5)) ? "automatic" : "own"
  if (found.length) return "uncovered"
  return check?.complete ? "clear" : "unchecked"
}
