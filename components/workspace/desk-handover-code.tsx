import { getTranslator } from "@/lib/i18n/server"
import { Panel } from "./ui"
import { handoverScanUrl } from "@/lib/desk/codes"
import { deskDateTime } from "@/lib/desk/dates"
import { handoverQrPath } from "@/lib/desk/qr"

export async function DeskHandoverCode({
  code,
}: {
  code: { pin: string; token: string; expiresAt: Date | string } | null
}) {
  const { t, locale } = await getTranslator()
  if (!code) return (
    <Panel>
      <h2>{t("desk.handoverCode")}</h2>
      <p>{t("desk.askACustodianToGenerateANew")}</p>
    </Panel>
  )

  const url = handoverScanUrl(code.token)
  const path = url && handoverQrPath(url)
  return (
    <Panel>
      <h2>{t("desk.handoverCode")}</h2>
      <p>{t("desk.showThisCodeWhenCollectingYourItem")}</p>
      <p><strong><code>{code.pin}</code></strong></p>
      {path && (
        <svg width="196" height="196" viewBox="0 0 49 49" shapeRendering="crispEdges"
          role="img" aria-label={t("desk.handoverQrCodeForACustodianTo")}>
          <path fill="white" d="M0,0h49v49H0z" />
          <path fill="black" d={path} />
        </svg>
      )}
      <p>{t("desk.expiresAt", { date: deskDateTime(code.expiresAt, locale) })}</p>
    </Panel>
  )
}
