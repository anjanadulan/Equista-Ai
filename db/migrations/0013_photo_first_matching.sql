-- A photo-only report has no inferred description, campus zone, or category.
INSERT INTO equista.categories (id,slug,name) VALUES
  ('a5994d55-e296-4bb8-82e4-25ce8aefce10','photo-first-uncategorized','Photo only')
ON CONFLICT (id) DO NOTHING;
INSERT INTO equista.zones (id,slug,name) VALUES
  ('a5994d55-e296-4bb8-82e4-25ce8aefce11','photo-first-location-unknown','Location not provided')
ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION equista.score_photo_first_pairs(p_report uuid)
RETURNS TABLE (peer_id uuid, peer_revision integer, score numeric, evidence_score numeric, factors jsonb)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH ready AS NOT MATERIALIZED (
    SELECT r.id, r.owner_id, r.kind, rev.revision, rev.event_at, rev.category_id,
      text_e.embedding AS text_embedding, image_e.embedding AS image_embedding
    FROM equista.reports r
    JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
    JOIN equista.matching_jobs job ON (job.report_id, job.revision) = (r.id, r.current_revision)
      AND job.state = 'complete' AND job.model_version = equista.matching_model_version()
    LEFT JOIN equista.report_embeddings text_e
      ON (text_e.report_id, text_e.revision, text_e.model_version) = (r.id, rev.revision, job.model_version)
      AND text_e.modality = 'text' AND r.kind = 'Lost'
    LEFT JOIN equista.report_photos photo ON (photo.report_id, photo.revision) = (r.id, rev.revision)
      AND r.kind = 'Found' AND photo.matching_approval_model = job.model_version
    LEFT JOIN equista.report_embeddings image_e
      ON (image_e.report_id, image_e.revision, image_e.model_version) = (photo.report_id, photo.revision, job.model_version)
      AND image_e.modality = 'image'
    WHERE r.status = 'Open' AND NOT r.hidden
      AND (r.kind = 'Lost' OR rev.category_id = 'a5994d55-e296-4bb8-82e4-25ce8aefce10'::uuid)
  )
  SELECT peer.id, peer.revision, round(0.44 + signal.raw * 0.2, 6), round(signal.raw, 6),
    jsonb_build_object('photoText', jsonb_build_object('value', round(signal.raw, 6), 'weight', 1))
  FROM ready AS anchor
  JOIN ready AS peer ON peer.kind <> anchor.kind AND peer.owner_id <> anchor.owner_id
  CROSS JOIN LATERAL (
    SELECT CASE WHEN anchor.kind = 'Lost' THEN anchor.text_embedding ELSE peer.text_embedding END AS lost_text,
      CASE WHEN anchor.kind = 'Found' THEN anchor.image_embedding ELSE peer.image_embedding END AS found_photo,
      CASE WHEN anchor.kind = 'Lost' THEN anchor.event_at ELSE peer.event_at END AS lost_at,
      CASE WHEN anchor.kind = 'Found' THEN anchor.event_at ELSE peer.event_at END AS found_at
  ) AS directed
  CROSS JOIN LATERAL (
    SELECT (1 - (directed.found_photo OPERATOR(public.<=>) directed.lost_text))::numeric AS raw
  ) AS signal
  WHERE anchor.id = p_report
    AND directed.lost_at BETWEEN directed.found_at - interval '45 days' AND directed.found_at + interval '2 days'
    -- Initial conservative bound: four paired synthetic photos scored .626-.665;
    -- twelve unrelated comparisons scored .348-.489. Not a production accuracy estimate.
    AND signal.raw >= 0.58
$$;
REVOKE ALL ON FUNCTION equista.score_photo_first_pairs(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION equista.finish_matching_job(p_job uuid, p_token uuid, p_code text, p_retryable boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target equista.matching_jobs;
  retry_at timestamptz;
BEGIN
  -- Serialize publication with report transitions and other successful completions.
  IF p_code IS NULL THEN
    PERFORM equista.lock_workflow_now();
  END IF;
  target := equista.lock_eligible_matching_job(p_job);
  IF target.id IS NULL OR target.state <> 'processing'
      OR target.attempt_token IS DISTINCT FROM p_token OR target.lease_until <= clock_timestamp() THEN
    RETURN false;
  END IF;

  IF p_code IS NULL THEN
    IF target.attributes IS NULL OR EXISTS (
      SELECT required.modality
      FROM (VALUES ('text'::equista.embedding_modality), ('image'::equista.embedding_modality)) AS required(modality)
      WHERE ((required.modality = 'text' AND NOT EXISTS (
        SELECT 1 FROM equista.current_reports report
        WHERE report.id = target.report_id AND report.revision = target.revision
          AND report.kind = 'Found' AND report.category_id = 'a5994d55-e296-4bb8-82e4-25ce8aefce10'::uuid
          AND report.title = 'Found item'
          AND report.safe_summary = 'Photo submitted for matching. No item description or location was provided.'
      )) OR EXISTS (
        SELECT 1 FROM equista.report_photos
        WHERE (report_id, revision) = (target.report_id, target.revision)
          AND matching_approval_model = target.model_version
      ) AND required.modality = 'image') AND NOT EXISTS (
        SELECT 1 FROM equista.report_embeddings
        WHERE (report_id, revision, model_version, modality) =
          (target.report_id, target.revision, target.model_version, required.modality)
      )
    ) THEN RETURN false; END IF;
    UPDATE equista.matching_jobs SET state = 'complete', lease_until = NULL, updated_at = now()
    WHERE id = p_job;
    IF target.model_version = equista.matching_model_version() THEN
      PERFORM equista.publish_matching_candidates(target.report_id, target.revision);
    END IF;
  ELSIF p_retryable AND target.attempt_count < 4 THEN
    retry_at := now() + CASE target.attempt_count
      WHEN 1 THEN interval '1 minute' WHEN 2 THEN interval '5 minutes' ELSE interval '15 minutes' END;
    UPDATE equista.matching_jobs SET state = 'queued', lease_until = NULL, last_error = p_code,
      attempt_token = gen_random_uuid(), ready_at = retry_at, dispatch_after = retry_at, updated_at = now()
    WHERE id = p_job;
  ELSE
    UPDATE equista.matching_jobs SET state = 'failed', lease_until = NULL, last_error = p_code, updated_at = now()
    WHERE id = p_job;
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION equista.publish_matching_candidates(p_report uuid, p_revision integer)
RETURNS void
LANGUAGE sql
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH inserted AS (
    INSERT INTO equista.match_candidates
      (lost_id, lost_revision, found_id, found_revision, model_version, ranker_version, score, evidence_score, factors)
    SELECT
      CASE source.kind WHEN 'Lost' THEN source.id ELSE ranked.peer_id END,
      CASE source.kind WHEN 'Lost' THEN p_revision ELSE ranked.peer_revision END,
      CASE source.kind WHEN 'Found' THEN source.id ELSE ranked.peer_id END,
      CASE source.kind WHEN 'Found' THEN p_revision ELSE ranked.peer_revision END,
      equista.matching_model_version(), ranked.ranker, ranked.score, ranked.evidence_score, ranked.factors
    FROM equista.reports AS source
    CROSS JOIN LATERAL (
      SELECT normal.*, 'combined-v2'::text AS ranker
      FROM equista.score_matching_pairs(source.id) AS normal
      JOIN equista.current_reports AS peer ON (peer.id, peer.revision) = (normal.peer_id, normal.peer_revision)
      JOIN equista.current_reports AS current_report ON current_report.id = source.id
      WHERE normal.evidence_score >= equista.combined_match_cutoff()
        AND current_report.category_id <> 'a5994d55-e296-4bb8-82e4-25ce8aefce10'::uuid
        AND peer.category_id <> 'a5994d55-e296-4bb8-82e4-25ce8aefce10'::uuid
      UNION ALL
      SELECT bridge.*, 'photo-text-v1'::text AS ranker
      FROM equista.score_photo_first_pairs(source.id) AS bridge
    ) AS ranked
    WHERE source.id = p_report AND source.current_revision = p_revision
    -- Publish only the strongest few pairs per report so a broad cutoff cannot flood inboxes.
    ORDER BY ranked.score DESC, ranked.peer_id
    LIMIT 5
    ON CONFLICT (lost_id, lost_revision, found_id, found_revision) DO UPDATE
    SET model_version = excluded.model_version, ranker_version = excluded.ranker_version,
      score = excluded.score, evidence_score = excluded.evidence_score, factors = excluded.factors
    -- Keep existing candidate IDs and read alerts when the pair qualifies after re-embedding.
    WHERE match_candidates.model_version <> excluded.model_version
    RETURNING id, lost_id, found_id
  )
  INSERT INTO equista.match_alerts (candidate_id, recipient_id)
  SELECT inserted.id, report.owner_id
  FROM inserted
  JOIN equista.reports AS report ON report.id IN (inserted.lost_id, inserted.found_id)
  ON CONFLICT (candidate_id, recipient_id) DO NOTHING
$$;
