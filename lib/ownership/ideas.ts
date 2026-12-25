import { concepts } from "../language/concepts.ts"
import type { DetailKind } from "./model.ts"

/**
 * Question ideas for a found item, chosen by fixed rules from its name and category. They ask
 * for one thing that is not in a listing, that many answers would fit, and never for yes or no.
 */
const questions = {
  base: "text",
  mark: "text",
  lid: "color",
  pocket: "text",
  lining: "color",
  hanging: "text",
  inside: "text",
  number: "number",
  lockScreen: "text",
  damage: "text",
  withIt: "text",
  handle: "text",
  strap: "color",
  firstPage: "text",
  between: "text",
  lastPage: "text",
  besides: "text",
  cards: "number",
  keyCount: "number",
  keyRing: "text",
  keyMark: "text",
  frame: "text",
  caseInside: "color",
  label: "text",
  pocketAny: "text",
} as const satisfies Record<string, DetailKind>

export type IdeaName = keyof typeof questions
export type Idea = { name: IdeaName; kind: DetailKind }

/** Three ideas for each group of things, the best one first. */
const groups: [things: string, ideas: [IdeaName, IdeaName, IdeaName]][] = [
  ["bottle|mug|cup|lunch box", ["base", "mark", "lid"]],
  ["pencil case|pouch", ["inside", "lining", "number"]],
  ["bag|backpack|handbag|laptop bag|shopping bag", ["pocket", "hanging", "lining"]],
  ["wallet", ["besides", "cards", "lining"]],
  ["umbrella", ["handle", "damage", "strap"]],
  ["phone|tablet|laptop", ["lockScreen", "mark", "damage"]],
  [
    "charger|cable|adapter|power bank|usb drive|hard drive|mouse|keyboard|earphones|headphones|speaker|calculator",
    ["mark", "damage", "withIt"],
  ],
  ["notebook|book|file|document", ["firstPage", "between", "lastPage"]],
  ["glasses|sunglasses|glasses case", ["frame", "caseInside", "damage"]],
  ["key|keychain|lanyard", ["keyRing", "keyCount", "keyMark"]],
  [
    "cap|helmet|jacket|hoodie|lab coat|shirt|trousers|shoes|slippers|scarf|gloves|towel",
    ["label", "damage", "pocketAny"],
  ],
]
const general: IdeaName[] = ["mark", "damage", "withIt"]

/** Pass the name of the item before its category: the first known thing decides. */
export function ideasFor(...texts: string[]): Idea[] {
  const terms = texts.flatMap((text) =>
    concepts(text).flatMap(({ kind, term }) => (kind === "item" ? [term] : []))
  )
  const names =
    terms
      .map((term) => groups.find(([things]) => things.split("|").includes(term))?.[1])
      .find(Boolean) ?? general
  return names.map((name) => ({ name, kind: questions[name] }))
}
