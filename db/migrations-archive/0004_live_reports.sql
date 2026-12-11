ALTER TABLE equista.report_revisions
  ADD COLUMN keyword_document tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('pg_catalog.english', title), 'A') ||
    setweight(to_tsvector('pg_catalog.english', safe_summary), 'B')
  ) STORED;

CREATE INDEX report_revisions_keyword_idx ON equista.report_revisions USING gin (keyword_document);

-- A retained photo can belong to several revisions of the same report.
ALTER TABLE equista.report_photos DROP CONSTRAINT report_photos_object_key_key;
CREATE INDEX report_photos_object_key_idx ON equista.report_photos (object_key);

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

CREATE FUNCTION equista.owned_report_photo(p_owner uuid, p_report uuid, p_revision integer)
RETURNS TABLE (object_key text, content_type text)
LANGUAGE sql STABLE AS $$
  SELECT photo.object_key, photo.content_type
  FROM equista.reports AS report
  JOIN equista.report_photos AS photo
    ON (photo.report_id, photo.revision) = (report.id, report.current_revision)
  WHERE report.id = p_report AND report.owner_id = p_owner
    AND report.current_revision = p_revision
$$;

CREATE FUNCTION equista.report_has_approved_claim(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims
    WHERE status = 'Approved' AND (found_report_id = p_report OR lost_report_id = p_report)
  )
$$;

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
  p_byte_size integer
) RETURNS TABLE (result text, saved_revision integer, photo_used boolean)
LANGUAGE plpgsql AS $$
DECLARE
  existing equista.reports%ROWTYPE;
  previous equista.report_revisions%ROWTYPE;
  next_revision integer := 1;
  had_photo boolean;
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
    SELECT EXISTS (
      SELECT 1 FROM equista.report_photos WHERE report_id = p_report AND revision = existing.current_revision
    ) INTO had_photo;

    IF (previous.title, previous.safe_summary, previous.private_details, previous.category_id, previous.zone_id, previous.event_at)
      IS NOT DISTINCT FROM (p_title, p_summary, p_details, p_category, p_zone, p_event_at)
      AND (p_photo_mode = 'keep' OR (p_photo_mode = 'remove' AND NOT had_photo)) THEN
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
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size)
      VALUES (p_report, next_revision, p_object_key, 'image/webp', p_byte_size);
  ELSIF p_photo_mode = 'keep' AND had_photo THEN
    INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size)
      SELECT p_report, next_revision, object_key, content_type, byte_size
      FROM equista.report_photos WHERE report_id = p_report AND revision = existing.current_revision;
  END IF;

  IF existing.id IS NOT NULL THEN
    UPDATE equista.reports SET current_revision = next_revision WHERE id = p_report;
  END IF;
  RETURN QUERY SELECT 'saved', next_revision, p_photo_mode = 'replace';
END;
$$;

CREATE FUNCTION equista.transition_report(
  p_actor uuid,
  p_report uuid,
  p_expected_revision integer,
  p_status equista.report_status
) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  existing equista.reports%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Reporter' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  SELECT * INTO existing FROM equista.reports
    WHERE id = p_report AND owner_id = p_actor FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('Closed', 'Cancelled') THEN RETURN 'locked'; END IF;
  IF existing.status = p_status THEN RETURN 'saved'; END IF;
  IF existing.status <> 'Open' OR equista.report_has_approved_claim(p_report) THEN RETURN 'locked'; END IF;
  IF p_expected_revision IS DISTINCT FROM existing.current_revision THEN RETURN 'stale'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.reports SET status = p_status WHERE id = p_report;
  RETURN 'saved';
END;
$$;
