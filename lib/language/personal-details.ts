/**
 * Finds personal details in text that everyone on campus can read. Rules only, no model.
 * `sure` finds are refused by the forms. The others may be harmless, so staff look at them.
 */
export type PersonalKind = "phone" | "nic" | "id-number" | "email" | "card" | "link" | "name" | "account"
export type PersonalDetail = {
  kind: PersonalKind
  /** The words to take out, as typed. */
  part: string
  sure: boolean
}

const TAMIL_ZERO = 0x0be6
const SINHALA_ZERO = 0x0de6

/** One spelling for full-width letters, invisible characters and Sinhala and Tamil digits. */
function plain(text: string) {
  return text
    .slice(0, MAX_CHECKED_TEXT)
    .normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/gu, "")
    .replace(/[\u0BE6-\u0BEF\u0DE6-\u0DEF]/gu, (digit) => {
      const code = digit.charCodeAt(0)
      return String(code - (code < SINHALA_ZERO ? TAMIL_ZERO : SINHALA_ZERO))
    })
    .replace(/[\u2010-\u2015\u2212]/gu, "-")
}

/** Longer than any public text. The forms check the length first, this keeps the rules quick everywhere. */
export const MAX_CHECKED_TEXT = 500

const digitsOf = (text: string) => text.replace(/\D/g, "")

/** Day of birth in a NIC: 1 to 366, plus 500 for women. */
const birthDay = (day: number) => (day >= 1 && day <= 366) || (day >= 501 && day <= 866)

/** The check digit of bank cards. */
function luhn(digits: string) {
  let sum = 0
  for (let place = 0; place < digits.length; place++) {
    const digit = Number(digits.at(-1 - place)) * (place % 2 ? 2 : 1)
    sum += digit > 9 ? digit - 9 : digit
  }
  return sum % 10 === 0
}

/** "08-12-2026 10.30", "04-12-26 09.30", "08-12 08.30" and "09.30 10.45 12" have as many digits as a phone number. */
const startsWithTime =
  /^\d{1,2}[./ -]\d{1,2}[./ -](?:19|20)\d\d|^[0-3]?\d[./-][01]?\d[./-]\d\d +[0-2]?\d[.:]\d\d|^[0-3]?\d[./-][01]?\d +[0-2]?\d[.:][0-5]\d(?!\d)|^\d{1,2}[.:]\d\d\b/

/** Sizes, such as pens of "0.1 0.2 0.3 0.5 0.8". */
const onlySizes = /^\d\.\d(?: +\d\.\d)+$/

/** A date, or a year with a month or another year, such as an intake of "2024/2025". */
const dates =
  /(?<!\d)(?:(?:19|20)\d\d[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)?\d\d|(?:19|20)\d\d[-/.](?:19|20)?\d{1,2})(?![-/.]?\d)/g

/** A purse often holds an ID card and cash: "NIC, Rs 15000", "NIC 15000". */
const isMoney = (part: string) =>
  /\b(?:rs|lkr|usd|cash|money|mudal|salli)\b/i.test(part) || /^\d{3,4}00$/.test(digitsOf(part))

/** Book numbers start with 0 or end in X, like phone numbers and NICs. */
const afterIsbn = /isbn[^\p{L}]*$/iu

const isPhone = (part: string, before: string) =>
  !startsWithTime.test(part) && !onlySizes.test(part) && !afterIsbn.test(before) && !/\d-$/.test(before)

/** Sri Lankan mobile and area codes. Without one it is often a serial number or a bag tag. */
const hasAreaCode = (part: string) =>
  /^(?:7[0-8]|11|2[1-7]|3[1-8]|4[157]|5[1-7]|6[3-7]|81|91)/.test(digitsOf(part).slice(-9))

// Sinhala and Tamil write the case ending on the number: "0771234567ට", "0771234567ta". So their
// letters may touch a number. Any other Latin letter there often means a serial number.
const ENDING = "(?:ekata|eken|eka|eke|ta|[ieu]?k?ku)?(?![\\p{Script=Latin}\\p{N}])"
const endsHere = new RegExp("^" + ENDING, "iu")
const startsHere =
  /(?:^|[^\p{Script=Latin}])(?:call|tel|phone|mobile|mob|whatsapp|wa|sms|text|contact|number|no|nic|id)?$/iu
const standsAlone = (_: string, before: string, after: string) => startsHere.test(before) && endsHere.test(after)

const SEP = "[ .()-]{0,3}"
const START = "(?<![\\p{Script=Latin}\\p{N}])"
const END = `(?=${ENDING})`
const localPhone = `(?:\\(?(?:\\+|00)?94${SEP}0?|\\(?0)${SEP}[1-9](?:${SEP}\\d){8}`

type Check = (part: string, before: string, after: string) => boolean
type Rule = {
  kind: PersonalKind
  pattern: RegExp
  sure: boolean | Check
  /** False for text that only looks like this. */
  fits?: Check
}

const cardShape = /^(?:4|5[1-5]|2[2-7]|35|6(?:011|2|5))\d+$|^3[47]\d{13}$/

// Each pattern must stay quick on any text: a part of open length may only start where the
// character before it cannot belong to the same part.
const rules: Rule[] = [
  { kind: "email", pattern: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu, sure: true },
  { kind: "link", pattern: /(?:(?<![a-z0-9+-])[a-z0-9+-]+:\/\/|\bwww\.)[^\s<>]+/giu, sure: true },
  { kind: "link", pattern: /(?<![a-z0-9.-])[a-z0-9.-]+\.(?:com|lk|net|org|io|me|ly|gl|co|info|app|xyz|site|shop|online|link|page|store)\/[^\s<>]+/giu, sure: true },
  {
    kind: "card",
    pattern: /(?<!\p{N})\d(?:[ -]?\d){14,15}(?!\p{N})/gu,
    sure: (part, before, after) => luhn(digitsOf(part)) && standsAlone(part, before, after),
    fits: (part) => cardShape.test(digitsOf(part)),
  },
  {
    kind: "nic",
    pattern: new RegExp(`(?<!\\p{N})\\d{2}[ -]?\\d{3}[ -]?\\d{4}[ -]?[vx]${END}`, "giu"),
    sure: (part, before, after) => birthDay(Number(digitsOf(part).slice(2, 5))) && standsAlone(part, before, after),
    fits: (_, before) => !afterIsbn.test(before),
  },
  {
    kind: "nic",
    pattern: /(?<!\p{N})(?:19[2-9]\d|200\d|201[0-2])[ -]?\d{3}[ -]?\d{4}[ -]?\d(?!\p{N})/gu,
    sure: standsAlone,
    fits: (part) => birthDay(Number(digitsOf(part).slice(4, 7))),
  },
  {
    kind: "phone",
    pattern: new RegExp(`(?<!\\p{N})${localPhone}(?!\\p{N})`, "gu"),
    sure: (part, before, after) => hasAreaCode(part) && standsAlone(part, before, after),
    fits: isPhone,
  },
  { kind: "phone", pattern: new RegExp(`\\+${SEP}[1-9](?:${SEP}\\d){8,14}(?!\\p{N})`, "gu"), sure: true },
  // Rare signs between the usual groups: "077/1234567", "077_123_4567".
  {
    kind: "phone",
    pattern: new RegExp(`${START}(?:94|0)[/_, .-]{0,2}\\d{2}[/_, .-]{1,2}\\d{3}[/_, .-]{0,2}\\d{4}${END}`, "giu"),
    sure: false,
    fits: isPhone,
  },
  // Without the 0 it can also be a serial number.
  { kind: "phone", pattern: new RegExp(`${START}7[0-8](?:[ -]?\\d){7}${END}`, "giu"), sure: false },
  { kind: "id-number", pattern: new RegExp(`\\b(?:[a-z]{2}[- ])?[a-z]{4,12}[- ]?\\d{2}\\.?\\d[fp][-_ /]?\\d{2,4}${END}`, "giu"), sure: (part) => !/[a-z][- ]\d/i.test(part) || /hnd|hdse|dse/i.test(part) },
  { kind: "id-number", pattern: new RegExp(`\\b(?:it|bm|en|se|cs|hs)\\d{8}${END}`, "giu"), sure: true },
  {
    kind: "id-number",
    pattern: /(?:\b(?:student|index|registration|reg|enrol?lment|admission|staff|employee|identity|passport)[ .]{0,3}(?:card[ .]{0,3})?(?:id|no|number|#)|\b(?:id|nic|passport)(?:[ .]{0,3}(?:no|number|#))?|(?:ශිෂ්ය|හැඳුනුම්පත්|ලියාපදිංචි) {0,3}අංකය?|(?:மாணவர்|அடையாள|பதிவு) {0,3}எண்)[ .:#-]{0,5}(?!(?:on|in|at|by|from|near|with|and|of) )(?:[a-z]{1,8}[-/ ]?)?\d[a-z0-9]*(?:[-/.][a-z0-9]+)*/giu,
    sure: true,
    fits: (part) => digitsOf(part.replace(dates, " ")).length >= 5 && !isMoney(part),
  },
  { kind: "id-number", pattern: /\bN\d{7}\b/gu, sure: false },
  { kind: "email", pattern: /(?<![\w.])[\w.]+ {0,3}(?:[([]at[)\]]| at |@) {0,3}(?:gmail|yahoo|hotmail|outlook|icloud)\b/giu, sure: false },
  { kind: "link", pattern: /(?<![a-z0-9-])[a-z0-9-]{2,}\.(?:com|lk|net|org|xyz|shop|online|site|info)\b/giu, sure: false },
  { kind: "link", pattern: /(?<![a-z0-9-])[a-z0-9-]{2,} dot (?:com|lk|net|org)\b/giu, sure: false },
  { kind: "account", pattern: /\b(?:insta(?:gram)?|ig|fb|facebook|telegram|tiktok|snap(?:chat)?|twitter)(?: (?:id|is|name|user(?:name)?))*(?:(?: ?[:@-] ?| is )@?[a-z0-9._]{3,}| [a-z0-9]+[._][a-z0-9._]+)/giu, sure: false },
  {
    kind: "name",
    pattern: /\b(?:[Bb]elong(?:s|ing)? to|[Nn]ame(?:d)?(?: on (?:it|the \w{1,20}))?(?: is|:)|[Oo]wner(?:'s name)?(?: is|:)|[Ii]n the name of)\s{1,3}(?:(?:Mr|Mrs|Miss|Ms|Dr)\.? )?\p{Lu}\p{Ll}+(?: \p{Lu}[\p{Ll}.]*)*/gu,
    sure: false,
  },
  {
    kind: "name",
    pattern: /\b(?:[Cc]ard|[Ll]icen[cs]e|[Pp]assport|ID|NIC|[Cc]ertificate) of (?:(?:Mr|Mrs|Miss|Ms|Dr)\.? )?\p{Lu}[\p{Ll}.]*(?: \p{Lu}[\p{Ll}.]*)+/gu,
    sure: false,
  },
  { kind: "name", pattern: /^\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+(?= (?:has )?(?:lost|left|forgot) (?:his|her) )/gu, sure: false },
]

/** Names of places and organisations that follow "card of" or "belongs to" as well. */
const notAPerson =
  /\b(?:NIBM|University|College|School|Institute|Bank|Ceylon|Lanka|Colombo|Kandy|Galle|Library|Faculty|Department|Computing|Engineering|Science|Business|Design|Languages?|Club|Society|Company|Insurance|Hospital|Council|Office|Batch|Block|Ministry)\b/

const numberWords = "zero|oh|one|two|three|four|five|six|seven|eight|nine"
const spokenNumber = new RegExp(`${START}(?:(?:${numberWords}|\\d)[ ,.-]{0,3}){9,20}${END}`, "giu")

const disguised = new RegExp(START + localPhone + END, "giu")

/** Phone numbers written as words, or with letters for digits: "O77 l23 4567". */
function disguisedPhones(text: string) {
  const found: string[] = []
  const swapped = text.replace(/(?<=[\d .-][Oo]{0,8}|^)[Oo](?=[\d .-]|[Oo]{0,8}\d)|(?<=\d)[lI|]|[lI|](?=\d)/gu, (letter) =>
    /o/i.test(letter) ? "0" : "1"
  )
  for (const { 0: part, index } of swapped.matchAll(disguised))
    if (isPhone(part, text.slice(0, index))) found.push(text.slice(index, index + part.length))
  for (const [part] of text.matchAll(spokenNumber)) {
    const names = numberWords.split("|")
    const digits = part.toLowerCase().replace(new RegExp(numberWords, "g"), (word) =>
      String(word === "oh" ? 0 : names.indexOf(word) - Number(names.indexOf(word) > 0))
    )
    if (/[a-z]/i.test(part) && digitsOf(digits).length >= 9) found.push(part)
  }
  return found
}

export function personalDetails(text: string): PersonalDetail[] {
  const read = plain(text)
  let rest = read
  const found: PersonalDetail[] = []
  for (const { kind, pattern, sure, fits } of rules) {
    // Each part is reported once, by the first rule that knows it.
    rest = rest.replace(pattern, (...match) => {
      const part = match[0] as string
      const start = match.findLast((value) => typeof value === "number") as number
      const before = rest.slice(Math.max(0, start - 30), start)
      const after = rest.slice(start + part.length, start + part.length + 30)
      if ((fits && !fits(part, before, after)) || (kind === "name" && notAPerson.test(part))) return part
      found.push({
        kind,
        part: part.replace(/(?<![\s.,;:)\]])[\s.,;:)\]]+$/u, ""),
        sure: typeof sure === "function" ? sure(part, before, after) : sure,
      })
      return " ; "
    })
  }
  for (const part of disguisedPhones(rest)) found.push({ kind: "phone", part, sure: false })
  return found
}
