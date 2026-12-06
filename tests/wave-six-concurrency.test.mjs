import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"

const bin = process.env.EQUISTA_WAVE6_PG_BIN
const migrations = new URL("../db/migrations/", import.meta.url)

function postgresCommand(command, args, input, applicationName) {
  const executable = join(
    bin,
    command + (process.platform === "win32" ? ".exe" : "")
  )
  return new Promise((complete, reject) => {
    const child = execFile(
      executable,
      args,
      {
        env: { ...process.env, PGAPPNAME: applicationName ?? "wave6" },
        windowsHide: true,
        timeout: 30_000,
      },
      (error, stdout, stderr) => {
        if (error)
          reject(new Error(command + " failed: " + (stderr || error.message)))
        else complete(stdout.trim())
      }
    )
    child.stdin.on("error", (error) => {
      if (error.code !== "EPIPE") reject(error)
    })
    child.stdin.end(input)
  })
}

async function availablePort() {
  const socket = createServer()
  await new Promise((done, reject) => {
    socket.once("error", reject)
    socket.listen(0, "127.0.0.1", done)
  })
  const { port } = socket.address()
  await new Promise((done, reject) =>
    socket.close((error) => (error ? reject(error) : done()))
  )
  return port
}

test(
  "independent PostgreSQL sessions serialize claims and completed handovers",
  {
    skip:
      !bin && "Set EQUISTA_WAVE6_PG_BIN to a local PostgreSQL bin directory",
    timeout: 90_000,
  },
  async (t) => {
    const parent = await realpath(tmpdir())
    const directory = await mkdtemp(join(parent, "equista-wave6-"))
    const data = join(directory, "data")
    const logs = join(directory, "postgres.log")
    const port = await availablePort()
    const username = "wave6_runner"
    let started = false
    t.after(async () => {
      if (started)
        await postgresCommand("pg_ctl", [
          "stop",
          "-D",
          data,
          "-m",
          "immediate",
          "-w",
        ])
      const target = await realpath(directory)
      assert.equal(dirname(target), resolve(parent))
      assert.ok(basename(target).startsWith("equista-wave6-"))
      await rm(target, { recursive: true, force: true, maxRetries: 4 })
    })

    await postgresCommand("initdb", [
      "-D",
      data,
      "--locale=C",
      "--encoding=UTF8",
      "--auth=trust",
      "-U",
      username,
    ])
    await postgresCommand("pg_ctl", [
      "start",
      "-D",
      data,
      "-l",
      logs,
      "-o",
      "-h 127.0.0.1 -p " + port,
      "-w",
    ])
    started = true
    const sql = (input, applicationName) =>
      postgresCommand(
        "psql",
        [
          "-XqAtw",
          "-v",
          "ON_ERROR_STOP=1",
          "-h",
          "127.0.0.1",
          "-p",
          String(port),
          "-U",
          username,
          "-d",
          "postgres",
        ],
        input,
        applicationName
      )

    // The transaction tests do not use embeddings. The full migration chain and
    // active suggestion behavior run in wave-six-db.test.mjs with pgvector.
    for (const name of [
      "0001_foundations.sql",
      "0002_workflow.sql",
      "0004_live_reports.sql",
    ])
      await sql(await readFile(new URL(name, migrations), "utf8"))
    await sql(`
    CREATE VIEW equista.active_match_candidates AS
      SELECT NULL::uuid AS id, NULL::uuid AS lost_id, NULL::uuid AS lost_owner, NULL::uuid AS found_id
      WHERE false;
  `)
    await sql(
      await readFile(new URL("0008_claims_and_staff.sql", migrations), "utf8")
    )

    // Share the real two-session handover race with the rewards migration.
    await sql(`
      CREATE SCHEMA neon_auth;
      CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY,email text,"emailVerified" boolean);
    `)
    await sql(await readFile(new URL("0009_community_rewards.sql", migrations), "utf8"))
    // The race fixture omits matching and retention infrastructure. The code
    // migration needs the retention profile marker even in this fixture.
    await sql("ALTER TABLE equista.profiles ADD COLUMN deleted_at timestamptz;")
    await sql(await readFile(new URL("0016_custodian_desk.sql", migrations), "utf8"))
    const [
      first,
      second,
      finder,
      custodian,
      category,
      zone,
      found,
      lost,
      firstClaim,
      secondClaim,
      firstAttempt,
      secondAttempt,
    ] = Array.from({ length: 12 }, randomUUID)
    await sql(`
    INSERT INTO equista.profiles (id, display_name, role) VALUES
      ('${first}','First','Reporter'), ('${second}','Second','Reporter'),
      ('${finder}','Finder','Reporter'), ('${custodian}','Custodian','Custodian');
    INSERT INTO neon_auth."user" SELECT id, id::text || '@student.nibm.lk', true FROM equista.profiles;
    UPDATE equista.reward_policy SET enabled=true;
    INSERT INTO equista.categories (id,slug,name) VALUES ('${category}','bags','Bags');
    INSERT INTO equista.zones (id,slug,name) VALUES ('${zone}','lab','Lab');
    BEGIN;
    INSERT INTO equista.reports (id, owner_id, kind) VALUES
      ('${found}','${finder}','Found'), ('${lost}','${first}','Lost');
    INSERT INTO equista.report_revisions
      (report_id, revision, category_id, zone_id, event_at, title, safe_summary, private_details)
    VALUES
      ('${found}',1,'${category}','${zone}',now(),'Black bag','Canvas backpack',''),
      ('${lost}',1,'${category}','${zone}',now(),'Lost black bag','Canvas backpack','');
    COMMIT;
    SELECT equista.submit_claim('${first}','${firstClaim}','${found}','${lost}',NULL,NULL,
      decode(repeat('aa',17),'hex'),decode(repeat('aa',12),'hex'),1);
    SELECT equista.submit_claim('${second}','${secondClaim}','${found}',NULL,NULL,NULL,
      decode(repeat('aa',17),'hex'),decode(repeat('bb',12),'hex'),1);
  `)

    async function waitForEvent(session, event) {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (
          (await sql(`SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity WHERE application_name = '${session}' AND wait_event = '${event}'
      );`)) === "t"
        )
          return
        await delay(40)
      }
      assert.fail(
        "Expected PostgreSQL session " + session + " to wait for " + event
      )
    }

    async function race(firstSql, secondSql) {
      const owner = sql(
        "BEGIN;\n" + firstSql + "\nSELECT pg_sleep(3);\nCOMMIT;\n",
        "wave6-owner"
      )
      const workers = [owner]
      void owner.catch(() => {})
      try {
        await waitForEvent("wave6-owner", "PgSleep")
        const challenger = sql(secondSql, "wave6-challenger")
        workers.push(challenger)
        void challenger.catch(() => {})
        await waitForEvent("wave6-challenger", "advisory")
        return await Promise.all(workers)
      } finally {
        await Promise.allSettled(workers)
      }
    }

    assert.deepEqual(
      await race(
        `SELECT equista.decide_claim('${custodian}','${firstClaim}','approve','Verified.',1,1,true,${deskTestKeySql});`,
        `SELECT equista.decide_claim('${custodian}','${secondClaim}','approve','Verified.',1,NULL,false,${deskTestKeySql});`
      ),
      ["saved", "conflict"]
    )
    assert.equal(
      await sql(
        `SELECT count(*) FROM equista.claims WHERE found_report_id = '${found}' AND status = 'Approved';`
      ),
      "1"
    )

    assert.deepEqual(
      await race(
        `SELECT equista.record_handover('${custodian}','${firstClaim}','${firstAttempt}','Completed',now(),NULL,${deskTestPinSql(`'${firstClaim}'`)},${deskTestKeySql});`,
        `SELECT equista.record_handover('${custodian}','${firstClaim}','${secondAttempt}','Completed',now(),NULL,${deskTestPinSql(`'${firstClaim}'`)},${deskTestKeySql});`
      ),
      ["saved", "saved"]
    )
    assert.equal(
      await sql(`
    SELECT concat_ws(',',
      (SELECT count(*) FROM equista.handovers WHERE found_report_id = '${found}' AND outcome = 'Completed'),
      (SELECT count(*) FROM equista.audit_events WHERE action = 'handover_recorded' AND subject_id IN ('${firstAttempt}','${secondAttempt}')),
      (SELECT count(*) FROM equista.audit_events WHERE action = 'report_status_changed' AND subject_id IN ('${found}','${lost}')),
      (SELECT status FROM equista.claims WHERE id = '${firstClaim}'),
      (SELECT status FROM equista.claims WHERE id = '${secondClaim}'));
  `),
      "1,1,2,Handed over,Rejected"
    )
    assert.equal(await sql(`
      SELECT concat_ws(',', count(*), sum(points)) FROM equista.reward_ledger
      WHERE recipient_id='${finder}' AND handover_id IN ('${firstAttempt}','${secondAttempt}');
    `), "1,10", "concurrent confirmations award the verified finder exactly once")
  }
)
