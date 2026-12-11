import { createHash, timingSafeEqual } from "node:crypto"
import { runRetention } from "@/lib/retention/run"

const headers = { "Cache-Control": "no-store" }

function digest(value: string) {
  return createHash("sha256").update(value).digest()
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || !timingSafeEqual(
    digest(request.headers.get("authorization") ?? ""),
    digest(`Bearer ${secret}`)
  )) {
    return new Response(null, { status: 401, headers })
  }

  try {
    const result = await runRetention()
    return Response.json(result, { status: result.blobFailures ? 503 : 200, headers })
  } catch {
    return Response.json({ error: "Retention run failed." }, { status: 503, headers })
  }
}
