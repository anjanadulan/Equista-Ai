import { readdir, readFile } from "node:fs/promises"

import { PGlite } from "@electric-sql/pglite"
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm"
import { vector } from "@electric-sql/pglite-pgvector"

const migrations = new URL("../../db/migrations/", import.meta.url)

/**
 * An empty in-memory database with every migration applied.
 * EQUISTA_DEMO_MAX_MIGRATION=0013 stops after that number, for work on unfinished files.
 */
export async function createDatabase(maxMigration = process.env.EQUISTA_DEMO_MAX_MIGRATION) {
  if (maxMigration && !/^\d{4}$/.test(maxMigration))
    throw new Error("EQUISTA_DEMO_MAX_MIGRATION must be four digits, for example 0013.")
  const db = await PGlite.create({ extensions: { vector, pg_trgm } })
  // The parts of Neon Auth's own schema that Equista reads. Neon runs in GMT.
  await db.exec(`
    SET TimeZone = 'GMT';
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      email text NOT NULL UNIQUE,
      "emailVerified" boolean NOT NULL DEFAULT false,
      image text,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "updatedAt" timestamptz NOT NULL DEFAULT now()
    );
  `)
  const files = (await readdir(migrations))
    .filter((name) => /^\d{4}_[a-z_]+\.sql$/.test(name))
    .filter((name) => !maxMigration || name.slice(0, 4) <= maxMigration)
    .sort()
  for (const name of files) {
    try {
      await db.exec(await readFile(new URL(name, migrations), "utf8"))
    } catch (cause) {
      throw new Error(
        `Migration ${name} failed: ${cause.message}\n` +
          "To run the demo without it, set EQUISTA_DEMO_MAX_MIGRATION to the number before it.",
        { cause }
      )
    }
  }
  return { db, migrations: files }
}

/** Replaces every value converter of PGlite with one that keeps PostgreSQL's own text. */
const asText = (converters) =>
  Object.fromEntries(Object.keys(converters).map((type) => [type, (value) => value]))

const errorFields = [
  "severity", "code", "detail", "hint", "position", "internalPosition", "internalQuery",
  "where", "schema", "table", "column", "dataType", "constraint", "file", "line", "routine",
]
const isolationLevels = {
  ReadUncommitted: "READ UNCOMMITTED",
  ReadCommitted: "READ COMMITTED",
  RepeatableRead: "REPEATABLE READ",
  Serializable: "SERIALIZABLE",
}

async function runQuery(connection, { query, params = [] }, converters) {
  const result = await connection.query(query, params, { rowMode: "array", ...converters })
  const command = /^\s*(\w+)/.exec(query)?.[1].toUpperCase() ?? ""
  return {
    command,
    rowCount: result.rows.length || (result.affectedRows ?? 0),
    rowAsArray: true,
    fields: result.fields.map(({ name, dataTypeID }) => ({ name, dataTypeID })),
    rows: result.rows,
  }
}

/** The HTTP protocol that neon() and sql.transaction() use: POST https://api.<host>/sql. */
export function createSqlService(db, connectionString) {
  const expected = new URL(connectionString)
  // The driver converts values itself.
  const converters = { parsers: asText(db.parsers), serializers: asText(db.serializers) }
  return async (request) => {
    const { pathname } = new URL(request.url)
    if (request.method !== "POST" || pathname !== "/sql")
      return new Response("Not found", { status: 404 })
    const supplied = URL.parse(request.headers.get("neon-connection-string") ?? "")
    if (supplied?.password !== expected.password)
      return Response.json({ message: "password authentication failed", code: "28P01" }, { status: 400 })

    const body = await request.json()
    try {
      if (!Array.isArray(body.queries)) return Response.json(await runQuery(db, body, converters))
      const isolation = isolationLevels[request.headers.get("neon-batch-isolation-level")]
      const readOnly = request.headers.get("neon-batch-read-only") === "true"
      const deferrable = request.headers.get("neon-batch-deferrable") === "true"
      const results = await db.transaction(async (transaction) => {
        const modes = [
          isolation && "ISOLATION LEVEL " + isolation,
          readOnly && "READ ONLY",
          deferrable && "DEFERRABLE",
        ].filter(Boolean)
        if (modes.length) await transaction.exec("SET TRANSACTION " + modes.join(", "))
        const rows = []
        for (const query of body.queries) rows.push(await runQuery(transaction, query, converters))
        return rows
      })
      return Response.json({ results })
    } catch (error) {
      if (!error.code) throw error
      const details = errorFields.flatMap((key) => (error[key] ? [[key, error[key]]] : []))
      return Response.json(
        { message: error.message, ...Object.fromEntries(details) },
        { status: 400 }
      )
    }
  }
}
