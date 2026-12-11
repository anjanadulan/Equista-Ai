import { neon } from "@neondatabase/serverless"

const [databaseUrl, ...extra] = process.argv.slice(2)
if (!databaseUrl || extra.length || !/^postgres(?:ql)?:\/\//i.test(databaseUrl)) {
  console.error("Usage: node evaluation/feedback-export.mjs <explicit-disposable-or-staging-db-url>")
  process.exitCode = 1
} else {
  try {
    const sql = neon(databaseUrl)
    const rows = await sql`
      SELECT ranker_version, band, suggestion_rank, factors, verdict, reason
      FROM equista.match_feedback
      ORDER BY created_at, candidate_id, actor_id
    `
    console.log(JSON.stringify(rows, null, 2))
  } catch {
    console.error("Feedback export failed.")
    process.exitCode = 1
  }
}
