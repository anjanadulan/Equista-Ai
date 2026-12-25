/**
 * Rules for the public text of a listing. They run on our server and send nothing anywhere.
 * `clear` words hide a listing until staff look at it. `unclear` ones only ask staff to look,
 * because they also have an innocent use. No native speaker has checked the Sinhala and Tamil
 * words yet: see docs/translation-review.md.
 *
 * Left out on purpose, because students write them about lost things: "kariya" (black in Tamil),
 * "badu" (goods), "redda" (cloth), "puka" (a kind of shell), "oththa" (single, as in one earring),
 * "sunni", "demala" (Tamil), "balla" (dog), "mayir" (hair), "பொறுக்கி" (picked up).
 */
import { MAX_CHECKED_TEXT, personalDetails, type PersonalKind } from "./personal-details.ts"

/** Change it whenever a rule or a word changes. It is stored with every check. */
export const LISTING_RULES_VERSION = "rules-4"

export type ListingReason = PersonalKind | "insult" | "threat" | "sexual" | "selling" | "other"
export type ListingOutcome = "clear" | "flagged" | "hidden"
export type ListingCheck = { outcome: ListingOutcome; reasons: ListingReason[] }

type Words = { clear: string[]; unclear: string[] }

const list = (text: string) => text.split(",").map((word) => word.trim()).filter(Boolean)

/** A star stands for any further letters. */
const WORDS: Record<"insult" | "threat" | "sexual", Words> = {
  insult: {
    clear: list(`
      *fuck*, fcking, bitch*, asshole*, arsehole*, bastard*, cunt*, whore*, slut*, faggot*, nigger*, nigga*,
      dickhead*, shithead*, skank*, wanker*, kill yourself, son of a bitch,
      huththa*, huththo*, huththi*, hukanna, hukanawa, hukana, hukapan, hukapalla, pakaya*, pakayo, pako, pakoo, ponnaya, ponnayo, ponnayek,
      wesi, wesiye, wesige, vesi, vesige, wesiyek, vesiyek, wesawi, para demala*,
      හුත්ත*, හුත්තා*, හුත්ති*, හුකන*, හුකන්න, හුකප*, පකයා*, පකයෝ, පකය, පකෝ, පොන්නය*, පොන්නයෝ, වේසි*, වේසියේ*, කැරියා, කැරියෝ, කැරියෙක්, පර දෙමළ*,
      punda, pundai, pundamavane, pundamavan, thevidiya*, thevadiya*, thevdiya*, thevudiya*, koothi, ngotha, ngommala,
      புண்டை*, கூதி, தேவடியா*, தேவிடியா*, ஓத்தா, ஙோத்தா
    `),
    unclear: list(`
      kys, fck, idiot*, stupid, pathetic, moron*, dumbass, shit, shitty, bullshit, ass, dick, fuk, thief, thieves, loser*, scumbag,
      modaya*, modayek, modayo, pissek, pissu kariya, hora, horek, horu, horekta, hora haththa, moda haththa, gon haraka, thakkadiya*, balli, sakkili*, paraya, parayo, hambaya*, keriya, keriyo, kariyo, hutto, hutta,
      මෝඩයා*, මෝඩයෙක්, මෝඩයෝ, මෝඩයො, පිස්සෙක්, හොරා, හොරෙක්, හොරු, තක්කඩියා*, තක්කඩියෙක්, බැල්ලි*, බල්ලෝ, මෝඩ හැත්ත*, හොර හැත්ත*, සක්කිලි*, ගොන් හරකා, හම්බයා*,
      muttal, muttaal, thirudan, naaye, naye, payale, paiyale, loosu, ayokkiyan, saniyan, saniyane,
      முட்டாள்*, திருடன்*, திருடர்கள், நாயே, நாய்ப்பயல*, பயலே, திருட்டுப் பயல*, லூசு, அயோக்கியன்*, சனியனே, மடையன்
    `),
  },
  threat: {
    clear: list(`
      konnuduven, konnuruven, kolluven, konniduven,
      கொன்னுடுவேன், கொன்றுவிடுவேன், கொல்லுவேன், கொல்வேன், கொன்னுருவேன், கொலை செய்வேன்
    `),
    unclear: list(`
      you will regret, u will regret, watch your back, you will pay for, rape, bomb threat, i know where you live, beaten up, beat up,
      maranawa, marenawa, maranna, මරනවා, මරන්න, මරලා දානවා, gahanawa umbata, kakul kada*, atha kada*, කකුල් කඩ*, අත කඩ*, kaiya oda*, kaala oda*, கையை உடை*, காலை உடை*, kola pannuven, கொலை பண்ணுவேன்
    `),
  },
  sexual: {
    clear: list(`
      porn, porno, pornhub, pornstar, blowjob*, handjob*, send nudes, nude pic*, nude photo*, nude video*, hot girls, sex video*, sex chat, call girl*, escort service*, horny,
      wal katha, wal video*, වල් කතා*, වල් වීඩියෝ*, ලිංගික සේවා*, செக்ஸ் வீடியோ*, ஆபாச வீடியோ*, ஆபாச படம்*, abasa padam
    `),
    unclear: list(`
      sex, sexy, nudes, boobs, penis, vagina, dildo, pussy, cock, blue film*, ලිංගික, සෙක්ස්, செக்ஸ், ஆபாச*
    `),
  },
}

/** Titles, brands and everyday phrases that contain a word from the lists. */
const INNOCENT = list(`
  sex education, sex and the city, opposite sex, kill bill, book thief, lightning thief, identity thief, idiots guide, idiot s guide, 3 idiots, three idiots,
  moby dick, philip k dick, dick smith, dick francis, dick bruna, cock brand, shuttle cock, pussy cat, pussycat dolls, hora yathur*, හොර යතුර*, badass
`)

/** Words of somebody who offers something. With a price or another sign it is an advert. */
const OFFERS = [
  "(?<!not )for sale", "^selling", "(?<!not )negotiable", "double your money", "selling my", "price (?:is )?negotiable", "negotiable price",
  "buy now", "order now", "place your order*", "to order (?:call|contact|whatsapp|now)", "island ?wide delivery", "bet now", "quick loans?", "easy loans?",
  "we do (?:your )?assignments?", "assignments? (?:help|service|writing service)",
  "w?v?ikunanna", "[wv]ikin[ie]+mata", "[wv]ikunanawa", "විකුනන්න", "විකිනීමට", "විකිනීමට ඇත", "විකුනනවා", "ඇනවුම් කරන්න", "ඇනවුම් කිරීමට",
  "vi[rtl]pana?i+kk?u", "vi[rt]panaikku", "vi[rtk]kiren", "vikka", "விற்பனைக்கு", "விற்பனை செய்*", "விற்கிறேன்", "விற்கப்படும்",
]
/** Also on receipts, stickers, bus passes and parcels, or about a rented room. They only ask staff to look. */
const HINTS = [
  "for rent", "(?:im|i am|we are|now) selling", "(?:we|i) sell", "earn (?:money|cash|rs|lkr|\\d+)", "per month", "boarding rooms?", "final year projects", "crypto", "forex", "betting", "wholesale", "best price", "lowest price", "free delivery", "cash on delivery", "special offer", "limited offer", "\\d+ percent off",
  "work from home", "part time jobs?", "join our team", "inbox me", "dm (?:me|us|for)", "whatsapp (?:me|us) (?:for|to)",
  "aduma mila*", "adu milata", "අඩු මිලට", "අඩුම මිල*", "කුලියට(?! ගත්)", "kuliyata(?! gat)", "(?:මසකට|masekata|masakata) (?:රු |rs )?\\d+",
  "வாடகைக்கு(?! (?:இருக்கும்|எடுத்த))", "va+da[gk]aikk?u(?! (?:irukk|edutt?h?a))", "மாதம் \\d+", "குறைந்த விலை*", "ஆர்டர் செய்*", "இலவச டெலிவரி",
]
const PRICE = /(?:^| )(?:rs|lkr|usd|රු|රුපියල්|ரூ|ரூபாய்|price|mila|මිල|விலை|vilai) ?\d|(?:^| )\d+k?(?: \d{3})? ?(?:rs|lkr|rupees|රු|රුපියල්|ரூ|ரூபாய்)(?= |$)/u

/** A book that students own, with a word from the lists in its name. */
const BOOK = /subtle art of not giving a \S+/gi

const PERSON = "(?:you|u|ya|him|her|them)"
const THREATS = [
  `(?:i|we)(?: will| ll| am going to| are going to| gonna)? (?:kill|murder|stab|rape|shoot|strangle) ${PERSON}`,
  `(?:ill|im going to|im gonna|will|gonna) (?:kill|murder|stab|rape|shoot|strangle|beat|hurt) ${PERSON}`,
  `(?:break|smash) (?:your|ur|his|her) (?:face|legs?|head|bones|neck)`,
  "(?:you|u) (?:will|are going to|gonna) die",
  "(?:you are|youre|u r|ur) dead",
  "(?:umba|umbawa|uba|ubawa|tho|thowa|thova|oyawa|ohoma un)(?: [^ ]+){0,2} (?:maranawa|marenawa|maranna|marala)",
  "(?:උඹ|උඹව|තෝ|තෝව|ඔයාව|උන්ව)(?: [^ ]+){0,2} (?:මරනවා|මරන්න|මරලා|මරමි)",
  "(?:உன்னை|உன்ன|அவனை)(?: [^ ]+){0,2} (?:கொல்[^ ]*|கொன்[^ ]*|கொலை)",
  "unn?ai? (?:kolla|konn|kolluv)[^ ]*",
]

const LOOKALIKES: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ѕ: "s", к: "k",
}
const LEET: Record<string, string> = {
  "@": "a", $: "s", "!": "i", 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t",
}

/** Lower case, no accents or invisible characters, and one letter for Sinhala pairs that people swap. */
function fold(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/gu, "")
    .replace(/['\u2018\u2019`]/gu, "")
    .toLowerCase()
    .replace(/[\u00C0-\u017F]/gu, (letter) => letter.normalize("NFD")[0])
    .replace(/[а-яіѕ]/gu, (letter) => LOOKALIKES[letter] ?? letter)
    .replaceAll("ණ", "න")
    .replaceAll("ළ", "ල")
}

/** Single words. "fuuuuck" is as clear with three letters, and long runs would make the patterns slow. */
const spaced = (text: string) =>
  (text.match(/[\p{L}\p{M}]+|\p{N}+/gu)?.join(" ") ?? "").replace(/([a-z])\1{3,}/g, "$1$1$1")

/** The text as single words, and once more with the usual tricks undone: "sh1t", "a$$hole", "f.u.c.k". */
function readings(text: string) {
  const folded = fold(text).replace(/(\d)[.,](?=\d{3})/g, "$1").replaceAll("%", " percent ").replaceAll("/=", " rs ")
  const symbols = folded.replace(/[a-z@$!0-9]{4,}/g, (token) => {
    const letters = token.replace(/[^a-z]/g, "").length
    return letters > token.length - letters ? token.replace(/[@$!0-9](?=[a-z@$!0-9])/g, (sign) => LEET[sign] ?? sign) : token
  })
  const joined = folded.replace(
    /(?<![\p{L}\p{N}])[a-z](?:[\s._*-]+[a-z](?![\p{L}\p{N}])){2,}/gu,
    (letters) => letters.replace(/[^a-z]/g, "")
  )
  return [folded, symbols, joined].map(spaced)
}

/** "fuuuck" is still the word. Latin letters may repeat, and a star stands for more letters. */
const spelled = (word: string) =>
  fold(word)
    .replace(/[a-z]/g, "$&+")
    .replaceAll("*", "[\\p{L}\\p{M}]*")
const anyOf = (patterns: string[]) => new RegExp(`(?:^| )(?:${patterns.join("|")})(?= |$)`, "u")

const innocent = new RegExp(`(?:^| )(?:${INNOCENT.map(spelled).join("|")})(?= |$)`, "gu")
const signs = (phrases: string[]) =>
  new RegExp(`(?:^| )(?:${phrases.map((phrase) => phrase.replace(/\*$/, "[^ ]*")).join("|")})(?= |$)`, "gu")
const offers = signs(OFFERS)
const hints = signs(HINTS)
const matchers = Object.entries(WORDS).flatMap(([reason, { clear, unclear }]) => [
  { reason: reason as ListingReason, sure: true, pattern: anyOf([...clear.map(spelled), ...(reason === "threat" ? THREATS : [])]) },
  { reason: reason as ListingReason, sure: false, pattern: anyOf(unclear.map(spelled)) },
])

/** English words of four letters or more, for "f*ck" and "sh#t". */
const maskable = Object.entries(WORDS).flatMap(([reason, { clear, unclear }]) =>
  [clear, unclear].flatMap((words, index) =>
    words
      .map((word) => word.replaceAll("*", ""))
      .filter((word) => /^[a-z]{4,}$/.test(word))
      .map((word) => ({ reason: reason as ListingReason, sure: index === 0, word }))
  )
)

function maskedWords(text: string) {
  return (fold(text).match(/(?<![a-z])[a-z]+[*#]+[a-z]+(?:[*#]+[a-z]+)*/g) ?? []).flatMap((token) => {
    if (token.length > 30 || token.replace(/[*#]/g, "").length < 2) return []
    const pattern = new RegExp("^" + token.replace(/[*#]/g, "[a-z]") + "$")
    return maskable.filter(({ word }) => pattern.test(word)).slice(0, 1)
  })
}

/** What the rules think of one listing. Reasons only, never the words themselves. */
export function checkListing({ title, summary }: { title: string; summary: string }): ListingCheck {
  const finds: { reason: ListingReason; sure: boolean }[] = [title, summary]
    .flatMap(personalDetails)
    .map(({ kind, sure }) => ({ reason: kind, sure }))
  const text = (title.slice(0, MAX_CHECKED_TEXT) + " | " + summary.slice(0, MAX_CHECKED_TEXT)).replace(BOOK, " ")
  finds.push(...maskedWords(text))
  for (const words of readings(text)) {
    const read = words.replace(innocent, " ")
    for (const { reason, sure, pattern } of matchers) if (pattern.test(read)) finds.push({ reason, sure })
  }
  // The description often repeats the name, so the same sign counts once.
  const [plainWords] = readings(text)
  const [offered, hinted] = [offers, hints].map(
    (pattern) => new Set(Array.from(plainWords.matchAll(pattern), ([sign]) => sign.trim())).size
  )
  if (offered + hinted)
    finds.push({ reason: "selling", sure: offered > 0 && (offered + hinted > 1 || PRICE.test(plainWords)) })

  const reasons = [...new Set(finds.map(({ reason }) => reason))]
  return {
    outcome: finds.some(({ sure }) => sure) ? "hidden" : reasons.length ? "flagged" : "clear",
    reasons,
  }
}
