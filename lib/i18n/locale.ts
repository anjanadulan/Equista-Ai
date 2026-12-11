export const LOCALES = ["en", "si", "ta"] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = "en"
export const LOCALE_COOKIE = "equista-locale"

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value)
}

export function resolveLocale(
  profile: unknown,
  cookie: unknown,
  acceptLanguage: string | null
): Locale {
  if (isLocale(profile)) return profile
  if (isLocale(cookie)) return cookie

  const choices = (acceptLanguage ?? "").split(",").flatMap((range) => {
    const [tag, quality] = range.trim().toLowerCase().split(";")
    const language = tag.split("-")[0]
    const weight =
      quality === undefined
        ? 1
        : /^q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i.exec(
            quality.trim()
          )?.[1]
    return isLocale(language) && Number(weight) > 0
      ? [{ language, weight: Number(weight) }]
      : []
  })
  choices.sort((a, b) => b.weight - a.weight)
  return choices[0]?.language ?? DEFAULT_LOCALE
}

export function intlLocale(locale: Locale) {
  return `${locale}-LK`
}
