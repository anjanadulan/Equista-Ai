import assert from "node:assert/strict"
import test from "node:test"

import {
  campusMapHeight,
  campusMapShapes,
  campusMapWidth,
} from "../components/workspace/campus-map-shapes.ts"

test("places stay inside the map, do not overlap and can be tapped on a phone", () => {
  const scaleAtPhoneWidth = 260 / campusMapWidth
  for (const [index, shape] of campusMapShapes.entries()) {
    const { id, x, y, width, height } = shape
    assert.ok(x >= 0 && y >= 0 && x + width <= campusMapWidth && y + height <= campusMapHeight, id)
    assert.ok(width * scaleAtPhoneWidth >= 24 && height * scaleAtPhoneWidth >= 24, id)
    for (const other of campusMapShapes.slice(index + 1))
      assert.ok(
        x + width <= other.x || other.x + other.width <= x ||
          y + height <= other.y || other.y + other.height <= y,
        `${id} overlaps ${other.id}`
      )
  }
})
