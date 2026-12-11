import "server-only"

import { randomUUID } from "node:crypto"
import { del, get, put } from "@vercel/blob"

export function photoSigningSecret() {
  const secret = process.env.REPORT_PHOTO_SIGNING_SECRET
  return secret && Buffer.byteLength(secret) >= 32 ? secret : null
}

export async function uploadReportPhoto(id: string, bytes: Buffer) {
  const key = "reports/" + id + "/" + randomUUID() + ".webp"
  const blob = await put(key, bytes, {
    access: "private",
    contentType: "image/webp",
    addRandomSuffix: false,
    allowOverwrite: false,
    cacheControlMaxAge: 60,
  })
  return { key: blob.pathname, size: bytes.length }
}

export function getReportPhoto(key: string) {
  return get(key, { access: "private" })
}

export async function cleanUnusedReportPhoto(key: string) {
  try {
    await del(key)
  } catch {
    console.warn("Could not clean up an unused report photo.")
  }
}
