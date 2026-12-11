export const MAX_PUSH_BODY_BYTES = 4096

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
}

export function pushJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: privateHeaders })
}

// Browsers send Origin on same-site fetch POSTs. Requiring it to equal this origin,
// plus a JSON content type, blocks cross-site form posts without a CSRF token.
export function isSameOriginJson(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return false
  const type = (request.headers.get("content-type") ?? "").split(";")[0]
  return type.trim().toLowerCase() === "application/json"
}

export async function readPushJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (declared > MAX_PUSH_BODY_BYTES) return undefined
  const text = await request.text()
  if (text.length > MAX_PUSH_BODY_BYTES) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}
