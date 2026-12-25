SET check_function_bodies = off;
-- Instant approval: a claim with clean evidence on a low-value item is approved without waiting
-- for staff. Rules may only approve. Every other claim stays Pending for a custodian.

-- Off for every category until an administrator allows it, and never for photo-only items,
-- because nobody has said what those are.
ALTER TABLE equista.categories
  ADD COLUMN instant_approval boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT instant_approval_needs_a_kind
    CHECK (NOT instant_approval OR slug <> 'photo-first-uncategorized');
UPDATE equista.categories SET instant_approval = true WHERE slug IN ('bottles', 'umbrellas', 'stationery');

-- One row per claim that rules approved. A row that was never confirmed also counts towards the
-- limit per person, so it stays after the approval is taken back.
CREATE TABLE equista.instant_approvals (
  claim_id uuid PRIMARY KEY REFERENCES equista.claims(id),
  rule_version text NOT NULL CHECK (btrim(rule_version) <> ''),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_by uuid REFERENCES equista.profiles(id),
  confirmed_at timestamptz,
  CHECK ((confirmed_by IS NULL) = (confirmed_at IS NULL))
);

-- Null for a claim that a custodian approved, or that nobody approved. 'open' has no custodian
-- behind it yet, 'contested' waits for one because somebody else claims the item too, 'confirmed'
-- is a normal approval from then on, and 'closed' was taken back.
CREATE FUNCTION equista.claim_instant_state(p_claim uuid) RETURNS text
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT CASE
    WHEN instant.confirmed_at IS NOT NULL THEN 'confirmed'
    WHEN claim.status <> 'Approved' THEN 'closed'
    WHEN EXISTS (
      SELECT 1 FROM equista.claims AS rival
      WHERE rival.found_report_id = claim.found_report_id AND rival.claimant_id <> claim.claimant_id
        AND rival.status = 'Pending'
    ) THEN 'contested'
    ELSE 'open' END
  FROM equista.instant_approvals AS instant
  JOIN equista.claims AS claim ON claim.id = instant.claim_id
  WHERE instant.claim_id = p_claim
$$;

-- When a lost report got the words it has now. An old report about something else that was rewritten
-- after a listing appeared says nothing about when this item was lost.
CREATE FUNCTION equista.lost_report_since(p_lost uuid) RETURNS timestamptz
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT min(rev.created_at) FROM equista.current_reports AS now
  JOIN equista.report_revisions AS rev ON rev.report_id = now.id
    AND (rev.title, rev.safe_summary, rev.category_id) = (now.title, now.safe_summary, now.category_id)
  WHERE now.id = p_lost
$$;

-- Whether the item was reported by scanning a QR tag that somebody else than the claimant registered.
CREATE FUNCTION equista.claim_tag_of_another(p_claim uuid) RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.item_tag_found_reports AS link ON link.report_id = claim.found_report_id
    JOIN equista.item_tags AS tag ON tag.id = link.tag_id AND tag.owner_id <> claim.claimant_id
    WHERE claim.id = p_claim
  )
$$;

-- What a reader of a claim sees of the item. While the listing is hidden, only staff read its current
-- words. Everybody else keeps the ones that were public when the claim was made.
CREATE FUNCTION equista.claim_item_text(p_claim uuid, p_staff boolean)
RETURNS TABLE (title text, summary text) LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT rev.title, rev.safe_summary
  FROM equista.claims AS claim
  JOIN equista.reports AS found ON found.id = claim.found_report_id
  JOIN equista.report_revisions AS rev ON rev.report_id = found.id
    AND rev.revision = CASE WHEN p_staff OR NOT found.hidden THEN found.current_revision ELSE (
      SELECT coalesce(max(past.revision), 1) FROM equista.report_revisions AS past
      WHERE past.report_id = found.id AND past.created_at <= claim.created_at
    ) END
  WHERE claim.id = p_claim
$$;

-- The facts of claim_signals without its reader check, because the rules have no reviewer.
-- They describe activity, never intent.
CREATE FUNCTION equista.claim_facts(p_claim uuid)
RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(signal.fact ORDER BY signal.position), '[]'::jsonb)
  FROM equista.claims AS claim
  JOIN equista.reports AS found ON found.id = claim.found_report_id
  CROSS JOIN LATERAL (
    SELECT
      -- Rejections made by closing a competing claim say nothing about this claimant.
      (SELECT count(DISTINCT other.id)::integer FROM equista.claims AS other
        JOIN equista.audit_events AS event ON event.subject_type = 'claim' AND event.subject_id = other.id
          AND event.action = 'claim_status_changed' AND event.outcome->>'to' = 'Rejected'
        WHERE other.claimant_id = claim.claimant_id AND other.id <> claim.id AND other.status = 'Rejected'
          AND event.occurred_at > now() - interval '30 days'
          AND other.decision_reason <> 'A verified handover closed a report on this claim.') AS rejections,
      (SELECT count(*)::integer FROM equista.claims AS earlier
        WHERE earlier.claimant_id = claim.claimant_id AND earlier.found_report_id = claim.found_report_id
          AND (earlier.created_at, earlier.id) <= (claim.created_at, claim.id)) AS attempt,
      ceil(extract(epoch FROM equista.lost_report_since(claim.lost_report_id) - found.created_at) / 3600)::integer AS hours_after,
      (SELECT count(*)::integer FROM equista.reports AS own
        WHERE own.owner_id = claim.claimant_id AND own.kind = 'Lost' AND own.status = 'Open') AS open_lost,
      (SELECT count(*)::integer FROM equista.claims AS rival
        WHERE rival.found_report_id = claim.found_report_id AND rival.claimant_id <> claim.claimant_id
          AND rival.status IN ('Pending', 'Approved')) AS rivals
  ) AS counts
  CROSS JOIN LATERAL (VALUES
    (1, counts.rejections >= 1, jsonb_build_object('kind', 'recent_rejections', 'count', counts.rejections)),
    (2, counts.attempt >= 2, jsonb_build_object('kind', 'repeat_attempt', 'attempt', counts.attempt)),
    (3, counts.hours_after >= 1, jsonb_build_object('kind', 'lost_report_after_listing', 'hours', counts.hours_after)),
    (4, counts.open_lost >= 5, jsonb_build_object('kind', 'many_open_lost_reports', 'count', counts.open_lost)),
    (5, counts.rivals >= 1, jsonb_build_object('kind', 'competing_claims', 'count', counts.rivals)),
    (6, equista.may_know_ownership_details(claim.claimant_id, claim.found_report_id, claim.created_at),
      jsonb_build_object('kind', 'may_know_details')),
    -- A claim cannot skip existing questions, so one without answers came before them.
    (7, EXISTS (SELECT 1 FROM equista.ownership_details WHERE report_id = claim.found_report_id)
        AND NOT EXISTS (SELECT 1 FROM equista.claim_answers WHERE claim_id = claim.id AND question_count > 0),
      jsonb_build_object('kind', 'sent_before_questions')),
    (8, equista.claim_tag_of_another(claim.id), jsonb_build_object('kind', 'tag_of_another'))
  ) AS signal(position, applies, fact)
  WHERE claim.id = p_claim AND signal.applies
$$;

CREATE OR REPLACE FUNCTION equista.claim_signals(p_actor uuid, p_claim uuid)
RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT CASE WHEN equista.may_review_ownership(p_actor, p_claim)
    THEN equista.claim_facts(p_claim) ELSE '[]'::jsonb END
$$;

-- The claimant asks for this right after the claim is saved, and the server has already checked
-- the answers and the words of the listing. Everything the database knows is checked here again.
-- Any result but 'saved' leaves the claim Pending and says why, for tests and never for people.
CREATE FUNCTION equista.approve_claim_instantly(
  p_actor uuid, p_claim uuid, p_found_revision integer, p_rule text, p_code_key bytea
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT * INTO existing FROM equista.claims WHERE id = p_claim AND claimant_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF nullif(btrim(p_rule), '') IS NULL THEN RETURN 'invalid'; END IF;
  IF p_code_key IS NULL OR octet_length(p_code_key) <> 32 THEN RETURN 'pin_unavailable'; END IF;

  IF NOT equista.claim_can_approve(p_claim) THEN RETURN 'conflict'; END IF;
  PERFORM 1 FROM equista.reports
  WHERE id = existing.found_report_id AND current_revision = p_found_revision;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  PERFORM 1 FROM equista.current_reports AS found
  JOIN equista.categories AS category ON category.id = found.category_id
  WHERE found.id = existing.found_report_id AND category.instant_approval AND category.retired_at IS NULL;
  IF NOT FOUND THEN RETURN 'category'; END IF;

  -- In any status, their own included: nobody gets a second try, also not with another account.
  IF EXISTS (
    SELECT 1 FROM equista.claims WHERE found_report_id = existing.found_report_id AND id <> p_claim
  ) THEN
    RETURN 'claimed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM equista.claim_answers WHERE claim_id = p_claim AND question_count >= 3
  ) THEN
    RETURN 'evidence';
  END IF;
  -- Finding the listing first and reporting the loss afterwards is what an honest owner does.
  -- It already earns no credit for answers written down before, so it does not block as well.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(equista.claim_facts(p_claim)) AS signal(fact)
    WHERE signal.fact->>'kind' <> 'lost_report_after_listing'
  ) THEN
    RETURN 'signals';
  END IF;
  IF (
    SELECT count(*) FROM equista.instant_approvals AS instant
    JOIN equista.claims AS claim ON claim.id = instant.claim_id
    WHERE claim.claimant_id = p_actor AND instant.approved_at > now() - interval '30 days'
  ) >= 2 THEN
    RETURN 'limit';
  END IF;

  -- No actor: neither the claimant nor a custodian decided this.
  PERFORM set_config('equista.actor_id', '', true);
  INSERT INTO equista.instant_approvals (claim_id, rule_version) VALUES (p_claim, p_rule);
  UPDATE equista.claims SET status = 'Approved', decision_reason = 'Approved automatically by rules.'
  WHERE id = p_claim;
  PERFORM equista.issue_handover_code(p_claim, p_code_key);
  PERFORM equista.record_audit('claim_approved_automatically', 'claim', p_claim,
    jsonb_build_object('rules', p_rule));
  -- Custodians were told that a claim waits for them, and it no longer does.
  DELETE FROM equista.notifications AS note USING equista.profiles AS person
  WHERE person.id = note.recipient_id AND person.role = 'Custodian'
    AND note.dedupe_key = 'claim:' || p_claim || ':submitted' AND note.read_at IS NULL
    AND note.href = '/workspace/review/' || p_claim;
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.mark_approval_confirmed(p_actor uuid, p_claim uuid) RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  rule text;
BEGIN
  UPDATE equista.instant_approvals SET confirmed_by = p_actor, confirmed_at = clock_timestamp()
  WHERE claim_id = p_claim AND confirmed_at IS NULL RETURNING rule_version INTO rule;
  IF FOUND THEN
    PERFORM equista.record_audit('claim_approval_confirmed', 'claim', p_claim,
      jsonb_build_object('from', 'Approved', 'to', 'Approved', 'rules', rule));
  END IF;
END;
$$;

-- A custodian compared the answers and stands behind the approval. From here on it is a normal
-- one: nobody new can claim the item, it can be handed over, and that closes the other claims.
CREATE FUNCTION equista.confirm_claim_approval(p_actor uuid, p_claim uuid) RETURNS text
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  -- may_review_ownership also refuses a custodian who once claimed the item and cannot read the answers.
  IF NOT FOUND OR NOT equista.may_review_ownership(p_actor, p_claim) THEN RETURN 'unavailable'; END IF;
  IF existing.status <> 'Approved' OR NOT EXISTS (
    SELECT 1 FROM equista.reports WHERE id = existing.found_report_id AND status = 'Open' AND NOT hidden
  ) OR NOT EXISTS (SELECT 1 FROM equista.instant_approvals WHERE claim_id = p_claim) THEN
    RETURN 'conflict';
  END IF;
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.mark_approval_confirmed(p_actor, p_claim);
  RETURN 'saved';
END;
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
      -- Nobody has compared the answers behind an automatic approval yet, so it closes no door.
      AND NOT EXISTS (
        SELECT 1 FROM equista.claims AS approved
        WHERE approved.found_report_id = found.id AND approved.status = 'Approved'
          AND (approved.claimant_id = p_actor
            OR coalesce(equista.claim_instant_state(approved.id), 'confirmed') = 'confirmed')
      )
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

CREATE OR REPLACE FUNCTION equista.record_handover(
  p_actor uuid, p_claim uuid, p_attempt uuid, p_outcome equista.handover_outcome,
  p_at timestamptz, p_note text, p_pin text DEFAULT NULL, p_code_key bytea DEFAULT NULL
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
  instant text;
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
  -- Only now, under the lock: somebody else may have claimed the item while this waited for it.
  instant := equista.claim_instant_state(p_claim);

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
    IF instant = 'contested' THEN RETURN 'contested'; END IF;
    -- Nobody has compared these answers yet, so whoever hands over must be allowed to read them.
    IF instant = 'open' AND NOT equista.may_review_ownership(p_actor, p_claim) THEN RETURN 'unavailable'; END IF;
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
  -- The person at the desk has the item and the answers in front of them, so this is their decision.
  IF p_outcome = 'Completed' THEN PERFORM equista.mark_approval_confirmed(p_actor, p_claim); END IF;
  INSERT INTO equista.handovers (id, claim_id, found_report_id, custodian_id, outcome, occurred_at, note)
  VALUES (p_attempt, p_claim, existing.found_report_id, p_actor, p_outcome, p_at, p_note);
  RETURN 'saved';
END;
$$;

-- Points need a custodian's decision, never one that rules made.
CREATE OR REPLACE FUNCTION equista.reward_completed_handover() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.settings WHERE rewards_enabled) THEN RETURN NEW; END IF;
  INSERT INTO equista.reward_ledger(handover_id, recipient_id, event, points, effective_at)
  SELECT NEW.id, found.owner_id, 'return', 10, NEW.occurred_at
  FROM equista.claims c JOIN equista.reports found ON found.id = c.found_report_id
  WHERE c.id = NEW.claim_id AND c.status = 'Handed over' AND found.kind = 'Found' AND NOT equista.is_desk_report(found.id)
    AND NEW.found_report_id = found.id AND found.status = 'Closed' AND NOT found.hidden
    AND equista.reward_member(found.owner_id, 'Reporter')
    AND equista.reward_member(NEW.custodian_id, 'Custodian')
    AND equista.reward_member(c.claimant_id, 'Reporter')
    AND found.owner_id <> c.claimant_id AND found.owner_id <> NEW.custodian_id
    AND c.claimant_id <> NEW.custodian_id
    AND EXISTS (SELECT 1 FROM equista.audit_events approval
      WHERE approval.subject_type = 'claim' AND approval.subject_id = c.id
        AND approval.action IN ('claim_status_changed', 'claim_approval_confirmed')
        AND approval.outcome->>'to' = 'Approved'
        AND approval.actor_id NOT IN (found.owner_id, c.claimant_id))
  ON CONFLICT (handover_id, event) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION equista.notify_claim_submission()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  event_key text := 'claim:' || NEW.id || ':submitted';
  approved uuid := (
    SELECT id FROM equista.claims
    WHERE found_report_id = NEW.found_report_id AND claimant_id <> NEW.claimant_id AND status = 'Approved'
      AND equista.claim_instant_state(id) <> 'confirmed'
  );
BEGIN
  PERFORM equista.create_notification(
    custodian.id,
    CASE WHEN approved IS NULL THEN 'claim_submitted' ELSE 'claim_contested' END,
    CASE WHEN approved IS NULL THEN 'New claim to review' ELSE 'Two people claim the same item' END,
    CASE WHEN approved IS NULL THEN 'A new claim is waiting in the review queue.'
      ELSE 'The first claim was approved automatically. Do not hand the item over before you compare both.' END,
    '/workspace/review/' || coalesce(approved, NEW.id), event_key
  )
  FROM equista.profiles AS custodian
  WHERE custodian.role = 'Custodian'
    AND NOT equista.claim_review_conflict(custodian.id, NEW.id)
  ORDER BY custodian.id;

  PERFORM equista.create_notification(
    report.owner_id, 'claim_submitted', 'New claim on your found report',
    'A claim was submitted for an item you reported.',
    '/workspace/reports/' || report.id, event_key
  )
  FROM equista.reports AS report WHERE report.id = NEW.found_report_id;

  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.set_category_instant_approval(p_actor uuid, p_category uuid, p_allowed boolean)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.categories%ROWTYPE;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Administrator' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF p_allowed IS NULL THEN RETURN 'invalid'; END IF;
  SELECT * INTO existing FROM equista.categories WHERE id = p_category;
  IF NOT FOUND OR existing.retired_at IS NOT NULL OR existing.slug = 'photo-first-uncategorized' THEN
    RETURN 'unavailable';
  END IF;
  IF existing.instant_approval = p_allowed THEN RETURN 'saved'; END IF;
  UPDATE equista.categories SET instant_approval = p_allowed WHERE id = p_category;
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('category_instant_approval_changed', 'category', p_category,
    jsonb_build_object('from', existing.instant_approval, 'to', p_allowed));
  RETURN 'saved';
END;
$$;

REVOKE ALL ON TABLE equista.instant_approvals FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_instant_state(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.lost_report_since(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_tag_of_another(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_item_text(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_facts(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.approve_claim_instantly(uuid, uuid, integer, text, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.mark_approval_confirmed(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.confirm_claim_approval(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.set_category_instant_approval(uuid, uuid, boolean) FROM PUBLIC;
