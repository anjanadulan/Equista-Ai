/**
 * Compares short ownership answers without calling any service. Tolerates case, typing
 * mistakes, synonyms, number words, and answers in Sinhala, Tamil or Singlish.
 */
import { broaderTerm, concepts, contentTokens, isStopWord, stems } from "../language/concepts.ts"
import type { HiddenDetail } from "./model.ts"

const FIRST_DIGITS = [0x0be6, 0x0de6] // Tamil and Sinhala digit zero

function plain(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\u2060\uFEFF'\u2019]/gu, "")
    .replace(/\p{Nd}/gu, (digit) => {
      const code = digit.codePointAt(0)!
      const zero = FIRST_DIGITS.find((first) => code >= first && code < first + 10)
      return zero === undefined ? digit : String(code - zero)
    })
    .toLowerCase()
    .replaceAll("ළ", "ල")
    .replaceAll("ණ", "න")
}

function wordsOf(text: string): string[] {
  return plain(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
}

function wordSet(list: string) {
  return new Set(wordsOf(list))
}

const NUMBER_WORDS = new Map<string, number>(
  Object.entries({
    0: "zero බිංදුව පූජ්‍යය பூஜ்யம் binduwa",
    1: "one single එකක් එකයි ஒன்று ஒரு ekak ekai onnu",
    2: "two දෙක දෙකක් දෙකයි இரண்டு ரெண்டு deka dekak dekai rendu",
    3: "three තුන තුනක් තුනයි மூன்று மூணு thuna thunak tuna tunak thunai moonu",
    4: "four හතර හතරක් හතරයි நான்கு நாலு hathara hatharak hatara hatarak naalu",
    5: "five පහ පහක් පහයි ஐந்து அஞ்சு paha pahak pahai anju",
    6: "six හය හයක් හයයි ஆறு haya hayak hayai aaru",
    7: "seven හත හතක් හතයි ஏழு hatha hathak hathai elu",
    8: "eight අට අටක් අටයි எட்டு ata atak atai ettu",
    9: "nine නවය නමය නවයක් නමයක් ஒன்பது namaya nawaya namayak onbathu",
    10: "ten දහය දහයක් பத்து dahaya dahayak paththu",
    11: "eleven එකොළහ பதினொன்று ekolaha",
    12: "twelve දොළහ பன்னிரண்டு dolaha",
    13: "thirteen",
    14: "fourteen",
    15: "fifteen",
    16: "sixteen",
    17: "seventeen",
    18: "eighteen",
    19: "nineteen",
    20: "twenty විස්ස இருபது wissa",
    30: "thirty",
    40: "forty",
    50: "fifty",
    60: "sixty",
    70: "seventy",
    80: "eighty",
    90: "ninety",
  }).flatMap(([value, list]) =>
    list.split(" ").map((word) => [plain(word), Number(value)] as const)
  )
)

const NO_WORDS = wordSet(
  "no not none nothing never without nope නැහැ නැත නෑ නැති නැහැයි nehe naha naa neha nathi natha இல்லை இல்ல கிடையாது illai illa"
)
/** Deny only at the end: "its empty", "nama liyala na", but not "empty box". */
const NO_ENDINGS = wordSet("empty හිස් காலி na ne")
/** "didnt", "wasnt" and Tamil verbs such as எழுதவில்லை. */
const NEGATED = /^(?:do|does|did|is|are|was|were|has|have|had|ca|wo)nt$|ில்லை$/u
const YES_WORDS = wordSet("yes yeah yep ඔව් ow owu ஆம் ஆமாம் aam aama")
const UNSURE = new RegExp(
  "(?<![\\p{L}\\p{M}\\p{N}])(?:i )?(?:(?:am |im )?not sure|(?:do not|dont|cant|cannot|can not) (?:know|remember|recall)(?: it| that)?|no idea|unsure|unknown|idk|forgot|" +
    [
      "මතක නැහැ",
      "මතක නෑ",
      "මතක නැත",
      "දන්නේ නැහැ",
      "දන්නේ නෑ",
      "දන්නෙ නෑ",
      "mathaka (?:naha|na|nehe|naa)",
      "danne (?:naha|na|nehe|naa)",
      "தெரியாது",
      "தெரியவில்லை",
      "ஞாபகம் இல்லை",
      "நினைவில்லை",
      "theriyathu",
      "theriyadhu",
    ]
      .map(plain)
      .join("|") +
    ")(?![\\p{L}\\p{M}\\p{N}])",
  "gu"
)

/** Size words describe almost anything, so they never decide an answer on their own. */
const SIZES = wordSet("small medium large little tiny big old new")
/** Question words that say nothing about which part of the item is meant. */
const GENERIC = wordSet(
  "kind type many much number item thing sort shade written print printed drawn කීයක් කීයද මොකක්ද කුමක්ද මොන keeyak keeyada mokakda mona எத்தனை என்ன எந்த"
)

const JOINERS =
  "and or හෝ නැත්නම් සහ හා ho hari nathnam saha ha அல்லது மற்றும் allathu matrum"
/** Things set side by side, with one of the words above or a comma. */
const LISTED = new RegExp(
  "[,;/|&+\\n]|(?<![\\p{L}\\p{M}])(?:" +
    plain(JOINERS).replaceAll(" ", "|") +
    ")(?![\\p{L}\\p{M}])",
  "u"
)

/** Share of the expected words an answer must contain. */
const COVERAGE = 0.6
/** An answer that names this many things is a list of guesses, whatever is in it. */
export const GUESS_LIST = 3

/** Every number written in the text, as digits or as a word. */
export function numbers(text: string): Set<string> {
  const found = new Set<string>()
  for (const [digits] of plain(text)
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .matchAll(/\d+(?:\.\d+)?/g))
    found.add(String(Number(digits)))
  const words = wordsOf(text)
  for (let index = 0; index < words.length; index++) {
    const value = NUMBER_WORDS.get(words[index])
    if (value === undefined) continue
    if (words[index + 1] === "hundred") {
      found.add(String(value * 100))
      continue
    }
    const next = NUMBER_WORDS.get(words[index + 1])
    if (value >= 20 && next !== undefined && next > 0 && next < 10) {
      found.add(String(value + next))
      index++
    } else found.add(String(value))
  }
  return found
}

/**
 * The words that carry meaning. "left" is skipped in listings, where it means "left behind",
 * but "the left side" is a place.
 */
function content(text: string) {
  const isPlace = /(?<!\b(?:i|ive|we|he|she|they|was|had|have) )\bleft\b/.test(plain(text))
  return isPlace ? [...contentTokens(text), "left"] : contentTokens(text)
}

/** Comparable words of a text, with numbers written as digits. */
export function terms(text: string): Set<string> {
  // "one" and "ekak" also mean "a", so only a digit makes them a number here.
  const counted = plain(text).replace(/[\p{L}\p{M}]+/gu, (word) =>
    isStopWord(word) ? " " : word
  )
  return new Set([
    ...content(text).filter(
      (word) => !/^\d+$/.test(word) && !NUMBER_WORDS.has(word) && word !== "hundred"
    ),
    ...numbers(counted),
  ])
}

const termSet = (list: string) =>
  new Set(wordsOf(list).flatMap((word) => [word, ...terms(word)]))
/** Words that hedge or tell a story around an answer ("I think", "last week"). They name nothing. */
const FILLER = termSet(
  JOINERS +
    " perhaps possibly could might සමහරවිට samaharavita ஒருவேளை oruvelai think thinking believe guess remember sure looks look called named says written stuck attached bought got gave put dropped fell last week month year ago day time theres thats ive shape shaped dark light bright side part place හිතන්නේ හිතන්නෙ පැත්තේ hithanne paththe நினைக்கிறேன் பக்கத்தில் ninaikiren"
)
const PLACES = termSet(
  "back front left right top bottom middle centre center corner edge end base inner outer zip strap pocket lining handle lid පිටිපස්සේ ඉස්සරහ pitipasse issaraha பின்னால் முன்னால் pinnal munnal"
)
const SIDES = termSet("corner edge end hand way අත පැත්ත atha paththa கை பக்கம் புறம்")
/**
 * Side words by how they begin, because Sinhala and Tamil add endings. The opposite sides of
 * Tamil differ in one letter, so they would pass as a typing mistake of each other.
 */
const SIDE_WORDS: [side: string, begins: RegExp][] = Object.entries({
  front: "front$ முன் munp munn mun$ ඉස්සරහ ඉදිරි issara idiri",
  back: "back$ rear$ behind$ பின் pinp pinn පිටිපස පිටුපස පස්ස pitipas pitupas passa$ passe$",
  left: "left$ இடது இடப் idathu idap වම vam$ vame$ vama wam$ wame$ wama wampat wampet",
  right: "right$ வலது வலப் valathu valap දකුණ dakun",
  top: "top$ upper$ up$ above$ over$ மேல மேற் mel$ mele melp melb උඩ ඉහළ uda$ ude$ udin$ ihala",
  bottom: "bottom$ lower$ down$ under$ underneath$ beneath$ below$ கீழ keel keez kizh යට පහළ yata$ yate$ yatin$ pahala",
  middle: "middle$ centre$ center$ நடு nadu මැද meda$ mada$",
  inside: "inside$ inner in$ உள்$ உள்ளே உள்ப உட்ப ulle ulp utp ඇතුළ athul",
  outside: "outside$ outer out$ வெளி(?!ர்) veliy velip පිට(?!ි|ු) එළිය pita$ pitat pite$ eliy",
}).map(([side, starts]) => [side, new RegExp(`^(?:${plain(starts).replaceAll(" ", "|")})`, "u")])
const sideOf = (word: string) => SIDE_WORDS.find(([, begins]) => begins.test(word))?.[0]
const OPPOSITES = [["front", "back"], ["left", "right"], ["top", "bottom"], ["inside", "outside"]]
/** Whether an answer names the opposite of the expected side, or both sides to be safe. */
function sidesOf(expected: string, answer: string) {
  const [right, said] = [expected, answer].map((text) => new Set(wordsOf(text).map(sideOf)))
  const opposite = [...OPPOSITES, ...OPPOSITES.map(([one, two]) => [two, one])].filter(
    ([one, two]) => right.has(one) && !right.has(two) && said.has(two)
  )
  return { wrong: opposite.some(([one]) => !said.has(one)), both: opposite.some(([one]) => said.has(one)) }
}
/** "the upper half", "මේ පැත්තේ", "மேல் பகுதியில்": the word for the part adds nothing. */
const PART_WORD = /^(?:part|half|halves|side|area|කොටස|පැත්ත|kotas|pa(?:th|t)+[ae]|பகுதி|பாதி|பக்க|புற|pa[gk]uthi|pakka|pura)/u
const SIZE_WORD = /^(?:பெரிய|சிறிய|சின்ன|periy|siriy|chinn|sinn|ලොකු|පොඩි|කුඩා|විශාල|පුංචි)/u
/** Words that only say what kind of writing it is: "my initials KD" names one thing. */
const WRITING = termSet(
  "name names initial initials letter letters word words text writing signature නම නමක් අකුරු nama namak akuru பெயர் எழுத்து எழுத்துக்கள் peyar eluthu"
)
/** Answers with only two or three sensible values, so anybody can hit them. */
const EVERYDAY = new Set([
  ...SIZES,
  ...wordSet(
    "yes no ඔව් නැහැ නෑ නැත ow owu naha nehe ஆம் ஆமாம் இல்லை aam illai " +
      "left right වම වම් දකුණ දකුණු wama wam vama dakuna dakunu இடது இடப்பக்கம் வலது வலப்பக்கம் idathu valathu " +
      "top bottom up down upper lower middle centre center උඩ යට ඉහළ පහළ මැද uda yata ihala pahala meda " +
      "மேல் மேலே மேற்புறம் கீழ் கீழே கீழ்ப்புறம் நடு நடுவில் mele keele nadu " +
      "front back ඉස්සරහ ඉදිරිපස පිටිපස්ස පිටුපස issaraha idiripasa pitipassa pitipasse pitupasa " +
      "முன் முன்னால் முன்பக்கம் பின் பின்னால் பின்பக்கம் munnal pinnal " +
      "inside outside inner outer in out ඇතුළ ඇතුළත ඇතුළේ පිට පිටත එළිය athula athule pita eliya " +
      "உள் உள்ளே வெளி வெளியே ulle veliye " +
      "පොඩි කුඩා පුංචි ලොකු විශාල podi punchi loku wishala சின்ன சிறிய பெரிய chinna sinna siriya periya"
  ),
])

/** The same words before translation, so a misspelt synonym can still be recognised. */
const spelled = (text: string) =>
  new Set(wordsOf(text).filter((word) => content(word).length > 0))

/** Also joins neighbours, so "spider man" is found as "spiderman". */
const written = (text: string) => {
  const list = wordsOf(text)
  return new Set([
    ...spelled(text),
    ...list.slice(1).map((word, index) => list[index] + word),
  ])
}

/** Edit distance where swapping two neighbouring letters counts once, capped at `limit` + 1. */
function distance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let beforePrevious: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let row = 1; row <= a.length; row++) {
    const current = [row]
    for (let column = 1; column <= b.length; column++) {
      const same = a[row - 1] === b[column - 1]
      let cost = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (same ? 0 : 1)
      )
      if (
        row > 1 &&
        column > 1 &&
        a[row - 1] === b[column - 2] &&
        a[row - 2] === b[column - 1]
      )
        cost = Math.min(cost, beforePrevious[column - 2] + 1)
      current.push(cost)
    }
    beforePrevious = previous
    previous = current
  }
  return previous[b.length]
}

/** Equal, or one small typing mistake apart. `loose` also accepts mistakes in short words. */
export function sameTerm(a: string, b: string, loose = false) {
  if (a === b || a + "s" === b || b + "s" === a) return true
  const [side, other] = [sideOf(a), sideOf(b)]
  if (side && other && side !== other) return false
  const shortest = Math.min(a.length, b.length)
  if (shortest < (loose ? 4 : 5) || /\d/.test(a + b)) return false
  // Two different known words, such as "black" and "blank", are not a typing mistake.
  if (concepts(a).length > 0 && concepts(b).length > 0) return false
  const limit = shortest >= 9 ? 2 : 1
  return distance(a, b, limit) <= limit
}

const holds = (words: Set<string>, word: string, loose = false) =>
  words.has(word) || [...words].some((other) => sameTerm(word, other, loose))

function covered(expected: string[], words: Set<string>, loose = false) {
  return expected.length === 0
    ? 0
    : expected.filter((word) => holds(words, word, loose)).length /
        expected.length
}

/** "reddish" is read as red. */
const colorsOf = (text: string) =>
  concepts(text.replace(/d?ish\b/gi, "")).flatMap(({ kind, term }) => (kind === "color" ? [term] : []))

type Kind = "color" | "number" | "place" | "size" | "thing"

/** What sort of thing a comparable word names, or null for a word the app does not know. */
function kindOf(word: string): Kind | null {
  if (/^\d+$/.test(word)) return "number"
  if (PLACES.has(word)) return "place"
  if (SIZES.has(word)) return "size"
  const [concept] = concepts(word)
  if (!concept) return null
  return concept.kind === "color" ? "color" : "thing"
}

/** Both name something of this kind, and nothing in common: "blue star" and "red star". */
function clashes(a: Iterable<string>, b: Iterable<string>, kind: Kind) {
  const [first, second] = [a, b].map((words) =>
    [...words]
      .filter((word) => kindOf(word) === kind)
      .map((word) => broaderTerm(word) ?? word)
  )
  return (
    first.length > 0 &&
    second.length > 0 &&
    !first.some((word) => second.includes(word))
  )
}

/** The same letters with other spaces or dots: "N.P." and "NP". */
const sameLetters = (a: string, b: string) =>
  wordsOf(a).join("") === wordsOf(b).join("")

/**
 * "yes" or "no" when the text affirms or denies as a whole. Sinhala and Tamil deny at the end
 * of a sentence, English at the start.
 */
function polarity(text: string): "yes" | "no" | null {
  // "No. 12" is a number, not a denial.
  if (/^\s*no\W*\d/.test(plain(text))) return null
  const words = wordsOf(plain(text).split(/[,;.!?\n]/)[0])
  const last = words.at(-1) ?? ""
  if (
    NO_WORDS.has(words[0]) ||
    NO_WORDS.has(last) ||
    NEGATED.test(last) ||
    // "NA" alone may be somebody's initials.
    (NO_ENDINGS.has(last) && (words.length > 1 || last.length > 2))
  )
    return "no"
  return wordsOf(text).some((word) => YES_WORDS.has(word)) ? "yes" : null
}

/** Whether a sentence denies something anywhere: "there wasn't anything in it". */
function denies(text: string) {
  const words = wordsOf(text)
  return (
    polarity(text) === "no" ||
    (words.some((word) => NO_WORDS.has(word) || NEGATED.test(word)) &&
      !words.some((word) => YES_WORDS.has(word)))
  )
}

/** Only affirms or denies what the question asks: "Yes", or "Yes, it is broken". */
function isPolar(item: string, question: string) {
  const asked = terms(question)
  return (
    polarity(item) !== null &&
    [...terms(item)].every(
      (word) =>
        YES_WORDS.has(word) ||
        NO_WORDS.has(word) ||
        NO_ENDINGS.has(word) ||
        holds(asked, word)
    )
  )
}

const isDenial = (item: string) => polarity(item) === "no"

/** The answer without "I'm not sure", so "not sure, maybe a star" is read as "maybe a star". */
const withoutDoubt = (answer: string) => plain(answer).replace(UNSURE, " ")

export function isUnsure(answer: string) {
  if (wordsOf(answer).length === 0) return true
  const rest = withoutDoubt(answer)
  return rest !== plain(answer) && terms(rest).size === 0
}

/** "two train tickets" may be answered "train ticket", so small counts are optional. */
const isCount = (word: string) =>
  /^\d+$/.test(word) ? Number(word) <= 10 : (NUMBER_WORDS.get(word) ?? 99) <= 10

/**
 * Whether an accepted answer is one that anybody would try: left or right, big or small, yes or
 * no, or something that the question itself names. Then a right answer says very little.
 */
export function isObvious(detail: HiddenDetail) {
  const asked = terms(detail.question)
  const everyday = (word: string) =>
    sideOf(word) !== undefined || SIZE_WORD.test(word) || stems(word).some((stem) => EVERYDAY.has(stem))
  const saysNothing = (word: string) =>
    PART_WORD.test(word) || [...terms(word)].every(
      (term) => FILLER.has(term) || GENERIC.has(term) || SIDES.has(term) || holds(asked, term)
    )
  return detail.answers.some((item) => {
    // A typed yes or no is noticed when the answer is compared, because "yes, a star" says more.
    if (detail.kind !== "choice" && (isDenial(item) || isPolar(item, detail.question))) return false
    const words = wordsOf(item)
    return (
      words.every((word) => everyday(word) || saysNothing(word)) &&
      words.some((word) => everyday(word) || !isStopWord(word))
    )
  })
}

/** The kind of a question, but a text question that asks for a plain colour or number is one. */
export function answerKind(detail: HiddenDetail) {
  if (detail.kind !== "text") return detail.kind
  const asked = terms(detail.question)
  const plainly = (item: string, names: (word: string) => boolean) =>
    [...terms(item)].every((word) => names(word) || FILLER.has(word) || holds(asked, word))
  if (detail.answers.some((item) =>
    colorsOf(item).length > 0 && plainly(item, (word) => colorsOf(word).length > 0)))
    return "color"
  if (detail.answers.some((item) =>
    numbers(item).size > 0 && plainly(item, (word) => /^\d+$/.test(word))))
    return "number"
  return "text"
}

/** What an answer must contain: its words, minus those the question already gives away. */
function required(answer: string, question: string, read: typeof terms) {
  const all = [...read(answer)]
  const specific = all.filter(
    (word) => !SIZES.has(word) && !isCount(word) && !YES_WORDS.has(word)
  )
  const asked = read(question)
  return (specific.length > 0 ? specific : all).filter(
    (word) => !holds(asked, word)
  )
}

/** How to read the expected answer, and how to read what somebody wrote. */
const readers = [
  [terms, terms],
  [spelled, written],
] as const

/** Every value a number answer covers, as ranges: "2 to 4" covers three. */
function rangesOf(text: string) {
  const digits = plain(text).replace(/[\p{L}\p{M}]+/gu, (word) =>
    String(NUMBER_WORDS.get(word) ?? word)
  )
  const ranges = [
    ...digits.matchAll(/(\d+)\s*(?:-|–|—|to|සිට|முதல்)\s*(\d+)/gu),
    ...digits.matchAll(/between\s+(\d+)\s+and\s+(\d+)/gu),
  ]
    .map(([, from, to]) => [Number(from), Number(to)])
    .filter(([from, to]) => from < to)
  const single = [...numbers(text)]
    .map(Number)
    .filter((value) => !ranges.some(([from, to]) => from <= value && value <= to))
  return [...ranges, ...single.map((value) => [value, value])]
}

/**
 * How many answers a text names. Every known thing beyond the accepted answer is another
 * guess. A colour, number, place or size only is one if the answer has that kind too, and a
 * sentence may hold one word the app does not know, because people add such details. `offers`
 * counts that word too.
 */
function countGuesses(detail: HiddenDetail, answer: string) {
  const accepted = new Set(
    detail.answers.flatMap((item) => [...terms(item), ...spelled(item)])
  )
  const kinds = new Set([...accepted].map(kindOf))
  const asked = terms(detail.question)
  const said = [...terms(answer)].filter((word) => {
    const kind = kindOf(word)
    return (
      (kind === null || kind === "thing" || kinds.has(kind)) &&
      !FILLER.has(word) &&
      !GENERIC.has(word) &&
      !(WRITING.has(word) && !holds(accepted, word)) &&
      !holds(asked, word, true)
    )
  })
  const extra = said.filter(
    (word) =>
      !holds(accepted, word, true) &&
      // The halves of "spider man" are not extra words beside "spiderman".
      !(word.length > 2 && [...accepted].some((other) => other.includes(word)))
  )
  const isList = LISTED.test(plain(answer)) || !wordsOf(answer).some(isStopWord)
  const storyWord = !isList && extra.some((word) => kindOf(word) === null)
  const accurate = said.length > extra.length ? 1 : 0
  const bothSides = detail.answers.some((item) => sidesOf(item, answer).both) ? 1 : 0
  const offers = Math.max(1 + bothSides, accurate + extra.length)
  return { offers, guesses: Math.max(1, storyWord ? offers - 1 : offers) }
}

export type Comparison = {
  right: boolean
  /** Not right, and it says something else: another colour, another number, no for yes. */
  contradicts: boolean
  /** How many separate guesses the answer contains: "red or blue" is two. */
  guesses: number
  /** Everything the answer could be read as offering. Never less than `guesses`. */
  offers: number
  /** Right by a plain yes, no or nothing, which is easy to guess. */
  yesNo: boolean
}

/** Whether an answer matches one of the accepted answers. */
export function compareAnswer(
  detail: HiddenDetail,
  text: string
): Comparison {
  const right = (guesses: number, offers = guesses, yesNo = false): Comparison => ({
    right: true, contradicts: false, guesses, offers, yesNo,
  })
  const notRight = (contradicts: boolean, guesses: number): Comparison => ({
    right: false, contradicts, guesses, offers: guesses, yesNo: false,
  })

  if (detail.kind === "choice") {
    // The claimant picked a fixed option, so "A+" and "A-" must stay different.
    const exact = (value: string) =>
      value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()
    return exact(detail.answers[0]) === exact(text) ? right(1) : notRight(true, 1)
  }
  const answer = withoutDoubt(text)

  if (detail.kind === "number") {
    const ranges = rangesOf(answer)
    const covers = ranges.reduce((sum, [from, to]) => sum + to - from + 1, 0)
    return detail.answers.some((item) =>
      [...numbers(item)].some((value) =>
        ranges.some(([from, to]) => from <= Number(value) && Number(value) <= to)
      )
    )
      ? right(covers)
      : notRight(ranges.length > 0, Math.max(1, covers))
  }

  if (detail.kind === "color") {
    const given = colorsOf(answer)
    let shared = false
    for (const item of detail.answers) {
      const expected = colorsOf(item)
      const named = expected.filter((color) => given.includes(color)).length
      if (named > 0 && named === expected.length)
        return right(given.length - named + 1)
      shared ||= named > 0
    }
    if (given.length > 0) return notRight(!shared, given.length)
  }

  const { guesses, offers } = countGuesses(detail, answer)
  const given = terms(answer)
  const denied = polarity(answer) === "no"
  let shared = false
  let contradicts = false
  // Kept for last, because "yes, a star" may also match a more telling answer.
  let yesNo = false
  for (const item of detail.answers) {
    if (isDenial(item)) {
      yesNo ||= denies(answer)
      contradicts ||= polarity(answer) === "yes" || namesSomething(detail, answer)
      continue
    }
    if (isPolar(item, detail.question)) {
      yesNo ||= polarity(answer) === "yes"
      contradicts ||= denied
      continue
    }
    if (sameLetters(item, answer)) return right(1)
    if (denied) {
      contradicts = true
      continue
    }
    const share = (loose: boolean) =>
      Math.max(
        ...readers.map(([expect, read]) =>
          covered(required(item, detail.question, expect), read(answer), loose)
        )
      )
    const other = sidesOf(item, answer).wrong || (["color", "number"] as const).some((kind) =>
      clashes(terms(item), given, kind)
    )
    if (share(detail.kind === "color") >= COVERAGE && !other) return right(guesses, offers)
    shared ||= share(true) > 0
  }
  if (yesNo) return right(1, 1, true)
  if (!contradicts && !shared) {
    const asked = terms(detail.question)
    const [expected, said] = [terms(detail.answers.join("\n")), given].map((words) =>
      [...words].filter((word) => !holds(asked, word))
    )
    contradicts = (["color", "number", "thing"] as const).some((kind) =>
      clashes(expected, said, kind)
    )
  }
  return notRight(contradicts && !shared, guesses)
}

/** Names an item or a mark that the question does not mention, where nothing was expected. */
function namesSomething(detail: HiddenDetail, answer: string) {
  const asked = concepts(detail.question)
  return concepts(answer).some(
    ({ kind, term }) =>
      (kind === "feature" || kind === "item") &&
      kindOf(term) === "thing" &&
      !(kind === "item" && asked.some((other) => other.term === term))
  )
}

/** Whether a plain yes, no or nothing is one of the accepted answers. */
export function isYesNo(detail: HiddenDetail) {
  return (
    detail.kind !== "choice" &&
    detail.answers.some(
      (item) => isDenial(item) || isPolar(item, detail.question)
    )
  )
}

/** Whether these texts alone would let a reader give an accepted answer. */
export function revealsAnswer(detail: HiddenDetail, texts: string[]) {
  const text = texts.join("\n")
  return detail.answers.some((item) => {
    if (isPolar(item, detail.question)) return false
    if (detail.kind === "number") {
      const shown = numbers(text)
      return [...numbers(item)].some((value) => shown.has(value))
    }
    if (detail.kind === "color") {
      const expected = colorsOf(item)
      const shown = colorsOf(text)
      if (expected.length)
        return expected.every((color) => shown.includes(color))
    }
    return readers.some(
      ([expect, read]) =>
        covered(required(item, detail.question, expect), read(text)) >= COVERAGE
    )
  })
}

/** Whether the question already contains its own answer. */
export function questionGivesAway(detail: HiddenDetail) {
  if (detail.kind === "number" || detail.kind === "color")
    return revealsAnswer(detail, [detail.question])
  return detail.answers.some(
    (item) =>
      !isPolar(item, detail.question) &&
      terms(item).size > 0 &&
      required(item, detail.question, terms).length === 0
  )
}

/**
 * Whether an answer contains enough of what the shown texts do not: naming only the public
 * half of "red star" is no proof.
 */
export function addsToPublic(
  detail: HiddenDetail,
  answer: string,
  texts: string[]
) {
  if (detail.kind !== "text") return true
  const text = texts.join("\n")
  return detail.answers.some(
    (item) =>
      sameLetters(item, answer) ||
      readers.some(([expect, read]) => {
        const shown = read(text)
        const secret = required(item, detail.question, expect).filter(
          (word) => !holds(shown, word)
        )
        return covered(secret, read(answer), true) >= 0.5
      })
  )
}

/**
 * Whether the claimant's own earlier words state the answer about the same part of the item.
 * "Black wallet with a red lining" proves a red lining, not a black one. `others` are their
 * other earlier reports: together with this one they may not name several answers.
 */
export function statedBefore(
  detail: HiddenDetail,
  texts: string[],
  others: string[] = []
) {
  const itemWords = new Set(
    concepts(detail.question).flatMap(({ kind, term }) =>
      kind === "item" ? [term] : []
    )
  )
  const answerWords = terms(detail.answers.join("\n"))
  const context = [...terms(detail.question)].filter(
    (word) =>
      !GENERIC.has(word) &&
      !SIZES.has(word) &&
      !itemWords.has(word) &&
      !answerWords.has(word)
  )
  const aboutThisPart = (from: string[]) =>
    from
      .flatMap((text) => text.split(/[.!?;,\n]+|\s(?:and|with|but)\s/u))
      .filter((clause) => {
        const words = terms(clause)
        return (
          context.length === 0 ||
          context.some((word) => holds(words, word, true))
        )
      })
  const clauses = aboutThisPart(texts)
  return (
    !namesSeveral(detail, [...clauses, ...aboutThisPart(others)].join("\n")) &&
    clauses.some(
      (clause) => terms(clause).size <= 15 && revealsAnswer(detail, [clause])
    )
  )
}

/** A report that names many answers to one question was written to match anything. */
function namesSeveral(detail: HiddenDetail, text: string) {
  if (detail.kind === "choice")
    return (
      detail.options.filter((option) =>
        revealsAnswer({ ...detail, answers: [option] }, [text])
      ).length > 1
    )
  if (detail.kind === "color") return new Set(colorsOf(text)).size >= GUESS_LIST
  if (detail.kind === "number") return numbers(text).size >= GUESS_LIST
  return countGuesses(detail, text).guesses >= GUESS_LIST
}
