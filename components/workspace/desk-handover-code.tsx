import { getTranslator } from "@/lib/i18n/server"
import { ClockIcon, KeyIcon } from "@phosphor-icons/react/dist/ssr"
import { PastelCard } from "./ui"
import { handoverScanUrl } from "@/lib/desk/codes"
import { deskDateTime } from "@/lib/desk/dates"
import { handoverQrPath } from "@/lib/desk/qr"
import "./operations.css"

export async function DeskHandoverCode({
  code,
}: {
  code: { pin: string; token: string; expiresAt: Date | string } | null
}) {
  const { t, locale } = await getTranslator()
  if (!code) return (
    <PastelCard className="eq-operations-handover">
      <h2>{t("desk.handoverCode")}</h2>
      <p>{t("desk.askACustodianToGenerateANew")}</p>
    </PastelCard>
  )

  const url = handoverScanUrl(code.token)
  const path = url && handoverQrPath(url)
  return (
    <PastelCard className="eq-operations-handover eq-operations-code">
      <div className="eq-operations-copy">
        <span className="eq-operations-code-icon"><KeyIcon size={25} weight="duotone" aria-hidden /></span>
        <h2>{t("desk.handoverCode")}</h2>
        <p>{t("desk.showThisCodeWhenCollectingYourItem")}</p>
        <p><strong><code dir="ltr">{code.pin}</code></strong></p>
        <p className="eq-operations-meta"><ClockIcon size={16} aria-hidden />{t("desk.expiresAt", { date: deskDateTime(code.expiresAt, locale) })}</p>
      </div>
      {path && (
        <svg width="196" height="196" viewBox="0 0 49 49" shapeRendering="crispEdges"
          role="img" aria-label={t("desk.handoverQrCodeForACustodianTo")}>
          <path fill="white" d="M0,0h49v49H0z" />
          <path fill="black" d={path} />
        </svg>
      )}
    </PastelCard>
  )
}
