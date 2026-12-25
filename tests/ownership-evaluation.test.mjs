import assert from "node:assert/strict"
import test from "node:test"

import { scoreCsv, simulate } from "../evaluation/ownership-impostor.mjs"

test("the impostor simulation is reproducible and only the photo separates the two flows", () => {
  const rows = simulate({ people: 150, seed: 7 })
  assert.deepEqual(simulate({ people: 150, seed: 7 }), rows)
  assert.notDeepEqual(simulate({ people: 150, seed: 8 }), rows)
  const share = (who, flow) => {
    const { strong, mixed, weak, none, instant } = rows.find((row) => row.who === who && row.flow === flow)
    assert.ok(Math.abs(strong + mixed + weak + none - 1) < 1e-9)
    assert.ok(instant <= strong, "the rule is stricter than the band: " + who)
    return strong
  }
  assert.ok(share("matched photo viewer", "old") > 0.2)
  assert.ok(share("matched photo viewer", "new") < 0.05)
  assert.equal(share("matched photo viewer", "new"), share("listing reader", "new"))
  assert.equal(share("list writer", "new"), 0)
  assert.equal(share("tuned sentence writer", "new"), 0)
  assert.ok(share("best prepared answers", "new") < share("brief insider", "new"), "knowing beats preparing")
  // What the change cannot fix must stay visible in the report.
  assert.equal(share("brief insider", "old"), share("brief insider", "new"))
  assert.ok(share("owner, typical memory", "new") > 0.7)
  assert.ok(share("owner, forgetful", "new") < share("owner, typical memory", "new"))
})

test("answers collected from people are scored from a CSV", () => {
  const csv = [
    "item,person,group,kind,question,expected,options,answer,listing,prior",
    'W1,A,owner,color,What colour is the lining?,red|maroon,,"Red, I think",Black wallet|Canteen,',
    "W1,A,owner,number,How many coins are inside?,3,,three,Black wallet|Canteen,",
    "W1,B,impostor,color,What colour is the lining?,red|maroon,,black,Black wallet|Canteen,",
    "W1,B,impostor,number,How many coins are inside?,3,,,Black wallet|Canteen,",
    "",
  ].join("\r\n")
  assert.deepEqual(scoreCsv(csv), [
    { group: "owner", people: 1, strong: 1, mixed: 0, weak: 0, none: 0 },
    { group: "impostor", people: 1, strong: 0, mixed: 0, weak: 0, none: 1 },
  ])
  assert.throws(() => scoreCsv("item,person,group\nW1,A,"), /item, person and group/)
  assert.throws(() => scoreCsv("item,person,group,kind,question,expected\nW1,A,owner,size,Q,x"), /Check kind/)
})
