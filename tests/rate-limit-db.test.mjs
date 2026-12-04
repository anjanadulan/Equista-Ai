import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"

const migrations = new URL("../db/migrations/", import.meta.url)

async function openDatabase(t) {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  for (const name of (await readdir(migrations)).sort())
    await db.exec(await readFile(new URL(name, migrations), "utf8"))
  return db
}

const consume = async (db, actor, action, limit, seconds) =>
  (
    await db.query(
      "SELECT equista.consume_rate_limit($1,$2,$3,make_interval(secs => $4)) AS ok",
      [actor, action, limit, seconds]
    )
  ).rows[0].ok

// Waits until the database clock has at least `minMs` left in the current one-second window.
async function waitForFreshWindow(db, minMs = 300) {
  for (;;) {
    const [{ remaining }] = (
      await db.query(
        "SELECT (1 - (extract(epoch FROM clock_timestamp()) - floor(extract(epoch FROM clock_timestamp())))) * 1000 AS remaining"
      )
    ).rows
    if (remaining >= minMs) return
    await new Promise((resolve) => setTimeout(resolve, remaining + 20))
  }
}

test("allows the limit, then blocks until the window ends", async (t) => {
  const db = await openDatabase(t)
  const actor = randomUUID()
  await waitForFreshWindow(db)
  for (let i = 0; i < 3; i++)
    assert.equal(await consume(db, actor, "report_create:1", 3, 1), true)
  assert.equal(await consume(db, actor, "report_create:1", 3, 1), false)
  assert.equal(await consume(db, actor, "report_create:1", 3, 1), false)

  const [row] = (
    await db.query(
      "SELECT count FROM equista.rate_limit_buckets WHERE actor_id = $1",
      [actor]
    )
  ).rows
  assert.equal(row.count, 3, "blocked attempts must not be counted")
})

test("a new window starts with a fresh allowance", async (t) => {
  const db = await openDatabase(t)
  const actor = randomUUID()
  await waitForFreshWindow(db)
  assert.equal(await consume(db, actor, "watch_save:1", 1, 1), true)
  assert.equal(await consume(db, actor, "watch_save:1", 1, 1), false)

  await new Promise((resolve) => setTimeout(resolve, 1100))
  assert.equal(await consume(db, actor, "watch_save:1", 1, 1), true)
  const rows = (
    await db.query(
      "SELECT count(*)::int AS n FROM equista.rate_limit_buckets WHERE actor_id = $1",
      [actor]
    )
  ).rows[0]
  assert.equal(rows.n, 2, "each window keeps its own bucket")
})

test("actors and actions are isolated", async (t) => {
  const db = await openDatabase(t)
  const first = randomUUID()
  const second = randomUUID()
  assert.equal(await consume(db, first, "claim_withdraw:3600", 1, 3600), true)
  assert.equal(await consume(db, first, "claim_withdraw:3600", 1, 3600), false)
  assert.equal(await consume(db, second, "claim_withdraw:3600", 1, 3600), true)
  assert.equal(await consume(db, first, "return_thanks:3600", 1, 3600), true)
})

test("concurrent calls on one connection never exceed the limit", async (t) => {
  const db = await openDatabase(t)
  const actor = randomUUID()
  const results = await Promise.all(
    Array.from({ length: 25 }, () =>
      consume(db, actor, "claim_submit:3600", 5, 3600)
    )
  )
  assert.equal(results.filter(Boolean).length, 5)
  const [row] = (
    await db.query(
      "SELECT count FROM equista.rate_limit_buckets WHERE actor_id = $1",
      [actor]
    )
  ).rows
  assert.equal(row.count, 5)
})

test("rejects invalid arguments and keeps the table private", async (t) => {
  const db = await openDatabase(t)
  const actor = randomUUID()
  assert.equal(await consume(db, actor, "report_create:3600", 0, 3600), false)
  assert.equal(await consume(db, actor, "report_create:3600", 5, 172801), false)
  assert.equal(await consume(db, null, "report_create:3600", 5, 3600), false)
  assert.equal(await consume(db, actor, "", 5, 3600), false)
  const [{ readable }] = (
    await db.query(
      "SELECT has_table_privilege('public', 'equista.rate_limit_buckets', 'SELECT') AS readable"
    )
  ).rows
  assert.equal(readable, false)
})

test("pruning removes only windows that ended more than a day ago", async (t) => {
  const db = await openDatabase(t)
  const actor = randomUUID()
  await db.query(
    `INSERT INTO equista.rate_limit_buckets (actor_id, action, window_start, count) VALUES
      ($1, 'report_create:3600', clock_timestamp() - interval '2 days', 4),
      ($1, 'report_create:3600', clock_timestamp() - interval '2 hours', 2)`,
    [actor]
  )
  const [{ removed }] = (
    await db.query("SELECT equista.prune_rate_limit_buckets() AS removed")
  ).rows
  assert.equal(removed, 1)
  const [{ remaining }] = (
    await db.query(
      "SELECT count(*)::int AS remaining FROM equista.rate_limit_buckets WHERE actor_id = $1",
      [actor]
    )
  ).rows
  assert.equal(remaining, 1)
})
