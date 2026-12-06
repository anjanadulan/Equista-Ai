import { Panel } from "./ui"
import { handoverScanUrl } from "@/lib/desk/codes"
import { deskDateTime } from "@/lib/desk/dates"
import { handoverQrPath } from "@/lib/desk/qr"

export function DeskHandoverCode({
  code,
}: {
  code: { pin: string; token: string; expiresAt: Date | string } | null
}) {
  if (!code) return (
    <Panel>
      <h2>Handover code</h2>
      <p>Ask a custodian to generate a new code, then reload this page.</p>
    </Panel>
  )

  const url = handoverScanUrl(code.token)
  const path = url && handoverQrPath(url)
  return (
    <Panel>
      <h2>Handover code</h2>
      <p>Show this code when collecting your item.</p>
      <p><strong><code>{code.pin}</code></strong></p>
      {path && (
        <svg width="196" height="196" viewBox="0 0 49 49" shapeRendering="crispEdges"
          role="img" aria-label="Handover QR code for a custodian to scan">
          <path fill="white" d="M0,0h49v49H0z" />
          <path fill="black" d={path} />
        </svg>
      )}
      <p>Expires {deskDateTime(code.expiresAt)} (Sri Lanka).</p>
    </Panel>
  )
}
