import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import {
  campusMapHeight,
  campusMapShapes,
  campusMapWidth,
} from "../components/workspace/campus-map-shapes.ts"

test("map button bounds match the schematic SVG and stay usable at phone width", async () => {
  const svg = await readFile(
    new URL("../public/campus-map.svg", import.meta.url),
    "utf8"
  )
  assert.ok(svg.includes(`viewBox="0 0 ${campusMapWidth} ${campusMapHeight}"`))
  const shapes = [
    ...svg.matchAll(
      /<rect id="([^"]+)" x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/g
    ),
  ]
  assert.equal(shapes.length, campusMapShapes.length)
  for (const { id, x, y, width, height } of campusMapShapes) {
    assert.deepEqual(
      shapes
        .find((match) => match[1] === id)
        ?.slice(2)
        .map(Number),
      [x, y, width, height]
    )
    const scaleAtPhoneWidth = 260 / campusMapWidth
    assert.ok(
      width * scaleAtPhoneWidth >= 24 && height * scaleAtPhoneWidth >= 24
    )
  }
})
