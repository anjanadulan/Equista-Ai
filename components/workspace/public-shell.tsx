import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"
import { SparkleIcon } from "@phosphor-icons/react/ssr"
import { LanguageSwitcher } from "@/components/language-switcher"
import { getTranslator } from "@/lib/i18n/server"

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

// Split sign-in and register page. The form itself is rendered as children.
export async function AuthShell({ children }: { children: ReactNode }) {
  const { t } = await getTranslator()
  return (
    <main className="eq-public eq-public-auth">
      <section className="eq-public-auth-side" aria-label={t("auth.campusLostFound")}>
        <PublicBrand label={t("auth.equistaaiHome")} />
        <div className="eq-public-auth-copy">
          <p>{t("auth.campusLostFound")}</p>
          <h2>{t("auth.bringLostThingsHome")}</h2>
        </div>
        <div className="eq-public-auth-art" aria-hidden>
          <Image src="/art/pip.webp" alt="" width={420} height={420} loading="eager" unoptimized />
          <Image src="/art/backpack.webp" alt="" width={300} height={300} loading="eager" unoptimized />
        </div>
      </section>
      <div className="eq-public-auth-form">
        <div className="eq-public-auth-lang">
          <LanguageSwitcher compact />
        </div>
        {children}
      </div>
    </main>
  )
}
