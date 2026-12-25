import "server-only"

import { getDatabase } from "@/lib/db"
import { PHOTO_FIRST_CATEGORY } from "@/lib/reports/photo-first"
import type { AssistCategory } from "./provider"

/** Categories a finder can choose. */
export async function listAssistCategories() {
  const sql = getDatabase()
  return (await sql`
    SELECT id, slug, name FROM equista.categories
    WHERE retired_at IS NULL AND id <> ${PHOTO_FIRST_CATEGORY}
    ORDER BY name, id
  `) as AssistCategory[]
}
