ALTER TABLE equista.report_photos
  ADD COLUMN matching_approved boolean NOT NULL DEFAULT false;

CREATE FUNCTION equista.matching_clip_version() RETURNS text
LANGUAGE sql IMMUTABLE
RETURN 'clip-vit-b32-3d74acf9-equista-v1';

CREATE TYPE equista.matching_state AS ENUM (
  'queued', 'processing', 'complete', 'failed', 'paused', 'superseded'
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
REVOKE ALL ON equista.matching_jobs FROM PUBLIC;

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

INSERT INTO equista.matching_jobs (report_id, revision)
SELECT id, current_revision FROM equista.reports WHERE status = 'Open' AND NOT hidden
ON CONFLICT (report_id, revision, clip_version) DO NOTHING;

-- Queue dispatch and lease recovery lock only job rows. Report writes and
-- inference checkpoints always lock the report before touching its jobs.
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

CREATE FUNCTION equista.claim_matching_job(p_job uuid, p_token uuid)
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
    AND photo.matching_approved
  WHERE (revision.report_id, revision.revision) = (target.report_id, target.revision);
END;
$$;

CREATE FUNCTION equista.checkpoint_matching_job(p_job uuid, p_token uuid, p_stage text, p_value text)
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

CREATE FUNCTION equista.matching_photo_eligible(p_job uuid, p_token uuid) RETURNS boolean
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
  )
$$;

CREATE FUNCTION equista.finish_matching_job(p_job uuid, p_token uuid, p_code text, p_retryable boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target equista.matching_jobs;
  retry_at timestamptz;
BEGIN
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
      )) AND NOT EXISTS (
        SELECT 1 FROM equista.report_embeddings
        WHERE (report_id, revision, model_version, modality) =
          (target.report_id, target.revision, target.clip_version, required.modality)
      )
    ) THEN RETURN false; END IF;
    UPDATE equista.matching_jobs SET state = 'complete', lease_until = NULL, updated_at = now()
    WHERE id = p_job;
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

REVOKE ALL ON FUNCTION
  equista.sync_matching_jobs(),
  equista.reserve_matching_jobs(),
  equista.release_matching_job(uuid, uuid),
  equista.lock_eligible_matching_job(uuid),
  equista.claim_matching_job(uuid, uuid),
  equista.checkpoint_matching_job(uuid, uuid, text, text),
  equista.matching_photo_eligible(uuid, uuid),
  equista.finish_matching_job(uuid, uuid, text, boolean),
  equista.replay_matching_job(uuid, uuid)
FROM PUBLIC;

-- Existing callers can omit approval. A kept photo retains its prior approval.
DROP FUNCTION equista.save_report(uuid, uuid, integer, equista.report_kind,
  text, text, text, uuid, uuid, timestamptz, text, text, integer);

CREATE FUNCTION equista.save_report(
  p_actor uuid,
  p_report uuid,
  p_expected_revision integer,
  p_kind equista.report_kind,
  p_title text,
  p_summary text,
  p_details text,
  p_category uuid,
  p_zone uuid,
  p_event_at timestamptz,
  p_photo_mode text,
  p_object_key text,
  p_byte_size integer,
  p_matching_approved boolean DEFAULT NULL
) RETURNS TABLE (result text, saved_revision integer, photo_used boolean)
LANGUAGE plpgsql AS $$
DECLARE
  existing equista.reports%ROWTYPE;
  previous equista.report_revisions%ROWTYPE;
  next_revision integer := 1;
  old_photo equista.report_photos%ROWTYPE;
  had_photo boolean;
  approve_photo boolean;
BEGIN
  -- Acquire the existing workflow lock before any row locks, including on replay.
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Reporter' FOR SHARE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'unavailable', NULL::integer, false;
    RETURN;
  END IF;

  SELECT * INTO existing FROM equista.reports WHERE id = p_report FOR NO KEY UPDATE;
  IF (FOUND AND existing.owner_id <> p_actor) OR (NOT FOUND AND p_expected_revision IS NOT NULL) THEN
    RETURN QUERY SELECT 'unavailable', NULL::integer, false;
    RETURN;
  END IF;
  IF existing.id IS NOT NULL THEN
    IF p_expected_revision IS NULL THEN
      RETURN QUERY SELECT 'already_saved', existing.current_revision, false;
      RETURN;
    ELSIF existing.status <> 'Open' OR equista.report_has_approved_claim(p_report) THEN
      RETURN QUERY SELECT 'locked', NULL::integer, false;
      RETURN;
    ELSIF p_expected_revision <> existing.current_revision THEN
      RETURN QUERY SELECT 'stale', NULL::integer, false;
      RETURN;
    ELSIF p_kind IS DISTINCT FROM existing.kind THEN
      RETURN QUERY SELECT 'kind', NULL::integer, false;
      RETURN;
    END IF;

    SELECT * INTO STRICT previous FROM equista.report_revisions
      WHERE report_id = p_report AND revision = existing.current_revision;
    IF date_trunc('minute', previous.event_at) = p_event_at THEN
      p_event_at := previous.event_at;
    END IF;
    SELECT * INTO old_photo FROM equista.report_photos
      WHERE report_id = p_report AND revision = existing.current_revision;
    had_photo := FOUND;
    approve_photo := coalesce(p_matching_approved, old_photo.matching_approved, false);

    IF (previous.title, previous.safe_summary, previous.private_details, previous.category_id, previous.zone_id, previous.event_at)
      IS NOT DISTINCT FROM (p_title, p_summary, p_details, p_category, p_zone, p_event_at)
      AND ((p_photo_mode = 'keep' AND (NOT had_photo OR old_photo.matching_approved = approve_photo))
        OR (p_photo_mode = 'remove' AND NOT had_photo)) THEN
      RETURN QUERY SELECT 'saved', existing.current_revision, false;
      RETURN;
    END IF;
    next_revision := existing.current_revision + 1;
  END IF;

  PERFORM 1 FROM equista.categories
    WHERE id = p_category AND (retired_at IS NULL OR id = previous.category_id) FOR SHARE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'category', NULL::integer, false;
    RETURN;
  END IF;
  PERFORM 1 FROM equista.zones
    WHERE id = p_zone AND (retired_at IS NULL OR id = previous.zone_id) FOR SHARE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'zone', NULL::integer, false;
    RETURN;
  END IF;

  IF p_photo_mode IS NULL OR p_photo_mode NOT IN ('keep', 'remove', 'replace')
    OR (p_photo_mode = 'replace' AND (p_object_key IS NULL OR p_byte_size IS NULL)) THEN
    RAISE EXCEPTION 'Invalid report photo input' USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('equista.actor_id', p_actor::text, true);

  IF existing.id IS NULL THEN
    INSERT INTO equista.reports (id, owner_id, kind) VALUES (p_report, p_actor, p_kind);
  END IF;

  INSERT INTO equista.report_revisions (
    report_id, revision, category_id, zone_id, event_at, title, safe_summary, private_details
  ) VALUES (p_report, next_revision, p_category, p_zone, p_event_at, p_title, p_summary, p_details);

  IF p_photo_mode = 'replace' THEN
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size, matching_approved)
      VALUES (p_report, next_revision, p_object_key, 'image/webp', p_byte_size, coalesce(p_matching_approved, false));
  ELSIF p_photo_mode = 'keep' AND had_photo THEN
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size, matching_approved)
      VALUES (p_report, next_revision, old_photo.object_key, old_photo.content_type, old_photo.byte_size, approve_photo);
  END IF;

  IF existing.id IS NOT NULL THEN
    UPDATE equista.reports SET current_revision = next_revision WHERE id = p_report;
  END IF;
  RETURN QUERY SELECT 'saved', next_revision, p_photo_mode = 'replace';
END;
$$;
