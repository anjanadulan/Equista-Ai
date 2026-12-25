import assert from "node:assert/strict"
import { test } from "node:test"

import { itemPicture, itemPictures } from "../components/workspace/item-picture.ts"
import { ITEMS } from "../lib/language/vocabulary.ts"

const same = (title, term, category = "Electronics") =>
  assert.equal(itemPicture(title, category), itemPictures[term], title)

test("the picture follows the item, not the category", () => {
  same("Black laptop charger", "charger")
  same("Black scientific calculator", "calculator")
  same("White wireless earbuds", "earphones")
  same("Sony headphones", "headphones")
  same("Black laptop backpack", "backpack", "Bags")
})

test("what the item is with or on does not decide", () => {
  same("Black backpack with laptop sleeve", "backpack")
  same("Two keys on an orange lanyard", "key")
  same("Red umbrella with brown handle", "umbrella")
})

test("titles in other languages", () => {
  same("kalu kudayak", "umbrella")
  same("නිල් වතුර බෝතලය", "bottle")
  same("கருப்பு குடை", "umbrella")
})

test("without a known item the category decides, and otherwise the picture is neutral", () => {
  same("Something blue", "umbrella", "Umbrellas")
  const neutral = itemPicture("Something blue", "Other")
  assert.equal(itemPicture("", ""), neutral)
  assert.ok(!Object.values(itemPictures).includes(neutral))
  assert.notEqual(itemPicture("Something blue", "Electronics"), neutral)
})

test("every pictured term exists in the vocabulary", () => {
  const terms = new Set(ITEMS.trim().split("\n").map((line) => line.split(":")[0].trim()))
  assert.deepEqual(Object.keys(itemPictures).filter((term) => !terms.has(term)), [])
})
