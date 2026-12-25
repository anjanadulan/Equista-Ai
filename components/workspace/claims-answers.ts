import type { Translator } from "@/lib/i18n/messages"

/**
 * Colours offered as swatches. The English name is what gets sent and stored, because the
 * comparison knows it and a custodian may use another language than the claimant.
 */
export const CLAIM_COLORS = [
  { value: "Black", key: "black", swatch: "#1c1b22" },
  { value: "White", key: "white", swatch: "#ffffff" },
  { value: "Grey", key: "gray", swatch: "#8d8c95" },
  { value: "Silver", key: "silver", swatch: "linear-gradient(135deg, #f3f4f7, #a9acb6 55%, #e3e5ea)" },
  { value: "Brown", key: "brown", swatch: "#7a4b2b" },
  { value: "Red", key: "red", swatch: "#d0312d" },
  { value: "Orange", key: "orange", swatch: "#f0801f" },
  { value: "Yellow", key: "yellow", swatch: "#f5cd2f" },
  { value: "Green", key: "green", swatch: "#2f8f4e" },
  { value: "Blue", key: "blue", swatch: "#2b62c4" },
  { value: "Purple", key: "purple", swatch: "#7a45b5" },
  { value: "Pink", key: "pink", swatch: "#f08bbd" },
] as const

/** A stored answer in the reader's language: only swatch colours are translated. */
export function answerText(t: Translator["t"], answer: string) {
  const color = CLAIM_COLORS.find(({ value }) => value === answer)
  return color ? t(`claiming.color.${color.key}`) : answer
}
