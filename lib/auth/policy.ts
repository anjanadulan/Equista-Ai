import type { Role } from "../workspace/model"
import { tagReturnTo } from "../tags/input.ts"

/** Email domains that can register and sign in. */
export const campusDomains = ["student.nibm.lk", "nibm.lk"]
const workspaceSections = new Set([
  "dashboard",
  "reports",
  "tags",
  "search",
  "claims",
  "rewards",
  "inbox",
  "desk",
  "review",
  "moderation",
  "admin",
])

export function campusEmail(value: unknown): string | null {
  if (typeof value !== "string") return null

  const email = value.trim().toLowerCase()
  const match = /^[^\s@]+@([^\s@]+)$/.exec(email)
  return match && email.length <= 254 && campusDomains.includes(match[1])
    ? email
    : null
}

export function displayName(value: unknown): string | null {
  if (typeof value !== "string") return null

  const name = value.trim()
  return name && name.length <= 80 ? name : null
}

export function workspaceReturnTo(value: unknown): string {
  const fallback = "/workspace/dashboard"
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\s\u0000-\u001f\u007f]/.test(value)
  )
    return fallback

  if (value.startsWith("/t/")) return tagReturnTo(value) ?? fallback

  try {
    const base = "https://equista.invalid"
    const target = new URL(value, base)
    const [, root, section] = target.pathname.split("/")
    if (
      target.origin === base &&
      (target.pathname === "/account" ||
        (root === "workspace" && workspaceSections.has(section)))
    )
      return target.pathname + target.search
  } catch {
    return fallback
  }

  return fallback
}

export function signInFor(next: string) {
  return (
    "/workspace/sign-in?" + new URLSearchParams({ next: workspaceReturnTo(next) })
  )
}

export function hasWorkspaceRole(
  actor: { role: Role } | null,
  required?: Role
) {
  return actor !== null &&
    (required === undefined || required === "Reporter" || actor.role === required)
}
