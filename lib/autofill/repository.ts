import "server-only"

import { getDatabase } from "@/lib/db"
import type { AutofillOutcome } from "./model"

export async function listActiveCategoryOptions() {
  const sql = getDatabase()
  return (await sql`
      SELECT id, name FROM equista.categories WHERE retired_at IS NULL ORDER BY name, id
    `) as { id: string; name: string }[]
}

export async function insertAutofillOutcome(id: string) {
  const sql = getDatabase()
  await sql`INSERT INTO equista.report_autofill_outcomes (id) VALUES (${id})`
}

export async function updateAutofillOutcome(
  id: string,
  outcome: AutofillOutcome
) {
  const sql = getDatabase()
  await sql`
      UPDATE equista.report_autofill_outcomes SET outcome = ${outcome}
      WHERE id = ${id} AND outcome IS NULL
    `
}
