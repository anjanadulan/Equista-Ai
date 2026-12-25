import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { Pool } from "@neondatabase/serverless"
import { campusEmail, displayName } from "../lib/auth/policy.ts"

import { bootstrapFirstAdmin, checkFixtureTarget, checkOperatorTarget } from "./first-admin.mjs"

const migrations = new URL("./migrations/", import.meta.url)
const roleBindings = [
  ["SEED_REPORTER_EMAIL", "Reporter"],
  ["SEED_FINDER_EMAIL", "Reporter"],
  ["SEED_CUSTODIAN_EMAIL", "Custodian"],
  ["SEED_ADMINISTRATOR_EMAIL", "Administrator"],
]
const seedReports = [
  ["e1476100-ca7a-47e0-be3c-89a5d79fda01", "Lost", "Lost blue water bottle"],
  ["e1476100-ca7a-47e0-be3c-89a5d79fda02", "Found", "Found blue water bottle"],
]

export function directPool() {
  const url = process.env.DATABASE_URL_UNPOOLED
  if (!url || new URL(url).hostname.split(".")[0].endsWith("-pooler")) {
    throw new Error("Set DATABASE_URL_UNPOOLED to a direct Neon connection.")
  }
  return new Pool({ connectionString: url, connectionTimeoutMillis: 15000 })
}

export async function transaction(pool, work, { rollback = false } = {}) {
  const connection = await pool.connect()
  let broken = false
  try {
    await connection.query("BEGIN")
    const result = await work(connection)
    await connection.query(rollback ? "ROLLBACK" : "COMMIT")
    return result
  } catch (error) {
    try {
      await connection.query("ROLLBACK")
    } catch {
      broken = true
    }
    throw error
  } finally {
    connection.release(broken)
  }
}

async function migrate(connection) {
  await connection.query("SELECT pg_advisory_xact_lock(1855627294, 1)")
  await connection.query(`
    CREATE TABLE IF NOT EXISTS public.equista_schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)

  const files = (await readdir(migrations))
    .filter((file) => /^\d{4}_[a-z_]+\.sql$/.test(file))
    .sort()
  const { rows } = await connection.query(
    "SELECT name, checksum FROM public.equista_schema_migrations"
  )
  const applied = new Map(rows.map(({ name, checksum }) => [name, checksum]))
  for (const file of applied.keys()) {
    if (!files.includes(file))
      throw new Error("Applied migration is missing: " + file)
  }
  const newFiles = []

  for (const file of files) {
    const migration = await readFile(new URL(file, migrations), "utf8")
    const checksum = createHash("sha256")
      .update(migration.replaceAll("\r\n", "\n"))
      .digest("hex")
    if (applied.has(file)) {
      if (applied.get(file) !== checksum)
        throw new Error("Applied migration changed: " + file)
      continue
    }

    await connection.query(migration)
    await connection.query(
      "INSERT INTO public.equista_schema_migrations (name, checksum) VALUES ($1, $2)",
      [file, checksum]
    )
    newFiles.push(file)
  }
  return newFiles
}

async function seedTaxonomy(connection) {
  await connection.query(`
    INSERT INTO equista.categories (slug, name, instant_approval) VALUES
      ('bottles', 'Bottles', true), ('electronics', 'Electronics', false), ('umbrellas', 'Umbrellas', true),
      ('bags', 'Bags', false), ('stationery', 'Stationery', true)
    ON CONFLICT DO NOTHING
  `)
  await connection.query(`
    INSERT INTO equista.zones (slug, name) VALUES
      ('library', 'Library'), ('atrium', 'Main Atrium'), ('canteen', 'Student Canteen'),
      ('lab', 'Computing Labs'), ('garden', 'Courtyard')
    ON CONFLICT DO NOTHING
  `)
}

async function seedAccounts(connection) {
  const emails = roleBindings.map(([key]) => campusEmail(process.env[key]))
  if (
    emails.some((email) => !email) ||
    new Set(emails).size !== roleBindings.length
  ) {
    throw new Error(
      "Set four distinct verified campus mailboxes in the SEED_*_EMAIL variables."
    )
  }

  const { rows } = await connection.query(
    `
    SELECT id, email, name, "createdAt" AS created_at
    FROM neon_auth."user"
    WHERE "emailVerified" AND lower(email) = ANY($1::text[])
  `,
    [emails]
  )
  const users = new Map(rows.map((row) => [campusEmail(row.email), row]))
  const missing = roleBindings.filter((_, index) => !users.has(emails[index]))
  if (missing.length > 0) {
    throw new Error(
      "Register and verify the configured accounts first: " +
        missing.map(([key]) => key).join(", ")
    )
  }

  const accounts = roleBindings.map(([, role], index) => ({
    ...users.get(emails[index]),
    role,
  }))
  for (const account of accounts) {
    await connection.query(
      `
      INSERT INTO equista.profiles (id, display_name, created_at)
      VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING
    `,
      [
        account.id,
        displayName(account.name) ?? account.email.slice(0, 80),
        account.created_at,
      ]
    )
  }
  const administrator = accounts.find(({ role }) => role === "Administrator")
  await connection.query("SELECT set_config('equista.actor_id', $1, true)", [
    administrator.id,
  ])
  for (const { id, role } of accounts) {
    await connection.query(
      "UPDATE equista.profiles SET role = $2 WHERE id = $1 AND role IS DISTINCT FROM $2",
      [id, role]
    )
  }

  for (const [index, [id, kind, title]] of seedReports.entries()) {
    const owner = accounts[index].id
    await connection.query("SELECT set_config('equista.actor_id', $1, true)", [
      owner,
    ])
    const report = await connection.query(
      `
      INSERT INTO equista.reports (id, owner_id, kind) VALUES ($1, $2, $3)
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `,
      [id, owner, kind]
    )
    if (report.rowCount === 0) {
      const existing = await connection.query(
        "SELECT 1 FROM equista.reports WHERE id = $1 AND owner_id = $2 AND kind = $3",
        [id, owner, kind]
      )
      if (existing.rowCount === 0)
        throw new Error(
          "The sample pair already belongs to different accounts."
        )
      continue
    }
    const revision = await connection.query(
      `
      INSERT INTO equista.report_revisions
        (report_id, revision, category_id, zone_id, event_at, title, safe_summary, private_details)
      SELECT $1, 1, category.id, zone.id, now() - interval '1 day', $2,
        'Sample reusable blue water bottle near the library.', 'Fictional fixture for the campus walkthrough.'
      FROM equista.categories AS category CROSS JOIN equista.zones AS zone
      WHERE category.slug = 'bottles' AND zone.slug = 'library'
    `,
      [id, title]
    )
    if (revision.rowCount !== 1)
      throw new Error(
        "The sample pair requires the Bottles category and Library zone."
      )
  }
}

export async function main(operation, options) {
  if (
    !["migrate", "seed", "bootstrap-admin"].includes(operation) ||
    options.some((value) => value !== "--accounts") ||
    (operation !== "seed" && options.length > 0)
  ) {
    throw new Error("Expected migrate, seed, seed --accounts, or bootstrap-admin.")
  }

  if (options.includes("--accounts")) checkFixtureTarget(process.env)
  if (operation === "bootstrap-admin") checkOperatorTarget(process.env, "EQUISTA_BOOTSTRAP_DATABASE_HOST")
  const pool = directPool()
  try {
    if (operation === "bootstrap-admin") {
      await transaction(pool, (connection) => bootstrapFirstAdmin(connection, process.env.EQUISTA_FIRST_ADMIN_EMAIL))
      console.log("First administrator initialized. No sample accounts or reports were created.")
    } else if (operation === "migrate") {
      const files = await transaction(pool, migrate)
      console.log(
        files.length
          ? "Applied " + files.join(", ")
          : "All migrations already applied."
      )
    } else {
      await transaction(pool, async (connection) => {
        await connection.query("SELECT pg_advisory_xact_lock(1855627294, 1)")
        await seedTaxonomy(connection)
        if (options.includes("--accounts")) await seedAccounts(connection)
      })
      console.log(
        options.includes("--accounts")
          ? "Seeded taxonomy, sample roles and report pair."
          : "Seeded categories and zones."
      )
    }
  } finally {
    await pool.end()
  }
}
