/**
 * Campus vocabulary shared by search, matching and ownership checks.
 *
 * Maps English, Sinhala, Tamil and romanised Sinhala ("Singlish") words onto one
 * canonical English term, entirely on this machine. Nothing here calls a model,
 * so it is safe to use on private ownership answers.
 */
import {
  BROADER,
  COLORS,
  FEATURES,
  ITEMS,
  MATERIALS,
  NOT_CONCEPTS,
  SHAPES,
  STOP_WORDS,
} from "./vocabulary.ts"

export type ConceptKind = "item" | "color" | "material" | "shape" | "feature"
export type Concept = { kind: ConceptKind; term: string }

/** One spelling of a concept. `concept` is null for phrases that only look like one. */
type Entry = { words: string[]; concept: Concept | null }

/**
 * Splits text into comparable words. Joiners are dropped so Sinhala conjuncts stay in one
 * word, and letters that are routinely swapped in casual Sinhala spelling are folded.
 */
export function words(text: string): string[] {
  return (
    text
      .normalize("NFKC")
      .replace(/[\u200B-\u200D\u2060\uFEFF]/gu, "")
      .replace(/['\u2019]/gu, "")
      .toLowerCase()
      .replaceAll("ළ", "ල")
      .replaceAll("ණ", "න")
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  )
}

// Longest first, so the most specific ending wins.
const longestFirst = (list: string) =>
  list.split(" ").sort((a, b) => b.length - a.length)

export const NOUN_ENDINGS = {
  latin: longestFirst("s es eka ekak eke ekata ekath"),
  sinhala: longestFirst(
    "ය යක් යේ යෙ යට යෙන් යෙහි යි යත් යම ක් ට ේ ෙ ෙන් ෙහි ් ව වක් වේ වෙ වට වෙන් වල් වල වලින් ්වල ්වලින් ත්"
  ),
  tamil: longestFirst(
    "ம் த்தை த்தின் த்தில் த்துடன் த்திற்கு ங்கள் ங்களை ை யை வை ின் யின் வின் ில் யில் வில் ுக்கு க்கு ுடன் யுடன் வுடன் ு ் கள் களை ்கள் ்களை ுகள் க்கள் ும் யும் வும்"
  ),
}

export const COLOR_ENDINGS = {
  latin: longestFirst("pata paata paatai"),
  sinhala: longestFirst("පාට පාටයි පැහැති පැහැය පාටින් යි"),
  tamil: longestFirst("நிற நிறம் நிறத்தில் நிறமுள்ள ான ம் ும்"),
}

export type Script = keyof typeof NOUN_ENDINGS

export const scriptOf = (word: string): Script =>
  /\p{Script=Sinhala}/u.test(word)
    ? "sinhala"
    : /\p{Script=Tamil}/u.test(word)
      ? "tamil"
      : "latin"

const SHORTEST_STEM: Record<Script, number> = { latin: 3, sinhala: 2, tamil: 2 }

/** The word itself, then every stem left after removing one known ending. */
export function stems(
  word: string,
  endings: typeof NOUN_ENDINGS = NOUN_ENDINGS
): string[] {
  const script = scriptOf(word)
  const found = [word]
  for (const ending of endings[script]) {
    const length = word.length - ending.length
    if (length >= SHORTEST_STEM[script] && word.endsWith(ending))
      found.push(word.slice(0, length))
  }
  if (script === "latin" && word.length > 4 && word.endsWith("ies"))
    found.push(word.slice(0, -3) + "y")
  return found
}

function parse(kind: ConceptKind, list: string): Entry[] {
  return list
    .trim()
    .split("\n")
    .flatMap((line) => {
      const [term, variants = ""] = line.split(":").map((part) => part.trim())
      return [term, ...variants.split(",")].map((spelling) => ({
        words: words(spelling),
        concept: { kind, term },
      }))
    })
    .filter((entry) => entry.words.length > 0)
}

const entries: Entry[] = [
  ...NOT_CONCEPTS.map((phrase) => ({ words: words(phrase), concept: null })),
  ...parse("item", ITEMS),
  ...parse("color", COLORS),
  ...parse("material", MATERIALS),
  ...parse("shape", SHAPES),
  ...parse("feature", FEATURES),
]

const byFirstWord = new Map<string, Entry[]>()
for (const entry of entries) {
  const list = byFirstWord.get(entry.words[0])
  if (list) list.push(entry)
  else byFirstWord.set(entry.words[0], [entry])
}

const stopWords = new Set(words(STOP_WORDS))

/** Every spelling of every concept, for turning one searched word into all of them. */
export const spellings: readonly { spelling: string; concept: Concept }[] =
  entries.flatMap(({ words, concept }) =>
    concept ? [{ spelling: words.join(" "), concept }] : []
  )

type Unit = { words: string[]; concept: Concept | null }

/** Reads the text left to right, always taking the longest known phrase. */
export function readUnits(text: string): Unit[] {
  const tokens = words(text)
  const nouns = tokens.map((token) => stems(token, NOUN_ENDINGS))
  const colors = tokens.map((token) => stems(token, COLOR_ENDINGS))
  const units: Unit[] = []

  for (let index = 0; index < tokens.length;) {
    let best: { entry: Entry; cost: number } | null = null
    for (const forms of [nouns, colors]) {
      for (const first of forms[index]) {
        for (const entry of byFirstWord.get(first) ?? []) {
          if ((entry.concept?.kind === "color") !== (forms === colors)) continue
          if (index + entry.words.length > tokens.length) continue
          // Cost 0 is an exact spelling; each removed ending adds its length.
          let cost = 0
          for (let step = 0; step < entry.words.length; step++) {
            if (!forms[index + step].includes(entry.words[step])) {
              cost = Infinity
              break
            }
            cost += Math.abs(
              tokens[index + step].length - entry.words[step].length
            )
          }
          if (cost === Infinity) continue
          if (
            !best ||
            entry.words.length > best.entry.words.length ||
            (entry.words.length === best.entry.words.length && cost < best.cost)
          )
            best = { entry, cost }
        }
      }
    }
    const length = best?.entry.words.length ?? 1
    units.push({
      words: tokens.slice(index, index + length),
      concept: best?.entry.concept ?? null,
    })
    index += length
  }
  return units
}

export const isStopWord = (word: string) => stopWords.has(word)

/** Known campus concepts mentioned in the text, without duplicates. */
export function concepts(text: string): Concept[] {
  const found = new Map<string, Concept>()
  for (const { concept } of readUnits(text)) {
    if (concept) found.set(`${concept.kind}:${concept.term}`, { ...concept })
  }
  return [...found.values()]
}

/** The wider word for a narrow item ("backpack" is a "bag"), if there is one. */
export function broaderTerm(term: string): string | null {
  return Object.hasOwn(BROADER, term) ? BROADER[term] : null
}

/**
 * Comparable words of a text: lower-cased, stop words removed in all four
 * languages, and known words replaced by their canonical English term.
 */
export function contentTokens(text: string): string[] {
  const found = new Set<string>()
  for (const unit of readUnits(text)) {
    if (unit.concept) {
      found.add(unit.concept.term)
      continue
    }
    for (const word of unit.words) if (!stopWords.has(word)) found.add(word)
  }
  return [...found]
}
