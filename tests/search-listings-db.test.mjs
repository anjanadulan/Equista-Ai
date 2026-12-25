import assert from "node:assert/strict"
import test from "node:test"
import { searchGroups } from "../lib/language/search.ts"
import { words } from "../lib/language/concepts.ts"
import { rankerFixture } from "./matching-v3-fixture.mjs"

async function searchFixture(t) {
  const fixture = await rankerFixture(t)
  const { query, add } = fixture
  const titles = new Map()
  const found = async (title, summary = "Handed in", options) => {
    const id = await add("Found", title, summary, { complete: false, ...options })
    titles.set(id, title)
    return id
  }
  const search = async (text, { kind = null, category = null, id = null, limit = 25, offset = 0 } = {}) =>
    (await query("SELECT * FROM equista.search_reports($1,$2,$3,NULL,$4,$5,$6)",
      [JSON.stringify(searchGroups(text)), kind, category, id, limit, offset]))
  const names = async (...args) => (await search(...args)).map(({ id }) => titles.get(id))
  return { ...fixture, found, search, names }
}

test("one search finds the item whatever language or spelling it uses", async (t) => {
  const { found, names } = await searchFixture(t)
  await found("Black backpack")
  await found("Blue umbrella")
  await found("සුදු කුඩයක්")
  await found("சிவப்பு தண்ணீர் போத்தல்")
  for (const text of ["black backpack", "kalu bag", "කළු බෑගය", "கருப்பு பை", "blak backpack", "blakc bakpack", "BLACK, bags!"])
    assert.equal((await names(text))[0], "Black backpack", text)
  for (const text of ["white umbrella", "sudu kude", "වෙනත් සුදු කුඩය"])
    assert.equal((await names(text))[0], "සුදු කුඩයක්", text)
  for (const text of ["red flask", "rathu bothalaya", "රතු බෝතලය"])
    assert.equal((await names(text))[0], "சிவப்பு தண்ணீர் போத்தல்", text)
})

test("listings with every word come first, a lone shared colour is not a result", async (t) => {
  const { found, names } = await searchFixture(t)
  await found("Bag")
  await found("Black umbrella")
  await found("Black Targus backpack")
  await found("Blue handbag", "Black strap")
  await found("Phone", "Samsung with a cracked screen")
  const bags = await names("black bag")
  assert.deepEqual(new Set(bags.slice(0, 2)), new Set(["Black Targus backpack", "Blue handbag"]))
  assert.deepEqual(bags.slice(2), ["Bag"])
  assert.equal((await names("black targus bag"))[0], "Black Targus backpack")
  assert.deepEqual(await names("targsu"), ["Black Targus backpack"], "a brand outside the word list, mistyped")
  assert.deepEqual(await names("samsun"), ["Phone"])
  assert.deepEqual(await names("calculator"), [])
  // Someone who typed "backpack" may be looking at a listing that only says "bag".
  assert.deepEqual((await names("backpack")).slice(0, 2), ["Black Targus backpack", "Bag"])
})

test("a known word does not find a different word that only starts like it", async (t) => {
  const { found, names } = await searchFixture(t)
  await found("Two keys on an orange lanyard", "Two keys on a short orange lanyard.")
  await found("Apple laptop")
  await found("Blue umbrela")
  assert.deepEqual(await names("shoes"), [])
  assert.deepEqual(await names("appel"), ["Apple laptop"])
  assert.deepEqual(await names("umbrella"), ["Blue umbrela"])
})

test("hidden and closed reports, filters and paging keep their rules", async (t) => {
  const { query, found, names, search, add, bags, bottles } = await searchFixture(t)
  const open = await found("Black bag", "Handed in", { category: bags })
  const hidden = await found("Black bag hidden")
  const closed = await found("Black bag closed")
  await add("Lost", "Black bag lost", "Mine", { complete: false })
  await query("UPDATE equista.reports SET hidden=true, moderation_reason='Test' WHERE id=$1", [hidden])
  await query("UPDATE equista.reports SET status='Closed' WHERE id=$1", [closed])
  for (const text of ["black bag", "කළු බෑගය", ""]) {
    const rows = await search(text)
    assert.ok(rows.every(({ id }) => id !== hidden && id !== closed))
    assert.equal(rows.length, 2)
  }
  assert.deepEqual(await search("black bag", { id: hidden }), [])
  assert.deepEqual(await names("black bag", { kind: "Found" }), ["Black bag"])
  assert.deepEqual(await search("bag", { category: bottles, kind: "Found" }), [])
  assert.equal((await search("bag", { limit: 1, offset: 1 })).length, 1)
  assert.deepEqual(Object.keys((await search("bag", { id: open }))[0]).sort(),
    ["category_id", "category_name", "event_date", "id", "kind", "safe_summary", "title", "zone_id", "zone_name"])
})

test("the stored search text splits words exactly like the TypeScript side", async (t) => {
  const { query } = await rankerFixture(t)
  for (const text of ["Black, back-pack (new)!", "ශ්‍රී ලංකා කළු‍ පාට; ගණක යන්ත්‍රය", "Ａpple’s “iPhone 13” — 128GB/blue", "மாணவர் அடையாள-அட்டை…", "café №5 ½ off", "a\nb\tc"]) {
    const [{ stored }] = await query("SELECT equista.search_document($1,'') AS stored", [text])
    assert.deepEqual(stored.trim().split(" "), words(text), text)
  }
})

test("only letters and digits of the query reach the database pattern", () => {
  for (const { pattern, words: typed } of searchGroups("bag') OR .* \\w+ (((x")) {
    assert.match(pattern, /^ \(\?:[\p{L}\p{M}\p{N} |()?:[\]^{},*]+\) $/u)
    assert.ok(typed.every((word) => /^[\p{L}\p{M}\p{N} ]+$/u.test(word)))
  }
  assert.deepEqual(searchGroups("  ?! "), [])
  assert.equal(searchGroups(Array.from({ length: 40 }, (_, index) => "w" + index).join(" ")).length, 8)
  assert.equal(searchGroups("lost").length, 1)
})
