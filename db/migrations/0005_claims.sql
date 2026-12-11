SET check_function_bodies = off;
-- Claims: claimant requests against found reports, sealed evidence, custodian handovers,
-- claim workflow functions and their triggers.

CREATE TABLE equista.claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  found_report_id uuid NOT NULL REFERENCES equista.reports(id),
  lost_report_id uuid REFERENCES equista.reports(id),
  claimant_id uuid NOT NULL REFERENCES equista.profiles(id),
  status equista.claim_status NOT NULL DEFAULT 'Pending',
  linked_lost_verified boolean NOT NULL DEFAULT false,
  decision_reason text CHECK (decision_reason IS NULL OR btrim(decision_reason) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, found_report_id),
  CHECK (lost_report_id IS DISTINCT FROM found_report_id),
  CHECK (NOT linked_lost_verified OR lost_report_id IS NOT NULL)
);
CREATE UNIQUE INDEX claims_one_approval_per_found ON equista.claims (found_report_id) WHERE status = 'Approved';
CREATE UNIQUE INDEX claims_one_approval_per_lost ON equista.claims (lost_report_id)
  WHERE status = 'Approved' AND lost_report_id IS NOT NULL;
CREATE INDEX claims_found_idx ON equista.claims (found_report_id);
CREATE INDEX claims_lost_idx ON equista.claims (lost_report_id) WHERE lost_report_id IS NOT NULL;
CREATE INDEX claims_claimant_idx ON equista.claims (claimant_id);
CREATE INDEX claims_queue_idx ON equista.claims (status, created_at DESC, id DESC);

CREATE TABLE equista.claim_evidence (
  claim_id uuid PRIMARY KEY REFERENCES equista.claims(id),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) > 16),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  key_version integer NOT NULL CHECK (key_version > 0),
  UNIQUE (key_version, nonce)
);

CREATE TABLE equista.handovers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL,
  found_report_id uuid NOT NULL,
  custodian_id uuid NOT NULL REFERENCES equista.profiles(id),
  outcome equista.handover_outcome NOT NULL,
  occurred_at timestamptz NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (claim_id, found_report_id) REFERENCES equista.claims (id, found_report_id),
  CHECK (outcome <> 'Incomplete' OR nullif(btrim(note), '') IS NOT NULL)
);
CREATE UNIQUE INDEX handovers_one_completion_per_found ON equista.handovers (found_report_id) WHERE outcome = 'Completed';
CREATE INDEX handovers_claim_idx ON equista.handovers (claim_id, occurred_at DESC, id DESC);

CREATE FUNCTION equista.guard_claim() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  found_report equista.reports%ROWTYPE;
  lost_report equista.reports%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Pending' OR NEW.linked_lost_verified THEN
      RAISE EXCEPTION 'A claim must start pending' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF (NEW.found_report_id, NEW.lost_report_id, NEW.claimant_id)
      IS DISTINCT FROM (OLD.found_report_id, OLD.lost_report_id, OLD.claimant_id) THEN
      RAISE EXCEPTION 'Claim references are immutable' USING ERRCODE = '23514';
    END IF;

    IF NEW.status = OLD.status THEN
      IF (NEW.linked_lost_verified, NEW.decision_reason)
        IS DISTINCT FROM (OLD.linked_lost_verified, OLD.decision_reason) THEN
        RAISE EXCEPTION 'Claim decisions change with status' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;

    IF NOT (
      (OLD.status = 'Pending' AND NEW.status IN ('Approved', 'Rejected', 'Withdrawn'))
      OR (OLD.status = 'Approved' AND NEW.status IN ('Rejected', 'Handed over'))
    ) THEN
      RAISE EXCEPTION 'Invalid claim transition' USING ERRCODE = '23514';
    END IF;

    IF NEW.status IN ('Approved', 'Rejected') AND NEW.decision_reason IS NULL THEN
      RAISE EXCEPTION 'A decision requires a reason' USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'Approved' AND NEW.linked_lost_verified <> OLD.linked_lost_verified THEN
      RAISE EXCEPTION 'Verify the linked lost report during approval' USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'Handed over' AND NOT EXISTS (
      SELECT 1 FROM equista.handovers WHERE claim_id = NEW.id AND outcome = 'Completed'
    ) THEN
      RAISE EXCEPTION 'A completed handover is required' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.status = 'Approved' THEN
    PERFORM 1 FROM equista.reports WHERE id IN (NEW.found_report_id, NEW.lost_report_id) ORDER BY id FOR NO KEY UPDATE;
    SELECT * INTO found_report FROM equista.reports WHERE id = NEW.found_report_id;
    IF NOT FOUND OR found_report.kind <> 'Found' OR found_report.status <> 'Open' OR found_report.hidden THEN
      RAISE EXCEPTION 'An open, visible found report is required' USING ERRCODE = '23514';
    END IF;

    IF NEW.lost_report_id IS NOT NULL THEN
      SELECT * INTO lost_report FROM equista.reports WHERE id = NEW.lost_report_id;
      IF NOT FOUND OR lost_report.kind <> 'Lost' OR lost_report.owner_id <> NEW.claimant_id
        OR lost_report.status <> 'Open' OR lost_report.hidden THEN
        RAISE EXCEPTION 'The linked lost report must be open, visible and owned by the claimant'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.audit_claim() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM equista.record_audit('claim_submitted', 'claim', NEW.id,
      jsonb_build_object('status', NEW.status));
  ELSIF NEW.status <> OLD.status THEN
    PERFORM equista.record_audit('claim_status_changed', 'claim', NEW.id,
      jsonb_build_object('from', OLD.status, 'to', NEW.status, 'linked_lost_verified', NEW.linked_lost_verified));
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.apply_handover() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  claim equista.claims%ROWTYPE;
  closed_lost_id uuid;
  previous_actor text;
BEGIN
  SELECT * INTO claim FROM equista.claims WHERE id = NEW.claim_id FOR NO KEY UPDATE;
  IF NOT FOUND OR claim.status <> 'Approved' THEN
    RAISE EXCEPTION 'Handover requires an approved claim' USING ERRCODE = '23514';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM equista.profiles WHERE id = NEW.custodian_id AND role = 'Custodian') THEN
    RAISE EXCEPTION 'Handover requires a custodian' USING ERRCODE = '23514';
  END IF;

  PERFORM 1 FROM equista.reports WHERE id IN (claim.found_report_id, claim.lost_report_id) ORDER BY id FOR NO KEY UPDATE;
  IF NOT EXISTS (SELECT 1 FROM equista.reports WHERE id = claim.found_report_id AND status = 'Open' AND NOT hidden) THEN
    RAISE EXCEPTION 'Handover requires an open, visible found report' USING ERRCODE = '23514';
  END IF;

  previous_actor := current_setting('equista.actor_id', true);
  PERFORM set_config('equista.actor_id', NEW.custodian_id::text, true);
  PERFORM equista.record_audit('handover_recorded', 'handover', NEW.id,
    jsonb_build_object('outcome', NEW.outcome, 'claim_id', NEW.claim_id));

  IF NEW.outcome = 'Completed' THEN
    UPDATE equista.claims SET status = 'Handed over' WHERE id = NEW.claim_id;
    UPDATE equista.reports SET status = 'Closed' WHERE id = claim.found_report_id;
    UPDATE equista.reports SET status = 'Closed'
    WHERE id = claim.lost_report_id AND claim.linked_lost_verified AND status = 'Open' AND NOT hidden
    RETURNING id INTO closed_lost_id;

    UPDATE equista.claims
    SET status = 'Rejected', decision_reason = 'A verified handover closed a report on this claim.'
    WHERE status = 'Pending' AND (
      found_report_id = claim.found_report_id OR lost_report_id = closed_lost_id
    );
  END IF;

  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION equista.read_claim_evidence(actor_id uuid, target_claim_id uuid)
RETURNS TABLE (ciphertext bytea, nonce bytea, key_version integer)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista
AS $$
  SELECT evidence.ciphertext, evidence.nonce, evidence.key_version
  FROM equista.claim_evidence AS evidence
  JOIN equista.claims AS claim ON claim.id = evidence.claim_id
  JOIN equista.profiles AS actor ON actor.id = actor_id
  WHERE evidence.claim_id = target_claim_id
    AND (actor.role = 'Custodian' OR claim.claimant_id = actor.id)
$$;

CREATE OR REPLACE FUNCTION equista.claim_entry_eligible(p_actor uuid, p_found uuid, p_source uuid, p_candidate uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS found
    JOIN equista.profiles AS actor ON actor.id = p_actor
    WHERE actor.deleted_at IS NULL AND found.id = p_found AND found.kind = 'Found' AND found.status = 'Open'
      AND NOT found.hidden AND (found.owner_id <> p_actor OR equista.is_desk_report(found.id))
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

CREATE OR REPLACE FUNCTION equista.claim_review_conflict(p_actor uuid, p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.reports AS found ON found.id = claim.found_report_id
    LEFT JOIN equista.reports AS lost ON lost.id = claim.lost_report_id
    WHERE claim.id = p_claim
      AND (p_actor = claim.claimant_id OR (p_actor = found.owner_id AND NOT equista.is_desk_report(found.id)) OR p_actor = lost.owner_id)
  )
$$;

CREATE OR REPLACE FUNCTION equista.submit_claim(
  p_actor uuid, p_claim uuid, p_found uuid, p_lost uuid, p_source uuid, p_candidate uuid,
  p_ciphertext bytea, p_nonce bytea, p_key_version integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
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

CREATE OR REPLACE FUNCTION equista.withdraw_claim(p_actor uuid, p_claim uuid)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claim_status;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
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
  PERFORM equista.lock_workflow_now();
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
  PERFORM equista.lock_workflow_now();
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

CREATE TRIGGER claims_workflow_lock BEFORE INSERT OR UPDATE OR DELETE ON equista.claims
  FOR EACH STATEMENT EXECUTE FUNCTION equista.lock_workflow();
CREATE TRIGGER claims_guard BEFORE INSERT OR UPDATE ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.guard_claim();
CREATE TRIGGER claims_audit AFTER INSERT OR UPDATE OF status ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.audit_claim();
CREATE TRIGGER claims_live_actor BEFORE INSERT OR UPDATE ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();
CREATE TRIGGER handovers_workflow_lock BEFORE INSERT OR UPDATE OR DELETE ON equista.handovers
  FOR EACH STATEMENT EXECUTE FUNCTION equista.lock_workflow();
CREATE TRIGGER handovers_append_only BEFORE UPDATE OR DELETE ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();
CREATE TRIGGER handovers_apply AFTER INSERT ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.apply_handover();
CREATE TRIGGER handovers_live_actor BEFORE INSERT ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();

REVOKE ALL ON FUNCTION equista.guard_claim() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.audit_claim() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.apply_handover() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.read_claim_evidence(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_entry_eligible(uuid, uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_lost_eligible(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_can_approve(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_review_conflict(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.submit_claim(uuid, uuid, uuid, uuid, uuid, uuid, bytea, bytea, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.withdraw_claim(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.decide_claim(uuid, uuid, text, text, integer, integer, boolean, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.record_handover(uuid, uuid, uuid, equista.handover_outcome, timestamp with time zone, text, text, bytea) FROM PUBLIC;
REVOKE ALL ON TABLE equista.claim_evidence FROM PUBLIC;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON TABLE equista.claims FROM PUBLIC;
REVOKE ALL ON TABLE equista.handovers FROM PUBLIC;
