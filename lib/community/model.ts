export const thanksPresets = {
  grateful: "Thank you for looking after my item.",
  "made-day": "Getting it back made my day. Thank you!",
  "campus-kindness": "Thanks for making campus a kinder place.",
} as const

export type ThanksPreset = keyof typeof thanksPresets
export function isThanksPreset(value: unknown): value is ThanksPreset {
  return typeof value === "string" && Object.hasOwn(thanksPresets, value)
}
export type Watch = {
  categoryId: string | null
  zoneId: string | null
  quietFrom: number | null
  quietTo: number | null
}
export type WatchSuggestion = { id: string; title: string }
export type Choice = { value: string; label: string }
export type CommunityInbox = {
  thanks: { preset: ThanksPreset }[]
  watch: Watch | null
  suggestions: WatchSuggestion[]
  categories: Choice[]
  zones: Choice[]
}
