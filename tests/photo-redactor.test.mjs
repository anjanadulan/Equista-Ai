import assert from "node:assert/strict"
import test from "node:test"
import sharp from "sharp"

import {
  boxAround,
  boxBetween,
  changeCovers,
  MIN_COVER,
  moveBox,
  paintPhoto,
  photoSize,
  resizeBox,
  startCovers,
} from "../components/ui/photo-redactor-model.ts"

const near = (actual, expected) =>
  Object.entries(expected).forEach(([key, value]) =>
    assert.ok(Math.abs(actual[key] - value) < 1e-9, `${key}: ${actual[key]} is not ${value}`))

test("a cover can be drawn in any direction and stays inside the photo", () => {
  near(boxBetween(1, { x: 0.8, y: 0.7 }, { x: 0.2, y: 0.1 }), { x: 0.2, y: 0.1, w: 0.6, h: 0.6 })
  near(boxBetween(1, { x: 0.5, y: 0.5 }, { x: 3, y: -2 }), { x: 0.5, y: 0, w: 0.5, h: 0.5 })
  near(boxAround(1, { x: 0, y: 1 }, 0.2), { x: 0, y: 0.8, w: 0.2, h: 0.2 })
  const tiny = boxBetween(1, { x: 1, y: 1 }, { x: 1, y: 1 })
  near(tiny, { x: 1 - MIN_COVER, y: 1 - MIN_COVER, w: MIN_COVER, h: MIN_COVER })
})

test("moving keeps the size, and resizing keeps the opposite corner", () => {
  const box = { id: 1, x: 0.4, y: 0.4, w: 0.2, h: 0.2 }
  near(moveBox(box, 5, -5), { x: 0.8, y: 0, w: 0.2, h: 0.2 })
  near(resizeBox(box, "se", 0.1, 0.2), { x: 0.4, y: 0.4, w: 0.3, h: 0.4 })
  near(resizeBox(box, "nw", -0.1, 0.1), { x: 0.3, y: 0.5, w: 0.3, h: 0.1 })
  near(resizeBox(box, "nw", 9, 9), { x: 0.6 - MIN_COVER, y: 0.6 - MIN_COVER, w: MIN_COVER, h: MIN_COVER })
  near(resizeBox(box, "ne", 9, -9), { x: 0.4, y: 0, w: 0.6, h: 0.6 })
})

test("every change can be undone, one at a time", () => {
  const first = boxAround(1, { x: 0.3, y: 0.3 })
  const second = boxAround(2, { x: 0.7, y: 0.7 })
  const moved = moveBox(first, 0.1, 0)
  const steps = [
    { type: "put", box: first },
    { type: "put", box: second },
    { type: "put", box: moved },
    { type: "remove", id: 2 },
    { type: "clear" },
  ]
  let state = steps.reduce(changeCovers, startCovers([]))
  assert.deepEqual(state.boxes, [])
  const undone = []
  while (state.past.length) {
    state = changeCovers(state, { type: "undo" })
    undone.push(state.boxes)
  }
  assert.deepEqual(undone, [[moved], [moved, second], [first, second], [first], []])
  assert.equal(changeCovers(state, { type: "undo" }), state)
  assert.equal(changeCovers(state, { type: "clear" }), state)
})

test("large photos are made smaller and small ones are left alone", () => {
  assert.deepEqual(photoSize(4000, 3000), { width: 2048, height: 1536 })
  assert.deepEqual(photoSize(1000, 5000), { width: 410, height: 2048 })
  assert.deepEqual(photoSize(640, 480), { width: 640, height: 480 })
})

/** A canvas context made of raw pixels, with one call for each thing the painter does. */
function canvas(width, height) {
  const pixels = Buffer.alloc(width * height * 3)
  const calls = []
  return {
    pixels,
    calls,
    context: {
      globalAlpha: 0.2,
      fillStyle: "",
      drawImage(photo) {
        calls.push("photo")
        photo.copy(pixels)
      },
      fillRect(x, y, w, h) {
        calls.push(this.fillStyle)
        assert.equal(this.globalAlpha, 1)
        const value = parseInt(this.fillStyle.slice(1, 3), 16)
        for (let row = y; row < y + h; row++)
          pixels.fill(value, (row * width + x) * 3, (row * width + x + w) * 3)
      },
    },
  }
}

test("covered pixels are one solid colour before the photo is encoded", async () => {
  const [width, height] = [101, 67]
  const noise = Buffer.from(Array.from({ length: width * height * 3 }, (_, i) => 60 + ((i * 7919) % 180)))
  const { pixels, context, calls } = canvas(width, height)
  const box = { id: 1, x: 0.213, y: 0.317, w: 0.401, h: 0.289 }
  paintPhoto(context, noise, [box], { width, height })
  assert.deepEqual(calls, ["#ffffff", "photo", "#000000"])

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3
      // A pixel that is even partly inside the cover has to be painted.
      const touched =
        x + 1 > box.x * width && x < (box.x + box.w) * width &&
        y + 1 > box.y * height && y < (box.y + box.h) * height
      assert.equal(pixels[at] === 0, touched, `${x},${y}`)
      if (!touched) assert.equal(pixels[at], noise[at])
    }

  // The encoded file has only black in the middle of the cover.
  const jpeg = await sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toBuffer()
  const inside = await sharp(jpeg).extract({ left: 28, top: 28, width: 24, height: 8 }).png().toBuffer()
  const { channels } = await sharp(inside).stats()
  for (const { max } of channels) assert.ok(max < 6, String(max))
})
