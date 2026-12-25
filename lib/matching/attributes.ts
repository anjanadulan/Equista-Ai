import {
  broaderTerm,
  concepts,
  type ConceptKind,
} from "../language/concepts.ts"
import { scrubbedMatchingText } from "./text.ts"

/**
 * What a report says about its item, in canonical English terms whatever language it was
 * written in. Stored on the matching job and compared by equista.rank_matches.
 */
export type ReportAttributes = {
  schema: 2
  /** The item itself: the first one named in the title, otherwise in the summary. */
  item: string | null
  /** The wider word for the item ("bag" for a backpack), or the item itself. */
  itemGroup: string | null
  /** Every item mentioned, including contents and extras. */
  items: string[]
  colors: string[]
  materials: string[]
  shape: string | null
  features: string[]
}

/** "Mobile 077 123 4567" is about reaching the reporter, not about a phone that was lost. */
const contactLabel =
  /(?:\b(?:tele)?phones?|\bmobile|\btel|\bcell|දුරකථන\S*|தொலைபேசி\S*|கைபேசி\S*)[\s:.\-]*(?:(?:number|no|on|at|is|අංකය|எண்)[\s:.\-]*)*(?=\+?\(?\d[\d ().\-]{6,})/giu

/** Runs locally. Contact details and ID numbers are removed before reading the text. */
export function reportAttributes(
  title: string,
  summary: string
): ReportAttributes {
  const found = [title, summary].flatMap((text) =>
    concepts(scrubbedMatchingText(text.replace(contactLabel, " "), ""))
  )
  const terms = (kind: ConceptKind) => [
    ...new Set(
      found.flatMap((concept) => (concept.kind === kind ? [concept.term] : []))
    ),
  ]
  const items = terms("item")
  const item = items[0] ?? null
  return {
    schema: 2,
    item,
    itemGroup: item && (broaderTerm(item) ?? item),
    items,
    colors: terms("color"),
    materials: terms("material"),
    shape: terms("shape")[0] ?? null,
    features: terms("feature"),
  }
}
