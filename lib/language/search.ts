import {
  broaderTerm,
  COLOR_ENDINGS,
  isStopWord,
  NOUN_ENDINGS,
  readUnits,
  scriptOf,
  spellings,
  stems,
  words,
  type Concept,
  type Script,
} from "./concepts.ts"
import { BROADER } from "./vocabulary.ts"

/** One searched word or phrase, in the shape equista.search_reports expects. */
export type SearchGroup = {
  /** What was typed, then the canonical term. Used for typing-mistake tolerance. */
  words: string[]
  /** Regular expression over equista.search_document. Holds only letters, digits and our own syntax. */
  pattern: string
  /** Wider words that may still be the item, such as "bag" for "backpack". */
  related: string | null
  weight: number
  /** The word is in the vocabulary, so it was not mistyped. */
  known: boolean
}

const MAX_GROUPS = 8

/** Matches any of the spellings as whole words, with the usual endings of their language. */
function anyOf(list: Iterable<string>, kind: Concept["kind"]) {
  const endings = kind === "color" ? COLOR_ENDINGS : NOUN_ENDINGS
  const byScript = new Map<Script, Set<string>>()
  for (const spelling of list) {
    const script = scriptOf(spelling)
    byScript.set(script, (byScript.get(script) ?? new Set()).add(spelling))
  }
  return [...byScript]
    .map(
      ([script, group]) =>
        `(?:${[...group].join("|")})(?:${endings[script].join("|")})?`
    )
    .join("|")
}

const spellingsOf = (kind: Concept["kind"], terms: ReadonlySet<string>) =>
  spellings.flatMap(({ spelling, concept }) =>
    concept.kind === kind && terms.has(concept.term) ? [spelling] : []
  )

function conceptPattern({ kind, term }: Concept) {
  // Someone looking for a bag also wants to see backpacks.
  const narrower =
    kind === "item"
      ? Object.keys(BROADER).filter((item) => BROADER[item] === term)
      : []
  return anyOf(spellingsOf(kind, new Set([term, ...narrower])), kind)
}

/** Edits between two words, counting a swap of neighbours as one. Stops caring above `limit`. */
function distance(first: string, second: string, limit: number) {
  if (Math.abs(first.length - second.length) > limit) return limit + 1
  let beforeLast: number[] = []
  let last = Array.from({ length: second.length + 1 }, (_, index) => index)
  for (let row = 1; row <= first.length; row++) {
    const current = [row]
    for (let column = 1; column <= second.length; column++) {
      const same = first[row - 1] === second[column - 1]
      let cost = Math.min(
        last[column] + 1,
        current[column - 1] + 1,
        last[column - 1] + (same ? 0 : 1)
      )
      if (
        row > 1 &&
        column > 1 &&
        first[row - 1] === second[column - 2] &&
        first[row - 2] === second[column - 1]
      )
        cost = Math.min(cost, beforeLast[column - 2] + 1)
      current.push(cost)
    }
    beforeLast = last
    last = current
  }
  return last[second.length]
}

/** The concept a mistyped Latin word most likely meant: "blak" is black. */
function correct(word: string): Concept | null {
  if (scriptOf(word) !== "latin" || word.length < 4 || /\d/.test(word))
    return null
  const limit = word.length >= 8 ? 2 : 1
  let best: { concept: Concept; edits: number } | null = null
  for (const { spelling, concept } of spellings) {
    // People rarely get the first letter wrong, and other words often differ there.
    if (
      spelling.length < 4 ||
      spelling.includes(" ") ||
      spelling[0] !== word[0]
    )
      continue
    const edits = distance(word, spelling, limit)
    if (edits <= limit && (!best || edits < best.edits))
      best = { concept, edits }
  }
  return best?.concept ?? null
}

function wordGroup(word: string): SearchGroup {
  const meant = correct(word)
  const literal =
    scriptOf(word) === "latin"
      ? word + (word.length >= 4 ? "[^ ]*" : "(?:s|es)?")
      : // No dictionary form is known, so allow a different ending on the same stem.
        `(?:${stems(word)
          .filter((stem) => stem === word || stem.length >= 3)
          .join("|")})[^ ]{0,4}`
  return {
    words: meant ? [word, meant.term] : [word],
    pattern: ` (?:${meant ? literal + "|" + conceptPattern(meant) : literal}) `,
    related: null,
    weight: meant?.kind === "item" ? 2 : 1.5,
    known: false,
  }
}

function conceptGroup(typed: string, concept: Concept): SearchGroup {
  const wider = concept.kind === "item" ? broaderTerm(concept.term) : null
  return {
    words: typed === concept.term ? [typed] : [typed, concept.term],
    pattern: ` (?:${conceptPattern(concept)}) `,
    related:
      wider && ` (?:${anyOf(spellingsOf("item", new Set([wider])), "item")}) `,
    weight: concept.kind === "item" ? 2 : 1,
    known: true,
  }
}

/**
 * Turns a search in English, Sinhala, Tamil or romanised Sinhala/Tamil into one group per
 * word or phrase. Empty only when the text holds no letters or digits.
 */
export function searchGroups(query: string): SearchGroup[] {
  const units = readUnits(query)
  const groups = new Map<string, SearchGroup>()
  for (const unit of units) {
    if (unit.concept) {
      const { kind, term } = unit.concept
      groups.set(
        `${kind}:${term}`,
        conceptGroup(unit.words.join(" "), unit.concept)
      )
      continue
    }
    for (const word of unit.words)
      if (!isStopWord(word)) groups.set(word, wordGroup(word))
  }
  // "lost" or "eka" on its own is still something to look for.
  if (groups.size === 0)
    for (const word of words(query)) groups.set(word, wordGroup(word))
  return [...groups.values()].slice(0, MAX_GROUPS)
}
