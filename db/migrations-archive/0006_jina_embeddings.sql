-- Existing consent covered self-hosted CLIP. A photo needs fresh consent for Jina.
ALTER TABLE equista.report_photos ADD COLUMN matching_approval_model text;

CREATE OR REPLACE FUNCTION equista.matching_clip_version() RETURNS text
LANGUAGE sql IMMUTABLE
RETURN 'jina-embeddings-v5-omni-nano:text-matching:512:v1';

ALTER TABLE equista.matching_jobs DROP CONSTRAINT matching_jobs_last_error_check;
ALTER TABLE equista.matching_jobs ADD CONSTRAINT matching_jobs_last_error_check CHECK (last_error IN (
  'enqueue_failed', 'lease_expired', 'clip_config', 'clip_unavailable', 'clip_response',
  'jina_config', 'jina_unavailable', 'jina_response',
  'blob_config', 'blob_unavailable', 'photo_invalid', 'gpt_config', 'gpt_unavailable', 'gpt_response'
));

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

CREATE FUNCTION equista.save_report_with_matching_consent(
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
  p_matching_approved boolean,
  p_approval_model text
) RETURNS TABLE (result text, saved_revision integer, photo_used boolean)
LANGUAGE plpgsql AS $$
DECLARE
  existing equista.reports%ROWTYPE;
  previous equista.report_revisions%ROWTYPE;
  next_revision integer := 1;
  old_photo equista.report_photos%ROWTYPE;
  had_photo boolean;
  prior_approval boolean;
  approve_photo boolean;
BEGIN
  IF p_matching_approved AND p_approval_model IS DISTINCT FROM equista.matching_clip_version() THEN
    RAISE EXCEPTION 'Matching photo consent must name the current model' USING ERRCODE = '22023';
  END IF;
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
    prior_approval := coalesce(old_photo.matching_approved
      AND old_photo.matching_approval_model = equista.matching_clip_version(), false);
    approve_photo := coalesce(p_matching_approved, prior_approval);

    IF (previous.title, previous.safe_summary, previous.private_details, previous.category_id, previous.zone_id, previous.event_at)
      IS NOT DISTINCT FROM (p_title, p_summary, p_details, p_category, p_zone, p_event_at)
      AND ((p_photo_mode = 'keep' AND (NOT had_photo OR prior_approval = approve_photo))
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
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size, matching_approved, matching_approval_model)
      VALUES (p_report, next_revision, p_object_key, 'image/webp', p_byte_size, coalesce(p_matching_approved, false),
        CASE WHEN p_matching_approved THEN equista.matching_clip_version() END);
  ELSIF p_photo_mode = 'keep' AND had_photo THEN
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size, matching_approved, matching_approval_model)
      VALUES (p_report, next_revision, old_photo.object_key, old_photo.content_type, old_photo.byte_size, approve_photo,
        CASE WHEN approve_photo THEN equista.matching_clip_version() END);
  END IF;

  IF existing.id IS NOT NULL THEN
    UPDATE equista.reports SET current_revision = next_revision WHERE id = p_report;
  END IF;
  RETURN QUERY SELECT 'saved', next_revision, p_photo_mode = 'replace';
END;
$$;

-- Legacy callers cannot grant consent for a provider their form did not name.
CREATE OR REPLACE FUNCTION equista.save_report(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_kind equista.report_kind,
  p_title text, p_summary text, p_details text, p_category uuid, p_zone uuid,
  p_event_at timestamptz, p_photo_mode text, p_object_key text, p_byte_size integer,
  p_matching_approved boolean DEFAULT NULL
) RETURNS TABLE (result text, saved_revision integer, photo_used boolean)
LANGUAGE sql
AS $$
  SELECT * FROM equista.save_report_with_matching_consent(
    p_actor, p_report, p_expected_revision, p_kind, p_title, p_summary, p_details,
    p_category, p_zone, p_event_at, p_photo_mode, p_object_key, p_byte_size,
    CASE WHEN p_matching_approved IS FALSE THEN false END, NULL
  )
$$;
REVOKE ALL ON FUNCTION equista.save_report_with_matching_consent(
  uuid, uuid, integer, equista.report_kind, text, text, text, uuid, uuid,
  timestamptz, text, text, integer, boolean, text
) FROM PUBLIC;

UPDATE equista.matching_jobs
SET state = 'superseded', lease_until = NULL, updated_at = now()
WHERE clip_version <> equista.matching_clip_version() AND state <> 'superseded';

INSERT INTO equista.matching_jobs (report_id, revision)
SELECT id, current_revision FROM equista.reports WHERE status = 'Open' AND NOT hidden
ON CONFLICT (report_id, revision, clip_version) DO NOTHING;
