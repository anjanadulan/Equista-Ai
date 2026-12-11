CREATE TABLE equista.item_tags (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES equista.profiles(id),
  category_id uuid NOT NULL REFERENCES equista.categories(id),
  code_hash text NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 90),
  private_note text NOT NULL CHECK (char_length(private_note) <= 1200),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deactivated_at timestamptz
);

CREATE INDEX item_tags_owner_idx ON equista.item_tags (owner_id, created_at DESC);

CREATE TABLE equista.item_tag_found_reports (
  tag_id uuid NOT NULL REFERENCES equista.item_tags(id),
  report_id uuid PRIMARY KEY REFERENCES equista.reports(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  custody text NOT NULL CHECK (custody IN ('desk', 'finder'))
);

CREATE INDEX item_tag_found_recent_idx
  ON equista.item_tag_found_reports (tag_id, created_at DESC);

CREATE FUNCTION equista.register_item_tag(
  p_actor uuid, p_id uuid, p_hash text, p_label text, p_category uuid, p_note text,
  p_replaces uuid
) RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  IF p_replaces IS NOT NULL THEN
    UPDATE equista.item_tags SET deactivated_at = clock_timestamp()
    WHERE id = p_replaces AND owner_id = p_actor AND deactivated_at IS NULL
    RETURNING label, category_id, private_note INTO p_label, p_category, p_note;
    IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  ELSE
    PERFORM 1 FROM equista.categories WHERE id = p_category AND retired_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RETURN 'category'; END IF;
  END IF;

  INSERT INTO equista.item_tags (id, owner_id, category_id, code_hash, label, private_note)
  VALUES (p_id, p_actor, p_category, p_hash, p_label, coalesce(p_note, ''));
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.deactivate_item_tag(p_actor uuid, p_id uuid)
RETURNS boolean LANGUAGE sql SET search_path = pg_catalog, equista, pg_temp AS $$
  WITH changed AS (
    UPDATE equista.item_tags
    SET deactivated_at = coalesce(deactivated_at, clock_timestamp())
    WHERE id = p_id AND owner_id = p_actor
    RETURNING id
  )
  SELECT EXISTS (SELECT 1 FROM changed)
$$;

CREATE FUNCTION equista.scan_item_tag(p_actor uuid, p_hash text)
RETURNS TABLE (label text, category_name text)
LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT tag.label, category.name
  FROM equista.item_tags tag
  JOIN equista.categories category ON category.id = tag.category_id
  JOIN equista.profiles owner ON owner.id = tag.owner_id AND owner.deleted_at IS NULL
  JOIN equista.profiles actor ON actor.id = p_actor AND actor.deleted_at IS NULL
  WHERE tag.code_hash = p_hash AND tag.deactivated_at IS NULL
$$;

CREATE FUNCTION equista.report_item_tag_found(
  p_actor uuid, p_hash text, p_zone uuid, p_event_at timestamptz, p_custody text, p_message text
) RETURNS TABLE (result text, report_id uuid)
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  tag equista.item_tags%ROWTYPE;
  previous record;
  new_report uuid;
  saved text;
  custody_details text;
BEGIN
  -- Match the existing save path's lock order. The tag row also serializes
  -- submissions against tag replacement and deactivation.
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'unavailable', NULL::uuid; RETURN; END IF;

  SELECT t.* INTO tag FROM equista.item_tags t
  JOIN equista.profiles owner ON owner.id = t.owner_id AND owner.deleted_at IS NULL
  WHERE t.code_hash = p_hash AND t.deactivated_at IS NULL
  FOR UPDATE OF t;
  IF NOT FOUND THEN RETURN QUERY SELECT 'inactive', NULL::uuid; RETURN; END IF;
  IF tag.owner_id = p_actor THEN RETURN QUERY SELECT 'own_tag', NULL::uuid; RETURN; END IF;

  IF p_event_at IS NULL OR NOT isfinite(p_event_at) OR p_event_at > clock_timestamp()
    OR p_zone IS NULL OR coalesce(p_custody, '') NOT IN ('desk', 'finder')
    OR char_length(coalesce(p_message, '')) > 1000
  THEN RETURN QUERY SELECT 'invalid', NULL::uuid; RETURN; END IF;

  SELECT link.report_id, report.owner_id INTO previous
  FROM equista.item_tag_found_reports link
  JOIN equista.reports report ON report.id = link.report_id
  WHERE link.tag_id = tag.id AND link.created_at > clock_timestamp() - interval '24 hours'
  ORDER BY link.created_at DESC LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT 'duplicate',
      CASE WHEN previous.owner_id = p_actor THEN previous.report_id ELSE NULL::uuid END;
    RETURN;
  END IF;

  new_report := gen_random_uuid();
  custody_details := CASE p_custody
    WHEN 'desk' THEN 'Left with the security desk.'
    ELSE 'Finder is keeping the item until claimed.'
  END;
  SELECT saved_report.result INTO saved
  FROM equista.save_report_with_matching_consent(
    p_actor, new_report, NULL, 'Found', tag.label, 'Found on campus with an EquistaAI tag.',
    concat_ws(E'\n\n', custody_details, nullif(p_message, '')),
    tag.category_id, p_zone, p_event_at, 'keep', NULL, NULL, false, NULL
  ) AS saved_report;
  IF saved IS DISTINCT FROM 'saved' THEN
    RETURN QUERY SELECT coalesce(saved, 'unavailable'), NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO equista.item_tag_found_reports (tag_id, report_id, custody)
  VALUES (tag.id, new_report, p_custody);
  PERFORM equista.create_notification(
    tag.owner_id, 'tag_found', 'Your tagged item was reported found',
    'Open the found listing to review it and start a claim.',
    '/workspace/search/' || new_report, 'tag-found:' || new_report
  );
  RETURN QUERY SELECT 'saved', new_report;
END;
$$;

CREATE FUNCTION equista.claimant_owns_item_tag(p_actor uuid, p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims claim
    JOIN equista.item_tag_found_reports link ON link.report_id = claim.found_report_id
    JOIN equista.item_tags tag ON tag.id = link.tag_id AND tag.owner_id = claim.claimant_id
    JOIN equista.profiles actor ON actor.id = p_actor
      AND actor.role = 'Custodian' AND actor.deleted_at IS NULL
    WHERE claim.id = p_claim
  )
$$;

CREATE FUNCTION equista.scrub_deleted_profile_tags()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  UPDATE equista.item_tags
  SET label = 'Deleted tag', private_note = '',
    deactivated_at = coalesce(deactivated_at, NEW.deleted_at)
  WHERE owner_id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_scrub_item_tags AFTER UPDATE OF deleted_at ON equista.profiles
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION equista.scrub_deleted_profile_tags();

REVOKE ALL ON equista.item_tags, equista.item_tag_found_reports FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.register_item_tag(uuid, uuid, text, text, uuid, text, uuid),
  equista.deactivate_item_tag(uuid, uuid), equista.scan_item_tag(uuid, text),
  equista.report_item_tag_found(uuid, text, uuid, timestamptz, text, text),
  equista.claimant_owns_item_tag(uuid, uuid), equista.scrub_deleted_profile_tags() FROM PUBLIC;
