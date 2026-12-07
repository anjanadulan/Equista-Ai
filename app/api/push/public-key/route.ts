import { pushConfigFromEnv } from "@/lib/push/config"
import { pushJson } from "@/lib/push/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// The VAPID public key is not secret. The private key never leaves the server.
export async function GET() {
  const config = pushConfigFromEnv(process.env)
  if (!config) return pushJson({ error: "Push notifications are unavailable" }, 503)
  return pushJson({ publicKey: config.publicKey })
}
