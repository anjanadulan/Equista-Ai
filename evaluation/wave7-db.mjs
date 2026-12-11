import { freshDatabase } from "../tests/db-fixture.mjs"

export const actor = "00000000-0000-4000-8000-000000000001"
// No database URL or environment file is accepted; data never leaves memory.
export async function openIsolatedDatabase() {
  const db = await freshDatabase()
  try {
    await db.query(
      "INSERT INTO equista.profiles(id,display_name) VALUES ($1,'Isolated synthetic evaluation')",
      [actor]
    )
    return db
  } catch (e) {
    await db.close()
    throw e
  }
}
