import assert from "node:assert/strict"
import test from "node:test"

import { compareAnswer, GUESS_LIST, isObvious, numbers, sameTerm } from "../lib/ownership/compare.ts"
import { isProof } from "../lib/ownership/model.ts"
import {
  assessOwnership,
  EVIDENCE_MODEL,
  guessChance,
  ownershipBand,
} from "../lib/ownership/score.ts"

const detail = (kind, question, answers, options = [], id = question) => ({
  id,
  kind,
  question,
  answers: [answers].flat(),
  options,
  source: "finder",
})
const lining = detail("color", "What colour is the lining?", "Red")
const keys = detail("number", "How many keys are on the ring?", "3")
const sticker = detail("text", "What is on the back?", ["Star sticker", "star"])
const brand = detail("choice", "Which card is inside?", "Gym card", [
  "Bus pass",
  "Library card",
  "Gym card",
  "Bank card",
])

const assess = (pairs, options = {}) =>
  assessOwnership({
    details: pairs.map(([item]) => item),
    answers: pairs.map(([item, answer]) => ({ id: item.id, answer })),
    publicTexts: ["Black wallet\nFound near the stairs\nWallets\nLibrary"],
    priorTexts: [],
    insider: false,
    attempt: 1,
    statement: "",
    ...options,
  })
const verdict = (item, answer, options) =>
  assess([[item, answer]], options).answers[0].verdict

test("answers are compared across case, typing mistakes, synonyms and languages", () => {
  for (const [item, right, wrong] of [
    [lining, ["RED", "red", "dark red", "rde colour, reddish red", "රතු පාට", "රතු", "சிவப்பு", "rathu pata"], ["blue", "නිල්", "நீலம்", "nil pata", "redmi"]],
    [keys, ["3", "three", "Three keys", "තුනයි", "යතුරු තුනක්", "மூன்று", "thunak", "3 keys", "௩"], ["4", "two", "දෙකයි", "இரண்டு", "33"]],
    [sticker, ["a star sticker", "STAR", "satr sticker, star", "there is a small star sticker on it"], ["a heart sticker", "sticker", "scratch"]],
    [brand, ["Gym card", "gym  card"], ["Bus pass", "gym"]],
  ]) {
    for (const answer of right)
      assert.equal(compareAnswer(item, answer).right, true, answer)
    for (const answer of wrong)
      assert.equal(compareAnswer(item, answer).right, false, answer)
  }
  assert.equal(compareAnswer(lining, "maroon").right, true)
  assert.equal(compareAnswer(detail("color", "Zip colour?", "Black"), "blakc").right, true)
  assert.equal(compareAnswer(detail("text", "What is it made of?", "Leather"), "leathr").right, true)
})

test("numbers are read as digits, words, compounds and local digits", () => {
  assert.deepEqual([...numbers("twenty-one, 500ml and 1,250 or 07")], ["500", "1250", "7", "21"])
  assert.deepEqual([...numbers("no figures here")], [])
})

test("different known words and short words are never treated as typing mistakes", () => {
  assert.equal(sameTerm("sticker", "stiker"), true)
  assert.equal(sameTerm("sticker", "stickre"), true)
  assert.equal(sameTerm("back", "black"), false)
  assert.equal(sameTerm("cat", "car"), false)
  assert.equal(sameTerm("1234", "1235"), false)
})

test("yes and no answers respect denial in every language", () => {
  const cracked = detail("text", "Is the screen cracked?", "No")
  for (const answer of ["no", "No, it is fine", "නැහැ", "ඉරිලා නැහැ", "இல்லை", "naha"])
    assert.equal(compareAnswer(cracked, answer).right, true, answer)
  for (const answer of ["yes", "ඔව්", "cracked"])
    assert.equal(compareAnswer(cracked, answer).right, false, answer)
  assert.equal(compareAnswer(sticker, "no star sticker").right, false)
  assert.equal(guessChance(cracked), EVIDENCE_MODEL.luckyGuess.yesNo)
})

test("every verdict", () => {
  assert.equal(verdict(lining, "red"), "hidden")
  assert.equal(verdict(lining, "blue"), "wrong")
  assert.equal(verdict(lining, null), "unsure")
  for (const doubt of ["not sure", "I don't know", "මතක නැහැ", "தெரியாது", "mathaka naha", "?"])
    assert.equal(verdict(lining, doubt), "unsure", doubt)
  assert.equal(
    verdict(lining, "red", { publicTexts: ["Black wallet, red lining"] }),
    "public"
  )
  assert.equal(
    verdict(lining, "red", { priorTexts: ["Black wallet. The lining is red."] }),
    "prior"
  )
})

test("a revision that once showed the answer makes it public for good", () => {
  const publicTexts = ["Wallet with a star sticker", "Wallet"]
  assert.equal(verdict(sticker, "star sticker", { publicTexts }), "public")
  assert.equal(assess([[sticker, "star"]], { publicTexts }).bits, 0)
})

test("repeating only the public half of an answer proves nothing", () => {
  const ribbon = detail("text", "What is tied to the handle?", "Red silk ribbon")
  const publicTexts = ["Black bag\nRed trim"]
  assert.equal(verdict(ribbon, "silk ribbon", { publicTexts }), "hidden")
  assert.equal(assess([[ribbon, "red"]], { publicTexts }).bits, 0)
  const shown = ["Black bag\nRed ribbon on the strap"]
  assert.equal(verdict(ribbon, "red ribbon", { publicTexts: shown }), "public")
})

test("another question that gives the answer away counts as public", () => {
  const colour = detail("color", "What colour is the pen?", "Blue")
  const cap = detail("text", "What is engraved on the blue pen?", "Nimal")
  assert.deepEqual(
    assess([[colour, "blue"], [cap, "Nimal"]]).answers.map((item) => item.verdict),
    ["public", "hidden"]
  )
})

test("prior needs the same part of the item, not just the same word", () => {
  const black = detail("color", "What colour is the wallet lining?", "Black")
  const publicTexts = ["Found item"]
  const prior = (text) => verdict(black, "black", { publicTexts, priorTexts: [text] })
  assert.equal(prior("Black wallet with red lining"), "hidden")
  assert.equal(prior("Brown wallet, black lining"), "prior")
  // Naming every colour in advance must not turn every answer into proof.
  assert.equal(prior("lining red blue green black white"), "hidden")
})

test("someone who could open the details proves nothing by repeating them", () => {
  const result = assess([[lining, "red"], [keys, "3"]], { insider: true })
  assert.deepEqual(result.answers.map((item) => item.verdict), ["public", "public"])
  assert.equal(result.band, "none")
  // Staff can write a report after seeing the item and before logging it.
  assert.equal(
    verdict(lining, "red", { insider: true, priorTexts: ["red lining"] }),
    "public"
  )
})

test("a report that names every colour or number earns no prior credit, however it is split", () => {
  const prior = (item, answer, ...priorTexts) => verdict(item, answer, { priorTexts })
  const coins = detail("number", "How many coins are inside?", "3")
  assert.equal(prior(lining, "red", "Red lining. Blue lining. Green lining."), "hidden")
  assert.equal(prior(lining, "red", "Red lining", "Blue lining", "Green lining"), "hidden", "over several edits")
  assert.equal(prior(coins, "3", "1 coin inside. 2 coins inside and 3 coins inside."), "hidden")
  assert.equal(prior(detail("text", "What colour is the lining?", "Red"), "red", "red lining, blue lining, pink lining"), "hidden")
  // Colours of other parts are a normal description.
  assert.equal(prior(lining, "red", "Brown wallet, red lining, blue zip, black strap and 2 cards"), "prior")
})

const guesses = (item, answer) => {
  const { right, guesses } = compareAnswer(item, answer)
  return right && guesses
}

test("a sentence around the right answer is one guess", () => {
  for (const answer of [
    "star", "it's a star", "maybe a star",
    "I think there is a red star sticker on the back near the zip",
    "a star sticker, near the zip", "the star sticker that Kasun gave me",
    "mama hithanne pitipasse star sticker ekak thiyenawa",
    "a star sticker with my name Kasun under it",
  ])
    assert.equal(guesses(sticker, answer), 1, answer)
  // A story with two more things in it costs one bit. That is the price of the next test.
  assert.equal(guesses(sticker, "It has a star sticker which I got from the career fair last year"), 2)
  const letters = detail("text", "Which letters are under the base?", "NP")
  for (const answer of ["NP", "N.P.", "n p", "NP, my initials"]) assert.equal(guesses(letters, answer), 1, answer)
  assert.equal(guesses(detail("text", "What picture is on it?", "Spiderman"), "a spider man picture"), 1)
})

test("a list of guesses proves nothing, however it is written", () => {
  const letter = detail("text", "Which letter is inside?", "N")
  const typed = detail("text", "What colour is the lining?", "Red")
  for (const [item, answer] of [
    [sticker, "star heart rocket smiley flower skull flag"],
    [sticker, "star, heart, rocket"],
    [sticker, "heart or star or rocket"],
    [sticker, "I think it is star heart rocket smiley"],
    [sticker, "there is a star and a heart and a rocket"],
    [sticker, "maybe star, maybe heart, maybe rocket"],
    [sticker, "a star with a heart by a moon and a crack"],
    [letter, "a b c d e f g h i j k l m n o p q r s t u v w x y z"],
    [typed, "red blue green black white yellow pink"],
    [lining, "red blue green"],
    [keys, "1 2 3 4 5 6 7 8 9"],
    [keys, "1 to 100"],
  ]) {
    const [assessed] = assess([[item, answer]]).answers
    // The price of "I'm not sure", so a list is never better than honest doubt.
    assert.deepEqual([assessed.verdict, assessed.bits], ["compare", -0.25], answer)
  }
  // Two alternatives are honest doubt and still worth something.
  for (const [item, answer] of [[sticker, "star or heart"], [typed, "red or blue"], [lining, "red or blue"], [keys, "3 or 4"]])
    assert.equal(guesses(item, answer), 2, answer)
  // A list that misses is still wrong when it names another known thing.
  for (const [item, answer] of [[sticker, "scratch crack dent"], [lining, "blue green black"], [keys, "4 to 6"]])
    assert.equal(verdict(item, answer), "wrong", answer)

  // The two attacks from the review: two sprayed answers, and one proof plus one list.
  assert.equal(assess([[sticker, "star heart rocket smiley flower skull flag"], [typed, "red blue green black white yellow pink"]]).band, "none")
  for (const [item, answer] of [[lining, "red blue green black white yellow pink"], [keys, "1 2 3 4 5 6 7 8 9"]])
    assert.equal(assess([[sticker, "star"], [item, answer]], { priorTexts: ["star on the back"] }).band, "mixed")
})

test("normal wording is not marked wrong, and close answers ask for a person", () => {
  const tickets = detail("text", "What is in the front pocket?", "two train tickets")
  assert.equal(verdict(tickets, "train ticket"), "hidden")
  assert.equal(verdict(tickets, "3 train tickets"), "compare")
  const plain = detail("text", "What sticker is on it?", "No sticker")
  for (const answer of ["nothing", "no", "there is no sticker on it", "නැහැ"]) assert.equal(verdict(plain, answer), "hidden", answer)
  assert.equal(verdict(plain, "a star sticker"), "wrong")
  assert.equal(guessChance(plain), EVIDENCE_MODEL.luckyGuess.yesNo, "a plain no is easy to guess")
  for (const answer of ["2 to 4", "2-4", "two to four", "between 2 and 4"]) {
    const [near] = assess([[keys, answer]]).answers
    assert.deepEqual([near.verdict, near.bits], ["compare", -0.25], answer)
  }
  assert.equal(verdict(sticker, "a sticker"), "compare")
  assert.equal(verdict(detail("text", "What is on it?", "red silk ribbon"), "blue silk ribbon"), "compare")
  assert.equal(verdict(sticker, "heart sticker"), "compare", "half of it is right")
  for (const answer of ["a scratch", "no star sticker", "no"]) assert.equal(verdict(sticker, answer), "wrong", answer)
  assert.equal(verdict(detail("text", "Which shirt number is on it?", "No 12"), "no"), "wrong")
})

test("one prepared sentence no longer covers several marks", () => {
  const on = (question, answer) => detail("text", question, answer)
  const inside = "there is a pen with keys by the coins photo"
  const mark = "there is a scratch with a sticker by the crack initials"
  for (const [first, second] of [["A pen", "Scratch"], ["Keys", "Initials"], ["Coins", "Crack"], ["A photo", "Sticker"]]) {
    const result = assess([[on("What is inside it?", first), inside], [on("What mark is on the base?", second), mark]])
    assert.deepEqual(result.answers.map((item) => item.verdict), ["compare", "compare"], first)
    assert.equal(result.band, "none")
  }
  // The question itself may name the noun.
  assert.equal(guesses(on("Which sticker or logo is on it?", "Star"), "a star sticker, not a logo"), 1)
  const wide = "there is a scratch with a sticker by the crack"
  assert.ok(compareAnswer(on("What mark is on the base?", "Scratch"), wide).guesses >= GUESS_LIST)
})

test("a plain yes, no or nothing is worth a coin toss, whatever else is accepted", () => {
  const broken = detail("text", "Is anything broken?", ["Yes", "zip"])
  const inside = detail("text", "What is inside it?", ["Nothing", "empty"])
  const mark = detail("text", "Does it have a sticker?", ["Yes, it has one", "a star"])
  for (const [item, answer] of [[broken, "yes"], [inside, "nothing"], [inside, "its empty"], [mark, "yes"]]) {
    const [given] = assess([[item, answer]]).answers
    assert.deepEqual([given.verdict, given.bits], ["hidden", 0.85], answer)
  }
  assert.equal(assess([[broken, "yes"], [mark, "yes"], [inside, "nothing"]]).band, "mixed", "three coins are never strong")
  assert.equal(assess([[mark, "yes, a star"]]).bits, 3.17, "the telling answer still counts")
})

test("empty, nothing and denials are the same answer in every language", () => {
  const inside = "What is in the front pocket?"
  for (const expected of ["Nothing", "Empty", "None", "හිස්", "කිසිවක් නැහැ", "காலி", "ஒன்றும் இல்லை"])
    for (const answer of [
      "nothing", "empty", "its empty", "none", "there wasn't anything", "I didn't keep anything there",
      "නැහැ", "හිස්", "mukuth na", "naha", "இல்லை", "காலி",
    ])
      assert.equal(verdict(detail("text", inside, expected), answer), "hidden", expected + " / " + answer)
  const name = detail("text", "Is there a name inside?", "No")
  for (const answer of ["I didn't write it", "nama liyala na", "නමක් ලියලා නැහැ", "பெயர் எழுதவில்லை", "I dont think there is"])
    assert.equal(verdict(name, answer), "hidden", answer)
  assert.equal(verdict(name, "yes"), "wrong")
  assert.equal(verdict(detail("text", inside, "Nothing"), "a pen"), "wrong")
  // Not a denial.
  assert.equal(verdict(detail("text", inside, "Empty lunch box"), "lunch box"), "hidden")
  assert.equal(verdict(detail("text", "Which letters are inside?", "NA"), "NA"), "hidden")
  assert.equal(verdict(detail("text", "What picture is on it?", "Black clock"), "just black, nothing more"), "compare")
})

test("only a contradiction costs bits, words that cannot be recognised do not", () => {
  const picture = "What picture is on the lock screen?"
  const pocket = "What is in the front pocket?"
  for (const [question, expected, answer] of [
    [picture, "A dog", "photo of my puppy"],
    [picture, "Family photo", "me and my parents"],
    [picture, "A baby", "my niece, she is 2"],
    [pocket, "Earphones", "headset"],
    [pocket, "Rs 500 note", "five hundred"],
    [pocket, "Photo of a girl", "mage nangige photo ekak"],
    ["What name is on the first page?", "Nimal Perera", "නිමල් පෙරේරා"],
    ["What mark does it have, and where?", "Star sticker on the back", "පිටිපස්සේ තරු ස්ටිකර් එකක් තියෙනවා"],
  ]) {
    const [given] = assess([[detail("text", question, expected), answer]]).answers
    assert.deepEqual([given.verdict, given.bits], ["compare", 0], answer)
  }
  assert.equal(verdict(detail("text", "What mark does it have, and where?", "Star sticker on the back"), "பின்னால் நட்சத்திர ஸ்டிக்கர் இருக்கு"), "compare")
  assert.equal(verdict(lining, "cherry"), "compare")
  assert.equal(verdict(lining, "reddish brown"), "hidden")
  for (const [question, expected, answer] of [
    [pocket, "Umbrella", "a wallet"],
    ["What mark is on it?", "Scratch", "පැළුණු"],
    ["What is written on the tag?", "Room 12", "14"],
    ["What colour is the strap?", "Red", "blue"],
  ])
    assert.equal(verdict(detail("text", question, expected), answer), "wrong", answer)
})

test("doubt inside a sentence is not read as no", () => {
  for (const answer of ["not sure what it was", "I'm not sure maybe", "I don't remember it", "මට මතක නැහැ"])
    assert.notEqual(verdict(sticker, answer), "wrong", answer)
  assert.equal(guesses(detail("text", "What is on the back?", "Star"), "not sure, maybe a star"), 1)
  assert.equal(verdict(keys, "I don't remember how many"), "compare")
})

test("sizes and places are counted when the answer is one", () => {
  const size = detail("text", "What size is on the label?", "Large")
  assert.equal(guesses(size, "small large"), 2)
  assert.ok(compareAnswer(size, "small medium large").guesses >= GUESS_LIST)
  for (const [expected, answer] of [
    ["On the handle", "zip handle"], ["On the left side", "left right side"], ["Inside the lid", "lid or base"], ["near the zip", "near the zip on the back"],
  ])
    assert.equal(guesses(detail("text", "Where is the scratch?", expected), answer), 2, answer)
  assert.equal(verdict(detail("text", "Where is the scratch?", "On the left side"), "right side"), "compare")
  assert.ok(compareAnswer(detail("text", "Where is it?", "Bottom corner"), "top bottom left corner").guesses >= GUESS_LIST)
  assert.equal(guesses(sticker, "a small star sticker on the left of the zip"), 1, "not when the answer is a star")
})

test("a sprayed lost report earns no prior credit for choices, words or several reports", () => {
  const card = "Bus pass inside, gym card inside, bank card inside, library card inside"
  assert.equal(verdict(brand, "Gym card", { priorTexts: [card] }), "hidden")
  assert.equal(verdict(brand, "Gym card", { priorTexts: ["Black wallet, gym card inside"] }), "prior")
  const which = detail("text", "Which sticker is on it?", "Dragon")
  const six = "star sticker, heart sticker, moon sticker, flower sticker, dragon sticker, batman sticker"
  assert.equal(verdict(which, "dragon", { priorTexts: [six] }), "hidden")
  assert.equal(verdict(which, "dragon", { priorTexts: ["Black bag, dragon sticker on the flap"] }), "prior")
  const priorTexts = ["Wallet with red lining"]
  const others = ["Wallet with blue lining", "Wallet with green lining"]
  assert.equal(verdict(lining, "red", { priorTexts, otherTexts: others }), "hidden")
  assert.equal(verdict(lining, "red", { priorTexts, otherTexts: ["Lost my blue umbrella", "Green bottle"] }), "prior")
})

test("a choice is the exact option and never a doubt", () => {
  const blood = detail("choice", "Which blood group?", "A+", ["A+", "A-", "B+", "O+"])
  assert.equal(verdict(blood, "a+ "), "hidden")
  assert.equal(verdict(blood, "A-"), "wrong")
  const symbol = detail("choice", "Which symbol?", "★", ["★", "♥", "Unknown"])
  assert.equal(verdict(symbol, "★"), "hidden")
  assert.equal(verdict(symbol, "♥"), "wrong")
  assert.equal(verdict(symbol, "Unknown"), "wrong")
})

test("a lucky yes or no is never one of the two proofs", () => {
  const cracked = detail("text", "Is the screen cracked?", "Yes")
  assert.equal(assess([[sticker, "star"], [cracked, "yes"]]).band, "mixed")
  assert.equal(assess([[sticker, "star"], [lining, "red or blue"], [cracked, "yes"]]).band, "mixed", "two colours are no proof either")
})

test("an answer that anybody would try is worth a coin toss", () => {
  const place = "Where is the scratch?"
  for (const [question, answer] of [
    [place, "Left"], [place, "On the left side"], [place, "bottom right corner"], [place, "වම් පැත්තේ"], [place, "පිටුපස"],
    [place, "இடது பக்கம்"], [place, "உள்ளே"], [place, "pitipasse"], [place, "yata"], ["What size is it?", "ලොකු"],
    ["Is the lid screw or flip?", "Screw type"], ["Is it metal or plastic?", "Steel"], ["Which handle is loose?", "Left handle"],
  ]) {
    const easy = detail("text", question, answer)
    const priorTexts = ["Scratch " + answer]
    for (const options of [{}, { priorTexts }]) {
      const [given] = assess([[easy, answer]], options).answers
      assert.deepEqual([given.verdict, given.bits, isProof(given)], ["hidden", 0.85, false], answer)
    }
  }
  assert.equal(guessChance(detail("choice", "Which side?", "Left", ["Left", "Right", "Top", "Bottom"])), 0.5)
  for (const [question, answer] of [[place, "near the zip"], ["What is on it?", "A small star"], ["Which sticker or logo is on it?", "Star sticker"], ["Which letters?", "NP"], ["How many?", "One"]])
    assert.equal(isObvious(detail("text", question, answer)), false, answer)
  const sides = [["Which side is worn?", "Left"], ["Where is the dent?", "Bottom"], [place, "Back"]]
  assert.notEqual(assess(sides.map(([question, answer]) => [detail("text", question, answer), answer])).band, "strong")
})

test("a colour or a number asked as text is as easy to guess as one", () => {
  const { color, number } = EVIDENCE_MODEL.luckyGuess
  for (const [question, answers, chance] of [
    ["What colour is the thread?", "Red", color], ["What colour?", ["රතු පාට", "dark red"], color],
    ["How many dents are there?", "3 dents", number], ["How many?", "One", number], ["Which bus?", "Room 12", 0.1], ["What is tied to it?", "Red ribbon", 0.1],
  ])
    assert.equal(guessChance(detail("text", question, answers)), chance, String(answers))
})

test("two guesses are no proof, also when an old report has the answer", () => {
  const thread = detail("text", "What colour is the thread?", "Red")
  const dents = detail("text", "How many dents are there?", "3")
  const options = { priorTexts: ["Red thread. It has 3 dents."] }
  for (const [item, answer] of [[lining, "black or red"], [thread, "black or red"], [keys, "2 or 3"], [dents, "2 or 3"]])
    for (const given of [assess([[item, answer]]), assess([[item, answer]], { priorTexts: ["red lining, 3 keys", ...options.priorTexts] })])
      assert.deepEqual([given.answers[0].offers, isProof(given.answers[0])], [2, false], answer)
  assert.equal(isProof(assess([[thread, "red"]], options).answers[0]), true)
  // A sentence gets one unknown word for free in the bits, but it still counts as an offer.
  const [given] = assess([[sticker, "there is a star by the dragon"]]).answers
  assert.deepEqual([given.bits, given.offers], [3.17, 2])
})

test("bits follow the stated assumptions", () => {
  const bits = (item, answer, options) =>
    assess([[item, answer]], options).answers[0].bits
  assert.equal(bits(lining, "red"), 2.58)
  assert.equal(bits(keys, "3"), 2.17)
  assert.equal(bits(sticker, "star"), 3.17)
  assert.equal(bits(brand, "Gym card"), 1.85)
  assert.equal(bits(lining, "red", { priorTexts: ["red lining"] }), 3.58)
  assert.equal(bits(lining, "red", { publicTexts: ["red"] }), 0)
  assert.equal(bits(lining, null), -0.25)
  assert.ok(bits(lining, "blue") < -3)
  // Listing alternatives is worth less, and guessing costs more than admitting doubt.
  assert.ok(bits(lining, "red or blue or green") < bits(lining, "red"))
  assert.ok(bits(keys, "2 or 3 or 4") < bits(keys, "3"))
  assert.ok(
    bits(sticker, "star heart moon flower dog cat car boat sun tree house bird") <
      bits(sticker, "star")
  )
  for (const item of [lining, keys, sticker, brand]) {
    const chance = guessChance(item)
    const right = Math.log2(0.9 / chance)
    const wrong = Math.log2(0.1 / (1 - chance))
    assert.ok(chance * right + (1 - chance) * wrong < EVIDENCE_MODEL.unsureBits)
  }
})

test("bands", () => {
  assert.equal(assess([[lining, "red"], [keys, "3"]]).band, "strong")
  assert.equal(assess([[lining, "red"], [keys, null]]).band, "mixed")
  assert.equal(assess([[lining, "red"], [keys, "5"]]).band, "none")
  assert.equal(assess([[sticker, "star"], [keys, "5"]]).band, "weak")
  assert.equal(assess([[lining, null], [keys, null]]).band, "none")
  assert.equal(assess([[lining, "blue"], [keys, "5"]]).band, "none")
  assert.equal(ownershipBand(30, 1, 1), "mixed", "one answer is never strong")
})

test("a second attempt never exceeds mixed", () => {
  const all = [[lining, "red"], [keys, "3"], [sticker, "star"], [brand, "Gym card"]]
  assert.equal(assess(all).band, "strong")
  const second = assess(all, { attempt: 2 })
  assert.equal(second.band, "mixed")
  assert.equal(second.attempt, 2)
  assert.equal(second.bits, assess(all).bits)
})

test("the statement is split into public and new words", () => {
  const { statement, answers, band } = assess([], {
    statement: "Black walet from the library, initials NK inside",
  })
  assert.deepEqual(statement.publicTerms, ["black", "walet", "library"])
  assert.ok(statement.newTerms.includes("nk"))
  assert.deepEqual(answers, [])
  assert.equal(band, "none")
})

test("scoring is deterministic and does not change its input", () => {
  const input = [[lining, "red"], [sticker, "star"]]
  const before = JSON.stringify(input)
  assert.deepEqual(assess(input), assess(input))
  assert.equal(JSON.stringify(input), before)
})

test("the opposite side is never the right answer, and a side is never proof", () => {
  const pairs = [
    ["முன்புறம்", "பின்புறம்"], ["முன்புறத்தில்", "பின்புறத்தில்"], ["இடதுபுறம்", "வலதுபுறம்"], ["இடதுபக்கம்", "வலதுபக்கம்"],
    ["munpakkam", "pinpakkam"], ["உட்புறம்", "வெளிப்புறம்"], ["මුල උඩ කොටසේ", "මුල යට කොටසේ"], ["left side", "right side"],
  ]
  for (const [one, two] of pairs)
    for (const [right, wrong] of [[one, two], [two, one]]) {
      const question = detail("text", "Where is the scratch?", right)
      assert.equal(compareAnswer(question, right).right, true, right)
      assert.equal(compareAnswer(question, wrong).right, false, `${right} / ${wrong}`)
      const both = compareAnswer(question, `${right} அல்லது ${wrong}`)
      assert.ok(!both.right || both.offers > 1, `${right} or ${wrong}`)
    }
  for (const answer of [
    "மேல் பகுதியில்", "கீழ் பகுதி", "முன்புறம்", "பின்புறத்தில்", "பெரியது", "சிறியது", "උඩ කොටසේ", "යටින්", "ඇතුළු පැත්තේ", "පස්ස පැත්තේ",
    "vam paththe", "uda kotasa", "mel pakkam", "idathu pakkam", "top half", "upper half", "underneath", "behind", "above", "below",
  ]) assert.equal(isObvious(detail("text", "Where is the sticker?", answer)), true, answer)
  // Light blue starts like "outside", and "உள்ளது" (there is) like "inside".
  for (const answer of ["வெளிர் நட்சத்திரம்", "NP", "dragon", "Kasun", "torn corner"])
    assert.equal(isObvious(detail("text", "What is on the lid?", answer)), false, answer)
})

test("saying that it is writing names nothing more", () => {
  const initials = detail("text", "What is written under the base?", "KD")
  for (const answer of ["my initials KD", "the letters KD", "KD"]) assert.equal(compareAnswer(initials, answer).offers, 1, answer)
  assert.equal(compareAnswer(detail("text", "What is on it?", "initials"), "star or initials").offers, 2)
})
