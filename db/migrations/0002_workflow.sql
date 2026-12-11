CREATE FUNCTION equista.actor_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('equista.actor_id', true), '')::uuid $$;

-- Order workflow writes before row locks so handover can resolve competing claims.
CREATE FUNCTION equista.lock_workflow() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  RETURN NULL;
END;
$$;

CREATE TRIGGER reports_workflow_lock BEFORE INSERT OR UPDATE OR DELETE ON equista.reports
  FOR EACH STATEMENT EXECUTE FUNCTION equista.lock_workflow();
CREATE TRIGGER claims_workflow_lock BEFORE INSERT OR UPDATE OR DELETE ON equista.claims
  FOR EACH STATEMENT EXECUTE FUNCTION equista.lock_workflow();
CREATE TRIGGER handovers_workflow_lock BEFORE INSERT OR UPDATE OR DELETE ON equista.handovers
  FOR EACH STATEMENT EXECUTE FUNCTION equista.lock_workflow();

CREATE FUNCTION equista.record_audit(action text, subject_type text, subject_id uuid, outcome jsonb)
RETURNS void
LANGUAGE sql
AS $$
  INSERT INTO equista.audit_events (actor_id, action, subject_type, subject_id, outcome)
  VALUES (equista.actor_id(), action, subject_type, subject_id, outcome)
$$;

CREATE FUNCTION equista.reject_history_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% history is append-only', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON equista.audit_events
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();
CREATE TRIGGER handovers_append_only BEFORE UPDATE OR DELETE ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();
CREATE TRIGGER report_revisions_append_only BEFORE UPDATE OR DELETE ON equista.report_revisions
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();

CREATE FUNCTION equista.audit_role_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM equista.record_audit('role_changed', 'profile', NEW.id,
    jsonb_build_object('from', OLD.role, 'to', NEW.role));
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_audit_role AFTER UPDATE OF role ON equista.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION equista.audit_role_change();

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

CREATE TRIGGER reports_guard BEFORE INSERT OR UPDATE ON equista.reports
  FOR EACH ROW EXECUTE FUNCTION equista.guard_report();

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

CREATE TRIGGER reports_audit AFTER INSERT OR UPDATE ON equista.reports
  FOR EACH ROW EXECUTE FUNCTION equista.audit_report();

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

CREATE TRIGGER claims_guard BEFORE INSERT OR UPDATE ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.guard_claim();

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

CREATE TRIGGER claims_audit AFTER INSERT OR UPDATE OF status ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.audit_claim();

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

CREATE TRIGGER handovers_apply AFTER INSERT ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.apply_handover();

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA equista FROM PUBLIC;
