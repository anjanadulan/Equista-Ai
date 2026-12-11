import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { readFile, readdir } from "node:fs/promises"

export const actor = "00000000-0000-4000-8000-000000000001"
// No database URL or environment file is accepted; data never leaves memory.
export async function openIsolatedDatabase() {
  const db = await PGlite.create({ extensions: { vector } })
  try {
    const dir = new URL("../db/migrations/", import.meta.url)
    for (const file of (await readdir(dir))
      .filter((f) => /^\d+_.+\.sql$/.test(f))
      .sort())
      await db.exec(await readFile(new URL(file, dir), "utf8"))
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
