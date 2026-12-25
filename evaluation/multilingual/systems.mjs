/** Every compared method, scored by the SQL the app runs, in an in-memory database. */
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { searchGroups } from "../../lib/language/search.ts"
import { reportAttributes } from "../../lib/matching/attributes.ts"
import { JINA_EMBEDDING_VERSION } from "../../lib/matching/model.ts"
import { approveTerms } from "../../lib/matching/v2-terms.ts"
import { freshDatabase } from "../../tests/db-fixture.mjs"

/** What combined-v2 stored for a report. Its model could only choose from these same approved words. */
function v2Attributes({ title, summary, category }) {
  const { items, colors, materials, shapes } = approveTerms(title, summary, category)
  return { item: items[0] ?? null, colors, materials, shape: shapes[0] ?? null }
}

export async function openEvaluation({ found, lost }) {
  const db = await freshDatabase()
  const rows = async (sql, values = []) => (await db.query(sql, values)).rows
  const reports = [...found.map((row) => ({ ...row, kind: "Found" })), ...lost.map((row) => ({ ...row, kind: "Lost" }))]
  const owners = { Found: randomUUID(), Lost: randomUUID() }
  await rows("INSERT INTO equista.profiles(id,display_name) VALUES ($1,'Finder'),($2,'Owner')", [owners.Found, owners.Lost])
  const taxonomy = async (table, slugs) => {
    const ids = new Map()
    for (const slug of new Set(slugs)) {
      const [row] = await rows(`INSERT INTO equista.${table}(slug,name) VALUES ($1,$1) RETURNING id`, [slug])
      ids.set(slug, row.id)
    }
    return ids
  }
  const categories = await taxonomy("categories", reports.map(({ category }) => category))
  const zones = await taxonomy("zones", reports.map(({ zone }) => zone))
  for (const report of reports) {
    const [saved] = await rows(
      "SELECT result FROM equista.save_report_with_matching_consent($1,$2,NULL,$3,$4,$5,'',$6,$7,$8,'remove',NULL,NULL,false,$9)",
      [owners[report.kind], report.id, report.kind, report.title, report.summary, categories.get(report.category),
        zones.get(report.zone), report.at, JINA_EMBEDDING_VERSION]
    )
    assert.equal(saved.result, "saved")
    await rows(
      "INSERT INTO equista.report_embeddings(report_id,revision,modality,model_version,embedding) VALUES ($1,1,'text',$2,$3)",
      [report.id, JINA_EMBEDDING_VERSION, JSON.stringify(report.text)]
    )
  }

  const keys = new Map(found.map(({ id, key }) => [id, key]))
  const attributes = async (schema, read) => {
    for (const report of reports)
      await rows(
        "UPDATE equista.matching_jobs SET state='complete', attribute_schema_version=$3, attributes=$2 WHERE report_id=$1",
        [report.id, JSON.stringify(read(report)), schema]
      )
  }
  /** One query per lost report, each with every listing the method returned, best first. */
  const queries = (candidates) =>
    lost.map(({ id, key, family, language, answer }) => ({
      key, family, language, answer, candidates: candidates.get(id) ?? [],
    }))
  const search = async (call) => {
    const results = new Map()
    for (const report of lost)
      results.set(report.id, (await call(report.title)).map(({ id }) => ({ key: keys.get(id) })))
    return queries(results)
  }
  const pairs = async (sql) => {
    const results = Map.groupBy(await rows(sql), ({ source }) => source)
    return queries(
      new Map([...results].map(([id, list]) => [
        id, list.map(({ peer, score, evidence, factors }) => ({ key: keys.get(peer), score, evidence, factors })),
      ]))
    )
  }

  return {
    db,
    close: () => db.close(),
    // People type a few words, so the title stands for the search.
    keywordOld: () => search((text) =>
      rows("SELECT id FROM equista.search_listings($1,'Found',NULL,NULL,NULL,100,0) WITH ORDINALITY ORDER BY ordinality", [text])),
    keywordNew: () => search((text) =>
      rows("SELECT id FROM equista.search_reports($1,'Found',NULL,NULL,NULL,100,0) WITH ORDINALITY ORDER BY ordinality",
        [JSON.stringify(searchGroups(text))])),
    embeddings: () => pairs(`
      SELECT lost.report_id AS source, found.report_id AS peer,
        round((1 - (lost.embedding OPERATOR(public.<=>) found.embedding))::numeric, 6)::float8 AS score,
        round((1 - (lost.embedding OPERATOR(public.<=>) found.embedding))::numeric, 6)::float8 AS evidence
      FROM equista.report_embeddings AS lost JOIN equista.report_embeddings AS found ON true
      JOIN equista.reports AS a ON a.id = lost.report_id AND a.kind = 'Lost'
      JOIN equista.reports AS b ON b.id = found.report_id AND b.kind = 'Found'
      ORDER BY 1, 3 DESC, 2`),
    async combinedV2() {
      await attributes(1, v2Attributes)
      return pairs(`
        SELECT report.id AS source, pair.peer_id AS peer, pair.score::float8, pair.evidence_score::float8 AS evidence
        FROM equista.reports AS report, equista.score_matching_pairs(report.id) AS pair
        WHERE report.kind = 'Lost' ORDER BY 1, 3 DESC, 2`)
    },
    prepareV3: () => attributes(2, ({ title, summary }) => reportAttributes(title, summary)),
    /** Uses match_ranker() of the migration, or `ranker` when calibrating. */
    async combinedV3(ranker) {
      if (ranker)
        await db.exec(`CREATE OR REPLACE FUNCTION equista.match_ranker() RETURNS jsonb
          LANGUAGE sql IMMUTABLE RETURN '${JSON.stringify(ranker)}'::jsonb`)
      return pairs(`
        SELECT report.id AS source, pair.peer_id AS peer, pair.score::float8, pair.evidence_score::float8 AS evidence, pair.factors
        FROM equista.reports AS report, equista.rank_matches(report.id) AS pair
        WHERE report.kind = 'Lost' ORDER BY 1, 3 DESC, 2`)
    },
    ranker: async () => (await rows("SELECT equista.match_ranker() AS ranker"))[0].ranker,
    v2Cutoff: async () => (await rows("SELECT equista.combined_match_cutoff()::float8 AS cutoff"))[0].cutoff,
  }
}

/** Applies a cutoff and the limit of five, as equista.publish_matching_candidates does. */
export const suggestions = (queries, cutoff = null) =>
  queries.map(({ candidates, ...query }) => ({
    ...query,
    shown: candidates
      .filter(({ evidence }) => cutoff === null || evidence >= cutoff)
      .map(({ key }) => key)
      .slice(0, 5),
  }))

export const allPairs = (queries) =>
  queries.flatMap(({ answer, candidates }) =>
    candidates.map(({ key, score, evidence }) => ({ score, evidence, correct: key === answer }))
  )
