SELECT pg_advisory_xact_lock(1855627294, 2);

CREATE OR REPLACE FUNCTION equista.matching_clip_version() RETURNS text
LANGUAGE sql IMMUTABLE
RETURN 'jina-embeddings-v5-omni-nano:text-matching:512:v2';

CREATE TABLE equista.zone_adjacency (
  zone_a uuid NOT NULL REFERENCES equista.zones(id) ON DELETE CASCADE,
  zone_b uuid NOT NULL REFERENCES equista.zones(id) ON DELETE CASCADE,
  PRIMARY KEY (zone_a, zone_b),
  CHECK (zone_a < zone_b)
);
REVOKE ALL ON equista.zone_adjacency FROM PUBLIC;

COMMENT ON TABLE equista.zone_adjacency IS 'One unordered pair per row, populated with campus-verified adjacencies.';

CREATE FUNCTION equista.match_time_score(p_lost timestamptz, p_found timestamptz)
RETURNS numeric LANGUAGE sql IMMUTABLE
RETURN CASE
  WHEN p_found < p_lost - interval '6 hours' THEN 0
  ELSE greatest(0, 1 - abs(extract(epoch FROM (p_found - p_lost))) / (168 * 3600))
END;

CREATE FUNCTION equista.match_token_overlap(p_source text[], p_peer text[])
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT CASE
    WHEN p_source = p_peer THEN CASE WHEN cardinality(p_source) > 0 THEN 1 END
    WHEN cardinality(p_source) = 0 OR cardinality(p_peer) = 0 THEN 0
    ELSE (
      SELECT count(*) FILTER (WHERE in_source AND in_peer)::numeric / count(*)
      FROM (
        SELECT token, bool_or(is_source) AS in_source, bool_or(NOT is_source) AS in_peer
        FROM (
          SELECT unnest(p_source) AS token, true AS is_source
          UNION ALL
          SELECT unnest(p_peer) AS token, false AS is_source
        ) AS tokens
        GROUP BY token
      ) AS distinct_tokens
    )
  END
$$;

-- A field contributes only when both attribute payloads contain a usable value.
CREATE FUNCTION equista.match_attribute_tokens(p_value jsonb)
RETURNS text[] LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, equista, pg_temp
RETURN CASE jsonb_typeof(p_value)
  WHEN 'string' THEN array_remove(ARRAY[p_value #>> '{}'], '')
  WHEN 'array' THEN ARRAY(SELECT value FROM jsonb_array_elements_text(p_value) WHERE value <> '')
END;

CREATE FUNCTION equista.combined_match_weights() RETURNS jsonb
LANGUAGE sql IMMUTABLE
RETURN '{"image":0.16,"text":0.20,"lexical":0.38,"item":0.04,"color":0.04,"material":0.04,"shape":0.04,"location":0.05,"time":0.05}'::jsonb;

CREATE OR REPLACE FUNCTION equista.combined_match_cutoff() RETURNS numeric
LANGUAGE sql IMMUTABLE
-- Frozen using validation-only pair-level F0.5. See the Wave 7 runbook.
RETURN 0.468150::numeric;

CREATE OR REPLACE FUNCTION equista.score_matching_pairs(p_report uuid, p_use_images boolean DEFAULT true)
RETURNS TABLE (
  peer_id uuid, peer_revision integer, score numeric, evidence_score numeric, factors jsonb
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH ready AS NOT MATERIALIZED (
    SELECT report.id, report.kind, rev.revision, rev.category_id, rev.zone_id, rev.event_at,
      tsvector_to_array(rev.keyword_document) AS lexemes, job.attributes,
      description.embedding AS text_embedding, image.embedding AS image_embedding
    FROM equista.reports AS report
    JOIN equista.report_revisions AS rev
      ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
    JOIN equista.matching_jobs AS job
      ON (job.report_id, job.revision) = (rev.report_id, rev.revision)
      AND job.clip_version = equista.matching_clip_version() AND job.state = 'complete'
    LEFT JOIN equista.report_embeddings AS description
      ON (description.report_id, description.revision, description.model_version)
        = (rev.report_id, rev.revision, job.clip_version) AND description.modality = 'text'
    LEFT JOIN equista.report_photos AS photo
      ON p_use_images AND (photo.report_id, photo.revision) = (rev.report_id, rev.revision)
      AND photo.matching_approved AND photo.matching_approval_model = job.clip_version
    LEFT JOIN equista.report_embeddings AS image
      ON (image.report_id, image.revision, image.model_version)
        = (photo.report_id, photo.revision, job.clip_version) AND image.modality = 'image'
    WHERE report.status = 'Open' AND NOT report.hidden
  )
  SELECT peer.id, peer.revision,
    round(blend.score * context.category, 6),
    round(blend.evidence_score * context.category, 6),
    blend.factors || jsonb_build_object('category', jsonb_build_object('value', context.category, 'weight', 0))
  FROM ready AS source
  JOIN ready AS peer ON peer.kind <> source.kind
  LEFT JOIN equista.zone_adjacency AS adjacent ON
    (adjacent.zone_a, adjacent.zone_b) = (least(source.zone_id, peer.zone_id), greatest(source.zone_id, peer.zone_id))
  CROSS JOIN LATERAL (
    SELECT (1 - (source.image_embedding OPERATOR(public.<=>) peer.image_embedding))::numeric AS image,
      (1 - (source.text_embedding OPERATOR(public.<=>) peer.text_embedding))::numeric AS text,
      CASE WHEN source.lexemes = peer.lexemes THEN
        CASE WHEN cardinality(source.lexemes) > 0 THEN 1 END
        ELSE equista.match_token_overlap(source.lexemes, peer.lexemes)
      END AS lexical
  ) AS evidence
  CROSS JOIN LATERAL (
    SELECT CASE WHEN source.kind = 'Lost' THEN source.event_at ELSE peer.event_at END AS lost_at,
      CASE WHEN source.kind = 'Found' THEN source.event_at ELSE peer.event_at END AS found_at,
      CASE WHEN source.category_id = peer.category_id THEN 1 ELSE 0.85 END AS category
  ) AS context
  CROSS JOIN LATERAL (
    SELECT sum(value * weight) AS score,
      sum(value * base_weight) FILTER (WHERE item_evidence) /
        sum(base_weight) FILTER (WHERE item_evidence) AS evidence_score,
      jsonb_object_agg(feature, jsonb_build_object('value', value, 'weight', weight) ||
        CASE WHEN feature = 'time' THEN jsonb_build_object('found_after', context.found_at > context.lost_at)
          ELSE '{}'::jsonb END) AS factors
    FROM (
      SELECT feature, item_evidence, value, base_weight, base_weight / sum(base_weight) OVER () AS weight
      FROM (
        SELECT feature, item_evidence, value, (equista.combined_match_weights() ->> feature)::numeric AS base_weight
        FROM (
          VALUES
            ('image', true, CASE WHEN evidence.image IS NOT NULL THEN greatest(0, least(1, evidence.image)) END),
            ('text', true, CASE WHEN evidence.text IS NOT NULL THEN greatest(0, least(1, evidence.text)) END),
            ('lexical', true, evidence.lexical),
            ('location', false, CASE WHEN source.zone_id = peer.zone_id THEN 1 WHEN adjacent.zone_a IS NOT NULL THEN 0.5 ELSE 0 END),
            ('time', false, equista.match_time_score(context.lost_at, context.found_at))
          UNION ALL
          SELECT feature, true, CASE
            WHEN attribute_values.source IS NULL OR attribute_values.peer IS NULL
              OR attribute_values.source IN ('null', '[]', '""') OR attribute_values.peer IN ('null', '[]', '""') THEN NULL
            WHEN attribute_values.source = attribute_values.peer THEN 1
            ELSE equista.match_token_overlap(
              equista.match_attribute_tokens(attribute_values.source),
              equista.match_attribute_tokens(attribute_values.peer))
            END
          FROM (VALUES ('item', 'item'), ('color', 'colors'), ('material', 'materials'), ('shape', 'shape')) AS attribute(feature, key)
          CROSS JOIN LATERAL (
            SELECT source.attributes -> key AS source, peer.attributes -> key AS peer
          ) AS attribute_values
        ) AS available(feature, item_evidence, value)
        WHERE value IS NOT NULL
      ) AS weighted
    ) AS normalized
  ) AS blend
  WHERE source.id = p_report AND (evidence.text IS NOT NULL OR evidence.image IS NOT NULL)
    -- Cross-category pairs require strong item evidence; context cannot unlock them.
    AND (context.category = 1 OR evidence.lexical >= 0.55 OR evidence.text >= 0.85)
$$;


CREATE OR REPLACE FUNCTION equista.publish_matching_candidates(p_report uuid, p_revision integer)
RETURNS void
LANGUAGE sql
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH inserted AS (
    INSERT INTO equista.match_candidates
      (lost_id, lost_revision, found_id, found_revision, clip_version, ranker_version, score, evidence_score, factors)
    SELECT
      CASE source.kind WHEN 'Lost' THEN source.id ELSE ranked.peer_id END,
      CASE source.kind WHEN 'Lost' THEN p_revision ELSE ranked.peer_revision END,
      CASE source.kind WHEN 'Found' THEN source.id ELSE ranked.peer_id END,
      CASE source.kind WHEN 'Found' THEN p_revision ELSE ranked.peer_revision END,
      equista.matching_clip_version(), 'combined-v2', ranked.score, ranked.evidence_score, ranked.factors
    FROM equista.reports AS source
    CROSS JOIN LATERAL equista.score_matching_pairs(source.id) AS ranked
    WHERE source.id = p_report AND source.current_revision = p_revision
      AND ranked.evidence_score >= equista.combined_match_cutoff()
    -- Publish only the strongest few pairs per report so a broad cutoff cannot flood inboxes.
    ORDER BY ranked.score DESC, ranked.peer_id
    LIMIT 5
    ON CONFLICT (lost_id, lost_revision, found_id, found_revision) DO UPDATE
    SET clip_version = excluded.clip_version, ranker_version = excluded.ranker_version,
      score = excluded.score, evidence_score = excluded.evidence_score, factors = excluded.factors
    -- Keep existing candidate IDs and read alerts when the pair qualifies after re-embedding.
    WHERE match_candidates.clip_version <> excluded.clip_version
    RETURNING id, lost_id, found_id
  )
  INSERT INTO equista.match_alerts (candidate_id, recipient_id)
  SELECT inserted.id, report.owner_id
  FROM inserted
  JOIN equista.reports AS report ON report.id IN (inserted.lost_id, inserted.found_id)
  ON CONFLICT (candidate_id, recipient_id) DO NOTHING
$$;

CREATE OR REPLACE VIEW equista.active_match_candidates AS
SELECT pair.*, lost.owner_id AS lost_owner, found.owner_id AS found_owner
FROM equista.match_candidates AS pair
JOIN equista.reports AS lost ON (lost.id, lost.current_revision) = (pair.lost_id, pair.lost_revision)
JOIN equista.reports AS found ON (found.id, found.current_revision) = (pair.found_id, pair.found_revision)
WHERE lost.status = 'Open' AND NOT lost.hidden AND lost.kind = 'Lost'
  AND found.status = 'Open' AND NOT found.hidden AND found.kind = 'Found'
  AND pair.clip_version = equista.matching_clip_version()
  AND (NOT (pair.factors ? 'image') OR (
    EXISTS (SELECT 1 FROM equista.report_photos AS photo
      WHERE (photo.report_id, photo.revision) = (pair.lost_id, pair.lost_revision)
        AND photo.matching_approved AND photo.matching_approval_model = pair.clip_version)
    AND EXISTS (SELECT 1 FROM equista.report_photos AS photo
      WHERE (photo.report_id, photo.revision) = (pair.found_id, pair.found_revision)
        AND photo.matching_approved AND photo.matching_approval_model = pair.clip_version)
  ));


-- Only the text preprocessing changed. Carry forward consent and cached image
-- vectors for the identical image provider/model. A text vector is always regenerated.
UPDATE equista.report_photos
SET matching_approval_model = equista.matching_clip_version()
WHERE matching_approved
  AND matching_approval_model = 'jina-embeddings-v5-omni-nano:text-matching:512:v1';

UPDATE equista.matching_jobs
SET state = 'superseded', lease_until = NULL, updated_at = now()
WHERE clip_version <> equista.matching_clip_version() AND state <> 'superseded';

INSERT INTO equista.matching_jobs (report_id, revision, attributes)
SELECT report.id, report.current_revision, prior.attributes
FROM equista.reports AS report
LEFT JOIN equista.matching_jobs AS prior
  ON (prior.report_id, prior.revision) = (report.id, report.current_revision)
  AND prior.clip_version = 'jina-embeddings-v5-omni-nano:text-matching:512:v1'
WHERE report.status = 'Open' AND NOT report.hidden
ON CONFLICT (report_id, revision, clip_version) DO NOTHING;

INSERT INTO equista.report_embeddings (report_id, revision, modality, model_version, embedding)
SELECT old.report_id, old.revision, old.modality, equista.matching_clip_version(), old.embedding
FROM equista.report_embeddings AS old
JOIN equista.reports AS report ON (report.id, report.current_revision) = (old.report_id, old.revision)
JOIN equista.report_photos AS photo USING (report_id, revision)
WHERE old.model_version = 'jina-embeddings-v5-omni-nano:text-matching:512:v1'
  AND old.modality = 'image' AND report.status = 'Open' AND photo.matching_approved
  AND photo.matching_approval_model = equista.matching_clip_version()
ON CONFLICT (report_id, revision, modality, model_version) DO NOTHING;
