SET check_function_bodies = off;
-- Matching: CLIP and text embeddings, background matching jobs, ranked candidate pairs,
-- alerts, user feedback, matching views, ranking and matching workflow functions and triggers.

CREATE OR REPLACE FUNCTION equista.matching_clip_version() RETURNS text
LANGUAGE sql IMMUTABLE
RETURN 'jina-embeddings-v5-omni-nano:text-matching:512:v2';

CREATE TABLE equista.report_embeddings (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  modality equista.embedding_modality NOT NULL,
  model_version text NOT NULL CHECK (btrim(model_version) <> ''),
  embedding public.vector(512) NOT NULL CHECK (public.vector_norm(embedding) > 0),
  photo_revision integer GENERATED ALWAYS AS (CASE WHEN modality = 'image' THEN revision END) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, revision, modality, model_version),
  FOREIGN KEY (report_id, revision) REFERENCES equista.report_revisions (report_id, revision),
  FOREIGN KEY (report_id, photo_revision) REFERENCES equista.report_photos (report_id, revision)
);


CREATE TABLE equista.matching_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  clip_version text NOT NULL DEFAULT equista.matching_clip_version(),
  gpt_model text NOT NULL DEFAULT 'gpt-5.4-mini-2026-03-17',
  attribute_schema_version smallint NOT NULL DEFAULT 1 CHECK (attribute_schema_version = 1),
  state equista.matching_state NOT NULL DEFAULT 'queued',
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 4),
  attempt_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ready_at timestamptz NOT NULL DEFAULT now(),
  dispatch_after timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  last_error text CHECK (last_error IN (
    'enqueue_failed', 'lease_expired', 'clip_config', 'clip_unavailable', 'clip_response',
    'jina_config', 'jina_unavailable', 'jina_response',
    'blob_config', 'blob_unavailable', 'photo_invalid', 'gpt_config', 'gpt_unavailable', 'gpt_response'
  )),
  attributes jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, revision, clip_version),
  FOREIGN KEY (report_id, revision) REFERENCES equista.report_revisions (report_id, revision)
    DEFERRABLE INITIALLY DEFERRED,
  CHECK ((state = 'processing') = (lease_until IS NOT NULL)),
  CHECK (attributes IS NULL OR jsonb_typeof(attributes) IN ('object', 'null'))
);
CREATE INDEX matching_jobs_dispatch_idx ON equista.matching_jobs (dispatch_after, id) WHERE state = 'queued';
CREATE INDEX matching_jobs_lease_idx ON equista.matching_jobs (lease_until, id) WHERE state = 'processing';
CREATE INDEX matching_jobs_review_idx ON equista.matching_jobs (state, updated_at DESC, id DESC);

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

CREATE TABLE equista.match_feedback (
  candidate_id uuid NOT NULL REFERENCES equista.match_candidates(id),
  actor_id uuid NOT NULL REFERENCES equista.profiles(id),
  lost_id uuid NOT NULL,
  lost_revision integer NOT NULL,
  found_id uuid NOT NULL,
  found_revision integer NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('confirmed', 'rejected')),
  reason text CHECK (reason IS NULL OR (
    verdict = 'rejected' AND reason IN ('different_item', 'wrong_colour', 'wrong_place', 'other')
  )),
  suggestion_rank bigint NOT NULL CHECK (suggestion_rank > 0),
  ranker_version text NOT NULL,
  band text NOT NULL,
  factors jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (candidate_id, actor_id)
);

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

CREATE OR REPLACE VIEW equista.active_match_alerts AS
SELECT alert.*, CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.lost_id ELSE pair.found_id END AS report_id,
  rev.title AS listing_title
FROM equista.match_alerts AS alert
JOIN equista.active_match_candidates AS pair ON pair.id = alert.candidate_id
JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) =
  (CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.found_id ELSE pair.lost_id END,
   CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.found_revision ELSE pair.lost_revision END)
WHERE alert.recipient_id IN (pair.lost_owner, pair.found_owner)
  AND NOT EXISTS (
    SELECT 1 FROM equista.match_feedback AS feedback
    WHERE feedback.candidate_id = pair.id AND feedback.actor_id = alert.recipient_id
      AND feedback.verdict = 'rejected'
  );

CREATE VIEW equista.match_feedback_metrics AS
WITH outcomes AS (
  SELECT feedback.*, EXISTS (
    SELECT 1 FROM equista.claims AS claim
    WHERE claim.claimant_id = feedback.actor_id AND claim.found_report_id = feedback.found_id
      AND claim.lost_report_id = feedback.lost_id AND claim.created_at >= feedback.created_at
  ) AS claimed, EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.handovers AS handover ON handover.claim_id = claim.id
    WHERE claim.claimant_id = feedback.actor_id AND claim.found_report_id = feedback.found_id
      AND claim.lost_report_id = feedback.lost_id AND claim.created_at >= feedback.created_at
      AND handover.outcome = 'Completed'
  ) AS handed_over
  FROM equista.match_feedback AS feedback
)
SELECT ranker_version, band, count(*)::integer AS suggestions,
  avg((verdict = 'confirmed')::integer) FILTER (WHERE suggestion_rank = 1) AS precision_at_1,
  avg((verdict = 'confirmed')::integer) FILTER (WHERE suggestion_rank <= 5) AS precision_at_5,
  avg((verdict = 'confirmed')::integer) AS confirmed_rate,
  count(*) FILTER (WHERE claimed)::integer AS claims,
  count(*) FILTER (WHERE handed_over)::integer AS handovers
FROM outcomes GROUP BY ranker_version, band;

CREATE FUNCTION equista.rank_clip(
  source_report_id uuid,
  target_model_version text,
  target_modality equista.embedding_modality,
  max_results integer DEFAULT 10
)
RETURNS TABLE (report_id uuid, revision integer, similarity double precision)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, public
AS $$
  WITH source AS (
    SELECT report.kind, revision.category_id, vector.embedding
    FROM equista.reports AS report
    JOIN equista.report_revisions AS revision
      ON (revision.report_id, revision.revision) = (report.id, report.current_revision)
    JOIN equista.report_embeddings AS vector
      ON (vector.report_id, vector.revision) = (report.id, report.current_revision)
    WHERE report.id = source_report_id AND report.status = 'Open' AND NOT report.hidden
      AND vector.model_version = target_model_version AND vector.modality = target_modality
  )
  SELECT candidate.id, candidate.current_revision, 1 - (vector.embedding <=> source.embedding)
  FROM source
  JOIN equista.report_revisions AS revision ON revision.category_id = source.category_id
  JOIN equista.reports AS candidate
    ON (candidate.id, candidate.current_revision) = (revision.report_id, revision.revision)
  JOIN equista.report_embeddings AS vector
    ON (vector.report_id, vector.revision) = (candidate.id, candidate.current_revision)
  WHERE candidate.kind = CASE source.kind WHEN 'Lost' THEN 'Found'::equista.report_kind ELSE 'Lost'::equista.report_kind END
    AND candidate.status = 'Open' AND NOT candidate.hidden
    AND vector.model_version = target_model_version AND vector.modality = target_modality
  ORDER BY vector.embedding <=> source.embedding, candidate.id
  LIMIT least(greatest(coalesce(max_results, 10), 0), 100)
$$;


CREATE FUNCTION equista.sync_matching_jobs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.current_revision, NEW.status, NEW.hidden)
      IS NOT DISTINCT FROM (OLD.current_revision, OLD.status, OLD.hidden) THEN
      RETURN NEW;
    END IF;

    UPDATE equista.matching_jobs
    SET state = 'superseded', lease_until = NULL, updated_at = now()
    WHERE report_id = NEW.id AND state <> 'superseded'
      AND (revision <> NEW.current_revision OR NEW.status <> 'Open');

    IF NEW.hidden THEN
      UPDATE equista.matching_jobs
      SET state = 'paused', lease_until = NULL, updated_at = now(),
        attempt_count = CASE WHEN state = 'processing' THEN attempt_count - 1 ELSE attempt_count END
      WHERE report_id = NEW.id AND revision = NEW.current_revision
        AND state IN ('queued', 'processing');
    ELSIF OLD.hidden AND NEW.status = 'Open' THEN
      UPDATE equista.matching_jobs
      SET state = 'queued',
        attempt_token = gen_random_uuid(), ready_at = now(), dispatch_after = now(), updated_at = now()
      WHERE report_id = NEW.id AND revision = NEW.current_revision AND state = 'paused';
    END IF;
  END IF;

  IF NEW.status = 'Open' AND NOT NEW.hidden THEN
    INSERT INTO equista.matching_jobs (report_id, revision)
    VALUES (NEW.id, NEW.current_revision)
    ON CONFLICT (report_id, revision, clip_version) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;


CREATE TRIGGER reports_matching_jobs AFTER INSERT OR UPDATE OF current_revision, status, hidden
  ON equista.reports FOR EACH ROW EXECUTE FUNCTION equista.sync_matching_jobs();

CREATE FUNCTION equista.reserve_matching_jobs()
RETURNS TABLE (job_id uuid, token uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  WITH expired AS (
    SELECT id FROM equista.matching_jobs
    WHERE state = 'processing' AND lease_until <= clock_timestamp()
    ORDER BY lease_until, id LIMIT 25 FOR UPDATE SKIP LOCKED
  )
  UPDATE equista.matching_jobs AS job
  SET state = CASE WHEN attempt_count >= 4 THEN 'failed' ELSE 'queued' END::equista.matching_state,
    last_error = 'lease_expired', lease_until = NULL, attempt_token = gen_random_uuid(),
    ready_at = now(), dispatch_after = now(), updated_at = now()
  FROM expired WHERE job.id = expired.id;

  RETURN QUERY
  WITH pending AS (
    SELECT id FROM equista.matching_jobs
    WHERE state = 'queued' AND ready_at <= now() AND dispatch_after <= now()
    ORDER BY dispatch_after, id LIMIT 25 FOR UPDATE SKIP LOCKED
  )
  UPDATE equista.matching_jobs AS job
  SET dispatch_after = now() + interval '10 minutes', updated_at = now()
  FROM pending WHERE job.id = pending.id
  RETURNING job.id, job.attempt_token;
END;
$$;


CREATE FUNCTION equista.release_matching_job(p_job uuid, p_token uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
  UPDATE equista.matching_jobs
  SET dispatch_after = now(), last_error = 'enqueue_failed', updated_at = now()
  WHERE id = p_job AND attempt_token = p_token AND state = 'queued'
$$;


CREATE FUNCTION equista.lock_eligible_matching_job(p_job uuid)
RETURNS equista.matching_jobs
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target equista.matching_jobs;
  current_report equista.reports;
BEGIN
  SELECT * INTO target FROM equista.matching_jobs WHERE id = p_job;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO current_report FROM equista.reports WHERE id = target.report_id FOR NO KEY UPDATE;
  IF NOT FOUND OR current_report.current_revision <> target.revision
      OR current_report.status <> 'Open' OR current_report.hidden THEN
    RETURN NULL;
  END IF;
  SELECT * INTO target FROM equista.matching_jobs WHERE id = p_job FOR NO KEY UPDATE;
  RETURN target;
END;
$$;


CREATE OR REPLACE FUNCTION equista.claim_matching_job(p_job uuid, p_token uuid)
RETURNS TABLE (
  title text, summary text, category text, clip_version text, gpt_model text,
  photo_key text, photo_size integer, text_cached boolean, image_cached boolean, attributes_cached boolean
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target equista.matching_jobs;
BEGIN
  target := equista.lock_eligible_matching_job(p_job);
  IF target.id IS NULL OR target.state <> 'queued'
      OR target.attempt_token IS DISTINCT FROM p_token OR target.ready_at > now() THEN RETURN; END IF;

  UPDATE equista.matching_jobs SET state = 'processing', attempt_count = attempt_count + 1,
    lease_until = clock_timestamp() + interval '3 minutes', last_error = NULL, updated_at = now()
  WHERE id = p_job;

  RETURN QUERY SELECT revision.title, revision.safe_summary, category.slug,
    target.clip_version, target.gpt_model, photo.object_key, photo.byte_size,
    EXISTS (SELECT 1 FROM equista.report_embeddings AS embedding
      WHERE (embedding.report_id, embedding.revision, embedding.model_version)
          = (target.report_id, target.revision, target.clip_version) AND embedding.modality = 'text'),
    EXISTS (SELECT 1 FROM equista.report_embeddings AS embedding
      WHERE (embedding.report_id, embedding.revision, embedding.model_version)
          = (target.report_id, target.revision, target.clip_version) AND embedding.modality = 'image'),
    target.attributes IS NOT NULL
  FROM equista.report_revisions AS revision
  JOIN equista.categories AS category ON category.id = revision.category_id
  LEFT JOIN equista.report_photos AS photo
    ON (photo.report_id, photo.revision) = (revision.report_id, revision.revision)
    AND photo.matching_approved AND photo.matching_approval_model = target.clip_version
  WHERE (revision.report_id, revision.revision) = (target.report_id, target.revision);
END;
$$;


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
    UPDATE equista.matching_jobs SET attributes = coalesce(attributes, p_value::jsonb), updated_at = now()
    WHERE id = p_job;
  ELSIF p_stage IN ('text', 'image') THEN
    IF p_stage = 'image' AND NOT EXISTS (
      SELECT 1 FROM equista.report_photos
      WHERE (report_id, revision) = (target.report_id, target.revision) AND matching_approved
        AND matching_approval_model = target.clip_version
    ) THEN RETURN false; END IF;
    INSERT INTO equista.report_embeddings (report_id, revision, modality, model_version, embedding)
    VALUES (target.report_id, target.revision, p_stage::equista.embedding_modality, target.clip_version, p_value::public.vector)
    ON CONFLICT (report_id, revision, modality, model_version) DO NOTHING;
  ELSE
    RETURN false;
  END IF;
  RETURN true;
END;
$$;


CREATE OR REPLACE FUNCTION equista.matching_photo_eligible(p_job uuid, p_token uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM equista.matching_jobs AS job
    JOIN equista.reports AS report
      ON (report.id, report.current_revision) = (job.report_id, job.revision)
    JOIN equista.report_photos AS photo ON (photo.report_id, photo.revision) = (job.report_id, job.revision)
    WHERE job.id = p_job AND job.attempt_token = p_token
      AND job.state = 'processing' AND job.lease_until > clock_timestamp()
      AND report.status = 'Open' AND NOT report.hidden AND photo.matching_approved
      AND photo.matching_approval_model = job.clip_version
  )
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


CREATE FUNCTION equista.replay_matching_job(p_actor uuid, p_job uuid) RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target equista.matching_jobs;
BEGIN
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Administrator' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  target := equista.lock_eligible_matching_job(p_job);
  IF target.id IS NULL OR target.state <> 'failed' THEN RETURN false; END IF;

  UPDATE equista.matching_jobs SET state = 'queued', attempt_count = 0, last_error = NULL,
    attempt_token = gen_random_uuid(), ready_at = now(), dispatch_after = now(), updated_at = now()
  WHERE id = p_job;
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('matching.replay', 'report', target.report_id,
    jsonb_build_object('job_id', p_job, 'revision', target.revision, 'clip_version', target.clip_version));
  RETURN true;
END;
$$;


CREATE OR REPLACE FUNCTION equista.combined_match_cutoff() RETURNS numeric
LANGUAGE sql IMMUTABLE
-- Frozen using validation-only pair-level F0.5. See the Wave 7 runbook.
RETURN 0.468150::numeric;


CREATE FUNCTION equista.combined_match_weights() RETURNS jsonb
LANGUAGE sql IMMUTABLE
RETURN '{"image":0.16,"text":0.20,"lexical":0.38,"item":0.04,"color":0.04,"material":0.04,"shape":0.04,"location":0.05,"time":0.05}'::jsonb;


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


CREATE FUNCTION equista.match_attribute_tokens(p_value jsonb)
RETURNS text[] LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, equista, pg_temp
RETURN CASE jsonb_typeof(p_value)
  WHEN 'string' THEN array_remove(ARRAY[p_value #>> '{}'], '')
  WHEN 'array' THEN ARRAY(SELECT value FROM jsonb_array_elements_text(p_value) WHERE value <> '')
END;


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


CREATE OR REPLACE FUNCTION equista.report_suggestions(p_actor uuid, p_report uuid, p_candidate uuid DEFAULT NULL)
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
    AND NOT EXISTS (
      SELECT 1 FROM equista.match_feedback AS feedback
      WHERE feedback.candidate_id = pair.id AND feedback.actor_id = p_actor
        AND feedback.verdict = 'rejected'
    )
$$;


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

CREATE FUNCTION equista.save_match_feedback(
  p_actor uuid, p_report uuid, p_candidate uuid, p_verdict text, p_reason text
) RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  INSERT INTO equista.match_feedback (
    candidate_id, actor_id, lost_id, lost_revision, found_id, found_revision,
    verdict, reason, suggestion_rank, ranker_version, band, factors
  )
  SELECT id, p_actor, lost_id, lost_revision, found_id, found_revision,
    p_verdict, p_reason, rank, ranker_version,
    CASE WHEN score >= 0.649771 THEN 'Strong' ELSE 'Possible' END, factors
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


CREATE FUNCTION equista.read_match_feedback_metrics(p_actor uuid)
RETURNS SETOF equista.match_feedback_metrics LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT metrics.* FROM equista.match_feedback_metrics AS metrics
  WHERE EXISTS (
    SELECT 1 FROM equista.profiles
    WHERE id = p_actor AND role = 'Administrator' AND deleted_at IS NULL
  )
  ORDER BY ranker_version, band;
$$;



REVOKE ALL ON FUNCTION equista.rank_clip(uuid, text, equista.embedding_modality, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.sync_matching_jobs() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reserve_matching_jobs() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.release_matching_job(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.lock_eligible_matching_job(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_matching_job(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.checkpoint_matching_job(uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.matching_photo_eligible(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.finish_matching_job(uuid, uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.replay_matching_job(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.combined_match_cutoff() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.score_matching_pairs(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.publish_matching_candidates(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.report_suggestions(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.read_match_alert(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.requeue_completed_matching(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.requeue_restored_matching() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_match_feedback(uuid, uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.read_match_feedback_metrics(uuid) FROM PUBLIC;
REVOKE ALL ON TABLE equista.matching_jobs FROM PUBLIC;
REVOKE ALL ON TABLE equista.match_candidates FROM PUBLIC;
REVOKE ALL ON TABLE equista.match_alerts FROM PUBLIC;
REVOKE ALL ON TABLE equista.match_feedback FROM PUBLIC;
REVOKE ALL ON TABLE equista.active_match_candidates FROM PUBLIC;
REVOKE ALL ON TABLE equista.active_match_alerts FROM PUBLIC;
REVOKE ALL ON TABLE equista.match_feedback_metrics FROM PUBLIC;
