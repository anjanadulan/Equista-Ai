import { randomUUID } from "node:crypto"

import { BLOB_API_HOST, BLOB_HOST } from "./hosts.mjs"

/** Private Vercel Blob stand-in for put, get and del. Files live in memory. */
export function createBlobService(token) {
  const files = new Map()
  const authorized = (request) => request.headers.get("authorization") === "Bearer " + token
  const failure = (status, code, message) =>
    Response.json({ error: { code, message } }, { status })
  const keyOf = (value) =>
    decodeURIComponent(value.startsWith("https://") ? new URL(value).pathname.slice(1) : value)

  function store(key, body, type) {
    const file = { body, type, etag: `"${randomUUID()}"`, uploadedAt: new Date() }
    files.set(key, file)
    return file
  }

  async function api(request) {
    if (!authorized(request)) return failure(403, "forbidden", "Access denied")
    const url = new URL(request.url)
    if (request.method === "PUT") {
      const key = url.searchParams.get("pathname")
      if (request.headers.get("x-vercel-blob-access") !== "private")
        return failure(400, "bad_request", "Only private files are supported here.")
      if (!key || files.has(key)) return failure(400, "bad_request", "This blob already exists.")
      const file = store(
        key,
        new Uint8Array(await request.arrayBuffer()),
        request.headers.get("x-content-type") ?? "application/octet-stream"
      )
      const location = `https://${BLOB_HOST}/${key}`
      return Response.json({
        url: location,
        downloadUrl: location + "?download=1",
        pathname: key,
        contentType: file.type,
        contentDisposition: "inline",
        etag: file.etag,
      })
    }
    if (request.method === "POST" && url.pathname.endsWith("/delete")) {
      const { urls } = await request.json()
      for (const entry of urls) files.delete(keyOf(entry))
      return Response.json(null)
    }
    return failure(400, "bad_request", "Not part of the demo.")
  }

  async function read(request) {
    if (!authorized(request)) return new Response("Forbidden", { status: 403 })
    const file = files.get(keyOf(request.url))
    if (!file) return new Response("Not found", { status: 404 })
    return new Response(file.body, {
      headers: {
        "content-type": file.type,
        "content-length": String(file.body.length),
        "cache-control": "private, max-age=60",
        "last-modified": file.uploadedAt.toUTCString(),
        etag: file.etag,
      },
    })
  }

  return { store, services: { [BLOB_API_HOST]: api, [BLOB_HOST]: read } }
}
