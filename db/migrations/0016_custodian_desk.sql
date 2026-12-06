ALTER TABLE equista.reports ADD COLUMN held_by_desk boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT desk_report_is_found CHECK (NOT held_by_desk OR kind = 'Found');

CREATE TABLE equista.desk_locations (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  retired_at timestamptz
);
CREATE UNIQUE INDEX desk_location_active_name ON equista.desk_locations (lower(name)) WHERE retired_at IS NULL;

CREATE TABLE equista.desk_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  disposal_days integer NOT NULL DEFAULT 90 CHECK (disposal_days BETWEEN 1 AND 36500)
);
INSERT INTO equista.desk_policy DEFAULT VALUES;

CREATE TABLE equista.desk_items (
  report_id uuid PRIMARY KEY REFERENCES equista.reports(id),
  location_id uuid NOT NULL REFERENCES equista.desk_locations(id),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  handed_in_by text CHECK (char_length(handed_in_by) BETWEEN 1 AND 160),
  ended_at timestamptz
);
CREATE INDEX desk_held_items ON equista.desk_items (location_id, received_at, report_id) WHERE ended_at IS NULL;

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

CREATE FUNCTION equista.manage_desk_location(p_actor uuid, p_location uuid, p_action text, p_name text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor
    AND role IN ('Custodian', 'Administrator') AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  p_name := btrim(p_name);
  IF p_location IS NULL OR p_action IS NULL OR p_action NOT IN ('add', 'rename', 'retire')
    OR (p_action <> 'retire' AND (p_name IS NULL OR char_length(p_name) NOT BETWEEN 1 AND 100)) THEN
    RETURN 'invalid';
  END IF;

  IF p_action = 'add' THEN
    INSERT INTO equista.desk_locations (id, name) VALUES (p_location, p_name)
    ON CONFLICT (id) DO NOTHING;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM equista.desk_locations WHERE id = p_location AND name = p_name AND retired_at IS NULL)
        THEN RETURN 'saved'; END IF;
      RETURN 'unavailable';
    END IF;
  ELSIF p_action = 'rename' THEN
    UPDATE equista.desk_locations SET name = p_name WHERE id = p_location AND retired_at IS NULL;
    IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  ELSE
    UPDATE equista.desk_locations SET retired_at = clock_timestamp() WHERE id = p_location AND retired_at IS NULL;
    IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  END IF;
  RETURN 'saved';
EXCEPTION WHEN unique_violation THEN
  RETURN 'duplicate';
END;
$$;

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
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'unavailable', NULL::integer, false; RETURN; END IF;

  IF EXISTS (SELECT 1 FROM equista.reports WHERE id = p_report) THEN
    RETURN QUERY SELECT
      CASE WHEN r.held_by_desk AND r.owner_id = p_actor THEN 'already_saved' ELSE 'unavailable' END,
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
    UPDATE equista.reports SET held_by_desk = true WHERE id = p_report;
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
  SELECT p_received_at <= statement_timestamp() - make_interval(days => disposal_days)
  FROM equista.desk_policy WHERE singleton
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
  PERFORM pg_advisory_xact_lock(1855627294, 2);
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
CREATE TRIGGER handovers_release_desk_item AFTER INSERT ON equista.handovers
  FOR EACH ROW WHEN (NEW.outcome = 'Completed') EXECUTE FUNCTION equista.release_desk_item();

CREATE TABLE equista.handover_codes (
  claim_id uuid PRIMARY KEY REFERENCES equista.claims(id) ON DELETE CASCADE,
  salt uuid NOT NULL,
  pin_hash bytea NOT NULL CHECK (octet_length(pin_hash) = 32),
  qr_hash bytea NOT NULL UNIQUE CHECK (octet_length(qr_hash) = 32),
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5)
);

-- A server-only key lets the claimant view the original PIN without a reversible database value.
-- Fixed-length salts, domain separation, and the trailing secret also prevent a database-only PIN search.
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
CREATE TRIGGER claims_invalidate_handover_code AFTER UPDATE OF status ON equista.claims
  FOR EACH ROW WHEN (OLD.status = 'Approved' AND NEW.status <> 'Approved')
  EXECUTE FUNCTION equista.invalidate_handover_code();

CREATE FUNCTION equista.regenerate_handover_code(p_actor uuid, p_claim uuid, p_key bytea) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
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

DROP FUNCTION equista.decide_claim(uuid, uuid, text, text, integer, integer, boolean);
DROP FUNCTION equista.record_handover(uuid, uuid, uuid, equista.handover_outcome, timestamptz, text);

-- Based on migration 0015.
CREATE OR REPLACE FUNCTION equista.claim_review_conflict(p_actor uuid, p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.reports AS found ON found.id = claim.found_report_id
    LEFT JOIN equista.reports AS lost ON lost.id = claim.lost_report_id
    WHERE claim.id = p_claim
      AND (p_actor = claim.claimant_id OR (p_actor = found.owner_id AND NOT found.held_by_desk) OR p_actor = lost.owner_id)
  )
$$;

-- Based on migration 0015.
CREATE OR REPLACE FUNCTION equista.claim_entry_eligible(p_actor uuid, p_found uuid, p_source uuid, p_candidate uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS found
    JOIN equista.profiles AS actor ON actor.id = p_actor
    WHERE actor.deleted_at IS NULL AND found.id = p_found AND found.kind = 'Found' AND found.status = 'Open'
      AND NOT found.hidden AND (found.owner_id <> p_actor OR found.held_by_desk)
      AND NOT equista.report_has_approved_claim(found.id)
      AND NOT EXISTS (
        SELECT 1 FROM equista.handovers WHERE found_report_id = found.id AND outcome = 'Completed'
      )
      AND (
        (p_source IS NULL AND p_candidate IS NULL) OR EXISTS (
          SELECT 1 FROM equista.active_match_candidates AS candidate
          WHERE candidate.id = p_candidate AND candidate.lost_id = p_source
            AND candidate.lost_owner = p_actor AND candidate.found_id = p_found
        )
      )
  )
$$;

-- Based on migration 0015.
CREATE OR REPLACE FUNCTION equista.transition_report(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor AND held_by_desk)
    THEN RETURN 'desk_custody'; END IF;
  PERFORM 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  RETURN equista.apply_report_transition(p_actor, p_report, p_expected_revision, p_status);
END;
$$;

-- Based on migration 0015.
CREATE OR REPLACE FUNCTION equista.decide_claim(
  p_actor uuid, p_claim uuid, p_decision text, p_reason text,
  p_found_revision integer, p_lost_revision integer, p_verify_lost boolean, p_code_key bytea DEFAULT NULL
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
  next_status equista.claim_status;
  verify_lost boolean := coalesce(p_verify_lost, false);
  found_revision integer;
  lost_revision integer;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  IF NOT FOUND OR equista.claim_review_conflict(p_actor, p_claim) THEN
    RETURN 'unavailable';
  END IF;
  p_reason := btrim(p_reason);
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject', 'revoke')
    OR p_reason IS NULL OR char_length(p_reason) NOT BETWEEN 1 AND 1200 THEN
    RETURN 'invalid';
  END IF;

  IF p_decision = 'approve' THEN
    IF existing.status <> 'Pending' OR NOT equista.claim_can_approve(p_claim) THEN
      RETURN 'conflict';
    END IF;
    SELECT current_revision INTO found_revision FROM equista.reports WHERE id = existing.found_report_id;
    SELECT current_revision INTO lost_revision FROM equista.reports WHERE id = existing.lost_report_id;
    IF p_found_revision IS DISTINCT FROM found_revision OR p_lost_revision IS DISTINCT FROM lost_revision THEN
      RETURN 'stale';
    END IF;
    IF verify_lost AND existing.lost_report_id IS NULL THEN RETURN 'invalid'; END IF;
    IF p_code_key IS NULL OR octet_length(p_code_key) <> 32 THEN RETURN 'pin_unavailable'; END IF;
    next_status := 'Approved';
  ELSE
    IF (p_decision = 'reject' AND existing.status <> 'Pending')
      OR (p_decision = 'revoke' AND existing.status <> 'Approved') THEN
      RETURN 'conflict';
    END IF;
    next_status := 'Rejected';
    verify_lost := existing.linked_lost_verified;
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.claims
  SET status = next_status, decision_reason = p_reason, linked_lost_verified = verify_lost
  WHERE id = p_claim;
  IF next_status = 'Approved' THEN
    PERFORM equista.issue_handover_code(p_claim, p_code_key);
  END IF;
  RETURN 'saved';
END;
$$;

-- Based on migration 0015.
CREATE OR REPLACE FUNCTION equista.record_handover(
  p_actor uuid, p_claim uuid, p_attempt uuid, p_outcome equista.handover_outcome,
  p_at timestamptz, p_note text, p_pin text DEFAULT NULL, p_code_key bytea DEFAULT NULL
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
  attempt equista.handovers%ROWTYPE;
  code equista.handover_codes%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  IF NOT FOUND OR equista.claim_review_conflict(p_actor, p_claim) THEN
    RETURN 'unavailable';
  END IF;

  SELECT * INTO attempt FROM equista.handovers WHERE id = p_attempt;
  IF FOUND THEN
    IF attempt.claim_id = p_claim AND attempt.custodian_id = p_actor AND attempt.outcome = p_outcome THEN
      RETURN 'saved';
    END IF;
    RETURN 'unavailable';
  END IF;
  IF existing.status = 'Handed over' AND p_outcome = 'Completed' THEN RETURN 'saved'; END IF;
  IF existing.status <> 'Approved' OR NOT EXISTS (
    SELECT 1 FROM equista.reports WHERE id = existing.found_report_id AND status = 'Open' AND NOT hidden
  ) THEN
    RETURN 'conflict';
  END IF;

  p_note := nullif(btrim(p_note), '');
  IF p_attempt IS NULL OR p_at IS NULL OR NOT isfinite(p_at) OR p_at > clock_timestamp()
    OR p_outcome IS NULL OR char_length(p_note) > 1200
    OR (p_outcome = 'Incomplete' AND p_note IS NULL) THEN
    RETURN 'invalid';
  END IF;

  IF p_outcome = 'Completed' THEN
    IF p_code_key IS NULL OR octet_length(p_code_key) <> 32 THEN RETURN 'pin_unavailable'; END IF;
    SELECT * INTO code FROM equista.handover_codes WHERE claim_id = p_claim FOR UPDATE;
    IF NOT FOUND THEN RETURN 'pin_unavailable'; END IF;
    IF code.expires_at <= clock_timestamp() THEN RETURN 'pin_expired'; END IF;
    IF code.attempts >= 5 THEN RETURN 'pin_locked'; END IF;
    IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$'
      OR code.pin_hash <> equista.desk_pin_hash(code.salt, p_pin, p_code_key) THEN
      -- Return normally so a failed guess commits the counter increment.
      UPDATE equista.handover_codes SET attempts = attempts + 1 WHERE claim_id = p_claim;
      RETURN CASE WHEN code.attempts = 4 THEN 'pin_locked' ELSE 'pin_wrong' END;
    END IF;
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  INSERT INTO equista.handovers (id, claim_id, found_report_id, custodian_id, outcome, occurred_at, note)
  VALUES (p_attempt, p_claim, existing.found_report_id, p_actor, p_outcome, p_at, p_note);
  RETURN 'saved';
END;
$$;

-- Based on migration 0009.
CREATE OR REPLACE FUNCTION equista.reward_completed_handover() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.reward_policy WHERE enabled) THEN RETURN NEW; END IF;
  INSERT INTO equista.reward_ledger(handover_id, recipient_id, event, points, effective_at)
  SELECT NEW.id, found.owner_id, 'return', 10, NEW.occurred_at
  FROM equista.claims c JOIN equista.reports found ON found.id = c.found_report_id
  WHERE c.id = NEW.claim_id AND c.status = 'Handed over' AND found.kind = 'Found' AND NOT found.held_by_desk
    AND NEW.found_report_id = found.id AND found.status = 'Closed' AND NOT found.hidden
    AND equista.reward_member(found.owner_id, 'Reporter')
    AND equista.reward_member(NEW.custodian_id, 'Custodian')
    AND equista.reward_member(c.claimant_id, 'Reporter')
    AND found.owner_id <> c.claimant_id AND found.owner_id <> NEW.custodian_id
    AND c.claimant_id <> NEW.custodian_id
    AND EXISTS (SELECT 1 FROM equista.audit_events approval
      WHERE approval.subject_type = 'claim' AND approval.subject_id = c.id
        AND approval.action = 'claim_status_changed' AND approval.outcome->>'to' = 'Approved'
        AND approval.actor_id NOT IN (found.owner_id, c.claimant_id))
  ON CONFLICT (handover_id, event) DO NOTHING;
  RETURN NEW;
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

REVOKE ALL ON equista.desk_locations, equista.desk_policy, equista.desk_items,
  equista.desk_custody_events, equista.handover_codes FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.manage_desk_location(uuid, uuid, text, text),
  equista.save_desk_intake(uuid, uuid, text, text, text, uuid, uuid, timestamptz,
    text, text, integer, boolean, text, uuid, text),
  equista.desk_disposal_due(timestamptz), equista.record_desk_event(uuid, uuid, text, uuid, text),
  equista.release_desk_item(), equista.desk_handover_pin(uuid, bytea), equista.desk_pin_hash(uuid, text, bytea),
  equista.desk_qr_token(uuid, bytea), equista.issue_handover_code(uuid, bytea), equista.invalidate_handover_code(),
  equista.regenerate_handover_code(uuid, uuid, bytea),
  equista.desk_handover_code_for_claimant(uuid, uuid, bytea), equista.desk_handover_scan(uuid, text, bytea),
  equista.decide_claim(uuid, uuid, text, text, integer, integer, boolean, bytea),
  equista.record_handover(uuid, uuid, uuid, equista.handover_outcome, timestamptz, text, text, bytea)
FROM PUBLIC;
