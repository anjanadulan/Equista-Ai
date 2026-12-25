SET check_function_bodies = off;
-- Matching v3 and multilingual search.
--
-- combined-v2 (0006, 0013) needed shared English words: two text-only reports without a common
-- word could not reach its cutoff. combined-v3 rests on meaning, photos and shared concepts
-- (attributes schema 2, filled from lib/language/concepts.ts) and treats equal wording as a bonus.
-- score_matching_pairs, combined_match_weights and combined_match_cutoff stay as they were, because
-- evaluation/wave7-* reproduces the recorded v2 results with them. The app no longer calls them.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- Every tunable number of the ranker. The text scale, the item, colour, material and feature weights,
-- their conflicts, the wording bonus, "cutoff" and "strong" were chosen on the calibration families of
-- evaluation/multilingual (synthetic text, see docs/evaluation-v3.md). The photo, place, time, shape and
-- category numbers were picked by hand and are not measured. "strong" must equal STRONG_MATCH_SCORE in
-- lib/matching/model.ts; tests/matching-v3-db.test.mjs checks that.
--   scale           raw cosine that counts as 0 and as 1. Raw cosines of unrelated texts already
--                   sit near 0.47 and same-item texts in two languages near 0.59.
--   weights         averaged over the signals both reports have
--   wording_bonus   added for shared words, never required
--   context         share of the ranking score given to place and time; not part of the evidence
--   conflict        the evidence is multiplied by these when the reports contradict each other
--   strong_support  total weight a pair needs before it may be called Strong. Text plus item type is
--                   not enough: many umbrellas are "an umbrella".
CREATE FUNCTION equista.match_ranker() RETURNS jsonb
LANGUAGE sql IMMUTABLE
RETURN '{
  "version": "combined-v3",
  "cutoff": 0.69,
  "strong": 0.79,
  "strong_support": 0.70,
  "scale": {"text": [0.40, 0.95], "image": [0.60, 0.95], "photoText": [0.50, 0.66]},
  "weights": {"text": 0.35, "image": 0.35, "photoText": 0.25, "item": 0.30, "color": 0.30,
              "material": 0.07, "shape": 0.05, "feature": 0.08},
  "wording_bonus": 0.10,
  "context": {"location": 0.05, "time": 0.05},
  "conflict": {"item": 0.65, "color": 0.45, "material": 0.85, "shape": 0.90, "time": 0.75},
  "category": {"same_item": 0.95, "other": 0.85}
}'::jsonb;

-- Bands of older rankers keep the threshold they were frozen with.
CREATE FUNCTION equista.match_band(p_ranker text, p_score numeric) RETURNS text
LANGUAGE sql IMMUTABLE
RETURN CASE WHEN p_score >= CASE p_ranker
    WHEN 'combined-v3' THEN (equista.match_ranker() ->> 'strong')::numeric
    ELSE 0.649771 END
  THEN 'Strong' ELSE 'Possible' END;

-- 0 at the low end of the scale, 1 at the high end.
CREATE FUNCTION equista.match_rescale(p_value double precision, p_scale jsonb)
RETURNS double precision LANGUAGE sql IMMUTABLE
RETURN CASE WHEN p_value IS NOT NULL THEN greatest(0, least(1,
  (p_value - (p_scale ->> 0)::float8) / ((p_scale ->> 1)::float8 - (p_scale ->> 0)::float8))) END;

-- Colours people mix up. They neither support nor contradict each other much.
CREATE FUNCTION equista.near_colors(p_a text[], p_b text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1 FROM unnest(p_a) AS a, unnest(p_b) AS b
    WHERE 'multicolour' IN (a, b) OR ARRAY[a || ' ' || b, b || ' ' || a] && ARRAY[
      'gray silver', 'gray black', 'gray white', 'silver white', 'beige brown', 'beige white',
      'gold yellow', 'clear white', 'pink purple', 'pink red', 'purple blue', 'orange red',
      'orange yellow', 'brown red', 'brown orange', 'blue green']
  )
$$;

-- What each open, visible and fully processed report brings to a comparison.
CREATE VIEW equista.match_inputs AS
SELECT report.id, report.kind, report.owner_id, rev.revision, rev.category_id, rev.zone_id, rev.event_at,
  -- A photo-only report stores placeholder wording, a system category and an unknown place.
  rev.category_id = 'a5994d55-e296-4bb8-82e4-25ce8aefce10'::uuid AS photo_only,
  tsvector_to_array(rev.keyword_document) AS lexemes,
  known.terms ->> 'item' AS item,
  coalesce(known.terms ->> 'itemGroup', known.terms ->> 'item') AS item_group,
  ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(known.terms -> 'items') = 'array' THEN known.terms -> 'items' END)) AS items,
  ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(known.terms -> 'colors') = 'array' THEN known.terms -> 'colors' END)) AS colors,
  ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(known.terms -> 'materials') = 'array' THEN known.terms -> 'materials' END)) AS materials,
  ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(known.terms -> 'features') = 'array' THEN known.terms -> 'features' END)) AS features,
  known.terms ->> 'shape' AS shape,
  description.embedding AS text_embedding, image.embedding AS image_embedding
FROM equista.reports AS report
JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
JOIN equista.matching_jobs AS job ON (job.report_id, job.revision) = (rev.report_id, rev.revision)
  AND job.model_version = equista.matching_model_version() AND job.state = 'complete'
-- Schema 1 attributes used a different word list, so comparing them would invent conflicts.
LEFT JOIN LATERAL (
  SELECT job.attributes AS terms
  WHERE job.attribute_schema_version = 2 AND jsonb_typeof(job.attributes) = 'object'
) AS known ON true
LEFT JOIN equista.report_embeddings AS description
  ON (description.report_id, description.revision, description.model_version)
    = (rev.report_id, rev.revision, job.model_version) AND description.modality = 'text'
LEFT JOIN equista.report_photos AS photo ON (photo.report_id, photo.revision) = (rev.report_id, rev.revision)
  AND photo.matching_approval_model = job.model_version
LEFT JOIN equista.report_embeddings AS image
  ON (image.report_id, image.revision, image.model_version)
    = (photo.report_id, photo.revision, job.model_version) AND image.modality = 'image'
WHERE report.status = 'Open' AND NOT report.hidden;

-- Compares one report with every open report of the other kind.
--   evidence_score  is this the same item? Compared with "cutoff".
--   score           ranking order: evidence plus place and time. Compared with "strong".
-- factors holds {value, weight} per signal; "conflict": true marks a contradiction.
CREATE FUNCTION equista.rank_matches(p_report uuid, p_use_images boolean DEFAULT true)
RETURNS TABLE (peer_id uuid, peer_revision integer, score numeric, evidence_score numeric, factors jsonb)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH source AS MATERIALIZED (
    SELECT * FROM equista.match_inputs WHERE id = p_report
  ), peers AS MATERIALIZED (
    SELECT * FROM equista.match_inputs WHERE kind <> (SELECT kind FROM source)
  ), compared AS MATERIALIZED (
    SELECT source.photo_only OR peer.photo_only AS photo_only,
      peer.id AS peer_id, peer.revision AS peer_revision,
      moment.found_at, moment.lost_at,
      equista.match_rescale(similarity.text, equista.match_ranker() #> '{scale,text}') AS text,
      equista.match_rescale(similarity.image, equista.match_ranker() #> '{scale,image}') AS image,
      -- A photo stands in for a missing description, in either direction.
      CASE WHEN similarity.text IS NULL THEN
        equista.match_rescale(similarity.photo_text, equista.match_ranker() #> '{scale,photoText}')
      END AS photo_text,
      CASE
        WHEN source.item IS NULL OR peer.item IS NULL THEN NULL
        WHEN source.item = peer.item THEN 1
        WHEN source.item = ANY (peer.items) OR peer.item = ANY (source.items) THEN 0.8
        -- "bag" and "backpack"
        WHEN source.item_group = peer.item OR peer.item_group = source.item THEN 0.8
        -- "handbag" and "backpack"
        WHEN source.item_group = peer.item_group THEN 0.3
        ELSE 0
      END::float8 AS item,
      CASE
        WHEN cardinality(source.colors) = 0 OR cardinality(peer.colors) = 0 THEN NULL
        WHEN source.colors && peer.colors THEN CASE
          WHEN source.colors <@ peer.colors AND peer.colors <@ source.colors THEN 1 ELSE 0.8 END
        WHEN equista.near_colors(source.colors, peer.colors) THEN 0.4
        ELSE 0
      END::float8 AS color,
      CASE
        WHEN cardinality(source.materials) = 0 OR cardinality(peer.materials) = 0 THEN NULL
        WHEN source.materials && peer.materials THEN 1 ELSE 0
      END::float8 AS material,
      CASE WHEN source.shape IS NULL OR peer.shape IS NULL THEN NULL
        WHEN source.shape = peer.shape THEN 1 ELSE 0 END::float8 AS shape,
      -- People mention different details, so only a shared one says anything.
      CASE WHEN source.features && peer.features THEN 1 END::float8 AS feature,
      CASE WHEN NOT (source.photo_only OR peer.photo_only) THEN (
        SELECT count(*)::float8 / nullif(cardinality(source.lexemes) + cardinality(peer.lexemes) - count(*), 0)
        FROM unnest(source.lexemes) AS lexeme WHERE lexeme = ANY (peer.lexemes)
      ) END AS lexical,
      CASE
        WHEN source.photo_only OR peer.photo_only THEN NULL
        WHEN source.zone_id = peer.zone_id THEN 1
        WHEN EXISTS (
          SELECT 1 FROM equista.zone_adjacency AS near
          WHERE (near.zone_a, near.zone_b) = (least(source.zone_id, peer.zone_id), greatest(source.zone_id, peer.zone_id))
        ) THEN 0.5
        ELSE 0
      END::float8 AS location,
      equista.match_time_score(moment.lost_at, moment.found_at)::float8 AS time,
      source.category_id = peer.category_id OR source.photo_only OR peer.photo_only AS same_category
    FROM source
    CROSS JOIN peers AS peer
    CROSS JOIN LATERAL (
      SELECT 1 - (source.text_embedding OPERATOR(public.<=>) peer.text_embedding) AS text,
        CASE WHEN p_use_images THEN 1 - (source.image_embedding OPERATOR(public.<=>) peer.image_embedding) END AS image,
        CASE WHEN p_use_images THEN greatest(
          1 - (source.image_embedding OPERATOR(public.<=>) peer.text_embedding),
          1 - (source.text_embedding OPERATOR(public.<=>) peer.image_embedding)) END AS photo_text
      OFFSET 0 -- each distance reads two long vectors, so compute it once per pair
    ) AS similarity
    CROSS JOIN LATERAL (
      SELECT CASE WHEN source.kind = 'Lost' THEN source.event_at ELSE peer.event_at END AS lost_at,
        CASE WHEN source.kind = 'Found' THEN source.event_at ELSE peer.event_at END AS found_at
    ) AS moment
    WHERE (similarity.text IS NOT NULL OR similarity.image IS NOT NULL OR similarity.photo_text IS NOT NULL)
      -- A photo says nothing about when or whose, so photo-only pairs need a plausible date and two people.
      AND (NOT (source.photo_only OR peer.photo_only) OR (
        source.owner_id <> peer.owner_id
        AND moment.lost_at BETWEEN moment.found_at - interval '45 days' AND moment.found_at + interval '2 days'))
  ), setting AS MATERIALIZED (
    SELECT (w ->> 'text')::float8 AS text, (w ->> 'image')::float8 AS image, (w ->> 'photoText')::float8 AS photo_text,
      (w ->> 'item')::float8 AS item, (w ->> 'color')::float8 AS color, (w ->> 'material')::float8 AS material,
      (w ->> 'shape')::float8 AS shape, (w ->> 'feature')::float8 AS feature,
      (c ->> 'item')::float8 AS item_conflict, (c ->> 'color')::float8 AS color_conflict,
      (c ->> 'material')::float8 AS material_conflict, (c ->> 'shape')::float8 AS shape_conflict,
      (c ->> 'time')::float8 AS time_conflict,
      (r ->> 'wording_bonus')::float8 AS wording,
      (r #>> '{context,location}')::float8 AS location, (r #>> '{context,time}')::float8 AS time,
      (r #>> '{category,same_item}')::float8 AS same_item, (r #>> '{category,other}')::float8 AS other_category,
      (r ->> 'strong')::float8 AS strong, (r ->> 'strong_support')::float8 AS strong_support
    FROM (SELECT equista.match_ranker() AS r, equista.match_ranker() -> 'weights' AS w,
      equista.match_ranker() -> 'conflict' AS c) AS ranker
  ), weighed AS MATERIALIZED (
    SELECT pair.*,
      CASE WHEN pair.text IS NULL THEN 0 ELSE setting.text END
        + CASE WHEN pair.image IS NULL THEN 0 ELSE setting.image END
        + CASE WHEN pair.photo_text IS NULL THEN 0 ELSE setting.photo_text END
        + CASE WHEN pair.item IS NULL THEN 0 ELSE setting.item END
        + CASE WHEN pair.color IS NULL THEN 0 ELSE setting.color END
        + CASE WHEN pair.material IS NULL THEN 0 ELSE setting.material END
        + CASE WHEN pair.shape IS NULL THEN 0 ELSE setting.shape END
        + CASE WHEN pair.feature IS NULL THEN 0 ELSE setting.feature END AS support,
      coalesce(pair.text * setting.text, 0) + coalesce(pair.image * setting.image, 0)
        + coalesce(pair.photo_text * setting.photo_text, 0) + coalesce(pair.item * setting.item, 0)
        + coalesce(pair.color * setting.color, 0) + coalesce(pair.material * setting.material, 0)
        + coalesce(pair.shape * setting.shape, 0) + coalesce(pair.feature * setting.feature, 0) AS agreement,
      CASE WHEN pair.item = 0 THEN setting.item_conflict ELSE 1 END
        * CASE WHEN pair.color = 0 THEN setting.color_conflict ELSE 1 END
        * CASE WHEN pair.material = 0 THEN setting.material_conflict ELSE 1 END
        * CASE WHEN pair.shape = 0 THEN setting.shape_conflict ELSE 1 END
        * CASE WHEN pair.found_at < pair.lost_at - interval '2 days' THEN setting.time_conflict ELSE 1 END AS contradiction,
      -- A clearly shared item type means the category was probably picked differently.
      CASE WHEN pair.same_category THEN 1 WHEN pair.item >= 0.8 THEN setting.same_item
        ELSE setting.other_category END AS category
    FROM compared AS pair CROSS JOIN setting
  ), judged AS MATERIALIZED (
    SELECT weighed.*,
      least(1, agreement / support + coalesce(lexical, 0) * setting.wording) * contradiction * category AS evidence
    FROM weighed CROSS JOIN setting
  )
  SELECT pair.peer_id, pair.peer_revision,
    round((ranked.score * CASE WHEN pair.support < setting.strong_support - 1e-9 THEN setting.strong - 0.01 ELSE 1 END)::numeric, 6),
    round(pair.evidence::numeric, 6),
    jsonb_strip_nulls(jsonb_build_object(
      'text', CASE WHEN pair.text IS NOT NULL THEN jsonb_build_object('value', round(pair.text::numeric, 6), 'weight', setting.text) END,
      'image', CASE WHEN pair.image IS NOT NULL THEN jsonb_build_object('value', round(pair.image::numeric, 6), 'weight', setting.image) END,
      'photoText', CASE WHEN pair.photo_text IS NOT NULL THEN jsonb_build_object('value', round(pair.photo_text::numeric, 6), 'weight', setting.photo_text) END,
      'item', CASE WHEN pair.item IS NOT NULL THEN jsonb_build_object('value', pair.item, 'weight', setting.item, 'conflict', pair.item = 0) END,
      'color', CASE WHEN pair.color IS NOT NULL THEN jsonb_build_object('value', pair.color, 'weight', setting.color, 'conflict', pair.color = 0) END,
      'material', CASE WHEN pair.material IS NOT NULL THEN jsonb_build_object('value', pair.material, 'weight', setting.material, 'conflict', pair.material = 0) END,
      'shape', CASE WHEN pair.shape IS NOT NULL THEN jsonb_build_object('value', pair.shape, 'weight', setting.shape, 'conflict', pair.shape = 0) END,
      'feature', CASE WHEN pair.feature IS NOT NULL THEN jsonb_build_object('value', pair.feature, 'weight', setting.feature) END,
      'lexical', CASE WHEN pair.lexical IS NOT NULL THEN jsonb_build_object('value', round(pair.lexical::numeric, 6), 'weight', setting.wording) END,
      'location', CASE WHEN pair.location IS NOT NULL THEN jsonb_build_object('value', pair.location, 'weight', setting.location) END,
      'time', jsonb_build_object('value', round(pair.time::numeric, 6), 'weight', setting.time,
        'found_after', pair.found_at > pair.lost_at, 'conflict', pair.found_at < pair.lost_at - interval '2 days'),
      'category', jsonb_build_object('value', pair.category, 'weight', 0)
    ))
  FROM judged AS pair
  CROSS JOIN setting
  CROSS JOIN LATERAL (
    SELECT CASE WHEN pair.location IS NULL
      THEN pair.evidence * (1 - setting.time) + pair.time * setting.time
      ELSE pair.evidence * (1 - setting.location - setting.time)
        + pair.location * setting.location + pair.time * setting.time
      END AS score
  ) AS ranked
$$;

-- Photo-only reports are now ordinary input for rank_matches.
DROP FUNCTION equista.score_photo_first_pairs(uuid);

CREATE OR REPLACE FUNCTION equista.publish_matching_candidates(p_report uuid, p_revision integer)
RETURNS void
LANGUAGE sql
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH ranked AS MATERIALIZED (
    SELECT
      CASE source.kind WHEN 'Lost' THEN source.id ELSE pair.peer_id END AS lost_id,
      CASE source.kind WHEN 'Lost' THEN p_revision ELSE pair.peer_revision END AS lost_revision,
      CASE source.kind WHEN 'Found' THEN source.id ELSE pair.peer_id END AS found_id,
      CASE source.kind WHEN 'Found' THEN p_revision ELSE pair.peer_revision END AS found_revision,
      pair.peer_id, pair.score, pair.evidence_score, pair.factors,
      equista.match_ranker() ->> 'version' AS ranker
    FROM equista.reports AS source
    CROSS JOIN LATERAL equista.rank_matches(source.id) AS pair
    WHERE source.id = p_report AND source.current_revision = p_revision
  ), best AS MATERIALIZED (
    -- Publish only the strongest few pairs per report so a broad cutoff cannot flood inboxes.
    SELECT * FROM ranked
    WHERE evidence_score >= (equista.match_ranker() ->> 'cutoff')::numeric
    ORDER BY score DESC, peer_id
    LIMIT 5
  ), rescored AS (
    -- Suggestions made by an older ranker are judged again. Those that no longer qualify drop out
    -- of active_match_candidates, unless the person already confirmed them.
    UPDATE equista.match_candidates AS candidate
    SET ranker_version = ranked.ranker, score = ranked.score,
      evidence_score = ranked.evidence_score, factors = ranked.factors
    FROM ranked
    WHERE (candidate.lost_id, candidate.lost_revision, candidate.found_id, candidate.found_revision)
        = (ranked.lost_id, ranked.lost_revision, ranked.found_id, ranked.found_revision)
      AND candidate.model_version = equista.matching_model_version()
      AND ranked.peer_id NOT IN (SELECT peer_id FROM best)
      AND NOT EXISTS (
        SELECT 1 FROM equista.match_feedback AS feedback
        WHERE feedback.candidate_id = candidate.id AND feedback.verdict = 'confirmed'
      )
  ), saved AS (
    INSERT INTO equista.match_candidates
      (lost_id, lost_revision, found_id, found_revision, model_version, ranker_version, score, evidence_score, factors)
    SELECT lost_id, lost_revision, found_id, found_revision,
      equista.matching_model_version(), ranker, score, evidence_score, factors
    FROM best
    ON CONFLICT (lost_id, lost_revision, found_id, found_revision) DO UPDATE
    SET model_version = excluded.model_version, ranker_version = excluded.ranker_version,
      score = excluded.score, evidence_score = excluded.evidence_score, factors = excluded.factors
    -- The candidate id stays, so read alerts and feedback stay attached to the pair.
    WHERE (match_candidates.model_version, match_candidates.ranker_version, match_candidates.score, match_candidates.evidence_score)
      IS DISTINCT FROM (excluded.model_version, excluded.ranker_version, excluded.score, excluded.evidence_score)
    RETURNING id, lost_id, found_id
  )
  INSERT INTO equista.match_alerts (candidate_id, recipient_id)
  SELECT saved.id, report.owner_id
  FROM saved
  JOIN equista.reports AS report ON report.id IN (saved.lost_id, saved.found_id)
  ON CONFLICT (candidate_id, recipient_id) DO NOTHING
$$;

CREATE OR REPLACE VIEW equista.active_match_candidates AS
SELECT pair.*, lost.owner_id AS lost_owner, found.owner_id AS found_owner
FROM equista.match_candidates AS pair
JOIN equista.reports AS lost ON (lost.id, lost.current_revision) = (pair.lost_id, pair.lost_revision)
JOIN equista.reports AS found ON (found.id, found.current_revision) = (pair.found_id, pair.found_revision)
WHERE lost.status = 'Open' AND NOT lost.hidden AND lost.kind = 'Lost'
  AND found.status = 'Open' AND NOT found.hidden AND found.kind = 'Found'
  AND pair.model_version = equista.matching_model_version()
  AND (pair.ranker_version <> equista.match_ranker() ->> 'version'
    OR pair.evidence_score >= (equista.match_ranker() ->> 'cutoff')::numeric)
  AND (NOT (pair.factors ? 'image') OR (
    equista.photo_matchable(pair.lost_id, pair.lost_revision)
    AND equista.photo_matchable(pair.found_id, pair.found_revision)
  ))
  AND (NOT (pair.factors ? 'photoText')
    OR equista.photo_matchable(pair.lost_id, pair.lost_revision)
    OR equista.photo_matchable(pair.found_id, pair.found_revision));

CREATE OR REPLACE FUNCTION equista.save_match_feedback(
  p_actor uuid, p_report uuid, p_candidate uuid, p_verdict text, p_reason text
) RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  INSERT INTO equista.match_feedback (
    candidate_id, actor_id, lost_id, lost_revision, found_id, found_revision,
    verdict, reason, suggestion_rank, ranker_version, band, factors
  )
  SELECT id, p_actor, lost_id, lost_revision, found_id, found_revision,
    p_verdict, p_reason, rank, ranker_version, equista.match_band(ranker_version, score), factors
  FROM (
    SELECT pair.*, row_number() OVER (ORDER BY score DESC,
      CASE WHEN lost_id = p_report THEN found_id ELSE lost_id END) AS rank
    FROM equista.active_match_candidates AS pair
    WHERE ((lost_id = p_report AND lost_owner = p_actor)
       OR (found_id = p_report AND found_owner = p_actor))
      AND (pair.id = p_candidate OR NOT EXISTS (
        SELECT 1 FROM equista.match_feedback AS feedback
        WHERE feedback.candidate_id = pair.id AND feedback.actor_id = p_actor
          AND feedback.verdict = 'rejected'
      ))
  ) AS ranked
  WHERE id = p_candidate
  ON CONFLICT (candidate_id, actor_id) DO UPDATE
  SET verdict = excluded.verdict, reason = excluded.reason;
  RETURN FOUND;
END;
$$;

-- Attributes, schema 2: {"schema":2, "item", "itemGroup", "items", "colors", "materials", "shape", "features"}
-- in the canonical terms of lib/language/concepts.ts. No model call is involved any more; gpt_model
-- and the gpt_* error codes stay only for the history of older jobs.
ALTER TABLE equista.matching_jobs
  DROP CONSTRAINT matching_jobs_attribute_schema_version_check,
  ALTER COLUMN attribute_schema_version SET DEFAULT 2,
  ADD CONSTRAINT matching_jobs_attribute_schema_version_check CHECK (attribute_schema_version IN (1, 2));
CREATE INDEX matching_jobs_outdated_idx ON equista.matching_jobs (id)
  WHERE attribute_schema_version = 1 AND state = 'complete';

CREATE OR REPLACE FUNCTION equista.checkpoint_matching_job(p_job uuid, p_token uuid, p_stage text, p_value text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target equista.matching_jobs;
BEGIN
  target := equista.lock_eligible_matching_job(p_job);
  IF target.id IS NULL OR target.state <> 'processing'
      OR target.attempt_token IS DISTINCT FROM p_token OR target.lease_until <= clock_timestamp() THEN
    RETURN false;
  END IF;

  IF p_stage = 'attributes' THEN
    -- A worker from before this migration still writes schema 1; queue_outdated_matching finds those.
    UPDATE equista.matching_jobs SET attributes = p_value::jsonb,
      attribute_schema_version = CASE WHEN p_value::jsonb ->> 'schema' = '2' THEN 2 ELSE 1 END, updated_at = now()
    WHERE id = p_job AND attributes IS NULL;
  ELSIF p_stage IN ('text', 'image') THEN
    IF p_stage = 'image' AND NOT EXISTS (
      SELECT 1 FROM equista.report_photos
      WHERE (report_id, revision) = (target.report_id, target.revision)
        AND matching_approval_model = target.model_version
    ) THEN RETURN false; END IF;
    INSERT INTO equista.report_embeddings (report_id, revision, modality, model_version, embedding)
    VALUES (target.report_id, target.revision, p_stage::equista.embedding_modality, target.model_version, p_value::public.vector)
    ON CONFLICT (report_id, revision, modality, model_version) DO NOTHING;
  ELSE
    RETURN false;
  END IF;
  RETURN true;
END;
$$;

-- Sends open reports with schema 1 attributes through the queue again, a batch at a time. Their stored
-- embeddings are reused, so no provider is called. The new job runners call this before each batch;
-- running it from the migration instead would let a worker that is not yet redeployed undo the work.
CREATE FUNCTION equista.queue_outdated_matching() RETURNS integer
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH outdated AS (
    SELECT job.id FROM equista.matching_jobs AS job
    JOIN equista.reports AS report ON (report.id, report.current_revision) = (job.report_id, job.revision)
    WHERE job.attribute_schema_version = 1 AND job.state = 'complete'
      AND job.model_version = equista.matching_model_version()
      AND report.status = 'Open' AND NOT report.hidden
    ORDER BY job.id LIMIT 25 FOR UPDATE OF job SKIP LOCKED
  ), queued AS (
    UPDATE equista.matching_jobs AS job
    SET state = 'queued', attributes = NULL, attribute_schema_version = 2, attempt_count = 0, last_error = NULL,
      attempt_token = gen_random_uuid(), ready_at = now(), dispatch_after = now(), updated_at = now()
    FROM outdated WHERE job.id = outdated.id
    RETURNING job.id
  )
  SELECT count(*)::integer FROM queued
$$;

-- Unfinished jobs start over with schema 2, and jobs that failed only on the removed model call get another try.
UPDATE equista.matching_jobs SET attributes = NULL, attribute_schema_version = 2
WHERE state IN ('queued', 'paused', 'failed');
UPDATE equista.matching_jobs AS job
SET state = 'queued', attempt_count = 0, last_error = NULL,
  attempt_token = gen_random_uuid(), ready_at = now(), dispatch_after = now(), updated_at = now()
FROM equista.reports AS report
WHERE (report.id, report.current_revision) = (job.report_id, job.revision)
  AND report.status = 'Open' AND NOT report.hidden
  AND job.state = 'failed' AND job.last_error LIKE 'gpt%';

-- Search -------------------------------------------------------------------------------------------

-- The same word splitting as words() in lib/language/concepts.ts: joiners dropped, the Sinhala letters
-- people swap folded, everything between words a single space, and a space at both ends.
CREATE FUNCTION equista.search_document(p_title text, p_summary text) RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT ' ' || btrim(regexp_replace(
    translate(lower(normalize(p_title || ' ' || p_summary, NFKC)),
      E'\u0DC5\u0DAB\u200B\u200C\u200D\u2060\uFEFF''\u2019', E'\u0DBD\u0DB1'),
    '[\u0001-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u00A9\u00AB-\u00B4\u00B6-\u00B9\u00BB-\u00BF\u2010-\u205E\u3000-\u303F]+', ' ', 'g')) || ' '
$$;

ALTER TABLE equista.report_revisions ADD COLUMN search_document text
  GENERATED ALWAYS AS (equista.search_document(title, safe_summary)) STORED;

-- p_groups holds one entry per searched word or phrase, built by lib/language/search.ts:
--   {"words": ["kalu","black"], "pattern": "spellings in every language", "related": "wider words"|null, "weight": 1,
--    "known": true when the word is in the vocabulary, so it was not mistyped}
-- NULL or [] lists everything. Listings that match every word come first, then the closest partial ones.
CREATE FUNCTION equista.search_reports(
  p_groups jsonb, p_kind equista.report_kind, p_category uuid, p_zone uuid, p_report uuid,
  p_limit integer, p_offset integer
) RETURNS TABLE (
  id uuid, kind equista.report_kind, title text, safe_summary text, category_id uuid, category_name text,
  zone_id uuid, zone_name text, event_date date
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH searched AS MATERIALIZED (
    SELECT word_group ->> 'pattern' AS pattern, word_group ->> 'related' AS related,
      (word_group ->> 'weight')::float8 AS weight, (word_group ->> 'known')::boolean AS known,
      ARRAY(SELECT jsonb_array_elements_text(word_group -> 'words')) AS words,
      plainto_tsquery('pg_catalog.english', word_group -> 'words' ->> 0) AS stems
    FROM jsonb_array_elements(coalesce(p_groups, '[]'::jsonb)) AS word_group
  )
  SELECT report.id, report.kind, rev.title, rev.safe_summary, category.id, category.name, zone.id, zone.name,
    (rev.event_at AT TIME ZONE 'Asia/Colombo')::date
  FROM equista.reports AS report
  JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
  JOIN equista.categories AS category ON category.id = rev.category_id
  JOIN equista.zones AS zone ON zone.id = rev.zone_id
  CROSS JOIN LATERAL (
    SELECT count(*) AS words, count(*) FILTER (WHERE found.quality > 0) AS matched,
      sum(found.quality * found.weight) / sum(found.weight) AS relevance
    FROM (
      SELECT searched.weight, CASE
        WHEN rev.search_document ~ searched.pattern THEN 1
        WHEN numnode(searched.stems) > 0 AND rev.keyword_document @@ searched.stems THEN 1
        WHEN rev.search_document ~ searched.related THEN 0.5
        -- Typing mistakes. Short words are skipped because one letter changes them into another word.
        -- For a known word exactly half is not enough: "shoes" and "short" only start alike.
        ELSE coalesce((SELECT max(typo.closeness) * 0.6
          FROM unnest(searched.words) AS word
          CROSS JOIN LATERAL (SELECT public.word_similarity(word, rev.search_document) AS closeness) AS typo
          WHERE char_length(word) >= 4 AND typo.closeness >= CASE WHEN char_length(word) = 4 THEN 0.7 WHEN searched.known THEN 0.51 ELSE 0.5 END), 0)
      END AS quality
      FROM searched
      OFFSET 0 -- keeps the planner from evaluating quality once per use
    ) AS found
  ) AS result
  WHERE report.status = 'Open' AND NOT report.hidden
    AND (p_report IS NULL OR report.id = p_report)
    AND (p_kind IS NULL OR report.kind = p_kind)
    AND (p_category IS NULL OR rev.category_id = p_category)
    AND (p_zone IS NULL OR rev.zone_id = p_zone)
    -- A single colour out of "black leather bag" is not a useful result.
    AND (result.words = 0 OR result.relevance >= 0.4 OR result.matched = result.words)
  ORDER BY (result.matched = result.words) DESC, result.relevance DESC NULLS LAST, rev.event_at DESC, report.id
  LIMIT p_limit OFFSET p_offset
$$;

-- Roles an operator provisioned for the app or the Worker keep working: whoever could run the previous
-- entry points may run the new ones. Nothing is granted to PUBLIC.
DO $acl$
DECLARE
  granted record;
BEGIN
  FOR granted IN
    SELECT DISTINCT role.rolname, entry.new_functions
    FROM (VALUES
      ('equista.search_listings(text,equista.report_kind,uuid,uuid,uuid,integer,integer)'::regprocedure,
        'equista.search_reports(jsonb,equista.report_kind,uuid,uuid,uuid,integer,integer), equista.search_document(text,text), equista.match_ranker(), equista.match_band(text,numeric)'),
      ('equista.reserve_matching_jobs()'::regprocedure, 'equista.queue_outdated_matching()')
    ) AS entry(previous, new_functions)
    JOIN pg_catalog.pg_proc AS p ON p.oid = entry.previous
    CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) AS acl
    JOIN pg_catalog.pg_roles AS role ON role.oid = acl.grantee
    WHERE acl.privilege_type = 'EXECUTE' AND role.oid <> p.proowner
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', granted.new_functions, granted.rolname);
  END LOOP;
END;
$acl$;

COMMENT ON FUNCTION equista.score_matching_pairs(uuid, boolean) IS
  'combined-v2, kept only so evaluation/wave7-* can reproduce its recorded results. The app uses rank_matches.';

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON FUNCTION equista.match_ranker() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.match_band(text, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.match_rescale(double precision, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.near_colors(text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.rank_matches(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.queue_outdated_matching() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.search_document(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.search_reports(jsonb, equista.report_kind, uuid, uuid, uuid, integer, integer) FROM PUBLIC;
REVOKE ALL ON TABLE equista.match_inputs FROM PUBLIC;
