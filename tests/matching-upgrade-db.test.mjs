import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm"
import { vector } from "@electric-sql/pglite-pgvector"
import { migrationFiles } from "./db-fixture.mjs"

test("migration 0015 upgrades a database that already holds reports, jobs and role grants", async (t) => {
  const db = await PGlite.create({ extensions: { vector, pg_trgm } })
  t.after(() => db.close())
  const query = async (sql, values = []) => (await db.query(sql, values)).rows
  await db.exec(`CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
    CREATE ROLE app_user; CREATE ROLE queue_worker;`)
  const apply = async (names) => {
    for (const name of names)
      await db.exec(await readFile(new URL("../db/migrations/" + name, import.meta.url), "utf8"))
  }
  const files = await migrationFiles()
  const target = files.findIndex((name) => name.startsWith("0015_"))
  assert.ok(target > 0)
  await apply(files.slice(0, target))

  const [owner, category, zone] = Array.from({ length: 3 }, randomUUID)
  await query("INSERT INTO equista.profiles(id,display_name) VALUES ($1,'Owner')", [owner])
  await query("INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bags','Bags')", [category])
  await query("INSERT INTO equista.zones(id,slug,name) VALUES ($1,'lab','Lab')", [zone])
  const save = async (state, error = null) => {
    const id = randomUUID()
    await query(`SELECT equista.save_report($1,$2,NULL,'Found','Black bag','කළු‍ බෑගය','',$3,$4,'2026-11-01T02:30Z','keep',NULL,NULL)`,
      [owner, id, category, zone])
    await query("UPDATE equista.matching_jobs SET state=$2, last_error=$3, attempt_count=4, attributes='{\"item\":\"bag\"}' WHERE report_id=$1", [id, state, error])
    return id
  }
  const complete = await save("complete")
  const gpt = await save("failed", "gpt_config")
  const jina = await save("failed", "jina_config")
  await db.exec(`
    GRANT EXECUTE ON FUNCTION equista.search_listings(text,equista.report_kind,uuid,uuid,uuid,integer,integer) TO app_user;
    GRANT EXECUTE ON FUNCTION equista.reserve_matching_jobs() TO queue_worker;`)

  await apply(files.slice(target))
  const jobs = Object.fromEntries((await query(
    "SELECT report_id, state, attribute_schema_version AS schema, attributes FROM equista.matching_jobs"
  )).map(({ report_id, ...job }) => [report_id, job]))
  assert.deepEqual(jobs[complete], { state: "complete", schema: 1, attributes: { item: "bag" } })
  assert.deepEqual(jobs[gpt], { state: "queued", schema: 2, attributes: null })
  assert.deepEqual(jobs[jina], { state: "failed", schema: 2, attributes: null })
  assert.deepEqual(await query("SELECT DISTINCT search_document AS words FROM equista.report_revisions"), [{ words: " black bag කලු බෑගය " }])
  assert.deepEqual(await query("SELECT equista.queue_outdated_matching() AS queued"), [{ queued: 1 }])
  const allowed = async (role, name) =>
    (await query("SELECT has_function_privilege($1,$2,'EXECUTE') AS allowed", [role, "equista." + name]))[0].allowed
  const search = "search_reports(jsonb,equista.report_kind,uuid,uuid,uuid,integer,integer)"
  assert.equal(await allowed("app_user", search), true)
  assert.equal(await allowed("queue_worker", search), false)
  assert.equal(await allowed("queue_worker", "queue_outdated_matching()"), true)
  assert.equal(await allowed("app_user", "queue_outdated_matching()"), false)
})
