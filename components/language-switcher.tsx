import { setLanguage } from "@/lib/i18n/actions"
import { LOCALES } from "@/lib/i18n/locale"
import { getTranslator } from "@/lib/i18n/server"
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react/dist/ssr"

const names = { en: "English", si: "සිංහල", ta: "தமிழ்" } as const

export async function LanguageSwitcher({
  compact = false,
}: {
  compact?: boolean
}) {
  const { locale, t } = await getTranslator()
  const choices = (
    <form
      action={setLanguage}
      className="eq-language-options"
      data-elevation={compact ? 2 : undefined}
      aria-label={t("common.language")}
    >
      {LOCALES.map((option) => (
        <button
          key={option}
          type="submit"
          name="locale"
          value={option}
          lang={option}
          aria-current={option === locale ? "true" : undefined}
        >
          {names[option]}
          {option === locale && <CheckIcon size={14} aria-hidden />}
        </button>
      ))}
    </form>
  )
  if (!compact) return choices

  return (
    <details className="eq-language-menu">
      <summary aria-label={t("common.language")} title={t("common.language")}>
        <span lang={locale}>{names[locale]}</span>
        <CaretDownIcon size={14} aria-hidden />
      </summary>
      {choices}
    </details>
  )
}
