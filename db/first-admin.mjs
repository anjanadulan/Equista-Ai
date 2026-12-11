import { campusEmail } from "../lib/auth/policy.ts"

// Called by the database operator only, inside one transaction. The operator
// names the direct endpoint separately so a cached connection cannot select it.
export function checkOperatorTarget(env, setting) {
  const expected = env[setting]?.trim().toLowerCase()
  let actual
  try { actual = new URL(env.DATABASE_URL_UNPOOLED).hostname.toLowerCase() } catch { /* reject below */ }
  if (!expected || !actual || actual !== expected)
    throw new Error("Explicitly confirm the direct database hostname in " + setting + ".")
}

export function checkFixtureTarget(env) {
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production" ||
      ["production", "main"].includes(env.NEON_BRANCH?.trim().toLowerCase()) || env.EQUISTA_ALLOW_FIXTURES !== "disposable")
    throw new Error("Sample accounts and fictional reports are restricted to an explicitly disposable development database.")
  checkOperatorTarget(env, "EQUISTA_FIXTURE_DATABASE_HOST")
}

export async function bootstrapFirstAdmin(db, requestedEmail) {
  const email = campusEmail(requestedEmail)
  if (!email || !email.endsWith("@nibm.lk"))
    throw new Error("Set EQUISTA_FIRST_ADMIN_EMAIL to an approved NIBM staff mailbox.")
  // Serialize with migration/seed and the existing staff role-change operation.
  await db.query("SELECT pg_advisory_xact_lock(1855627294, 1)")
  await db.query("SELECT pg_advisory_xact_lock(1855627294, 2)")
  const active = await db.query(
    `SELECT EXISTS (SELECT 1 FROM equista.profiles WHERE role = 'Administrator')
       OR EXISTS (SELECT 1 FROM equista.audit_events WHERE action = 'role_changed'
                  AND subject_type = 'profile' AND outcome->>'to' = 'Administrator') AS initialized`
  )
  if (active.rows[0].initialized)
    throw new Error("Administrator setup has already been completed. Use staff role management.")
  const eligible = await db.query(
    `SELECT p.id FROM neon_auth."user" u JOIN equista.profiles p ON p.id = u.id
      WHERE u."emailVerified" AND lower(u.email) = $1 AND p.role = 'Reporter'
      FOR UPDATE OF p`, [email]
  )
  if (eligible.rows.length !== 1)
    throw new Error("The account must already be verified and have opened its campus workspace.")
  // The operator is not an end-user. The existing database trigger appends
  // role_changed with a null actor instead of falsely recording a self-promotion.
  await db.query("SELECT set_config('equista.actor_id', '', true)")
  await db.query("UPDATE equista.profiles SET role = 'Administrator' WHERE id = $1", [eligible.rows[0].id])
}
