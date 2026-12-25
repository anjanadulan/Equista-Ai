import assert from "node:assert/strict"
import test from "node:test"

import {
  applySuggestion,
  errorsOn,
  isBlankItem,
  openStep,
  readKind,
  stepHref,
  stepWithError,
  timePicks,
  withdrawSuggestion,
} from "../components/workspace/report-form-model.ts"
import { parseReportInput } from "../lib/reports/validation.ts"

const empty = { title: "", categoryId: "", zoneId: "", eventAt: "2026-12-25T18:04", summary: "", details: "" }

test("the kind in the address is read in any case, and anything else asks", () => {
  assert.equal(readKind("Lost"), "Lost")
  assert.equal(readKind("found"), "Found")
  for (const value of [null, undefined, "", "Other"]) assert.equal(readKind(value), null)
  assert.equal(stepHref("Lost", 0), "/workspace/reports/new?kind=Lost")
  assert.equal(stepHref("Found", 1), "/workspace/reports/new?kind=Found&step=2")
})

test("a step in the address opens only when the steps before it are filled in", () => {
  assert.equal(openStep("Lost", "3", empty, false), 0)
  const item = { ...empty, title: "Bottle", categoryId: "a" }
  assert.equal(openStep("Lost", "3", item, false), 1)
  assert.equal(openStep("Lost", "3", { ...item, zoneId: "z" }, false), 2)
  assert.equal(openStep("Lost", "1", { ...item, zoneId: "z" }, false), 0)
  assert.equal(openStep("Found", "2", empty, false), 0)
  assert.equal(openStep("Found", "2", empty, true), 1)
  for (const step of [null, "0", "-4", "99", "x"])
    assert.ok([0, 1].includes(openStep("Found", step, empty, true)))
})

test("a server error opens the step that can fix it", () => {
  assert.equal(stepWithError("Lost", { zoneId: "Choose" }), 1)
  assert.equal(stepWithError("Lost", { photo: "Bad", title: "Bad" }), 0)
  assert.equal(stepWithError("Found", { photo: "Bad" }), 0)
  assert.equal(stepWithError("Found", { summary: "Bad" }), 1)
  assert.equal(stepWithError("Lost", { title: undefined, id: "Reload" }), -1)
  assert.deepEqual(errorsOn("item", { title: "a", zoneId: "b", categoryId: undefined }), { title: "a" })
})

test("a name needs at least two characters, which a short Tamil word has", () => {
  const nameError = (title) => {
    const data = new FormData()
    data.set("title", title)
    return parseReportInput(data).error.fields.title
  }
  for (const title of ["", " ", "x", "අ"]) assert.match(nameError(title), /^Write the name/, title)
  for (const title of ["ID", "பை"]) assert.equal(nameError(title), undefined, title)
  assert.match(nameError("a".repeat(91)), /90/)
})

test("time shortcuts are campus times in the past that the server accepts", () => {
  const evening = timePicks("2026-03-01T18:04")
  assert.deepEqual(evening, [
    { id: "now", value: "2026-03-01T18:04" },
    { id: "morning", value: "2026-03-01T09:00" },
    { id: "yesterday", value: "2026-02-28T12:00" },
    { id: "twoDays", value: "2026-02-27T12:00" },
  ])
  // Before nine, "this morning" would be in the future.
  assert.deepEqual(timePicks("2027-01-01T08:15").map(({ id, value }) => [id, value]), [
    ["now", "2027-01-01T08:15"],
    ["yesterday", "2026-12-31T12:00"],
    ["twoDays", "2026-12-30T12:00"],
  ])
  const now = new Date("2026-03-01T12:34:30Z")
  for (const { value } of evening) {
    const data = new FormData()
    data.set("eventAt", value)
    assert.equal(parseReportInput(data, now).error.fields.eventAt, undefined, value)
  }
})

test("suggestions never replace typed values, and unchanged ones can be taken back", () => {
  const typed = { ...empty, title: "My own words" }
  const first = applySuggestion(typed, { title: "Blue bottle", categoryId: "bottles" })
  assert.equal(first.fields.title, "My own words")
  assert.deepEqual(first.suggested, { categoryId: "bottles" })
  assert.deepEqual(withdrawSuggestion(first.fields, first.suggested), typed)

  const second = applySuggestion(empty, { title: "Blue bottle", categoryId: null })
  const edited = { ...second.fields, title: "Blue bottle with a dent" }
  assert.equal(withdrawSuggestion(edited, second.suggested).title, "Blue bottle with a dent")
})

test("the photo alone is enough only while nothing about the item is filled in", () => {
  assert.equal(isBlankItem(empty), true)
  assert.equal(isBlankItem({ ...empty, title: "  " }), true)
  for (const field of ["title", "categoryId", "zoneId", "summary"])
    assert.equal(isBlankItem({ ...empty, [field]: "x" }), false, field)
})
