import Link from "next/link"
import type { ReactNode } from "react"
import { SparkleIcon } from "@phosphor-icons/react/ssr"
import { LanguageSwitcher } from "@/components/language-switcher"
import { getTranslator } from "@/lib/i18n/server"
import { LostFoundArt } from "@/components/workspace/public-art"

export function PublicBrand({ label }: { label: string }) {
  return (
    <Link href="/" className="eq-brand eq-public-brand" aria-label={label}>
      <span className="eq-brand-mark">
        <SparkleIcon size={21} weight="fill" aria-hidden />
      </span>
      <span>
        equista<span className="eq-brand-ai">ai</span>
      </span>
    </Link>
  )
}

// Two-panel sign-in and register shell. The form itself is rendered as children.
export async function AuthShell({ children }: { children: ReactNode }) {
  const { t } = await getTranslator()
  return (
    <div className="eq-public">
      <main className="eq-public-auth">
        <section className="eq-public-auth-panel" aria-label={t("auth.campusLostFound")}>
          <PublicBrand label={t("auth.equistaaiHome")} />
          <div className="eq-public-auth-copy">
            <small>{t("auth.campusLostFound")}</small>
            <h2>{t("auth.bringLostThingsHome")}</h2>
          </div>
          <LostFoundArt className="eq-public-auth-art" />
        </section>
        <div className="eq-public-auth-card-wrap">
          <div className="eq-public-auth-card">
            <div className="eq-public-auth-lang">
              <LanguageSwitcher compact />
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}
