// Prints a normalized, sorted description of the equista schema built from a
// migrations directory. Usage: node scripts/schema-snapshot.mjs [dir] > out.txt
// Diff two outputs to prove a refactor did not change the schema.
import { readdir, readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm"
import { vector } from "@electric-sql/pglite-pgvector"

const dir = resolve(process.argv[2] ?? "db/migrations")
const squash = (text) => String(text ?? "").replace(/\s+/g, " ").trim()

const db = await PGlite.create({ extensions: { vector, pg_trgm } })
await db.exec(`CREATE SCHEMA neon_auth;
  CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, name text,
    "emailVerified" boolean, "createdAt" timestamptz DEFAULT now());`)
const files = (await readdir(dir)).filter((f) => /^\d{4}_[a-z_]+\.sql$/.test(f)).sort()
for (const file of files) {
  try {
    await db.exec(await readFile(pathToFileURL(resolve(dir, file)), "utf8"))
  } catch (error) {
    console.error("FAILED " + file + ": " + error.message)
    process.exit(1)
  }
}

const out = []
const add = (kind, rows, fn) => rows.forEach((row) => out.push(kind + " | " + fn(row)))
const q = async (sql) => (await db.query(sql)).rows

add("enum", await q(`SELECT t.typname, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS labels
  FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'equista' GROUP BY t.typname`), (r) => r.typname + " = " + r.labels)

add("column", await q(`SELECT table_name, column_name, udt_name, is_nullable, column_default, generation_expression
  FROM information_schema.columns WHERE table_schema = 'equista'`),
  (r) => [r.table_name, r.column_name, r.udt_name, r.is_nullable, squash(r.column_default), squash(r.generation_expression)].join(" "))

add("constraint", await q(`SELECT c.relname, con.conname, pg_get_constraintdef(con.oid) AS def, con.condeferrable, con.condeferred
  FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'equista'`),
  (r) => [r.relname, r.conname, squash(r.def), r.condeferrable, r.condeferred].join(" "))

add("index", await q(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'equista'`),
  (r) => r.indexname + " " + squash(r.indexdef))

add("view", await q(`SELECT viewname, definition FROM pg_views WHERE schemaname = 'equista'`),
  (r) => r.viewname + " " + squash(r.definition))

add("trigger", await q(`SELECT pg_get_triggerdef(t.oid) AS def FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'equista' AND NOT t.tgisinternal`), (r) => squash(r.def))

add("function", await q(`SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
    pg_get_function_result(p.oid) AS result, p.prosecdef, p.provolatile, p.proconfig::text AS config,
    p.proacl::text AS acl, p.prosrc
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'equista'`),
  (r) => [r.proname + "(" + r.args + ")", "->", squash(r.result), "secdef=" + r.prosecdef,
    "vol=" + r.provolatile, "config=" + r.config, "acl=" + r.acl, "body=" + squash(r.prosrc)].join(" "))

add("table_acl", await q(`SELECT c.relname, c.relkind, c.relacl::text AS acl FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'equista' AND c.relkind IN ('r','v')`),
  (r) => [r.relname, r.relkind, r.acl].join(" "))

add("schema_acl", await q(`SELECT nspacl::text AS acl FROM pg_namespace WHERE nspname = 'equista'`), (r) => r.acl)

for (const { relname } of await q(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'equista' AND c.relkind = 'r' ORDER BY 1`)) {
  const rows = await q(`SELECT to_jsonb(t) AS row FROM equista.${relname} t`)
  for (const { row } of rows) out.push("row | " + relname + " " + JSON.stringify(row))
}

console.log(out.sort().join("\n"))
await db.close()
