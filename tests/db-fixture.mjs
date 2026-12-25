import { readdir, readFile } from "node:fs/promises"

import { PGlite } from "@electric-sql/pglite"
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm"
import { vector } from "@electric-sql/pglite-pgvector"

const migrations = new URL("../db/migrations/", import.meta.url)

// Every database is built fresh from the current migration set, in order.
export async function migrationFiles() {
  return (await readdir(migrations)).filter((name) => /^\d{4}_[a-z_]+\.sql$/.test(name)).sort()
}

export async function applyMigrations(db) {
  for (const name of await migrationFiles()) {
    await db.exec(await readFile(new URL(name, migrations), "utf8"))
  }
  return db
}

export async function freshDatabase() {
  const db = await PGlite.create({ extensions: { vector, pg_trgm } })
  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  return applyMigrations(db)
}
