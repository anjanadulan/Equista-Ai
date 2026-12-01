CREATE TABLE equista.match_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_id uuid NOT NULL,
  lost_revision integer NOT NULL,
  found_id uuid NOT NULL,
  found_revision integer NOT NULL,
  clip_version text NOT NULL,
  ranker_version text NOT NULL,
  score numeric(7,6) NOT NULL CHECK (score BETWEEN 0 AND 1),
  evidence_score numeric(7,6) NOT NULL CHECK (evidence_score BETWEEN 0 AND 1),
  factors jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lost_id, lost_revision, found_id, found_revision),
  FOREIGN KEY (lost_id, lost_revision, clip_version)
    REFERENCES equista.matching_jobs (report_id, revision, clip_version),
  FOREIGN KEY (found_id, found_revision, clip_version)
    REFERENCES equista.matching_jobs (report_id, revision, clip_version)
);
CREATE INDEX match_candidates_found_idx ON equista.match_candidates (found_id, found_revision);

CREATE TABLE equista.match_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL REFERENCES equista.match_candidates(id),
  recipient_id uuid NOT NULL REFERENCES equista.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (candidate_id, recipient_id)
);
CREATE INDEX match_alerts_inbox_idx ON equista.match_alerts (recipient_id, created_at DESC, id DESC);

CREATE FUNCTION equista.combined_match_cutoff() RETURNS numeric
LANGUAGE sql IMMUTABLE
-- Frozen for combined-v1 using the validation run recorded in the Wave 5 runbook.
RETURN 0.988999::numeric;

-- The calibration runner uses this same scorer below the publication cutoff.
CREATE FUNCTION equista.score_matching_pairs(p_report uuid, p_use_images boolean DEFAULT true)
RETURNS TABLE (
  peer_id uuid, peer_revision integer, score numeric, evidence_score numeric, factors jsonb
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  WITH ready AS NOT MATERIALIZED (
    SELECT report.id, report.kind, rev.revision, rev.category_id, rev.zone_id, rev.event_at,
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
  SELECT peer.id, peer.revision, blend.score, blend.evidence_score, blend.factors
  FROM ready AS source
  JOIN ready AS peer ON peer.category_id = source.category_id AND peer.kind <> source.kind
  CROSS JOIN LATERAL (
    SELECT source.image_embedding OPERATOR(public.<=>) peer.image_embedding AS image_distance,
      source.text_embedding OPERATOR(public.<=>) peer.text_embedding AS text_distance,
      abs(extract(epoch FROM (source.event_at - peer.event_at))) / 3600 AS hours_apart
  ) AS distance
  CROSS JOIN LATERAL (
    SELECT round(sum(value * weight)::numeric, 6) AS score,
      -- Eligibility uses item evidence. Context can reorder any eligible pair.
      round((
        sum(value * weight) FILTER (WHERE feature IN ('image', 'text')) /
        sum(weight) FILTER (WHERE feature IN ('image', 'text'))
      )::numeric, 6) AS evidence_score,
      jsonb_object_agg(feature, jsonb_build_object('value', value, 'weight', weight)) AS factors
    FROM (
      SELECT feature, value, base_weight / sum(base_weight) OVER () AS weight
      FROM (VALUES
        ('image', CASE WHEN distance.image_distance IS NOT NULL
          THEN greatest(0, least(1, 1 - distance.image_distance / 2)) END, 0.4),
        ('text', CASE WHEN distance.text_distance IS NOT NULL
          THEN greatest(0, least(1, 1 - distance.text_distance / 2)) END, 0.3),
        ('location', CASE WHEN peer.zone_id = source.zone_id THEN 1 ELSE 0 END, 0.2),
        ('time', greatest(0, 1 - distance.hours_apart / 168), 0.1)
      ) AS signals(feature, value, base_weight)
      WHERE value IS NOT NULL
    ) AS available
  ) AS blend
  WHERE source.id = p_report AND (distance.text_distance IS NOT NULL OR distance.image_distance IS NOT NULL)
$$;

CREATE FUNCTION equista.publish_matching_candidates(p_report uuid, p_revision integer)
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
      equista.matching_clip_version(), 'combined-v1', ranked.score, ranked.evidence_score, ranked.factors
    FROM equista.reports AS source
    CROSS JOIN LATERAL equista.score_matching_pairs(source.id) AS ranked
    WHERE source.id = p_report AND source.current_revision = p_revision
      AND ranked.evidence_score >= equista.combined_match_cutoff()
    ON CONFLICT (lost_id, lost_revision, found_id, found_revision) DO NOTHING
    RETURNING id, lost_id, found_id
  )
  INSERT INTO equista.match_alerts (candidate_id, recipient_id)
  SELECT inserted.id, report.owner_id
  FROM inserted
  JOIN equista.reports AS report ON report.id IN (inserted.lost_id, inserted.found_id)
  ON CONFLICT (candidate_id, recipient_id) DO NOTHING
$$;

CREATE VIEW equista.active_match_candidates AS
SELECT pair.*, lost.owner_id AS lost_owner, found.owner_id AS found_owner
FROM equista.match_candidates AS pair
JOIN equista.reports AS lost ON (lost.id, lost.current_revision) = (pair.lost_id, pair.lost_revision)
JOIN equista.reports AS found ON (found.id, found.current_revision) = (pair.found_id, pair.found_revision)
JOIN equista.report_revisions AS lost_rev ON (lost_rev.report_id, lost_rev.revision) = (lost.id, lost.current_revision)
JOIN equista.report_revisions AS found_rev ON (found_rev.report_id, found_rev.revision) = (found.id, found.current_revision)
WHERE lost.status = 'Open' AND NOT lost.hidden AND lost.kind = 'Lost'
  AND found.status = 'Open' AND NOT found.hidden AND found.kind = 'Found'
  AND lost_rev.category_id = found_rev.category_id
  AND pair.clip_version = equista.matching_clip_version()
  AND (NOT (pair.factors ? 'image') OR (
    EXISTS (SELECT 1 FROM equista.report_photos AS photo
      WHERE (photo.report_id, photo.revision) = (pair.lost_id, pair.lost_revision)
        AND photo.matching_approved AND photo.matching_approval_model = pair.clip_version)
    AND EXISTS (SELECT 1 FROM equista.report_photos AS photo
      WHERE (photo.report_id, photo.revision) = (pair.found_id, pair.found_revision)
        AND photo.matching_approved AND photo.matching_approval_model = pair.clip_version)
  ));

CREATE FUNCTION equista.report_suggestions(p_actor uuid, p_report uuid, p_candidate uuid DEFAULT NULL)
RETURNS TABLE (
  candidate_id uuid, report_revision integer, score numeric, factors jsonb, listing_id uuid,
  kind equista.report_kind, title text, summary text, category_id uuid, category_name text,
  zone_id uuid, zone_name text, event_date date
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT pair.id, direction.source_revision, pair.score, pair.factors, listing.id,
    listing.kind, rev.title, rev.safe_summary, category.id, category.name, zone.id, zone.name,
    (rev.event_at AT TIME ZONE 'Asia/Colombo')::date
  FROM equista.active_match_candidates AS pair
  CROSS JOIN LATERAL (VALUES
    (pair.lost_id, pair.lost_revision, pair.lost_owner, pair.found_id, pair.found_revision),
    (pair.found_id, pair.found_revision, pair.found_owner, pair.lost_id, pair.lost_revision)
  ) AS direction(source_id, source_revision, owner_id, listing_id, listing_revision)
  JOIN equista.reports AS listing ON listing.id = direction.listing_id
  JOIN equista.report_revisions AS rev
    ON (rev.report_id, rev.revision) = (direction.listing_id, direction.listing_revision)
  JOIN equista.categories AS category ON category.id = rev.category_id
  JOIN equista.zones AS zone ON zone.id = rev.zone_id
  WHERE (pair.lost_id = p_report OR pair.found_id = p_report)
    AND direction.owner_id = p_actor AND direction.source_id = p_report
    AND (p_candidate IS NULL OR pair.id = p_candidate)
$$;

CREATE VIEW equista.active_match_alerts AS
SELECT alert.*, CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.lost_id ELSE pair.found_id END AS report_id,
  rev.title AS listing_title
FROM equista.match_alerts AS alert
JOIN equista.active_match_candidates AS pair ON pair.id = alert.candidate_id
JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) =
  (CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.found_id ELSE pair.lost_id END,
   CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.found_revision ELSE pair.lost_revision END)
WHERE alert.recipient_id IN (pair.lost_owner, pair.found_owner);

CREATE FUNCTION equista.read_match_alert(p_actor uuid, p_alert uuid)
RETURNS TABLE (report_id uuid, candidate_id uuid)
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  RETURN QUERY
  UPDATE equista.match_alerts AS alert
  SET read_at = coalesce(alert.read_at, now())
  FROM equista.active_match_alerts AS active
  WHERE alert.id = p_alert AND alert.recipient_id = p_actor AND active.id = alert.id
  RETURNING active.report_id, active.candidate_id;
END;
$$;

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
    PERFORM pg_advisory_xact_lock(1855627294, 2);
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
      WHERE (required.modality = 'text' OR EXISTS (
        SELECT 1 FROM equista.report_photos
        WHERE (report_id, revision) = (target.report_id, target.revision) AND matching_approved
          AND matching_approval_model = target.clip_version
      )) AND NOT EXISTS (
        SELECT 1 FROM equista.report_embeddings
        WHERE (report_id, revision, model_version, modality) =
          (target.report_id, target.revision, target.clip_version, required.modality)
      )
    ) THEN RETURN false; END IF;
    UPDATE equista.matching_jobs SET state = 'complete', lease_until = NULL, updated_at = now()
    WHERE id = p_job;
    IF target.clip_version = equista.matching_clip_version() THEN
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

CREATE FUNCTION equista.requeue_completed_matching(p_report uuid, p_revision integer)
RETURNS void
LANGUAGE sql
SET search_path = pg_catalog, equista, pg_temp
AS $$
  UPDATE equista.matching_jobs
  SET state = 'queued', attempt_count = 0, last_error = NULL,
    attempt_token = gen_random_uuid(), ready_at = now(), dispatch_after = now(), updated_at = now()
  WHERE (report_id, revision) = (p_report, p_revision)
    AND clip_version = equista.matching_clip_version() AND state = 'complete'
$$;

CREATE FUNCTION equista.requeue_restored_matching() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  PERFORM equista.requeue_completed_matching(NEW.id, NEW.current_revision);
  RETURN NEW;
END;
$$;

CREATE TRIGGER reports_matching_requeue_restored AFTER UPDATE OF hidden ON equista.reports
  FOR EACH ROW WHEN (OLD.hidden AND NOT NEW.hidden AND NEW.status = 'Open')
  EXECUTE FUNCTION equista.requeue_restored_matching();

SELECT equista.requeue_completed_matching(id, current_revision)
FROM equista.reports WHERE status = 'Open' AND NOT hidden;

REVOKE ALL ON equista.match_candidates, equista.match_alerts,
  equista.active_match_candidates, equista.active_match_alerts FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.combined_match_cutoff(), equista.score_matching_pairs(uuid, boolean),
  equista.publish_matching_candidates(uuid, integer), equista.report_suggestions(uuid, uuid, uuid),
  equista.read_match_alert(uuid, uuid), equista.requeue_completed_matching(uuid, integer),
  equista.requeue_restored_matching() FROM PUBLIC;
