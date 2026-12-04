// All inputs are original synthetic, in-memory fixtures. No keys or network I/O.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import sharp from "sharp"
import { approveTerms } from "../workers/matching/providers.ts"
import { matchingEmbeddingInput } from "../lib/matching/text.ts"

export const sha256 = (data) => createHash("sha256").update(data).digest("hex")
const width = 80
// Shape, color and silhouette dimensions are fixture data, never encoder inputs.
// Multiple objects share each shape/color family. Lost/found use different views.
const appearances = {
  bt04: ["bottle", "#547559", 15, 25, 7],
  bt05: ["bottle", "#76a68a", 20, 22, 15],
  bt06: ["bottle", "#486358", 14, 24, 9],
  bt07: ["bottle", "#42464b", 15, 25, 7],
  bt08: ["bottle", "#4b5051", 21, 21, 15],
  bt09: ["bottle", "#393b3b", 16, 23, 8],
  bg04: ["bag", "#bba88d", 22, 17, 12],
  bg05: ["bag", "#947755", 18, 19, 5],
  bg06: ["bag", "#c7b69b", 20, 16, 13],
  bg07: ["bag", "#384f77", 19, 22, 5],
  bg08: ["bag", "#374866", 18, 20, 8],
  bg09: ["bag", "#374f61", 24, 15, 16],
  um04: ["umbrella", "#8e3346", 22, 14, 16],
  um05: ["umbrella", "#a92c35", 28, 12, 24],
  um06: ["umbrella", "#9f4350", 25, 14, 21],
  um07: ["umbrella", "#aabfcc", 23, 23, 18],
  um08: ["umbrella", "#abc3ca", 21, 14, 17],
  um09: ["umbrella", "#b5c6c8", 25, 16, 23],
}

export function assertItemSplits(items) {
  assert.equal(
    new Set(items.map((it) => it.id)).size,
    items.length,
    "Repeated physical item across inputs"
  )
  for (const split of ["validation", "test"]) {
    const subset = items.filter((it) => it.split === split)
    assert.ok(
      subset.some((it) => it.found) && subset.some((it) => !it.found),
      "Each split needs paired and no-match queries"
    )
    assert.ok(
      subset.every((it) => appearances[it.id] && it.lost?.keywords),
      "Missing physical fixture"
    )
  }
}

export async function renderView(appearance, side) {
  const [type, color, w, h, a] = appearance
  const body =
    type === "bottle"
      ? `<rect x="${-w}" y="${-h + 6}" width="${2 * w}" height="${2 * h - 6}" rx="6"/><rect x="${-a}" y="${-h - 2}" width="${a * 2}" height="10" rx="2" fill="#383b41"/>`
      : type === "bag"
        ? `<path d="M ${-a} ${-h + 2} Q 0 ${-h - 20} ${a} ${-h + 2}" fill="none" stroke="${color}" stroke-width="3"/><rect x="${-w}" y="${-h + 3}" width="${2 * w}" height="${2 * h}" rx="6"/><path d="M ${-w + 4} 4 h ${2 * w - 8}" stroke="#626570" stroke-width="2"/>`
        : `<path d="M 0 -2 V ${a} q 0 6 5 3" fill="none" stroke="#484b50" stroke-width="2"/><path d="M ${-w} 0 Q 0 ${-2 * h} ${w} 0 Q ${w / 2} -6 0 0 Q ${-w / 2} -6 ${-w} 0Z"/>`
  const view =
    side === "lost"
      ? "translate(40 40) rotate(-8) scale(.97 1)"
      : "translate(41 38) rotate(9) scale(.89 1.02)"
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${side === "lost" ? "#f3f0eb" : "#edf2f2"}"/><g transform="${view}" fill="${color}">${body}</g></svg>`
    )
  )
    .webp({ lossless: true })
    .toBuffer()
}

// Bag-of-public-words and coarse foreground RGB/occupancy on an 8x8 grid.
// Neither encoder receives an ID, split, ground truth, path, or paired input.
export function textControl(text) {
  const v = Array(512).fill(0)
  for (const token of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    v[Number.parseInt(sha256(token).slice(0, 8), 16) % v.length]++
  }
  return v
}
export async function imageControl(bytes) {
  const rgb = await sharp(bytes)
    .resize(width, width)
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer()
  const out = Array(512).fill(0)
  for (let y = 0; y < width; ++y)
    for (let x = 0; x < width; ++x) {
      const p = (y * width + x) * 3
      const offset = (Math.floor(y / 10) * 8 + Math.floor(x / 10)) * 4
      if (Math.min(rgb[p], rgb[p + 1], rgb[p + 2]) >= 222) continue
      out[offset]++
      for (let c = 0; c < 3; c++)
        out[offset + c + 1] += (255 - rgb[p + c]) / 255
    }
  return out
}

export async function reportsFor(items, split, encode, digest) {
  const reports = []
  for (const it of items.filter((row) => row.split === split))
    for (const side of ["lost", "found"]) {
      if (!it[side]) continue
      const token = sha256("equista-eval-v1:" + it.id + ":" + side)
      const id =
        token.substring(0, 8) +
        "-" +
        token.substring(8, 12) +
        "-4" +
        token.substring(13, 16) +
        "-8" +
        token.substring(17, 20) +
        "-" +
        token.substring(20, 32)
      const body = await renderView(appearances[it.id], side)
      const text = matchingEmbeddingInput(it[side].title, it[side].summary)
      const approved = approveTerms(
        it[side].title,
        it[side].summary,
        it.category
      )
      const attributes = {
        item: approved.items[0] ?? null,
        colors: approved.colors,
        materials: approved.materials,
        shape: approved.shapes[0] ?? null,
      }
      const textKey = "text:" + sha256(text),
        photoKey = "image:" + sha256(body)
      digest.update(
        it.id +
          ":" +
          side +
          ":" +
          textKey +
          ":" +
          photoKey +
          ":" +
          JSON.stringify(attributes) +
          "\n"
      )
      // Independent side-specific metadata; no matching answer is used to construct timestamps.
      const at = new Date(
        Date.UTC(2026, 10, 1, Number.parseInt(token.slice(32, 36), 16) % 96)
      ).toISOString()
      reports.push({
        ...it[side],
        id,
        itemId: it.id,
        paired: Boolean(it.found),
        side,
        category: it.category,
        zone: it.zone,
        at,
        bytes: body.length,
        attributes,
        text: await encode(textKey, text),
        image: await encode(photoKey, body),
      })
    }
  return reports
}
