import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr"
import type { ReactNode } from "react"

import { Mascot } from "@/components/workspace/ui"
import { LanguageSwitcher } from "@/components/language-switcher"

export async function AuthLayout({ children, showLanguage = true }: { children: ReactNode; showLanguage?: boolean }) {
  const { t } = await getTranslator()
  return (
    <main className="eq-auth">
      <div className="eq-auth-visual">
        <Link href="/" className="eq-brand" aria-label={t("auth.equistaaiHome")}>
          <span className="eq-brand-mark">
            <SparkleIcon size={21} weight="fill" aria-hidden />
          </span>
          <span>
            equista<span className="eq-brand-ai">ai</span>
          </span>
        </Link>
        <div className="eq-auth-art" aria-hidden>
          <span className="eq-auth-orbit" />
          <span className="eq-auth-orbit eq-auth-orbit-small" />
          <SparkleIcon className="eq-auth-sparkle" size={62} weight="fill" />
          <Mascot eager />
        </div>
        <div className="eq-auth-intro">
          <small>{t("auth.campusLostFound")}</small>
          <p>{t("auth.bringLostThingsHome")}</p>
        </div>
      </div>
      <div className="eq-auth-content">
        <div className="eq-auth-inner">
          {showLanguage && <div className="eq-auth-language"><LanguageSwitcher compact /></div>}
          {children}
        </div>
      </div>
    </main>
  )
}
