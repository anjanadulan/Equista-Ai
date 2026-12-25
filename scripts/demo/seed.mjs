// Fictional people, items and events for the local demo. Everything goes through the same
// SQL functions as the app, in order, then each step is moved back to its place in time.
import { bootstrapFirstAdmin } from "../../db/first-admin.mjs"
import { sealEvidence } from "../../lib/claims/crypto.ts"
import { checkListing, LISTING_RULES_VERSION } from "../../lib/language/listing-rules.ts"
import { JINA_EMBEDDING_VERSION } from "../../lib/matching/model.ts"
import {
  PHOTO_FIRST_CATEGORY,
  PHOTO_FIRST_SUMMARY,
  PHOTO_FIRST_TITLE,
  PHOTO_FIRST_ZONE,
} from "../../lib/reports/photo-first.ts"
import { deriveTagCode, hashTagCode } from "../../lib/tags/code.ts"
import { consume } from "../../workers/matching/processing.ts"
import { approvedImageEmbedding, jinaEmbedding } from "../../workers/matching/providers.ts"
import { createJobStore } from "../../workers/matching/store.ts"
import { DEMO_PASSWORD, demoAccounts, demoId } from "./accounts.mjs"
import { createOwnershipSeed } from "./ownership.mjs"

const zones = [
  { key: "library", map: "library" },
  { key: "canteen", map: "canteen" },
  { key: "lab", map: "lecture-a" },
  { key: "atrium", map: "auditorium" },
  { key: "garden", map: "sports" },
  { key: "lectures", name: "Lecture Block B", map: "lecture-b" },
  { key: "parking", name: "Car Park", map: "car-park" },
  { key: "security", name: "Security Desk", map: "security" },
]
const neighbours = [
  ["library", "lab"], ["library", "atrium"], ["canteen", "garden"],
  ["canteen", "lectures"], ["security", "parking"], ["atrium", "lectures"],
]

/** `day` counts back from today; times are Sri Lanka time. `lostAt`/`foundAt` is the event. */
const reports = {
  "cap-found": {
    by: "assistant", kind: "Found", day: 98, time: "10:20", event: "09:30", desk: "Security desk cabinet",
    title: "Grey baseball cap", summary: "Grey cotton cap, left on a chair.",
    category: "accessories", zone: "canteen",
  },
  "umbrella-old": {
    by: "assistant", kind: "Found", day: 95, time: "15:10", event: "14:30", desk: "Security desk cabinet",
    title: "Blue umbrella", summary: "Long blue umbrella with a wooden handle.",
    category: "umbrellas", zone: "library",
  },
  "umbrella-lost": {
    by: "owner", kind: "Lost", day: 13, time: "16:20", event: "14:00",
    title: "Red folding umbrella", summary: "Red umbrella with a white band and a brown curved handle.",
    details: "One rib near the handle was repaired with black thread.",
    category: "umbrellas", zone: "atrium", photo: "umbrella-lost",
  },
  "umbrella-found": {
    by: "finder", kind: "Found", day: 12, time: "09:10", event: "08:30",
    title: "Red umbrella with brown handle", summary: "Red folding umbrella with a white band, left on a bench.",
    details: "One rib is tied with black thread.",
    category: "umbrellas", zone: "atrium", photo: "umbrella-found",
  },
  "keys-found": {
    by: "custodian", kind: "Found", day: 11, time: "11:45", event: "11:15", desk: "Security desk cabinet",
    title: "Two keys on an orange lanyard", summary: "Two keys on a short orange lanyard.",
    details: "The brass key has the number 27 stamped on it.",
    category: "keys", zone: "security", photo: "keys-found",
  },
  "backpack-lost": {
    by: "owner", kind: "Lost", day: 9, time: "15:05", event: "12:40",
    title: "Black laptop backpack", summary: "Black fabric backpack with a laptop sleeve and a red zip tag.",
    details: "The front pocket has a blue umbrella cover. My statistics notes are inside.",
    category: "bags", zone: "canteen", photo: "backpack-lost",
  },
  "glasses-found": {
    by: "finder", kind: "Found", day: 8, time: "10:25", event: "10:00",
    title: "Brown glasses", summary: "Glasses with a brown frame, found on a reading table.",
    details: "The left arm has a small letter N inside.",
    category: "accessories", zone: "library", photo: "glasses-found",
  },
  "backpack-found": {
    by: "finder", kind: "Found", day: 8, time: "13:30", event: "13:00",
    title: "Black backpack with laptop sleeve", summary: "Black fabric backpack with a red zip tag, left under a table.",
    details: "The front pocket holds a blue umbrella cover and printed statistics notes.",
    category: "bags", zone: "lectures", photo: "backpack-found",
  },
  "calculator-lost": {
    by: "owner", kind: "Lost", day: 7, time: "17:15", event: "15:30",
    title: "Black scientific calculator", summary: "Black plastic scientific calculator with orange keys.",
    details: "The initials NP are scratched inside the battery cover. There is a star sticker on the back.",
    category: "electronics", zone: "lab", photo: "calculator-lost",
  },
  "calculator-found": {
    by: "custodian", kind: "Found", day: 6, time: "09:40", event: "09:00", desk: "Main desk shelf A",
    title: "Scientific calculator", summary: "Black plastic scientific calculator with orange keys, handed in from the lab.",
    details: "NP is scratched inside the battery cover. Star sticker on the back.",
    category: "electronics", zone: "lab", photo: "calculator-found",
  },
  "wallet-found": {
    by: "finder", kind: "Found", day: 6, time: "18:05", event: "17:40",
    title: "Brown leather wallet", summary: "Small brown leather wallet with a round clasp.",
    details: "Green lining. Inside: a bus season ticket, a key card and a photo of a dog.",
    category: "accessories", zone: "parking", photo: "wallet-found",
  },
  "earbuds-lost": {
    by: "finder", kind: "Lost", day: 5, time: "12:20", event: "10:15",
    title: "White wireless earbuds", summary: "White wireless earbuds in a white charging case.",
    details: "The case has an orange cord loop. The left bud is quieter than the right.",
    category: "electronics", zone: "garden", photo: "earbuds-lost",
  },
  "earbuds-found": {
    by: "owner", kind: "Found", day: 4, time: "08:50", event: "08:45", photoOnly: true,
    photo: "earbuds-found",
  },
  "charger-found": {
    by: "custodian", kind: "Found", day: 4, time: "14:10", event: "13:30", desk: "Main desk shelf A",
    title: "Black laptop charger", summary: "Black laptop charger with a USB-C cable.",
    details: "A strip of green tape is wrapped around the plug.",
    category: "electronics", zone: "lab", photo: "charger-found",
  },
  "bottle-lost": {
    by: "owner", kind: "Lost", day: 3, time: "17:30", event: "14:20",
    title: "Blue steel water bottle", summary: "Blue metal water bottle with a black cap and a round sticker.",
    details: "The initials NP are scratched under the base. There is an orange band inside the lid.",
    category: "bottles", zone: "library", photo: "bottle-lost",
  },
  "bottle-found": {
    by: "finder", kind: "Found", day: 2, time: "09:15", event: "08:40",
    title: "Blue metal water bottle", summary: "Blue steel water bottle with a black cap, found near the library stairs.",
    details: "NP is scratched under the base. Orange band inside the lid, two dents near the bottom.",
    category: "bottles", zone: "library", photo: "bottle-found",
  },
  "notebook-lost": {
    by: "impostor", kind: "Lost", day: 2, time: "15:45", event: "11:00",
    title: "Green spiral notebook", summary: "Green spiral notebook with a cream label and lecture notes.",
    details: "The first page has a drawing of a train.",
    category: "stationery", zone: "lectures", photo: "notebook-lost",
  },
  "umbrella-desk": {
    by: "custodian", kind: "Found", day: 1, time: "11:20", event: "10:45", desk: "Main desk shelf A",
    title: "Yellow folding umbrella", summary: "Yellow folding umbrella, left near the stage.",
    details: "LANKA RAIN is printed inside the strap. Green tape on the handle, three bent ribs.",
    category: "umbrellas", zone: "atrium",
  },
  "charger-lost": {
    by: "impostor", kind: "Lost", day: 1, time: "10:30", event: "09:00",
    title: "Laptop charger", summary: "Black laptop charger, USB-C, lost after a lab class.",
    details: "There is green tape near the plug.",
    category: "electronics", zone: "lab",
  },
  // Two listings for "Needs a look": one that stays visible and one that the rules hide.
  "lunchbag-lost": {
    by: "finder", kind: "Lost", day: 1, time: "12:40", event: "11:30",
    title: "Lunch bag", summary: "Green lunch bag with two boxes. Some idiot moved it from the bench.",
    category: "bags", zone: "garden",
  },
  "phone-advert": {
    by: "finder", kind: "Lost", day: 1, time: "13:10", event: "12:00",
    title: "Phone for sale", summary: "Galaxy A14 in good condition, Rs 45,000, price negotiable.",
    category: "electronics", zone: "canteen",
  },
}

/** A moment `day` days ago in Sri Lanka, always in the past. */
function campusTime(day, time) {
  const date = new Date(Date.now() - day * 86_400_000)
    .toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" })
  return new Date(`${date}T${time}:00+05:30`)
}

/**
 * Seeds the database.
 * - `createUser` adds a verified Neon Auth user and returns its id
 * - `storePhoto(key, bytes)` saves a file in the private photo store
 * - `request` is a `fetch` that reaches the simulated providers
 */
export async function seedDemo({ db, secrets, photos, createUser, storePhoto, request }) {
  const ids = {}
  const categoryIds = {}
  const zoneIds = {}
  const query = async (text, values) => (await db.query(text, values)).rows

  /** Calls a workflow function and fails unless it gives the expected answer (null: any). */
  async function call(name, values, expected = "saved") {
    const slots = values.map((_, index) => "$" + (index + 1)).join(", ")
    const [row] = await query(`SELECT * FROM equista.${name}(${slots}) AS result`, values)
    const answer = row?.result ?? row?.[name]
    if (expected !== null && answer !== expected)
      throw new Error(`Demo seed: ${name} answered ${JSON.stringify(row)}`)
    return row
  }

  const ownership = await createOwnershipSeed({ query, call, keys: secrets.CLAIM_EVIDENCE_KEYS })

  const store = createJobStore((strings, ...values) =>
    query(strings.reduce((text, part, index) => text + "$" + index + part), values)
  )
  async function runMatching() {
    for (let jobs = await store.reserve(); jobs.length; jobs = await store.reserve())
      for (const job of jobs)
        await consume(job, store, {
          text: (version, text) =>
            jinaEmbedding(secrets.JINA_API_KEY, version, { text }, request),
          image: (version, photo) =>
            approvedImageEmbedding(
              {
                blobOrigin: secrets.MATCHING_BLOB_ORIGIN,
                blobToken: secrets.BLOB_READ_WRITE_TOKEN,
                jinaKey: secrets.JINA_API_KEY,
              },
              version,
              photo,
              () => store.photoEligible(job),
              request
            ),
        })
  }

  const clocks = Object.entries(
    Object.groupBy(
      await query(`
        SELECT format('%I.%I', col.table_schema, col.table_name) AS "table", col.column_name AS name
        FROM information_schema.columns AS col
        JOIN information_schema.tables AS tab USING (table_schema, table_name)
        WHERE col.table_schema = 'equista' AND tab.table_type = 'BASE TABLE'
          AND col.data_type = 'timestamp with time zone' AND col.is_generated = 'NEVER'
      `),
      ({ table }) => table
    )
  )

  /**
   * Runs `work` now, then moves every timestamp it wrote back to `moment`. Tables are
   * discovered, so new migrations are covered. Triggers are off only while moving time,
   * because history tables rightly refuse updates.
   */
  async function at(moment, work) {
    const [{ start }] = await query("SELECT clock_timestamp()::text AS start")
    await work()
    await runMatching()
    const shift = (name) =>
      `"${name}" = CASE WHEN "${name}" BETWEEN '${start}' AND clock_timestamp()
        THEN "${name}" - ('${start}'::timestamptz - '${moment.toISOString()}'::timestamptz) ELSE "${name}" END`
    const recent = (name) => `"${name}" BETWEEN '${start}' AND clock_timestamp()`
    await db.exec(
      "BEGIN; SET LOCAL session_replication_role = replica;" +
        clocks
          .map(
            ([table, columns]) =>
              `UPDATE ${table} SET ${columns.map(({ name }) => shift(name)).join(", ")}
               WHERE ${columns.map(({ name }) => recent(name)).join(" OR ")};`
          )
          .join("\n") +
        "COMMIT;"
    )
  }

  async function saveReport(name) {
    const report = reports[name]
    let photo = null
    if (report.photo) {
      const { image } = photos[report.photo]
      photo = { key: `reports/${demoId(name)}/${demoId("photo:" + name)}.webp`, size: image.length }
      storePhoto(photo.key, image)
    }
    const values = [
      ids[report.by],
      demoId(name),
      ...(report.desk ? [] : [null, report.kind]),
      report.photoOnly ? PHOTO_FIRST_TITLE : report.title,
      report.photoOnly ? PHOTO_FIRST_SUMMARY : report.summary,
      report.details ?? "",
      report.photoOnly ? PHOTO_FIRST_CATEGORY : categoryIds[report.category],
      report.photoOnly ? PHOTO_FIRST_ZONE : zoneIds[report.zone],
      campusTime(report.day, report.event),
      photo ? "replace" : "remove",
      photo?.key ?? null,
      photo?.size ?? null,
      photo !== null,
      photo ? JINA_EMBEDDING_VERSION : null,
    ]
    if (report.desk)
      await call("save_desk_intake", [...values, demoId("desk:" + report.desk), "Student at the counter"])
    else await call("save_report_with_matching_consent", values)
    if (!report.photoOnly)
      await call("record_listing_check", [
        demoId(name), 1, JSON.stringify({ version: LISTING_RULES_VERSION, ...checkListing(report) }),
      ], null)
    if (report.kind === "Found")
      await ownership?.saveDetails(ids[report.by], name, report.desk ? "custodian" : "finder")
  }

  async function submitClaim(name, { by, found, lost, evidence }) {
    const sealed = sealEvidence(evidence, secrets.CLAIM_EVIDENCE_KEYS)
    await call("submit_claim", [
      ids[by], demoId(name), demoId(found), lost ? demoId(lost) : null, null, null,
      sealed.ciphertext, sealed.nonce, sealed.keyVersion,
      ...((await ownership?.answers({ actorId: ids[by], claim: name, found, lost, statement: evidence })) ?? []),
    ])
  }

  const codeKey = Buffer.from(secrets.HANDOVER_CODE_KEY, "base64url")
  const decide = (claim, decision, reason, linked = false) =>
    call("decide_claim", [
      ids.custodian, demoId(claim), decision, reason, 1, linked ? 1 : null, linked, codeKey,
    ])

  await at(campusTime(100, "08:00"), async () => {
    for (const [key, { email, name, role }] of Object.entries(demoAccounts)) {
      const createdAt = campusTime(100, "08:00")
      ids[key] = await createUser({ email, name, password: DEMO_PASSWORD, emailVerified: true, createdAt })
      await query("INSERT INTO equista.profiles (id, display_name) VALUES ($1, $2)", [ids[key], name])
      if (role === "Administrator")
        await db.transaction((connection) => bootstrapFirstAdmin(connection, email))
    }
    for (const key of ["custodian", "assistant"])
      await call("assign_staff_role", [ids.admin, ids[key], "Custodian", 1])
    // Rewards are switched on by the database operator; there is no function for it.
    await query("UPDATE equista.settings SET rewards_enabled = true")

    // Same starting categories and zones as `npm run db:seed`.
    await db.exec(`
      INSERT INTO equista.categories (slug, name) VALUES
        ('bottles', 'Bottles'), ('electronics', 'Electronics'), ('umbrellas', 'Umbrellas'),
        ('bags', 'Bags'), ('stationery', 'Stationery') ON CONFLICT DO NOTHING;
      INSERT INTO equista.zones (slug, name) VALUES
        ('library', 'Library'), ('atrium', 'Main Atrium'), ('canteen', 'Student Canteen'),
        ('lab', 'Computing Labs'), ('garden', 'Courtyard') ON CONFLICT DO NOTHING;
    `)
    const [{ instant }] = await query("SELECT to_regclass('equista.instant_approvals') IS NOT NULL AS instant")
    if (instant)
      await query("UPDATE equista.categories SET instant_approval = true WHERE slug IN ('bottles', 'umbrellas', 'stationery')")
    for (const { id, slug } of await query("SELECT id, slug FROM equista.categories")) categoryIds[slug] = id
    for (const { id, slug } of await query("SELECT id, slug FROM equista.zones")) zoneIds[slug] = id
    for (const [key, name] of [["keys", "Keys and cards"], ["accessories", "Wallets and glasses"]]) {
      categoryIds[key] = demoId("category:" + key)
      await call("manage_taxonomy", [ids.admin, "categories", categoryIds[key], "create", name])
    }
    for (const { key, name, map } of zones) {
      if (name) {
        zoneIds[key] = demoId("zone:" + key)
        await call("manage_taxonomy", [ids.admin, "zones", zoneIds[key], "create", name])
      }
      await call("set_zone_map_shape", [ids.admin, zoneIds[key], map])
    }
    for (const [first, second] of neighbours)
      await call("set_zone_neighbour", [ids.admin, zoneIds[first], zoneIds[second], true])
    for (const name of ["Main desk shelf A", "Security desk cabinet"])
      await call("manage_desk_location", [ids.custodian, demoId("desk:" + name), "add", name])
  })

  const events = Object.entries(reports).map(([name, { day, time }]) => ({
    day, time, run: () => saveReport(name),
  }))
  events.push(
    {
      day: 14, time: "10:00",
      async run() {
        const id = demoId("tag:laptop")
        const code = deriveTagCode(id, Buffer.from(secrets.TAG_CODE_SECRET, "base64url"))
        await call("register_item_tag", [
          ids.owner, id, hashTagCode(code), "Silver laptop", categoryIds.electronics,
          "Charger sleeve is purple.", null,
        ])
        await call("save_campus_watch", [ids.owner, null, zoneIds.library, null, null], true)
      },
    },
    {
      // An item may only be given away by staff who did not take it in.
      day: 5, time: "09:15",
      run: () => call("record_desk_event", [
        ids.custodian, demoId("cap-found"), "donated", null, "Given to the student welfare society.",
      ]),
    },
    {
      day: 12, time: "12:30",
      run: () => submitClaim("claim-umbrella", {
        by: "owner", found: "umbrella-found", lost: "umbrella-lost",
        evidence: "One rib near the handle was repaired with black thread. I left it at the atrium after the 2 pm lecture.",
      }),
    },
    {
      day: 11, time: "09:20",
      run: () => decide("claim-umbrella", "approve", "The repaired rib matches the finder's note.", true),
    },
    {
      day: 11, time: "13:05",
      async run() {
        const { pin } = await call(
          "desk_handover_code_for_claimant", [ids.owner, demoId("claim-umbrella"), codeKey], null
        )
        await call("record_handover", [
          ids.custodian, demoId("claim-umbrella"), demoId("handover-umbrella"), "Completed",
          new Date(), "Student card checked at the desk.", pin, codeKey,
        ])
      },
    },
    {
      day: 11, time: "18:00",
      run: () => call("send_return_thanks", [ids.owner, demoId("claim-umbrella"), "made-day"], true),
    },
    {
      day: 7, time: "11:10",
      run: () => submitClaim("claim-backpack", {
        by: "owner", found: "backpack-found", lost: "backpack-lost",
        evidence: "The front pocket has a blue umbrella cover and my statistics handout.",
      }),
    },
    {
      day: 5, time: "15:20",
      run: () => submitClaim("claim-calculator-wrong", {
        by: "impostor", found: "calculator-found", evidence: "It is black and has orange keys. I use it for maths.",
      }),
    },
    {
      day: 4, time: "10:05",
      run: () => decide("claim-calculator-wrong", "reject", "The claim only repeats what the public listing shows."),
    },
    {
      day: 3, time: "12:15",
      run: () => submitClaim("claim-calculator", {
        by: "owner", found: "calculator-found", lost: "calculator-lost",
        evidence: "My initials NP are scratched inside the battery cover.",
      }),
    },
    {
      day: 2, time: "16:40",
      run: () => submitClaim("claim-wallet", {
        by: "impostor", found: "wallet-found", evidence: "Brown leather wallet with a round clasp. I lost it near the car park.",
      }),
    },
    ...[["custodian", 4], ["finder", 3], ["owner", 2]].map(([key, day]) => ({
      day, time: "18:30", run: () => call("mark_all_inbox_read", [ids[key]], null),
    })),
    {
      day: 1, time: "09:30",
      run: () => decide("claim-backpack", "approve", "The items in the front pocket match.", true),
    }
  )
  events.sort((a, b) => campusTime(a.day, a.time) - campusTime(b.day, b.time))
  for (const { day, time, run } of events) await at(campusTime(day, time), run)

  return { ids, categoryIds, zoneIds }
}
