import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { readFile } from "node:fs/promises"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"
import { freshDatabase } from "./db-fixture.mjs"
import { adminRewardListQuery, adminRewardSummaryQuery, adminRewardDecisionQuery } from "../lib/rewards/admin-queries.ts"

test("verified-return recognition: transaction, identity, review, privacy and local-month boundaries", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())
  const query = async (text, params = []) => (await db.query(text, params)).rows
  const value = async (text, params = []) =>
    Object.values((await query(text, params))[0])[0]
  const actor = async (role = "Reporter", verified = true) => {
    const id = randomUUID()
    await query(
      "INSERT INTO equista.profiles(id,display_name,role) VALUES ($1,'Private full name',$2)",
      [id, role]
    )
    await query('INSERT INTO neon_auth."user" VALUES ($1,$2,$3)', [
      id,
      id + "@student.nibm.lk",
      verified,
    ])
    return id
  }
  const owner = await actor(),
    staff = await actor("Custodian"),
    admin = await actor("Administrator")
  const finders = await Promise.all(Array.from({ length: 5 }, () => actor()))
  const category = await value(
    "INSERT INTO equista.categories(slug,name) VALUES ('bag','Bag') RETURNING id"
  )
  const zone = await value(
    "INSERT INTO equista.zones(slug,name) VALUES ('library','Library') RETURNING id"
  )
  const impact = (id) => value("SELECT equista.reward_dashboard($1)", [id])
  const participate = (id, on) =>
    value("SELECT equista.set_reward_participation($1,$2)", [id, on])
  const review = (id, h, d) =>
    value(id === admin ? adminRewardDecisionQuery : "SELECT equista.review_reward($1,$2,$3)", [id, h, d])
  const latest = () => value("SELECT count(*)::int FROM equista.reward_ledger")
  const makeClaim = async (finder, approver = staff) => {
    const report = randomUUID(),
      claim = randomUUID()
    assert.equal(
      await value(
        `SELECT result FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,'Found','Red bag','Canvas bag','Secret engraving',$3,$4,now(),'keep',NULL,NULL,false,NULL)`,
        [finder, report, category, zone]
      ),
      "saved"
    )
    const submit = (id) =>
      value(
        `SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,
      decode(repeat('ab',17),'hex'),substring(uuid_send($2::uuid) for 12),1)`,
        [id, claim, report]
      )
    assert.equal(await submit(finder), "unavailable")
    assert.equal(await submit(owner), "saved")
    if (approver === finder)
      await query("UPDATE equista.profiles SET role='Custodian' WHERE id=$1", [
        finder,
      ])
    assert.equal(
      await value(
        `SELECT equista.decide_claim($1,$2,'approve','Verified',1,NULL,false,${deskTestKeySql})`,
        [approver, claim]
      ),
      approver === finder ? "unavailable" : "saved"
    )
    if (approver === finder) {
      // Exercise the reward trigger against a pre-0015 approval by the finder.
      await db.transaction(async (tx) => {
        await tx.query("SELECT set_config('equista.actor_id',$1,true)", [finder])
        await tx.query(
          "UPDATE equista.claims SET status='Approved', decision_reason='Verified' WHERE id=$1",
          [claim]
        )
        await tx.query(`SELECT equista.issue_handover_code($1,${deskTestKeySql})`, [claim])
      })
      await query("UPDATE equista.profiles SET role='Reporter' WHERE id=$1", [
        finder,
      ])
    }
    return claim
  }
  const complete = (
    claim,
    attempt = randomUUID(),
    date = null,
    custodian = staff,
    outcome = "Completed"
  ) =>
    value(
      `SELECT equista.record_handover($1,$2,$3,$4,coalesce($5::timestamptz,now()),'staff confirmation',
        ${deskTestPinSql("$2")},${deskTestKeySql})`,
      [custodian, claim, attempt, outcome, date]
    )
  const give = async (finder, date = null) => {
    const claim = await makeClaim(finder),
      attempt = randomUUID()
    assert.equal(await complete(claim, attempt, date), "saved")
    return attempt
  }

  assert.deepEqual(await impact(finders[0]), { enabled: false })
  assert.equal(await participate(finders[0], true), false)
  await give(finders[0])
  assert.equal(await latest(), 0, "disabled campus must not accrue points")
  await db.exec("UPDATE equista.settings SET rewards_enabled = true")
  const initial = await impact(finders[0])
  assert.equal(initial.points, 0)
  assert.deepEqual(initial.history, [])
  assert.equal(initial.optedIn, false)
  assert.equal(initial.alias, null)
  assert.ok(!("level" in initial) && !("badges" in initial) && !("thanks_received" in initial) && !("owl_of_month" in initial))
  assert.equal((await impact(admin)).points, 0)
  assert.deepEqual(await impact(randomUUID()), { enabled: false })
  assert.equal(await participate(staff, true), true)

  const claim = await makeClaim(finders[0]),
    key = randomUUID()
  assert.equal(
    await complete(claim, randomUUID(), null, staff, "Incomplete"),
    "saved"
  )
  assert.equal(await latest(), 0)
  await db.exec("BEGIN")
  assert.equal(await complete(claim, key), "saved")
  assert.equal(await latest(), 1)
  await db.exec("ROLLBACK")
  assert.equal(
    await latest(),
    0,
    "rolling back physical return must undo its credit"
  )
  assert.equal(await complete(claim, key), "saved")
  assert.equal(await complete(claim, key), "saved")
  assert.equal(await complete(claim, randomUUID()), "saved")
  assert.equal(await latest(), 1)
  assert.deepEqual((await impact(owner)).history, [])
  assert.deepEqual(await query(adminRewardSummaryQuery,[admin]),[{enabled:true,active:1,disputed:0,reversed:0}])
  assert.deepEqual(await query(adminRewardListQuery,[owner,null,26,0]),[])
  assert.deepEqual(await query(adminRewardSummaryQuery,[staff]),[])
  const listing=await query(adminRewardListQuery,[admin,"active",26,0])
  assert.equal(listing.length,1)
  assert.deepEqual(Object.keys(listing[0]).sort(),["at","canReview","id","points","status","title"])
  assert.equal(listing[0].id,key)
  assert.equal(listing[0].canReview,true)
  assert.equal(await value(adminRewardDecisionQuery,[owner,key,"dispute"]),"unavailable")
  assert.equal(await value(adminRewardDecisionQuery,[staff,key,"dispute"]),"unavailable")
  assert.equal(await value(adminRewardDecisionQuery,[admin,key,"reverse"]),"conflict")
  assert.equal(await latest(),1,"unauthorized or invalid review decisions do not create point credits")
  assert.equal(await participate(finders[0], true),true)
  assert.ok((await impact(finders[0])).badges.some(b => b.key === "first_return"))
  const noEmail = await actor("Reporter", false)
  await give(noEmail)
  assert.equal(await latest(), 1)
  const selfApprover = await actor()
  await complete(await makeClaim(selfApprover, selfApprover))
  assert.equal(
    await latest(),
    1,
    "a finder cannot approve their own credit then switch role"
  )
  const selfRecorder = await actor(),
    selfClaim = await makeClaim(selfRecorder)
  await query("UPDATE equista.profiles SET role='Custodian' WHERE id=$1", [
    selfRecorder,
  ])
  assert.equal(
    await complete(selfClaim, randomUUID(), null, selfRecorder),
    "unavailable"
  )
  assert.equal(
    await latest(),
    1,
    "the person recording the handover cannot receive its credit"
  )

  const boundary = await value(
    "SELECT (date_trunc('month', now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo')::text"
  )
  const before = await value(
    "SELECT ($1::timestamptz - interval '1 microsecond')::text",
    [boundary]
  )
  await give(finders[0], before)
  await give(finders[0], boundary)
  const afterBoundary = await impact(finders[0])
  assert.equal(afterBoundary.returns, 3)
  assert.equal(
    afterBoundary.campus.returns,
    2,
    "previous local month is excluded, exact boundary included"
  )
  await give(finders[0])
  await give(finders[0])
  assert.equal((await impact(finders[0])).level.key,"guardian")
  assert.ok((await impact(finders[0])).badges.some(b=> b.key === "trusted_finder"))
  for (const finder of finders.slice(1)) await give(finder)
  for (const finder of finders.slice(0, 4))
    assert.equal(await participate(finder, true), true)
  assert.deepEqual(
    (await impact(owner)).board,
    [],
    "suppress a board with four eligible opt-ins"
  )
  assert.equal(await participate(owner, true), true)
  assert.deepEqual(
    (await impact(owner)).board,
    [],
    "an opt-in with no current contribution is not a cohort member"
  )
  assert.equal(await participate(finders[4], true), true)
  const published = await impact(owner)
  assert.equal(published.boardVisible, true)
  assert.deepEqual(
    published.board.map((b) => b.rank),
    [1, 2, 2, 2, 2]
  )
  assert.deepEqual(
    published.board.map((b) => b.points),
    [40, 10, 10, 10, 10]
  )
  for (const b of published.board) {
    assert.deepEqual(Object.keys(b).sort(), [
      "alias",
      "badge",
      "points",
      "rank",
    ])
    assert.match(b.alias, /^Campus Owl [A-F0-9]{12}$/)
  }
  assert.equal(await participate(finders[4], false), true)
  assert.deepEqual((await impact(owner)).board, [])
  assert.equal((await impact(finders[4])).alias, null)
  assert.equal(
    (await impact(owner)).campus.returns,
    8,
    "an opt-out does not remove a campus return"
  )

  assert.equal(await review(owner, key, "dispute"), "unavailable")
  assert.equal(await review(staff, key, "dispute"), "unavailable")
  assert.equal(await review(admin, key, "reverse"), "conflict")
  assert.equal(await review(admin, key, "dispute"), "saved")
  const held = await impact(finders[0])
  assert.equal(held.points, 40)
  assert.equal(held.campus.returns, 7)
  assert.equal(held.history.filter((x) => x.status === "disputed").length, 1)
  assert.equal(held.level.key,"scout")
  assert.ok(!held.badges.some(b=> b.key === "trusted_finder"))
  assert.equal(await review(admin, key, "restore"), "saved")
  assert.equal((await impact(finders[0])).points, 50)
  assert.equal(await review(admin, key, "dispute"), "saved")
  assert.ok((await query(adminRewardListQuery,[admin,"disputed",26,0])).some(row=>row.id===key))
  assert.equal(await review(admin, key, "reverse"), "saved")
  assert.ok((await query(adminRewardListQuery,[admin,"reversed",26,0])).some(row=>row.id===key))
  assert.equal(await review(admin, key, "reverse"), "saved")
  assert.equal(await review(admin, key, "restore"), "conflict")
  const reversed = await impact(finders[0])
  assert.equal(reversed.points, 40)
  assert.equal(
    reversed.history.filter((x) => x.kind === "reversal" && x.points === -10)
      .length,
    1
  )
  assert.equal(
    await value(
      "SELECT count(*)::int FROM equista.audit_events WHERE action='reward_review'"
    ),
    4
  )

  // An active return disappears from all derived lifetime recognition immediately on review.
  assert.equal(reversed.level.key, "scout")
  assert.ok(!reversed.badges.some(b => b.key === "trusted_finder"))
  assert.deepEqual(reversed.thanks_received, { count: 0, presets: {grateful:0,"made-day":0,"campus-kindness":0} })
  const level = n => value("SELECT equista.reward_level($1)", [n])
  for (const [n, key, next_key, progress, next_at] of [
    [0,"owlet","scout",0,2],[1,"owlet","scout",1,2],[2,"scout","guardian",0,5],
    [4,"scout","guardian",2,5],[5,"guardian","legend",0,15],[14,"guardian","legend",9,15],
    [15,"legend",null,0,null],[25,"legend",null,0,null],
  ]) assert.deepEqual(await level(n), {key,next_key,progress,next_at})

  // Exercise the two time badges with controlled report and physical handover times.
  // Dates are in the past so backdated physical returns and DB insertion time differ.
  for (const [clock, elapsed, speed, night] of [
    ["19:59:59.999999","24 hours 1 microsecond",false,false],
    ["20:00:00","24 hours",true,true],["05:59:59.999999","0 seconds",true,true],
    ["06:00:00","-1 second",false,false],
  ]) {
    const finder = await actor()
    await participate(finder,true)
    const testClaim = await makeClaim(finder)
    const dt = "2020-02-05T"+clock+"+05:30"
    await query("UPDATE equista.reports SET created_at=$2::timestamptz-$3::interval WHERE id=(SELECT found_report_id FROM equista.claims WHERE id=$1)", [testClaim,dt,elapsed])
    assert.equal(await complete(testClaim,randomUUID(),dt),"saved")
    const badges = (await impact(finder)).badges
    assert.equal(badges.some(b=>b.key==="speed_finder"),speed,dt)
    assert.equal(badges.some(b=>b.key==="night_owl"),night,dt)
    for (const b of badges) assert.ok(Number.isFinite(Date.parse(b.earned_at)))
    assert.equal(await review(admin, await value("SELECT id FROM equista.handovers WHERE claim_id=$1",[testClaim]), "dispute"),"saved")
    assert.deepEqual((await impact(finder)).badges,[])
  }

  // Five leaderboard aliases in a closed Colombo month; equal counts award exactly the
  // first alias in the leaderboard's existing sort order, no UUID, sender or item exposed.
  await participate(finders[4], true)
  for (const finder of finders.slice(1)) await give(finder, before)
  const contenders = await Promise.all(finders.map(async finder=>({finder,alias:(await impact(finder)).alias})))
  const [expected, ...others] = contenders.sort((a,b)=>a.alias < b.alias ? -1 : 1)
  assert.deepEqual((await impact(owner)).owl_of_month,{alias:expected.alias,count:1})
  assert.ok((await impact(expected.finder)).badges.some(b=>b.key==="owl_of_month"))
  for (const {finder} of others) assert.ok(!(await impact(finder)).badges.some(b=>b.key==="owl_of_month"))
  assert.equal(await participate(expected.finder,false),true)
  for (const name of ["level","badges","thanks_received","owl_of_month"]) {
    assert.ok(!(name in await impact(expected.finder)),name)
  }
  assert.deepEqual(await value("SELECT equista.reward_badges($1)",[expected.finder]),[])
  assert.equal((await impact(owner)).owl_of_month,null,"removed opt-in takes the historical cohort below five")

  const privateFinder=await actor()
  await participate(privateFinder,true)
  const fk=await give(privateFinder)
  assert.equal(await value("SELECT equista.send_return_thanks($1,claim_id,'made-day') FROM equista.handovers WHERE id=$2",[owner,fk]),true)
  assert.deepEqual((await impact(privateFinder)).thanks_received,{count:1,presets:{grateful:0,"made-day":1,"campus-kindness":0}})
  assert.equal(await review(admin,fk,"dispute"),"saved")
  assert.equal((await impact(privateFinder)).thanks_received.count,0)
  assert.equal(await review(admin,fk,"restore"),"saved")
  assert.equal((await impact(privateFinder)).thanks_received.count,1)


  // A current zone lead is recomputed, not stored. Once 25 active credits dwindle
  // to 24 the lifetime Campus Guardian badge disappears without a cleanup job.
  const zoneChampion = await actor()
  await participate(zoneChampion, true)
  const medals = async id => (await impact(id)).badges.map(b=>b.key)
  assert.ok(!(await medals(zoneChampion)).includes("zone_hero"))
  let lastCredit
  for (let i=0;i<24;i++) lastCredit=await give(zoneChampion)
  assert.ok((await medals(zoneChampion)).includes("zone_hero"))
  assert.ok(!(await medals(zoneChampion)).includes("campus_guardian"))
  lastCredit=await give(zoneChampion)
  assert.ok((await medals(zoneChampion)).includes("campus_guardian"))
  assert.equal(await review(admin,lastCredit,"dispute"),"saved")
  assert.equal(await review(admin,lastCredit,"reverse"),"saved")
  assert.ok(!(await medals(zoneChampion)).includes("campus_guardian"))
  assert.ok(!(await medals(privateFinder)).includes("zone_hero"))

  await assert.rejects(
    db.exec("UPDATE equista.reward_ledger SET points=points"),
    /append-only/
  )
  await assert.rejects(
    db.exec("DELETE FROM equista.reward_ledger"),
    /append-only/
  )
})

test("upgrading an existing dashboard grantee preserves invoker access without new public privileges", async (t) => {
  const db = await freshDatabase()
  t.after(()=>db.close())
  await db.exec(`
    CREATE ROLE rewards_test_app;
    GRANT USAGE ON SCHEMA equista,neon_auth TO rewards_test_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA equista,neon_auth TO rewards_test_app;
    GRANT EXECUTE ON FUNCTION equista.reward_member(uuid,equista.account_role),equista.reward_dashboard(uuid) TO rewards_test_app;
  `)
  const sql=await readFile(new URL("../db/migrations/0012_rewards_recognition.sql",import.meta.url),"utf8")
  await db.exec(sql)
  const id=randomUUID()
  await db.query("INSERT INTO equista.profiles(id,display_name) VALUES($1,'Test Finder')",[id])
  await db.query('INSERT INTO neon_auth."user" VALUES ($1,$2,true)',[id,id+"@student.nibm.lk"])
  await db.exec("UPDATE equista.settings SET rewards_enabled=true")
  await db.query("SELECT equista.set_reward_participation($1,true)",[id])
  await db.exec("SET ROLE rewards_test_app")
  const dashboard=(await db.query("SELECT equista.reward_dashboard($1) AS data",[id])).rows[0].data
  assert.equal(dashboard.level.key,"owlet")
  assert.deepEqual(dashboard.badges,[])
  assert.equal(dashboard.owl_of_month,null)
  await db.exec("RESET ROLE; CREATE ROLE rewards_test_public; GRANT USAGE ON SCHEMA equista TO rewards_test_public; SET ROLE rewards_test_public;")
  await assert.rejects(db.query("SELECT equista.reward_badges($1)",[id]),/permission denied/)
})
