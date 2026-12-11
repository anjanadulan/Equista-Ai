import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"

const migrations = new URL("../db/migrations/", import.meta.url)

test("analytics summary is admin-only, suppresses small cells and times returns", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const query = async (sql, args = []) => (await db.query(sql, args)).rows
  const result = async (sql, args) => (await query(sql, args))[0].result

  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  for (const name of (await readdir(migrations)).sort())
    await db.exec(await readFile(new URL(name, migrations), "utf8"))

  const [claimant, finder, competitor, reviewer, admin, bags, keys, lab, library] =
    Array.from({ length: 9 }, randomUUID)
  await query(
    `
    INSERT INTO equista.profiles (id, display_name, role) VALUES
      ($1,'Claimant Person','Reporter'), ($2,'Finder Person','Reporter'),
      ($3,'Competitor Person','Reporter'), ($4,'Reviewer Person','Custodian'),
      ($5,'Admin Person','Administrator');
  `,
    [claimant, finder, competitor, reviewer, admin]
  )
  await query(
    "INSERT INTO equista.categories (id,slug,name) VALUES ($1,'bags','Bags'), ($2,'keys','Keys')",
    [bags, keys]
  )
  await query(
    "INSERT INTO equista.zones (id,slug,name) VALUES ($1,'lab','Lab'), ($2,'library','Library')",
    [lab, library]
  )

  async function report(owner, kind, category, zone) {
    const id = randomUUID()
    const saved = await result(
      `
      SELECT result FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,$3,'Black bag','Canvas backpack','Private detail',
        $4,$5,now() - interval '1 day','keep',NULL,NULL,false,NULL)
    `,
      [owner, id, kind, category, zone]
    )
    assert.equal(saved, "saved")
    return id
  }

  // In-range reports: five lost (two in lab, three in library) and four found.
  const L1 = await report(claimant, "Lost", bags, lab)
  const L2 = await report(claimant, "Lost", bags, lab)
  const L3 = await report(claimant, "Lost", keys, library)
  const L4 = await report(claimant, "Lost", keys, library)
  const L5 = await report(claimant, "Lost", keys, library)
  const F1 = await report(finder, "Found", bags, library)
  const F2 = await report(finder, "Found", bags, library)
  const F3 = await report(finder, "Found", bags, library)
  const F4 = await report(finder, "Found", bags, library)
  // Out of range and open for more than 30 days: three lost, one found.
  const oldLost = [
    await report(claimant, "Lost", keys, library),
    await report(claimant, "Lost", keys, library),
    await report(claimant, "Lost", keys, library),
  ]
  const oldFound = await report(finder, "Found", bags, library)

  // Backdate without firing triggers. The found reports are two days old so that a
  // handover can follow them later in the test with a known gap.
  await db.exec("SET session_replication_role = replica")
  await query(
    "UPDATE equista.reports SET created_at = now() - interval '2 days' WHERE id = ANY($1::uuid[])",
    [[F1, F2, F3]]
  )
  await query(
    "UPDATE equista.reports SET created_at = now() - interval '45 days' WHERE id = ANY($1::uuid[])",
    [[...oldLost, oldFound]]
  )
  await db.exec("SET session_replication_role = origin")

  // Suggestions published one day ago: three in range, so the cell is shown.
  for (const [lost, found] of [
    [L1, F1],
    [L2, F2],
    [L3, F3],
  ]) {
    await query(
      `
      INSERT INTO equista.match_candidates
        (id,lost_id,lost_revision,found_id,found_revision,clip_version,ranker_version,score,evidence_score,factors,created_at)
      VALUES ($1,$2,1,$3,1,equista.matching_clip_version(),'combined-v2',0.99,0.99,'{}', now() - interval '1 day')
    `,
      [randomUUID(), lost, found]
    )
  }
  const candidateForL1F1 = (
    await query(
      "SELECT id FROM equista.match_candidates WHERE lost_id = $1 AND found_id = $2",
      [L1, F1]
    )
  )[0].id

  const submit = (actor, id, found, lost = null, source = null, candidate = null) =>
    result(
      `SELECT equista.submit_claim($1,$2,$3,$4,$5,$6,decode(repeat('aa',17),'hex'),
      substring(uuid_send($2::uuid) for 12),1) AS result`,
      [actor, id, found, lost, source, candidate]
    )
  // Approvals and completed handovers need the handover code key and the six-digit PIN that
  // the approval issued. The PIN is derived from the stored salt, as the desk does.
  const codeKey = "decode(repeat('42',32),'hex')"
  const decide = (actor, id, decision, foundRevision = null, lostRevision = null, verify = false) =>
    result(
      `SELECT equista.decide_claim($1,$2,$3,'Decision text',$4,$5,$6,${codeKey}) AS result`,
      [actor, id, decision, foundRevision, lostRevision, verify]
    )
  const handover = (actor, claim, found, hours) =>
    result(
      `SELECT equista.record_handover($1,$2,$3,'Completed',
        (SELECT created_at FROM equista.reports WHERE id = $4) + make_interval(hours => $5),
        'Handover text',
        (SELECT equista.desk_handover_pin(salt, ${codeKey}) FROM equista.handover_codes WHERE claim_id = $2),
        ${codeKey}) AS result`,
      [actor, claim, randomUUID(), found, hours]
    )

  // Claim 1 follows a suggestion; claims 2 and 3 do not. Claim 4 is rejected, claim 5 withdrawn.
  const C1 = randomUUID()
  const C2 = randomUUID()
  const C3 = randomUUID()
  const C4 = randomUUID()
  const C5 = randomUUID()
  assert.equal(await submit(claimant, C1, F1, L1, L1, candidateForL1F1), "saved")
  assert.equal(await submit(competitor, C2, F2), "saved")
  assert.equal(await submit(claimant, C3, F3), "saved")
  assert.equal(await submit(competitor, C4, F4), "saved")
  assert.equal(await submit(claimant, C5, F4), "saved")
  assert.equal(await decide(reviewer, C1, "approve", 1, 1, true), "saved")
  assert.equal(await decide(reviewer, C2, "approve", 1), "saved")
  assert.equal(await decide(reviewer, C3, "approve", 1), "saved")
  assert.equal(await decide(reviewer, C4, "reject"), "saved")
  assert.equal(
    await result("SELECT equista.withdraw_claim($1,$2) AS result", [claimant, C5]),
    "saved"
  )

  // Returns after 6, 12 and 30 hours, so the median is 12 hours and p90 is 26.4 hours.
  assert.equal(await handover(reviewer, C1, F1, 6), "saved")
  assert.equal(await handover(reviewer, C2, F2, 12), "saved")
  assert.equal(await handover(reviewer, C3, F3, 30), "saved")

  const [{ today }] = await query(
    "SELECT ((now() AT TIME ZONE 'Asia/Colombo')::date)::text AS today"
  )
  const [{ from, to }] = await query(
    `SELECT ((now() AT TIME ZONE 'Asia/Colombo')::date - 3)::text AS "from",
            ((now() AT TIME ZONE 'Asia/Colombo')::date + 1)::text AS "to"`
  )
  const summary = async (actor, start = from, end = to) =>
    (await query("SELECT equista.analytics_summary($1,$2,$3) AS result", [actor, start, end]))[0]
      .result

  // Access: only an Administrator may read the aggregates.
  for (const actor of [finder, reviewer, claimant]) {
    await assert.rejects(summary(actor), /Administrator access required/)
  }
  await assert.rejects(summary(randomUUID()), /Administrator access required/)
  await assert.rejects(summary(admin, to, from), /Invalid analytics range/)

  const s = await summary(admin)

  // Totals and return timing.
  assert.equal(s.totals.reports, 9)
  assert.equal(s.totals.lost, 5)
  assert.equal(s.totals.found, 4)
  assert.equal(s.totals.returned, 3)
  assert.equal(s.totals.returnRate, 0.75)
  assert.equal(s.totals.medianHours, 12)
  assert.equal(s.totals.p90Hours, 26.4)

  // Breakdown cells below three are suppressed.
  const bagsRow = s.categories.find((row) => row.name === "Bags")
  const keysRow = s.categories.find((row) => row.name === "Keys")
  assert.deepEqual(bagsRow, { name: "Bags", lost: null, found: 4, total: 6 })
  assert.deepEqual(keysRow, { name: "Keys", lost: 3, found: null, total: 3 })
  assert.deepEqual(s.zones, [
    { name: "Library", lost: 3 },
    { name: "Lab", lost: null },
  ])

  // Funnel: five claims were submitted and three of them were approved and handed over.
  assert.deepEqual(s.funnel, {
    submitted: 5,
    approved: 3,
    handedOver: 3,
    rejected: null,
    withdrawn: null,
  })

  // Matching: three suggestions are shown, but only one return followed a suggestion,
  // so that numerator and its share are suppressed.
  assert.deepEqual(s.matching, {
    suggestions: 3,
    returns: 3,
    returnsAfterSuggestion: null,
    share: null,
  })

  // Open items older than 30 days: three lost (shown), one found (suppressed), no claims.
  assert.deepEqual(s.open, {
    lostOver30Days: 3,
    foundOver30Days: null,
    pendingClaimsOver30Days: null,
  })

  assert.ok(Array.isArray(s.trend) && s.trend.length >= 1)
  for (const week of s.trend) {
    assert.match(week.week, /^\d{4}-\d{2}-\d{2}$/)
    for (const cell of [week.lost, week.found, week.returned])
      assert.ok(cell === null || (Number.isInteger(cell) && cell >= 3))
  }
  const weeks = s.trend.map((week) => week.week)
  assert.deepEqual(weeks, [...weeks].sort())

  // Aggregates only: no display names, report text or emails leave the function.
  const serialized = JSON.stringify(s)
  for (const secret of ["Person", "Black bag", "Private detail", "@"]) {
    assert.equal(serialized.includes(secret), false, secret)
  }

  // A single day contains only the four found reports created today, so no return
  // timing is shown: fewer than three returns in range.
  const today1 = await summary(admin, today, today)
  assert.equal(today1.totals.found, 1)
  assert.equal(today1.totals.returned, 0)
  assert.equal(today1.totals.returnRate, 0)
  assert.equal(today1.totals.medianHours, null)
  assert.equal(today1.totals.p90Hours, null)

  // The cell rule itself: counts of two or fewer are suppressed, three and above are kept.
  const cells = await query(
    "SELECT equista.analytics_cell(2) AS two, equista.analytics_cell(3) AS three, equista.analytics_cell(0) AS zero"
  )
  assert.deepEqual(cells[0], { two: null, three: 3, zero: null })
})
