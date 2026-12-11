"use server"

import { cookies } from "next/headers"
import { readViewer } from "@/lib/auth/viewer"
import { setProfileLocale } from "@/lib/account/repository"
import { isLocale, LOCALE_COOKIE } from "./locale"

export async function setLanguage(data: FormData) {
  const locale = data.get("locale")
  if (!isLocale(locale)) return

  const { viewer } = await readViewer()
  if (viewer) {
    if (!(await setProfileLocale(viewer.id, locale))) return
  }

  const cookieStore = await cookies()
  cookieStore.set(LOCALE_COOKIE, locale, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  })
}
