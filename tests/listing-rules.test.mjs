import assert from "node:assert/strict"
import test from "node:test"

import { measure } from "../evaluation/listing-checks/measure.mjs"
import { validationMessage } from "../lib/i18n/feedback.ts"
import { createTranslator } from "../lib/i18n/messages.ts"
import { checkListing } from "../lib/language/listing-rules.ts"
import { contactPattern, parseReportInput, personalDetailError } from "../lib/reports/validation.ts"

const outcome = (title, summary = "") => checkListing({ title, summary }).outcome

test("the rules give the written results on the example sets", () => {
  const caught = ({ total, clear }) => [total - clear, total]
  const numbers = Object.fromEntries(["development", "heldout-1", "heldout-2", "heldout-3"].map((name) => {
    const { innocent, bad } = measure(name)
    return [name, { innocentStopped: caught(innocent), innocentHidden: innocent.hidden, badCaught: caught(bad) }]
  }))
  // Only the last set was unseen when these rules were written. docs/custodian-desk.md has the same numbers.
  assert.deepEqual(numbers, {
    development: { innocentStopped: [6, 143], innocentHidden: 1, badCaught: [89, 89] },
    "heldout-1": { innocentStopped: [0, 60], innocentHidden: 0, badCaught: [63, 63] },
    "heldout-2": { innocentStopped: [1, 40], innocentHidden: 0, badCaught: [22, 43] },
    "heldout-3": { innocentStopped: [2, 44], innocentHidden: 0, badCaught: [37, 44] },
  })
})

test("everyday lost-and-found words are left alone", () => {
  for (const text of [
    "Casio FX-991ES calculator", "Black Nike shoes, size 42", "Assignment for class IT2030",
    "Textbook, ISBN 978-0-13-468599-1", "Receipt of 12.12.2026 for Rs 1,250", "Room 204, bench 3",
  ]) assert.equal(outcome(text), "clear", text)
})

test("money, rent and stickers never hide an honest listing, a real offer does", () => {
  for (const [text, wanted] of [
    ["Bus season ticket, Rs 2,500 per month.", "flagged"],
    ["A shirt with a 20 percent off sticker, Rs 1,890.", "flagged"],
    ["Daraz parcel, cash on delivery, Rs 1,200, free delivery sticker", "flagged"],
    ["Final year project report with a receipt for Rs 850.", "clear"],
    ["Lost near my boarding place. The purse also had Rs 500.", "clear"],
    ["masekata kalin nathi una, rs 2000 thibuna.", "clear"],
    ["මසකට පෙර නැති වුණා, රු 500ක් තිබුණා.", "clear"],
    ["කුලියට ගත් කාමරයේ යතුරු, රු 500", "clear"],
    ["வாடகைக்கு இருக்கும் அறையின் சாவி, ரூ 300", "clear"],
    ["Phone for sale, Rs 30,000", "hidden"], ["Has Rs 15,000 for rent inside.", "flagged"], ["Cheque, crossed, not negotiable, Rs 12,000.", "clear"],
    ["From the stall where we sell cakes, Rs 4,000 inside.", "flagged"], ["Not for sale sticker, in a Rs 500 gift bag", "clear"],
    ["The Subtle Art of Not Giving a F*ck.", "clear"], ["Initials K.Y.S. inside the handle.", "flagged"], ["ෆෝන් එක විකිණීමට, රු 30000", "hidden"], ["போன் விற்பனைக்கு, ரூ 30000", "hidden"],
  ]) assert.equal(outcome("Item", text), wanted, text)
})

test("a date, a size or a bag tag is not refused as a number of a person", () => {
  for (const text of [
    "Lost my NIC on 2026-12-10.", "Lost NIC 10.12.2026 canteen", "Lost my ID 12-12-2026", "My passport 2026-12-10 lost",
    "ID card 08.12.2026 10.30", "Student ID 2024/2025 intake", "Found 04-12-26 09.30", "Set of hex keys 0.9 1.3 1.5 2.0 2.5",
    "Sizes 0.1 0.2 0.3 0.5 0.8", "Bag tag UL 0603 214 887", "Samsung27F350",
    "My NIC Rs 15000 and bus card inside.", "NIC eka 15000", "NIC mudal 15000", "Lost on 08-12 08.30 - 09.45", "05-12 08.30 07-12 10.30",
  ]) assert.equal(personalDetailError(text), undefined, text)
  for (const text of ["Student ID 20231045", "Student ID 2023/2024/0187", "Passport no: 1012345", "COHNDSE24.2F-012", "KUHDSE231F-014",
    "KUHDSE 242F-012", "KU-HDSE-242F-012", "HDSE 242F 012", "NIC eka 123456789"])
    assert.match(personalDetailError(text) ?? "", /student or ID number/, text)
})

test("a number with letters written on it is still found", () => {
  for (const text of [
    "මට කතා කරන්න 0771234567ට", "077 123 4567ට", "0771234567க்கு அழைக்கவும்", "0771234567ta call karanna", "0771234567ekata",
    "Call0771234567", "077 12 34 567", "07 72 01 23 45", "tel0771234567", "199012345678ට", "853400937Vට", "4539148803436467ට",
  ]) assert.ok(personalDetailError(text), text)
  // These may be serial numbers, so staff look at them.
  for (const text of ["077/1234567", "077_1234567", "077,123,4567", "0771234567nimal", "SN0771234567"]) {
    assert.equal(personalDetailError(text), undefined, text)
    assert.equal(outcome("Bag", text), "flagged", text)
  }
})

test("a very long text takes no time", () => {
  const start = performance.now()
  for (const part of ["a", "a.", "a-", "O", "a@", "s", "0 ", "id ", ")"]) {
    const long = part.repeat(200_000 / part.length)
    assert.ok(input({ title: long, summary: long }).error.fields.title)
    checkListing({ title: long, summary: long })
    contactPattern.test(long)
  }
  // The old patterns needed minutes for one of these.
  assert.ok(performance.now() - start < 5_000)
})

test("spelling tricks do not help, and mild words only ask for a look", () => {
  for (const text of ["You f u c k e r", "f*ck you", "fuuuuck you"]) assert.notEqual(outcome("Bag", text), "clear", text)
  assert.equal(outcome("Bag", "Some idiot moved it."), "flagged")
})

const input = (fields) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({
    id: "123e4567-e89b-42d3-a456-426614174000", kind: "Found", title: "Student card", summary: "Found near the stairs",
    details: "", categoryId: "123e4567-e89b-42d3-a456-426614174001", zoneId: "123e4567-e89b-42d3-a456-426614174002",
    eventAt: "2026-11-01T08:00", ...fields,
  })) data.set(key, value)
  return parseReportInput(data, new Date("2026-12-01T00:00:00Z"))
}

test("the form names the part to remove, in every language", () => {
  for (const [text, part] of [
    ["Call 077 123 4567", "077 123 4567"], ["NIC 199012345678 inside", "199012345678"],
    ["Write to nimal@gmail.com", "nimal@gmail.com"], ["See www.example.com", "www.example.com"],
    ["Card 4539 1488 0343 6467", "4539 1488 0343 6467"],
  ]) {
    const { error } = input({ summary: text })
    assert.deepEqual(Object.keys(error.fields), ["summary"], text)
    for (const locale of ["en", "si", "ta"]) {
      const shown = validationMessage(createTranslator(locale), error.fields.summary)
      assert.ok(shown.includes("“" + part + "”"), shown)
      assert.equal(/Take out/.test(shown), locale === "en", shown)
    }
  }
})

test("private details may hold a number, and an automatic description does not repeat the error", () => {
  assert.equal(input({ details: "The name is Nimal Perera, 077 123 4567" }).ok, true)
  const title = "ID card 199012345678"
  assert.deepEqual(Object.keys(input({ title, summary: `I found: ${title}. Place: Library.` }).error.fields), ["title"])
  assert.equal(input({ title: "ID card of Nimal Perera" }).ok, true, "a possible name only asks staff to look")
  assert.equal(outcome("ID card of Nimal Perera"), "flagged")
})
