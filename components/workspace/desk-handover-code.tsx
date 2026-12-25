import { ArchiveBoxIcon, CaretDownIcon, ClockIcon } from "@phosphor-icons/react/dist/ssr"
import { handoverScanUrl } from "@/lib/desk/codes"
import { deskDateTime } from "@/lib/desk/dates"
import { handoverQrPath } from "@/lib/desk/qr"
import { getTranslator } from "@/lib/i18n/server"
import { cn } from "@/lib/utils"
import styles from "./claims.module.css"

export type HandoverCode = { pin: string; token: string; expiresAt: Date | string } | null

/**
 * The first thing on an approved claim: the PIN and QR code. Until the item is at the desk,
 * they stay folded so that nobody walks there for nothing.
 */
export async function DeskHandoverCode({ code, place, item }: {
  code: HandoverCode
  /** Where staff keep the item, or null while it is not at the desk. */
  place: string | null
  item: string
}) {
  const { t, locale } = await getTranslator()
  const url = code && handoverScanUrl(code.token)
  const path = url && handoverQrPath(url)
  const pin = code ? (
    <>
      <p>{t("claiming.pinDetail")}</p>
      <h2 className={styles.pinLabel}>{t("claiming.pinTitle")}</h2>
      <p className={styles.pin} dir="ltr">{code.pin}</p>
      <p className={styles.until}>
        <ClockIcon size={17} aria-hidden />
        {t("claiming.pinUntil", { date: deskDateTime(code.expiresAt, locale) })}
      </p>
    </>
  ) : (
    <>
      <h2 className={styles.pinLabel}>{t("claiming.pinMissingTitle")}</h2>
      <p>{t("claiming.pinMissingDetail")}</p>
    </>
  )
  const qr = path && (
    <svg
      className={styles.qr}
      width="212"
      height="212"
      viewBox="0 0 49 49"
      shapeRendering="crispEdges"
      role="img"
      aria-label={t("desk.handoverQrCodeForACustodianTo")}
    >
      <path fill="white" d="M0,0h49v49H0z" />
      <path fill="black" d={path} />
    </svg>
  )

  if (!place)
    return (
      <header className={styles.hero} data-status="Pending">
        <p className={styles.heroItem}>{item}</p>
        <h1>{t("claiming.heroWaiting")}</h1>
        <p>{t("claiming.heroWaitingDetail")}</p>
        {code && (
          <details className={styles.fold}>
            <summary>{t("claiming.showPin")}<CaretDownIcon size={16} aria-hidden /></summary>
            <div className={styles.heroCopy}>{pin}{qr}</div>
          </details>
        )}
      </header>
    )
  return (
    <header className={cn(styles.hero, qr && styles.heroSplit, "eq-pastel-mint")}>
      <div className={styles.heroCopy}>
        <p className={styles.heroItem}>{item}</p>
        <h1>{t("claiming.heroApproved")}</h1>
        <p className={styles.until}>
          <ArchiveBoxIcon size={17} aria-hidden />
          {t("receiving.keptIn", { place })}
        </p>
        {pin}
      </div>
      {qr}
    </header>
  )
}
