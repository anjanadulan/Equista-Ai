import "../../workspace/workspace.css"

import { EyeSlashIcon, QrCodeIcon, SignInIcon } from "@phosphor-icons/react/dist/ssr"
import type { Metadata } from "next"
import Image from "next/image"

import { LanguageSwitcher } from "@/components/language-switcher"
import { getCampusZones } from "@/components/workspace/campus-map-data"
import { PublicBrand } from "@/components/workspace/public-shell"
import form from "@/components/workspace/report-form.module.css"
import { ActionLink, EmptyState } from "@/components/workspace/ui"
import { signInFor } from "@/lib/auth/policy"
import { readViewer } from "@/lib/auth/viewer"
import { getTranslator } from "@/lib/i18n/server"
import { toCampusInput } from "@/lib/reports/validation"
import { normalizeTagCode } from "@/lib/tags/input"
import { isTagActive, scanTag } from "@/lib/tags/repository"
import { submitTagFinding } from "./actions"
import { FindingForm } from "./finding-form"
import styles from "./scan.module.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: { absolute: t("tags.foundATaggedItemNibmEquistaai") },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  }
}

export default async function ScanTagPage({ params }: { params: Promise<{ code: string }> }) {
  const { t } = await getTranslator()
  const code = normalizeTagCode((await params).code)
  const { viewer, status } = code ? await readViewer() : { viewer: null, status: null }
  const known = code !== null && (viewer !== null || (await isTagActive(code)))
  const tag = known && viewer ? await scanTag(viewer.id, code) : null

  let lead = t("tags.scanLead")
  let content
  if (!known || (viewer && !tag)) {
    lead = ""
    content = (
      <EmptyState title={t("tags.thisTagIsNoLongerActive")} detail={t("tags.inactiveDetail")}
        action={<ActionLink href="/workspace/reports/new?kind=Found">{t("dash.foundAction")}</ActionLink>} />
    )
  } else if (!tag) {
    content = (
      <div className={styles.signIn}>
        <h2>{t("tags.signInTitle")}</h2>
        <p>{t("tags.thisEquistaaiTagHelpsReturnBelongingsFound")}</p>
        {status === "ineligible" ? (
          <ActionLink href="/workspace/access-restricted">{t("tags.checkCampusAccountAccess")}</ActionLink>
        ) : (
          <ActionLink href={signInFor("/t/" + code)}>
            <SignInIcon size={20} aria-hidden /> {t("tags.signInWithACampusAccount")}
          </ActionLink>
        )}
      </div>
    )
  } else {
    const zones = await getCampusZones()
    content = (
      <>
        <header className={styles.item}>
          <QrCodeIcon size={40} weight="duotone" aria-hidden />
          <div>
            <h2>{tag.label}</h2>
            <p>{tag.categoryName}</p>
          </div>
        </header>
        <FindingForm
          action={submitTagFinding.bind(null, code)}
          zones={zones.filter((zone) => zone.active)}
          now={toCampusInput(new Date())}
        />
      </>
    )
  }

  return (
    <div className="eq-theme">
      <main className={styles.scan}>
        <div className={styles.top}>
          <PublicBrand label={t("auth.equistaaiHome")} />
          <LanguageSwitcher compact />
        </div>
        <header className={form.hero} data-kind="Found">
          <div>
            <h1>{t("tags.foundATaggedItem")}</h1>
            {lead && <p>{lead}</p>}
          </div>
          <Image src="/art/pip.webp" alt="" width={180} height={180} loading="eager" unoptimized />
        </header>
        <div className={styles.body}>
          <section>{content}</section>
          {known && (
            <p className={styles.privacy}>
              <EyeSlashIcon size={20} weight="duotone" aria-hidden /> {t("tags.scanPrivacy")}
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
