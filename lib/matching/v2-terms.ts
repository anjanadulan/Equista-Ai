import { scrubbedMatchingText } from "./text.ts"

/**
 * The English word list combined-v2 was evaluated with. Only evaluation/* uses it, to
 * reproduce recorded results. The app reads attributes from lib/matching/attributes.ts.
 */
const vocabulary = {
  items:
    "bottle tumbler flask mug bag backpack pouch purse wallet umbrella headphones earphones earbuds charger cable adapter phone tablet laptop calculator notebook pencil pen case glasses keys watch",
  colors:
    "black white gray red orange yellow green blue purple pink brown beige silver gold clear",
  materials:
    "metal steel aluminum plastic glass fabric leather nylon polyester rubber silicone wood paper",
  shapes: "round oval square rectangular cylindrical flat",
} as const

export function approveTerms(title: string, summary: string, category: string) {
  const cleaned = scrubbedMatchingText(title, summary).toLowerCase()
  const tokens = new Set(cleaned.match(/[a-z0-9_-]+/g))
  if (tokens.has("grey")) tokens.add("gray")
  if (tokens.has("aluminium")) tokens.add("aluminum")
  const approved = (words: string) =>
    words.split(" ").filter((word) => tokens.has(word))
  const items = approved(vocabulary.items)
  const fallback: Record<string, string> = {
    bottles: "bottle",
    electronics: "electronic item",
    umbrellas: "umbrella",
    bags: "bag",
    stationery: "stationery item",
  }
  return {
    items,
    colors: approved(vocabulary.colors),
    materials: approved(vocabulary.materials),
    shapes: approved(vocabulary.shapes),
    category: Object.hasOwn(fallback, category) ? fallback[category] : "item",
  }
}

type Terms = ReturnType<typeof approveTerms>

export function matchingText(terms: Terms) {
  return [
    ...terms.items,
    ...terms.colors,
    ...terms.materials,
    ...terms.shapes,
    terms.category,
  ].join(" ")
}
