SET check_function_bodies = off;
-- Reports: lost and found listings, their append-only revisions and photos, autofill
-- outcomes, listing search, report workflow functions and their triggers.

CREATE TABLE equista.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES equista.profiles(id),
  kind equista.report_kind NOT NULL,
  status equista.report_status NOT NULL DEFAULT 'Open',
  hidden boolean NOT NULL DEFAULT false,
  moderation_reason text CHECK (moderation_reason IS NULL OR btrim(moderation_reason) <> ''),
  current_revision integer NOT NULL DEFAULT 1 CHECK (current_revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  visibility_revision integer NOT NULL DEFAULT 1,
  closed_at timestamptz
);
CREATE INDEX reports_owner_idx ON equista.reports (owner_id);
CREATE INDEX reports_matching_idx ON equista.reports (kind, id, current_revision)
  WHERE status = 'Open' AND NOT hidden;
CREATE INDEX reports_watch_recent_idx ON equista.reports (created_at DESC, id)
  WHERE status = 'Open' AND NOT hidden;

CREATE TABLE equista.report_revisions (
  report_id uuid NOT NULL REFERENCES equista.reports(id),
  revision integer NOT NULL CHECK (revision > 0),
  category_id uuid NOT NULL REFERENCES equista.categories(id),
  zone_id uuid NOT NULL REFERENCES equista.zones(id),
  event_at timestamptz NOT NULL,
  title text NOT NULL CHECK (btrim(title) <> ''),
  safe_summary text NOT NULL CHECK (btrim(safe_summary) <> ''),
  private_details text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  keyword_document tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('pg_catalog.english', title), 'A') ||
    setweight(to_tsvector('pg_catalog.english', safe_summary), 'B')
  ) STORED,
  PRIMARY KEY (report_id, revision)
);
CREATE INDEX report_revisions_category_idx ON equista.report_revisions (category_id, report_id, revision);
CREATE INDEX report_revisions_keyword_idx ON equista.report_revisions USING gin (keyword_document);

ALTER TABLE equista.reports ADD CONSTRAINT reports_current_revision_fkey
  FOREIGN KEY (id, current_revision) REFERENCES equista.report_revisions (report_id, revision)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE equista.report_photos (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  object_key text NOT NULL CHECK (btrim(object_key) <> ''),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Set exactly when the owner consented to matching this photo, naming the model consented to.
  matching_approval_model text,
  PRIMARY KEY (report_id, revision),
  FOREIGN KEY (report_id, revision) REFERENCES equista.report_revisions (report_id, revision)
);
CREATE INDEX report_photos_object_key_idx ON equista.report_photos (object_key);

CREATE TABLE equista.report_autofill_outcomes (
  id uuid PRIMARY KEY,
  outcome text CHECK (outcome IN ('accepted-unchanged', 'edited', 'rejected'))
);

-- Every report joined to its current revision and taxonomy names. Read this
-- instead of re-writing the (report_id, revision) = (id, current_revision) join.
CREATE VIEW equista.current_reports AS
SELECT report.id, report.owner_id, report.kind, report.status, report.hidden,
  report.moderation_reason, report.current_revision AS revision, report.visibility_revision,
  report.created_at, report.closed_at,
  revision.category_id, category.name AS category_name,
  revision.zone_id, zone.name AS zone_name,
  revision.event_at, revision.title, revision.safe_summary, revision.private_details
FROM equista.reports AS report
JOIN equista.report_revisions AS revision
  ON (revision.report_id, revision.revision) = (report.id, report.current_revision)
JOIN equista.categories AS category ON category.id = revision.category_id
JOIN equista.zones AS zone ON zone.id = revision.zone_id;

CREATE VIEW equista.report_autofill_counts AS
  SELECT count(*) AS suggested,
    count(*) FILTER (WHERE outcome = 'accepted-unchanged') AS accepted_unchanged,
    count(*) FILTER (WHERE outcome = 'edited') AS edited,
    count(*) FILTER (WHERE outcome = 'rejected') AS rejected
  FROM equista.report_autofill_outcomes;


CREATE FUNCTION equista.guard_report() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Open' OR NEW.hidden OR NEW.current_revision <> 1 THEN
      RAISE EXCEPTION 'A report must start open and visible at revision 1' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.owner_id, NEW.kind) IS DISTINCT FROM (OLD.owner_id, OLD.kind) THEN
    RAISE EXCEPTION 'Report owner and kind are immutable' USING ERRCODE = '23514';
  END IF;

  IF NEW.hidden IS DISTINCT FROM OLD.hidden AND NEW.moderation_reason IS NULL THEN
    RAISE EXCEPTION 'A visibility change requires a reason' USING ERRCODE = '23514';
  END IF;

  IF (NEW.status, NEW.current_revision) IS DISTINCT FROM (OLD.status, OLD.current_revision) THEN
    IF OLD.status <> 'Open' OR (NEW.current_revision <> OLD.current_revision
      AND (NEW.current_revision <> OLD.current_revision + 1 OR NEW.status <> 'Open')) THEN
      RAISE EXCEPTION 'Invalid report transition' USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1 FROM equista.claims
      WHERE status = 'Approved' AND (found_report_id = OLD.id OR lost_report_id = OLD.id)
    ) THEN
      RAISE EXCEPTION 'An approved claim locks ordinary report changes' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.audit_report() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM equista.record_audit('report_created', 'report', NEW.id,
      jsonb_build_object('kind', NEW.kind, 'revision', NEW.current_revision));
    RETURN NEW;
  END IF;
  IF NEW.current_revision <> OLD.current_revision THEN
    PERFORM equista.record_audit('report_revised', 'report', NEW.id,
      jsonb_build_object('from', OLD.current_revision, 'to', NEW.current_revision));
  END IF;
  IF NEW.status <> OLD.status THEN
    PERFORM equista.record_audit('report_status_changed', 'report', NEW.id,
      jsonb_build_object('from', OLD.status, 'to', NEW.status));
  END IF;
  IF NEW.hidden <> OLD.hidden THEN
    PERFORM equista.record_audit('report_visibility_changed', 'report', NEW.id,
      jsonb_build_object('from_hidden', OLD.hidden, 'to_hidden', NEW.hidden));
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.bump_report_visibility_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.visibility_revision := OLD.visibility_revision + 1;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.stamp_report_closure() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.closed_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.apply_report_transition(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  existing equista.reports%ROWTYPE;
  previous_actor text;
BEGIN
  SELECT * INTO existing FROM equista.reports WHERE id = p_report FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('Closed', 'Cancelled') THEN RETURN 'locked'; END IF;
  IF existing.status = p_status THEN RETURN 'saved'; END IF;
  IF existing.status <> 'Open' OR equista.report_has_approved_claim(p_report) THEN RETURN 'locked'; END IF;
  IF p_expected_revision IS DISTINCT FROM existing.current_revision THEN RETURN 'stale'; END IF;

  previous_actor := current_setting('equista.actor_id', true);
  PERFORM set_config('equista.actor_id', coalesce(p_actor::text, ''), true);
  UPDATE equista.reports SET status = p_status WHERE id = p_report;
  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
  RETURN 'saved';
END;
$$;

CREATE OR REPLACE FUNCTION equista.transition_report(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF equista.is_desk_report(p_report) AND EXISTS (SELECT 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor)
    THEN RETURN 'desk_custody'; END IF;
  PERFORM 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  RETURN equista.apply_report_transition(p_actor, p_report, p_expected_revision, p_status);
END;
$$;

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

CREATE OR REPLACE FUNCTION equista.save_report_with_matching_consent(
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
  IF p_matching_approved AND p_approval_model IS DISTINCT FROM equista.matching_model_version() THEN
    RAISE EXCEPTION 'Matching photo consent must name the current model' USING ERRCODE = '22023';
  END IF;
  -- Acquire the existing workflow lock before any row locks, including on replay.
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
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
    prior_approval := coalesce(old_photo.matching_approval_model = equista.matching_model_version(), false);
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
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size, matching_approval_model)
      VALUES (p_report, next_revision, p_object_key, 'image/webp', p_byte_size,
        CASE WHEN p_matching_approved THEN equista.matching_model_version() END);
  ELSIF p_photo_mode = 'keep' AND had_photo THEN
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size, matching_approval_model)
      VALUES (p_report, next_revision, old_photo.object_key, old_photo.content_type, old_photo.byte_size,
        CASE WHEN approve_photo THEN equista.matching_model_version() END);
  END IF;

  IF existing.id IS NOT NULL THEN
    UPDATE equista.reports SET current_revision = next_revision WHERE id = p_report;
  END IF;
  RETURN QUERY SELECT 'saved', next_revision, p_photo_mode = 'replace';
END;
$$;

CREATE FUNCTION equista.search_listings(
  p_keyword text,
  p_kind equista.report_kind,
  p_category uuid,
  p_zone uuid,
  p_report uuid,
  p_limit integer,
  p_offset integer
) RETURNS TABLE (
  id uuid,
  kind equista.report_kind,
  title text,
  safe_summary text,
  category_id uuid,
  category_name text,
  zone_id uuid,
  zone_name text,
  event_date date
)
LANGUAGE sql STABLE AS $$
  SELECT report.id, report.kind, revision.title, revision.safe_summary,
    category.id, category.name, zone.id, zone.name,
    (revision.event_at AT TIME ZONE 'Asia/Colombo')::date
  FROM equista.reports AS report
  JOIN equista.report_revisions AS revision
    ON (revision.report_id, revision.revision) = (report.id, report.current_revision)
  JOIN equista.categories AS category ON category.id = revision.category_id
  JOIN equista.zones AS zone ON zone.id = revision.zone_id
  CROSS JOIN plainto_tsquery('pg_catalog.english', coalesce(p_keyword, '')) AS keyword(query)
  WHERE report.status = 'Open' AND NOT report.hidden
    AND (p_report IS NULL OR report.id = p_report)
    AND (p_kind IS NULL OR report.kind = p_kind)
    AND (p_category IS NULL OR revision.category_id = p_category)
    AND (p_zone IS NULL OR revision.zone_id = p_zone)
    AND (
      coalesce(p_keyword, '') = ''
      OR (numnode(keyword.query) > 0 AND revision.keyword_document @@ keyword.query)
    )
  ORDER BY ts_rank(revision.keyword_document, keyword.query) DESC, revision.event_at DESC, report.id
  LIMIT p_limit OFFSET p_offset
$$;

CREATE FUNCTION equista.search_listings_by_photo(p_embedding public.vector, p_category uuid, p_zone uuid)
RETURNS TABLE (
  id uuid, kind equista.report_kind, title text, safe_summary text,
  category_id uuid, category_name text, zone_id uuid, zone_name text, event_date date,
  similarity_band text
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT report.id, report.kind, rev.title, rev.safe_summary, category.id, category.name,
    zone.id, zone.name, (rev.event_at AT TIME ZONE 'Asia/Colombo')::date,
    CASE WHEN (embedding.embedding OPERATOR(public.<=>) p_embedding) <= 0.2
      THEN 'High photo similarity' ELSE 'Possible photo similarity' END
  FROM equista.reports AS report
  JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
  JOIN equista.categories AS category ON category.id = rev.category_id
  JOIN equista.zones AS zone ON zone.id = rev.zone_id
  JOIN equista.report_embeddings AS embedding ON (embedding.report_id, embedding.revision) = (rev.report_id, rev.revision)
  JOIN equista.report_photos AS photo ON (photo.report_id, photo.revision) = (rev.report_id, rev.revision)
  WHERE report.status = 'Open' AND NOT report.hidden AND report.kind = 'Found'
    AND embedding.modality = 'image' AND embedding.model_version = equista.matching_model_version()
    AND photo.matching_approval_model = embedding.model_version
    AND (p_category IS NULL OR rev.category_id = p_category)
    AND (p_zone IS NULL OR rev.zone_id = p_zone)
  ORDER BY embedding.embedding OPERATOR(public.<=>) p_embedding, report.id
  LIMIT 24;
$$;

CREATE OR REPLACE FUNCTION equista.owned_report_photo(p_owner uuid, p_report uuid, p_revision integer)
RETURNS TABLE (object_key text, content_type text)
LANGUAGE sql STABLE AS $$
  SELECT photo.object_key, photo.content_type
  FROM equista.reports AS report
  JOIN equista.profiles AS owner ON owner.id = report.owner_id AND owner.deleted_at IS NULL
  JOIN equista.report_photos AS photo
    ON (photo.report_id, photo.revision) = (report.id, report.current_revision)
  WHERE report.id = p_report AND report.owner_id = p_owner
    AND report.current_revision = p_revision
    AND NOT EXISTS (SELECT 1 FROM equista.purged_photos p WHERE p.object_key = photo.object_key)
$$;

CREATE FUNCTION equista.report_has_approved_claim(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims
    WHERE status = 'Approved' AND (found_report_id = p_report OR lost_report_id = p_report)
  )
$$;

CREATE OR REPLACE FUNCTION equista.moderate_report(
  p_actor uuid, p_report uuid, p_hidden boolean, p_reason text, p_expected_revision integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  report_revision integer;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  p_reason := btrim(p_reason);
  IF p_hidden IS NULL OR p_reason IS NULL OR char_length(p_reason) NOT BETWEEN 1 AND 320 THEN
    RETURN 'invalid';
  END IF;
  SELECT visibility_revision INTO report_revision FROM equista.reports
  WHERE id = p_report AND owner_id <> p_actor FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF report_revision IS DISTINCT FROM p_expected_revision THEN RETURN 'conflict'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.reports SET hidden = p_hidden, moderation_reason = p_reason
  WHERE id = p_report AND hidden <> p_hidden;
  RETURN 'saved';
END;
$$;

CREATE TRIGGER reports_workflow_lock BEFORE INSERT OR UPDATE OR DELETE ON equista.reports
  FOR EACH STATEMENT EXECUTE FUNCTION equista.lock_workflow();
CREATE TRIGGER reports_guard BEFORE INSERT OR UPDATE ON equista.reports
  FOR EACH ROW EXECUTE FUNCTION equista.guard_report();
CREATE TRIGGER reports_audit AFTER INSERT OR UPDATE ON equista.reports
  FOR EACH ROW EXECUTE FUNCTION equista.audit_report();
CREATE TRIGGER reports_live_actor BEFORE INSERT OR UPDATE ON equista.reports
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();
CREATE TRIGGER reports_visibility_revision BEFORE UPDATE OF hidden ON equista.reports
  FOR EACH ROW WHEN (OLD.hidden IS DISTINCT FROM NEW.hidden) EXECUTE FUNCTION equista.bump_report_visibility_revision();
CREATE TRIGGER reports_stamp_closure BEFORE UPDATE OF status ON equista.reports
  FOR EACH ROW WHEN (OLD.status = 'Open' AND NEW.status IN ('Closed', 'Cancelled')) EXECUTE FUNCTION equista.stamp_report_closure();
CREATE TRIGGER report_revisions_append_only BEFORE UPDATE OR DELETE ON equista.report_revisions
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();

REVOKE ALL ON FUNCTION equista.guard_report() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.audit_report() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.bump_report_visibility_revision() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.stamp_report_closure() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.apply_report_transition(uuid, uuid, integer, equista.report_status) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_report_with_matching_consent(uuid, uuid, integer, equista.report_kind, text, text, text, uuid, uuid, timestamp with time zone, text, text, integer, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.search_listings_by_photo(vector, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.moderate_report(uuid, uuid, boolean, text, integer) FROM PUBLIC;
REVOKE ALL ON TABLE equista.report_autofill_outcomes FROM PUBLIC;
REVOKE ALL ON TABLE equista.report_autofill_counts FROM PUBLIC;
REVOKE ALL ON TABLE equista.current_reports FROM PUBLIC;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON FUNCTION equista.owned_report_photo(uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.report_has_approved_claim(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_report(uuid, uuid, integer, equista.report_kind, text, text, text, uuid, uuid, timestamp with time zone, text, text, integer, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.search_listings(text, equista.report_kind, uuid, uuid, uuid, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.transition_report(uuid, uuid, integer, equista.report_status) FROM PUBLIC;
REVOKE ALL ON TABLE equista.report_photos FROM PUBLIC;
REVOKE ALL ON TABLE equista.report_revisions FROM PUBLIC;
REVOKE ALL ON TABLE equista.reports FROM PUBLIC;
