ALTER TABLE equista.audit_events DROP CONSTRAINT audit_events_subject_type_check;
ALTER TABLE equista.audit_events ADD CONSTRAINT audit_events_subject_type_check
  CHECK (subject_type IN ('report', 'claim', 'handover', 'profile', 'category', 'zone'));

ALTER TABLE equista.profiles ADD COLUMN role_revision integer NOT NULL DEFAULT 1;
ALTER TABLE equista.reports ADD COLUMN visibility_revision integer NOT NULL DEFAULT 1;

CREATE FUNCTION equista.bump_profile_role_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.role_revision := OLD.role_revision + 1;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_role_revision BEFORE UPDATE OF role ON equista.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role)
  EXECUTE FUNCTION equista.bump_profile_role_revision();

CREATE FUNCTION equista.bump_report_visibility_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.visibility_revision := OLD.visibility_revision + 1;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reports_visibility_revision BEFORE UPDATE OF hidden ON equista.reports
  FOR EACH ROW WHEN (OLD.hidden IS DISTINCT FROM NEW.hidden)
  EXECUTE FUNCTION equista.bump_report_visibility_revision();

CREATE INDEX claims_queue_idx ON equista.claims (status, created_at DESC, id DESC);
CREATE INDEX handovers_claim_idx ON equista.handovers (claim_id, occurred_at DESC, id DESC);

CREATE FUNCTION equista.claim_entry_eligible(p_actor uuid, p_found uuid, p_source uuid, p_candidate uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS found
    JOIN equista.profiles AS actor ON actor.id = p_actor AND actor.role = 'Reporter'
    WHERE found.id = p_found AND found.kind = 'Found' AND found.status = 'Open'
      AND NOT found.hidden AND found.owner_id <> p_actor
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

CREATE FUNCTION equista.claim_lost_eligible(p_actor uuid, p_found uuid, p_lost uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS lost
    JOIN equista.report_revisions AS lost_rev
      ON (lost_rev.report_id, lost_rev.revision) = (lost.id, lost.current_revision)
    JOIN equista.reports AS found ON found.id = p_found
    JOIN equista.report_revisions AS found_rev
      ON (found_rev.report_id, found_rev.revision) = (found.id, found.current_revision)
    WHERE lost.id = p_lost AND lost.owner_id = p_actor AND lost.kind = 'Lost'
      AND lost.status = 'Open' AND NOT lost.hidden
      AND lost_rev.category_id = found_rev.category_id
      AND NOT equista.report_has_approved_claim(lost.id)
  )
$$;

CREATE FUNCTION equista.claim_can_approve(p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.reports AS found ON found.id = claim.found_report_id
    WHERE claim.id = p_claim AND claim.status = 'Pending'
      AND found.kind = 'Found' AND found.status = 'Open' AND NOT found.hidden
      AND found.owner_id <> claim.claimant_id
      AND NOT equista.report_has_approved_claim(found.id)
      AND NOT EXISTS (
        SELECT 1 FROM equista.handovers WHERE found_report_id = found.id AND outcome = 'Completed'
      )
      AND EXISTS (SELECT 1 FROM equista.claim_evidence AS evidence WHERE evidence.claim_id = claim.id)
      AND (claim.lost_report_id IS NULL OR
        equista.claim_lost_eligible(claim.claimant_id, found.id, claim.lost_report_id))
  )
$$;

CREATE FUNCTION equista.submit_claim(
  p_actor uuid, p_claim uuid, p_found uuid, p_lost uuid, p_source uuid, p_candidate uuid,
  p_ciphertext bytea, p_nonce bytea, p_key_version integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Reporter' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  IF FOUND THEN
    IF existing.claimant_id = p_actor AND existing.found_report_id = p_found
      AND existing.lost_report_id IS NOT DISTINCT FROM p_lost
      AND EXISTS (SELECT 1 FROM equista.claim_evidence WHERE claim_id = p_claim) THEN
      RETURN 'saved';
    END IF;
    RETURN 'unavailable';
  END IF;

  IF NOT equista.claim_entry_eligible(p_actor, p_found, p_source, p_candidate) THEN
    IF p_source IS NOT NULL OR p_candidate IS NOT NULL THEN RETURN 'stale'; END IF;
    RETURN 'unavailable';
  END IF;
  IF EXISTS (
    SELECT 1 FROM equista.claims
    WHERE claimant_id = p_actor AND found_report_id = p_found AND status = 'Pending'
  ) THEN
    RETURN 'duplicate';
  END IF;
  IF p_lost IS NOT NULL AND NOT equista.claim_lost_eligible(p_actor, p_found, p_lost) THEN
    RETURN 'lost_report';
  END IF;
  IF p_claim IS NULL OR p_ciphertext IS NULL OR octet_length(p_ciphertext) NOT BETWEEN 17 AND 4816
    OR p_nonce IS NULL OR octet_length(p_nonce) <> 12 OR coalesce(p_key_version, 0) < 1 THEN
    RETURN 'invalid';
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  INSERT INTO equista.claims (id, found_report_id, lost_report_id, claimant_id)
  VALUES (p_claim, p_found, p_lost, p_actor);
  INSERT INTO equista.claim_evidence (claim_id, ciphertext, nonce, key_version)
  VALUES (p_claim, p_ciphertext, p_nonce, p_key_version);
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.withdraw_claim(p_actor uuid, p_claim uuid)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claim_status;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Reporter' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT status INTO existing FROM equista.claims WHERE id = p_claim AND claimant_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF existing = 'Withdrawn' THEN RETURN 'saved'; END IF;
  IF existing <> 'Pending' THEN RETURN 'conflict'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.claims SET status = 'Withdrawn' WHERE id = p_claim;
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.decide_claim(
  p_actor uuid, p_claim uuid, p_decision text, p_reason text,
  p_found_revision integer, p_lost_revision integer, p_verify_lost boolean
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
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  IF NOT FOUND OR existing.claimant_id = p_actor THEN RETURN 'unavailable'; END IF;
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
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.record_handover(
  p_actor uuid, p_claim uuid, p_attempt uuid, p_outcome equista.handover_outcome,
  p_at timestamptz, p_note text
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
  attempt equista.handovers%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  IF NOT FOUND OR existing.claimant_id = p_actor THEN RETURN 'unavailable'; END IF;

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

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  INSERT INTO equista.handovers (id, claim_id, found_report_id, custodian_id, outcome, occurred_at, note)
  VALUES (p_attempt, p_claim, existing.found_report_id, p_actor, p_outcome, p_at, p_note);
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.moderate_report(
  p_actor uuid, p_report uuid, p_hidden boolean, p_reason text, p_expected_revision integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  report_revision integer;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  p_reason := btrim(p_reason);
  IF p_hidden IS NULL OR p_reason IS NULL OR char_length(p_reason) NOT BETWEEN 1 AND 320 THEN
    RETURN 'invalid';
  END IF;
  SELECT visibility_revision INTO report_revision FROM equista.reports WHERE id = p_report FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF report_revision IS DISTINCT FROM p_expected_revision THEN RETURN 'conflict'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.reports SET hidden = p_hidden, moderation_reason = p_reason
  WHERE id = p_report AND hidden <> p_hidden;
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.staff_directory(p_actor uuid)
RETURNS TABLE (id uuid, display_name text, role equista.account_role, role_revision integer, email text)
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.profiles AS actor WHERE actor.id = p_actor AND actor.role = 'Administrator') THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT profile.id, profile.display_name, profile.role, profile.role_revision, lower(btrim(identity.email))
  FROM equista.profiles AS profile
  JOIN neon_auth."user" AS identity ON identity.id = profile.id
  WHERE identity."emailVerified" AND char_length(btrim(identity.email)) <= 254
    AND lower(btrim(identity.email)) ~ '^[^[:space:]@]+@(student[.]nibm[.]lk|nibm[.]lk)$';
END;
$$;

CREATE FUNCTION equista.assign_staff_role(
  p_actor uuid, p_target uuid, p_role equista.account_role, p_expected_revision integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target_revision integer;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Administrator' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF p_actor = p_target THEN RETURN 'conflict'; END IF;
  IF p_role IS NULL THEN RETURN 'invalid'; END IF;
  IF NOT EXISTS (SELECT 1 FROM equista.staff_directory(p_actor) WHERE id = p_target) THEN RETURN 'unavailable'; END IF;
  SELECT role_revision INTO target_revision FROM equista.profiles WHERE id = p_target FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF target_revision IS DISTINCT FROM p_expected_revision THEN RETURN 'conflict'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.profiles SET role = p_role WHERE id = p_target AND role <> p_role;
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.manage_taxonomy(p_actor uuid, p_kind text, p_id uuid, p_action text, p_name text)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  subject text;
  previous_name text;
  previous_retired_at timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Administrator' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  subject := CASE p_kind WHEN 'categories' THEN 'category' WHEN 'zones' THEN 'zone' END;
  IF subject IS NULL OR p_id IS NULL OR p_action IS NULL
    OR p_action NOT IN ('create', 'rename', 'retire') THEN
    RETURN 'invalid';
  END IF;
  p_name := btrim(p_name);
  IF p_action <> 'retire' AND (p_name IS NULL OR char_length(p_name) NOT BETWEEN 1 AND 45) THEN
    RETURN 'invalid';
  END IF;

  EXECUTE format('SELECT name, retired_at FROM equista.%I WHERE id = $1', p_kind)
    INTO previous_name, previous_retired_at USING p_id;
  IF p_action = 'create' THEN
    IF previous_name IS NOT NULL THEN
      IF previous_name = p_name THEN RETURN 'saved'; END IF;
      RETURN 'conflict';
    END IF;
    EXECUTE format('INSERT INTO equista.%I (id, slug, name) VALUES ($1, $1::text, $2)', p_kind)
      USING p_id, p_name;
  ELSE
    IF previous_name IS NULL THEN RETURN 'unavailable'; END IF;
    IF p_action = 'rename' THEN
      IF previous_name = p_name THEN RETURN 'saved'; END IF;
      EXECUTE format('UPDATE equista.%I SET name = $2 WHERE id = $1', p_kind) USING p_id, p_name;
    ELSE
      IF previous_retired_at IS NOT NULL THEN RETURN 'saved'; END IF;
      EXECUTE format('UPDATE equista.%I SET retired_at = now() WHERE id = $1', p_kind) USING p_id;
    END IF;
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('taxonomy_' || p_action, subject, p_id,
    jsonb_build_object('active', p_action <> 'retire' AND previous_retired_at IS NULL));
  RETURN 'saved';
EXCEPTION WHEN unique_violation THEN
  RETURN 'duplicate';
END;
$$;

REVOKE ALL ON FUNCTION
  equista.bump_profile_role_revision(),
  equista.bump_report_visibility_revision(),
  equista.claim_entry_eligible(uuid, uuid, uuid, uuid),
  equista.claim_lost_eligible(uuid, uuid, uuid),
  equista.claim_can_approve(uuid),
  equista.submit_claim(uuid, uuid, uuid, uuid, uuid, uuid, bytea, bytea, integer),
  equista.withdraw_claim(uuid, uuid),
  equista.decide_claim(uuid, uuid, text, text, integer, integer, boolean),
  equista.record_handover(uuid, uuid, uuid, equista.handover_outcome, timestamptz, text),
  equista.moderate_report(uuid, uuid, boolean, text, integer),
  equista.staff_directory(uuid),
  equista.assign_staff_role(uuid, uuid, equista.account_role, integer),
  equista.manage_taxonomy(uuid, text, uuid, text, text)
FROM PUBLIC;
