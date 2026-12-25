import assert from "node:assert/strict"
import test from "node:test"
import { broaderTerm, concepts, contentTokens, spellings } from "../lib/language/concepts.ts"
import { reportAttributes } from "../lib/matching/attributes.ts"

const read = (text) => concepts(text).map(({ kind, term }) => `${kind}:${term}`)

test("the same item reads the same in English, Sinhala, Tamil and romanised spellings", () => {
  const same = {
    "color:black item:bag": ["Black bag", "kalu bag eka", "කළු බෑගය", "කලු පාට බෑග් එකක්", "කළුපාට මල්ලක්", "கருப்பு பை", "கறுப்பு பையை", "karuppu pai"],
    "color:blue item:bottle": ["Navy flask", "nil wathura bothale", "නිල් වතුර බෝතලයක්", "நீல நிற தண்ணீர் போத்தலை", "neela thanni bothal"],
    "color:red item:umbrella": ["Red umbrellas", "rathu kudaya", "රතු කුඩයක්", "சிவப்பு குடையை"],
    "item:book": ["the books", "pothak", "පොතේ", "புத்தகத்தை"],
    "item:key": ["my keys", "yathuru", "යතුරු කැරැල්ලක්", "சாவிகள்"],
    "item:id card": ["student ID card", "hadunumpatha", "මගේ හැඳුනුම්පත", "அடையாள அட்டையை"],
  }
  for (const [expected, texts] of Object.entries(same))
    for (const text of texts) assert.equal(read(text).join(" "), expected, text)
})

test("the longest phrase wins and everyday look-alikes are not concepts", () => {
  assert.deepEqual(read("phone case"), ["item:phone case"])
  assert.deepEqual(read("reading glasses in a glass jar"), ["item:glasses", "material:glass"])
  assert.deepEqual(read("laptop charger"), ["item:charger"])
  for (const text of [
    "යතුරු පැදිය", "yathuru padiya", // motorcycle
    "අලුත්", "සුදුසු", "මල්ලි", "මාලු", // new, suitable, younger brother, fish
    "he ran to the dam", "kuda", "pansala", "notable penalty", "",
  ])
    assert.deepEqual(read(text), [], text)
})

test("comparable words drop filler in all four languages and use canonical terms", () => {
  assert.deepEqual(contentTokens("I lost my black Targus rucksack near the library"), ["black", "targus", "backpack", "library"])
  assert.deepEqual(contentTokens("මගේ කළු පාට බෑග් එක නැතිවුණා"), ["black", "bag"])
  assert.deepEqual(contentTokens("என் கருப்பு நிற பை தொலைந்தது"), ["black", "bag"])
  assert.deepEqual(contentTokens("mage kalu pata bag eka"), ["black", "bag"])
  assert.deepEqual(contentTokens("KALU kalu කළු"), ["black"])
})

test("every listed spelling reads back as its own concept", () => {
  const seen = new Map()
  for (const { spelling, concept } of spellings) {
    const name = `${concept.kind}:${concept.term}`
    assert.equal(read(spelling)[0], name, spelling)
    assert.ok(!seen.has(spelling) || seen.get(spelling) === name, `${spelling} is listed twice`)
    seen.set(spelling, name)
  }
})

test("report attributes name the item from the title and ignore contact details", () => {
  assert.deepEqual(reportAttributes("කළු බෑගය", "Laptop and blue umbrella inside, call green@red.lk"), {
    schema: 2, item: "bag", itemGroup: "bag", items: ["bag", "laptop", "umbrella"],
    colors: ["black", "blue"], materials: [], shape: null, features: [],
  })
  assert.deepEqual(reportAttributes("Silver ring", "Call my mobile: 077 123 4567").items, ["ring"])
  assert.deepEqual(reportAttributes("Phone", "Nokia 3310").items, ["phone"])
  assert.equal(reportAttributes("Black rucksack", "").itemGroup, "bag")
  assert.equal(broaderTerm("backpack"), "bag")
  assert.equal(broaderTerm("bottle"), null)
  assert.equal(reportAttributes("", "").item, null)
})
