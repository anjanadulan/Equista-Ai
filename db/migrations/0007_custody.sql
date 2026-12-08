SET check_function_bodies = off;
-- Custody: held items, append-only custody history, handover codes,
-- item tags for lost-item recovery, and their functions and triggers.

CREATE TABLE equista.desk_items (
  report_id uuid PRIMARY KEY REFERENCES equista.reports(id),
  location_id uuid NOT NULL REFERENCES equista.desk_locations(id),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  handed_in_by text CHECK (char_length(handed_in_by) BETWEEN 1 AND 160),
  ended_at timestamptz
);
CREATE INDEX desk_held_items ON equista.desk_items (location_id, received_at, report_id) WHERE ended_at IS NULL;

-- Only found reports can be held at the desk. Custody is the desk_items row itself.
CREATE FUNCTION equista.guard_desk_item() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.reports WHERE id = NEW.report_id AND kind = 'Found') THEN
    RAISE EXCEPTION 'Only found reports can be held at the desk' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER desk_items_found_only BEFORE INSERT ON equista.desk_items
  FOR EACH ROW EXECUTE FUNCTION equista.guard_desk_item();

CREATE FUNCTION equista.is_desk_report(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT EXISTS (SELECT 1 FROM equista.desk_items WHERE report_id = p_report) $$;

CREATE TABLE equista.desk_custody_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES equista.desk_items(report_id),
  location_id uuid NOT NULL REFERENCES equista.desk_locations(id),
  location_name text NOT NULL,
  actor_id uuid NOT NULL REFERENCES equista.profiles(id),
  event text NOT NULL CHECK (event IN ('received', 'moved', 'released', 'disposed', 'donated')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  note text CHECK (char_length(note) <= 1200)
);
CREATE INDEX desk_custody_history ON equista.desk_custody_events (report_id, id DESC);
CREATE UNIQUE INDEX desk_terminal_custody_event ON equista.desk_custody_events (report_id)
  WHERE event IN ('released', 'disposed', 'donated');
CREATE TRIGGER desk_custody_immutable BEFORE UPDATE OR DELETE ON equista.desk_custody_events
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();

-- A server-only key lets the claimant view the original PIN without a reversible database value.
-- Fixed-length salts, domain separation, and the trailing secret also prevent a database-only PIN search.
CREATE TABLE equista.handover_codes (
  claim_id uuid PRIMARY KEY REFERENCES equista.claims(id) ON DELETE CASCADE,
  salt uuid NOT NULL,
  pin_hash bytea NOT NULL CHECK (octet_length(pin_hash) = 32),
  qr_hash bytea NOT NULL UNIQUE CHECK (octet_length(qr_hash) = 32),
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5)
);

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
CREATE INDEX item_tag_found_recent_idx ON equista.item_tag_found_reports (tag_id, created_at DESC);

CREATE FUNCTION equista.save_desk_intake(
  p_actor uuid, p_report uuid, p_title text, p_summary text, p_details text, p_category uuid, p_zone uuid,
  p_event_at timestamptz, p_photo_mode text, p_object_key text, p_byte_size integer,
  p_matching_approved boolean, p_approval_model text, p_location uuid, p_handed_in_by text
) RETURNS TABLE (result text, revision integer, photo_used boolean)
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  saved record;
  location_name text;
  intake_time timestamptz;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'unavailable', NULL::integer, false; RETURN; END IF;

  IF EXISTS (SELECT 1 FROM equista.reports WHERE id = p_report) THEN
    RETURN QUERY SELECT
      CASE WHEN equista.is_desk_report(r.id) AND r.owner_id = p_actor THEN 'already_saved' ELSE 'unavailable' END,
      r.current_revision, coalesce(EXISTS (
        SELECT 1 FROM equista.report_photos photo WHERE photo.report_id = r.id AND photo.object_key = p_object_key
      ), false)
    FROM equista.reports r WHERE r.id = p_report;
    RETURN;
  END IF;

  p_handed_in_by := nullif(btrim(p_handed_in_by), '');
  IF char_length(p_handed_in_by) > 160 THEN
    RETURN QUERY SELECT 'handed_in_by', NULL::integer, false; RETURN;
  END IF;
  SELECT name INTO location_name FROM equista.desk_locations WHERE id = p_location AND retired_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'desk_location', NULL::integer, false; RETURN; END IF;

  SELECT * INTO saved FROM equista.save_report_with_matching_consent(
    p_actor, p_report, NULL, 'Found', p_title, p_summary, p_details, p_category, p_zone, p_event_at,
    p_photo_mode, p_object_key, p_byte_size, p_matching_approved, p_approval_model
  );
  IF saved.result = 'saved' THEN
    intake_time := clock_timestamp();
    INSERT INTO equista.desk_items (report_id, location_id, received_at, handed_in_by)
    VALUES (p_report, p_location, intake_time, p_handed_in_by);
    INSERT INTO equista.desk_custody_events (report_id, location_id, location_name, actor_id, event, occurred_at)
    VALUES (p_report, p_location, location_name, p_actor, 'received', intake_time);
  END IF;
  RETURN QUERY SELECT saved.result, saved.saved_revision, saved.photo_used;
END;
$$;

CREATE FUNCTION equista.desk_disposal_due(p_received_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT p_received_at <= statement_timestamp() - make_interval(days => desk_disposal_days)
  FROM equista.settings WHERE singleton
$$;

CREATE FUNCTION equista.record_desk_event(
  p_actor uuid, p_report uuid, p_event text, p_location uuid, p_note text
) RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  item record;
  location_name text;
  transition_result text;
  event_time timestamptz;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  p_note := nullif(btrim(p_note), '');
  IF p_event IS NULL OR p_event NOT IN ('moved', 'disposed', 'donated')
    OR char_length(p_note) > 1200 OR (p_event <> 'moved' AND p_note IS NULL) THEN
    RETURN 'invalid';
  END IF;

  SELECT desk.location_id, desk.received_at, desk.ended_at, r.owner_id, r.current_revision, r.status INTO item
  FROM equista.desk_items desk JOIN equista.reports r ON r.id = desk.report_id
  WHERE desk.report_id = p_report FOR UPDATE OF desk;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF item.ended_at IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM equista.desk_custody_events WHERE report_id = p_report AND event = p_event
      AND event IN ('disposed', 'donated') AND actor_id = p_actor AND note = p_note) THEN
      RETURN 'saved';
    END IF;
    RETURN 'unavailable';
  END IF;

  IF p_event = 'moved' THEN
    SELECT name INTO location_name FROM equista.desk_locations WHERE id = p_location AND retired_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RETURN 'desk_location'; END IF;
    IF p_location = item.location_id THEN RETURN 'saved'; END IF;
    UPDATE equista.desk_items SET location_id = p_location WHERE report_id = p_report;
  ELSE
    IF item.owner_id = p_actor THEN RETURN 'independent_staff'; END IF;
    IF NOT coalesce(equista.desk_disposal_due(item.received_at), false) THEN RETURN 'not_due'; END IF;
    IF EXISTS (SELECT 1 FROM equista.claims WHERE found_report_id = p_report AND status IN ('Pending', 'Approved'))
      THEN RETURN 'active_claim'; END IF;
    -- Account deletion can already have cancelled the listing while staff still hold the item.
    transition_result := equista.apply_report_transition(p_actor, p_report, item.current_revision,
      CASE WHEN item.status = 'Cancelled' THEN 'Cancelled'::equista.report_status ELSE 'Closed' END);
    IF transition_result <> 'saved' THEN RETURN transition_result; END IF;
    p_location := item.location_id;
    SELECT name INTO location_name FROM equista.desk_locations WHERE id = p_location;
  END IF;

  event_time := clock_timestamp();
  IF p_event <> 'moved' THEN
    UPDATE equista.desk_items SET ended_at = event_time WHERE report_id = p_report;
  END IF;
  INSERT INTO equista.desk_custody_events (report_id, location_id, location_name, actor_id, event, occurred_at, note)
  VALUES (p_report, p_location, location_name, p_actor, p_event, event_time, p_note);
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('desk_item_' || p_event, 'report', p_report, jsonb_build_object('location_id', p_location));
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.release_desk_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  storage uuid;
BEGIN
  UPDATE equista.desk_items SET ended_at = clock_timestamp()
  WHERE report_id = NEW.found_report_id AND ended_at IS NULL RETURNING location_id INTO storage;
  IF FOUND THEN
    INSERT INTO equista.desk_custody_events (report_id, location_id, location_name, actor_id, event, occurred_at, note)
    SELECT NEW.found_report_id, storage, name, NEW.custodian_id, 'released', NEW.occurred_at, NEW.note
    FROM equista.desk_locations WHERE id = storage;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.desk_handover_pin(p_salt uuid, p_key bytea) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT lpad((((('x' || left(encode(sha256(convert_to('equista:handover:pin:' || p_salt::text, 'UTF8')
    || p_key), 'hex'), 8))::bit(32)::bigint) % 1000000)::text), 6, '0')
$$;

CREATE FUNCTION equista.desk_pin_hash(p_salt uuid, p_pin text, p_key bytea) RETURNS bytea
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT sha256(convert_to('equista:handover:verify:' || p_salt::text || ':' || p_pin, 'UTF8') || p_key)
$$;

CREATE FUNCTION equista.desk_qr_token(p_salt uuid, p_key bytea) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT left(encode(sha256(convert_to('equista:handover:qr:' || p_salt::text, 'UTF8') || p_key), 'hex'), 32)
$$;

CREATE FUNCTION equista.issue_handover_code(p_claim uuid, p_key bytea) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  new_salt uuid;
  new_pin text;
  previous equista.handover_codes%ROWTYPE;
BEGIN
  IF p_key IS NULL OR octet_length(p_key) <> 32 THEN
    RAISE EXCEPTION 'Invalid handover code key' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO previous FROM equista.handover_codes WHERE claim_id = p_claim;
  LOOP
    new_salt := gen_random_uuid();
    new_pin := equista.desk_handover_pin(new_salt, p_key);
    EXIT WHEN previous.salt IS NULL OR previous.pin_hash <> equista.desk_pin_hash(previous.salt, new_pin, p_key);
  END LOOP;
  INSERT INTO equista.handover_codes (claim_id, salt, pin_hash, qr_hash, expires_at)
  VALUES (p_claim, new_salt, equista.desk_pin_hash(new_salt, new_pin, p_key),
    sha256(convert_to(equista.desk_qr_token(new_salt, p_key), 'UTF8')), clock_timestamp() + interval '14 days')
  ON CONFLICT (claim_id) DO UPDATE SET salt = excluded.salt, pin_hash = excluded.pin_hash,
    qr_hash = excluded.qr_hash, expires_at = excluded.expires_at, attempts = 0;
END;
$$;

CREATE FUNCTION equista.invalidate_handover_code() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  DELETE FROM equista.handover_codes WHERE claim_id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.regenerate_handover_code(p_actor uuid, p_claim uuid, p_key bytea) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND OR equista.claim_review_conflict(p_actor, p_claim) THEN RETURN 'unavailable'; END IF;

  PERFORM 1 FROM equista.claims c JOIN equista.reports r ON r.id = c.found_report_id
  WHERE c.id = p_claim AND c.status = 'Approved' AND r.status = 'Open' AND NOT r.hidden;
  IF NOT FOUND THEN RETURN 'conflict'; END IF;

  PERFORM equista.issue_handover_code(p_claim, p_key);
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('handover_code_regenerated', 'claim', p_claim, '{}'::jsonb);
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.desk_handover_code_for_claimant(p_actor uuid, p_claim uuid, p_key bytea)
RETURNS TABLE(pin text, token text, expires_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT proof.pin, equista.desk_qr_token(code.salt, p_key), code.expires_at
  FROM equista.handover_codes code
  JOIN equista.claims claim ON claim.id = code.claim_id
  JOIN equista.profiles claimant ON claimant.id = claim.claimant_id AND claimant.deleted_at IS NULL
  JOIN equista.reports found ON found.id = claim.found_report_id
  CROSS JOIN LATERAL (SELECT equista.desk_handover_pin(code.salt, p_key) AS pin) proof
  WHERE claim.id = p_claim AND claimant.id = p_actor AND claim.status = 'Approved'
    AND found.status = 'Open' AND NOT found.hidden
    AND code.attempts < 5 AND code.expires_at > statement_timestamp()
    AND code.pin_hash = equista.desk_pin_hash(code.salt, proof.pin, p_key)
$$;

CREATE FUNCTION equista.desk_handover_scan(p_actor uuid, p_token text, p_key bytea)
RETURNS TABLE(id uuid, pin text)
LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT claim.id, proof.pin
  FROM equista.handover_codes code
  JOIN equista.claims claim ON claim.id = code.claim_id
  JOIN equista.reports found ON found.id = claim.found_report_id
  JOIN equista.profiles staff ON staff.id = p_actor AND staff.role = 'Custodian' AND staff.deleted_at IS NULL
  CROSS JOIN LATERAL (SELECT equista.desk_handover_pin(code.salt, p_key) AS pin) proof
  WHERE p_token ~ '^[0-9a-f]{32}$' AND code.qr_hash = sha256(convert_to(p_token, 'UTF8'))
    AND claim.status = 'Approved' AND found.status = 'Open' AND NOT found.hidden
    AND code.attempts < 5 AND code.expires_at > statement_timestamp()
    AND NOT equista.claim_review_conflict(staff.id, claim.id)
    AND code.pin_hash = equista.desk_pin_hash(code.salt, proof.pin, p_key)
$$;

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
  PERFORM equista.lock_workflow_now();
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

CREATE TRIGGER handovers_release_desk_item AFTER INSERT ON equista.handovers
  FOR EACH ROW WHEN (NEW.outcome = 'Completed') EXECUTE FUNCTION equista.release_desk_item();
CREATE TRIGGER claims_invalidate_handover_code AFTER UPDATE OF status ON equista.claims
  FOR EACH ROW WHEN (OLD.status = 'Approved' AND NEW.status <> 'Approved')
  EXECUTE FUNCTION equista.invalidate_handover_code();
CREATE TRIGGER profiles_scrub_item_tags AFTER UPDATE OF deleted_at ON equista.profiles
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION equista.scrub_deleted_profile_tags();

REVOKE ALL ON FUNCTION equista.save_desk_intake(uuid, uuid, text, text, text, uuid, uuid, timestamp with time zone, text, text, integer, boolean, text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.desk_disposal_due(timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.record_desk_event(uuid, uuid, text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.release_desk_item() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.desk_handover_pin(uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.desk_pin_hash(uuid, text, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.desk_qr_token(uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.issue_handover_code(uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.invalidate_handover_code() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.regenerate_handover_code(uuid, uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.desk_handover_code_for_claimant(uuid, uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.desk_handover_scan(uuid, text, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.register_item_tag(uuid, uuid, text, text, uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.deactivate_item_tag(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.scan_item_tag(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.report_item_tag_found(uuid, text, uuid, timestamp with time zone, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claimant_owns_item_tag(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.scrub_deleted_profile_tags() FROM PUBLIC;
REVOKE ALL ON TABLE equista.desk_items, equista.desk_custody_events, equista.handover_codes, equista.item_tags, equista.item_tag_found_reports FROM PUBLIC;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON FUNCTION equista.guard_desk_item() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.is_desk_report(uuid) FROM PUBLIC;
