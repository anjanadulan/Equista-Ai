import { legacyWorkspaceRedirect } from "@/lib/workspace/legacy-route"

// Bookmarks and old email links only. Never forward a mutation to a new URL.
export const GET = legacyWorkspaceRedirect
export const HEAD = legacyWorkspaceRedirect
