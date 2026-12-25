import { randomBytes, randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { compileFunction } from "node:vm"
import ts from "typescript"

import { createTranslator } from "../lib/i18n/messages.ts"
import { JINA_EMBEDDING_VERSION as version } from "../lib/matching/model.ts"
import { freshDatabase } from "./db-fixture.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)

/** Loads app modules with their real imports, replacing only what `mocks` names. */
export function appLoader(mocks, env) {
  const cache = new Map()
  function load(path) {
    if (cache.has(path)) return cache.get(path)
    const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    })
    const exports = {}
    cache.set(path, exports)
    compileFunction(outputText, ["exports", "require", "process"])(
      exports,
      (id) => {
        if (Object.hasOwn(mocks, id)) return mocks[id]
        if (!id.startsWith("@/") && !id.startsWith(".")) return require(id)
        const file = id.startsWith("@/") ? join(root, id.slice(2)) : resolve(dirname(path), id)
        return load(existsSync(file) ? file : file + ".ts")
      },
      { env }
    )
    return exports
  }
  return (path) => load(join(root, path))
}

export class Redirect extends Error {
  constructor(url) {
    super("redirect " + url)
    this.url = url
  }
}

export const form = (fields) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields))
    for (const item of [value].flat()) if (item !== null) data.append(key, item)
  return data
}

/** A migrated database with one person per role and the real server code running on it. */
export async function ownershipFixture(t, mocks = {}) {
  const db = await freshDatabase()
  t.after(() => db.close())
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const value = async (sql, args) => Object.values((await rows(sql, args))[0] ?? {})[0]
  const [owner, finder, impostor, reviewer, rival, admin, category, zone] =
    Array.from({ length: 8 }, randomUUID)
  await rows(
    `INSERT INTO equista.profiles (id, display_name, role) VALUES
      ($1,'Owner','Reporter'),($2,'Finder','Reporter'),($3,'Impostor','Reporter'),
      ($4,'Reviewer','Custodian'),($5,'Rival','Custodian'),($6,'Admin','Administrator')`,
    [owner, finder, impostor, reviewer, rival, admin]
  )
  await rows("INSERT INTO equista.categories (id,slug,name) VALUES ($1,'wallets','Wallets')", [category])
  await rows("INSERT INTO equista.zones (id,slug,name) VALUES ($1,'canteen','Canteen')", [zone])

  const env = {
    CLAIM_EVIDENCE_KEYS: JSON.stringify({ 1: randomBytes(32).toString("base64url") }),
    HANDOVER_CODE_KEY: randomBytes(32).toString("base64url"),
    REPORT_PHOTO_SIGNING_SECRET: "test-only-photo-signing-secret-of-enough-bytes",
  }
  const session = { viewer: null, limited: false, queries: [] }
  const profiles = { owner, finder, impostor, reviewer, rival, admin }
  const roles = { reviewer: "Custodian", rival: "Custodian", admin: "Administrator" }
  const signIn = (name) => {
    session.viewer = { id: profiles[name], role: roles[name] ?? "Reporter" }
  }
  const blobs = new Map()
  const load = appLoader(
    {
      "server-only": {},
      "next/cache": { revalidatePath() {} },
      "next/navigation": { redirect: (url) => { throw new Redirect(url) } },
      react: { cache: (work) => work },
      "@/lib/db": {
        getDatabase: () => async (strings, ...args) => {
          const text = strings.reduce((sql, part, index) => sql + "$" + index + part)
          session.queries.push(args)
          return rows(text, args)
        },
      },
      "@/lib/auth/viewer": { readViewer: async () => ({ viewer: session.viewer }) },
      "@/lib/i18n/server": { getTranslator: async () => createTranslator("en") },
      "@/lib/rate-limit": {
        consumeRateLimit: async () =>
          session.limited ? { ok: false, retryAfterSeconds: 60 } : { ok: true },
      },
      "@/lib/reports/blob": {
        photoSigningSecret: () => env.REPORT_PHOTO_SIGNING_SECRET,
        getReportPhoto: async (key) =>
          blobs.has(key)
            ? { statusCode: 200, stream: new Response(blobs.get(key)).body }
            : null,
      },
      ...mocks,
    },
    env
  )

  async function report(actor, kind, text = {}, id = randomUUID(), revision = null) {
    const {
      title = "Black wallet",
      summary = "Found near the stairs",
      details = "",
      photo = kind === "Found",
      approved = photo,
    } = text
    const key = photo && revision === null ? "reports/" + id + "/photo.webp" : null
    const [saved] = await rows(
      `SELECT result FROM equista.save_report_with_matching_consent(
        $1,$2,$3,$4,$5,$6,$7,$8,$9,now() - interval '1 day',$10,$11,$12,$13,$14)`,
      [actor, id, revision, kind, title, summary, details, category, zone,
        key ? "replace" : "keep", key, key ? 100 : null, approved, approved ? version : null]
    )
    if (saved.result !== "saved") throw new Error(saved.result)
    return id
  }

  async function match(lost, found) {
    const id = randomUUID()
    await rows(
      `INSERT INTO equista.match_candidates
        (id,lost_id,lost_revision,found_id,found_revision,model_version,ranker_version,score,evidence_score,factors)
      VALUES ($1,$2,1,$3,1,equista.matching_model_version(),'combined-v2',0.99,0.99,'{}')`,
      [id, lost, found]
    )
    return id
  }

  return { ...profiles, category, zone, db, rows, value, env, session, signIn, blobs, load, report, match }
}
