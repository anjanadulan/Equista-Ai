-- Every campus profile has personal workspace capabilities.
-- Custodian review and Administrator privileges remain separate.

CREATE FUNCTION equista.claim_review_conflict(p_actor uuid, p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.reports AS found ON found.id = claim.found_report_id
    LEFT JOIN equista.reports AS lost ON lost.id = claim.lost_report_id
    WHERE claim.id = p_claim
      AND (p_actor = claim.claimant_id OR p_actor = found.owner_id OR p_actor = lost.owner_id)
  )
$$;

REVOKE ALL ON FUNCTION equista.claim_review_conflict(uuid, uuid) FROM PUBLIC;

-- Based on 0001_foundations.sql.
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

-- Based on 0006_jina_embeddings.sql.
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
  IF p_matching_approved AND p_approval_model IS DISTINCT FROM equista.matching_clip_version() THEN
    RAISE EXCEPTION 'Matching photo consent must name the current model' USING ERRCODE = '22023';
  END IF;
  -- Acquire the existing workflow lock before any row locks, including on replay.
  PERFORM pg_advisory_xact_lock(1855627294, 2);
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

-- Based on 0014_retention.sql.
CREATE OR REPLACE FUNCTION equista.transition_report(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  PERFORM 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  RETURN equista.apply_report_transition(p_actor, p_report, p_expected_revision, p_status);
END;
$$;

-- Based on 0008_claims_and_staff.sql.
CREATE OR REPLACE FUNCTION equista.claim_entry_eligible(p_actor uuid, p_found uuid, p_source uuid, p_candidate uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS found
    JOIN equista.profiles AS actor ON actor.id = p_actor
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

-- Based on 0008_claims_and_staff.sql.
CREATE OR REPLACE FUNCTION equista.submit_claim(
  p_actor uuid, p_claim uuid, p_found uuid, p_lost uuid, p_source uuid, p_candidate uuid,
  p_ciphertext bytea, p_nonce bytea, p_key_version integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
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

-- Based on 0008_claims_and_staff.sql.
CREATE OR REPLACE FUNCTION equista.withdraw_claim(p_actor uuid, p_claim uuid)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claim_status;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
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

-- Based on 0008_claims_and_staff.sql.
CREATE OR REPLACE FUNCTION equista.decide_claim(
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

-- Based on 0008_claims_and_staff.sql.
CREATE OR REPLACE FUNCTION equista.record_handover(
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

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  INSERT INTO equista.handovers (id, claim_id, found_report_id, custodian_id, outcome, occurred_at, note)
  VALUES (p_attempt, p_claim, existing.found_report_id, p_actor, p_outcome, p_at, p_note);
  RETURN 'saved';
END;
$$;

-- Based on 0008_claims_and_staff.sql.
CREATE OR REPLACE FUNCTION equista.moderate_report(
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

-- Based on 0009_community_rewards.sql.
CREATE OR REPLACE FUNCTION equista.reward_member(p_actor uuid, p_role equista.account_role)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM equista.profiles p JOIN neon_auth."user" u ON u.id = p.id
    WHERE p.id = p_actor AND (p_role = 'Reporter' OR p.role = p_role) AND u."emailVerified"
      AND char_length(btrim(u.email)) <= 254
      AND lower(btrim(u.email)) ~ '^[^[:space:]@]+@(student[.]nibm[.]lk|nibm[.]lk)$'
  );
END;
$$;

-- Based on 0010_private_community.sql.
CREATE OR REPLACE FUNCTION equista.return_thanks_state(p_actor uuid, p_claim uuid)
RETURNS TABLE(handover_id uuid, preset text)
LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT h.id, t.preset FROM equista.handovers h
  JOIN equista.claims c ON (c.id, c.found_report_id) = (h.claim_id, h.found_report_id)
  JOIN equista.reports r ON r.id = h.found_report_id
  JOIN equista.profiles actor ON actor.id = c.claimant_id
  LEFT JOIN equista.return_thanks t ON t.handover_id = h.id
  WHERE c.id = p_claim AND actor.id = p_actor AND h.outcome = 'Completed'
    AND c.status = 'Handed over' AND r.kind = 'Found' AND NOT r.hidden
    AND r.owner_id <> c.claimant_id AND h.custodian_id NOT IN (r.owner_id, c.claimant_id)
$$;

-- Based on 0010_private_community.sql.
CREATE OR REPLACE FUNCTION equista.received_return_thanks(p_actor uuid)
RETURNS TABLE(preset text) LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT t.preset FROM equista.reports r
  JOIN equista.profiles finder ON finder.id = r.owner_id
  JOIN equista.handovers h ON h.found_report_id = r.id AND h.outcome = 'Completed'
  JOIN equista.return_thanks t ON t.handover_id = h.id
  WHERE finder.id = p_actor AND NOT r.hidden
  ORDER BY t.sent_at DESC, t.handover_id LIMIT 20
$$;

-- Based on 0010_private_community.sql.
CREATE OR REPLACE FUNCTION equista.save_campus_watch(p_actor uuid, p_category uuid, p_zone uuid, p_from integer, p_to integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_category IS NULL AND p_zone IS NULL THEN
    DELETE FROM equista.campus_watches WHERE actor_id = p_actor;
    RETURN true;
  END IF;
  IF (p_from IS NULL) <> (p_to IS NULL) OR p_from NOT BETWEEN 0 AND 23 OR p_to NOT BETWEEN 0 AND 23 OR p_from = p_to THEN RETURN false; END IF;
  IF p_category IS NOT NULL AND NOT EXISTS (SELECT 1 FROM equista.categories WHERE id = p_category AND retired_at IS NULL) THEN RETURN false; END IF;
  IF p_zone IS NOT NULL AND NOT EXISTS (SELECT 1 FROM equista.zones WHERE id = p_zone AND retired_at IS NULL) THEN RETURN false; END IF;
  INSERT INTO equista.campus_watches AS w (actor_id,category_id,zone_id,quiet_from,quiet_to)
    VALUES (p_actor,p_category,p_zone,p_from,p_to)
    ON CONFLICT (actor_id) DO UPDATE SET category_id=EXCLUDED.category_id,zone_id=EXCLUDED.zone_id,
    quiet_from=EXCLUDED.quiet_from,quiet_to=EXCLUDED.quiet_to,
    started_at=CASE WHEN (w.category_id,w.zone_id) IS DISTINCT FROM (EXCLUDED.category_id,EXCLUDED.zone_id)
      THEN EXCLUDED.started_at ELSE w.started_at END;
  RETURN true;
END; $$;

-- Based on 0010_private_community.sql.
CREATE OR REPLACE FUNCTION equista.watch_suggestions(p_actor uuid)
RETURNS TABLE(id uuid, title text) LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT r.id, listing.title FROM equista.campus_watches w
  JOIN equista.profiles viewer ON viewer.id = w.actor_id
  JOIN equista.reports r ON r.created_at > w.started_at AND r.owner_id <> w.actor_id
    AND r.status = 'Open' AND NOT r.hidden
  JOIN equista.report_revisions rev ON (rev.report_id,rev.revision)=(r.id,r.current_revision)
  LEFT JOIN equista.categories cat ON cat.id = w.category_id AND cat.retired_at IS NULL
  LEFT JOIN equista.zones zone ON zone.id = w.zone_id AND zone.retired_at IS NULL
  -- Project the title only through the same public listing gate used by /demo/search.
  CROSS JOIN LATERAL equista.search_listings('',NULL,NULL,NULL,r.id,1,0) listing
  CROSS JOIN (SELECT EXTRACT(HOUR FROM now() AT TIME ZONE 'Asia/Colombo')::int AS hour) clock
  WHERE w.actor_id = p_actor AND (rev.category_id = cat.id OR rev.zone_id = zone.id)
    AND (w.quiet_from IS NULL OR
      mod(clock.hour - w.quiet_from + 24, 24) >= mod(w.quiet_to - w.quiet_from + 24, 24))
    AND NOT EXISTS (SELECT 1 FROM equista.dismissed_watch_listings d WHERE (d.actor_id,d.report_id)=(p_actor,r.id))
  ORDER BY r.created_at DESC, r.id LIMIT 12
$$;

-- Based on 0010_private_community.sql.
CREATE OR REPLACE FUNCTION equista.dismiss_watch_suggestion(p_actor uuid, p_report uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM 1 FROM equista.campus_watches w JOIN equista.profiles p ON p.id=w.actor_id
    WHERE w.actor_id=p_actor FOR UPDATE OF w;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM equista.dismissed_watch_listings WHERE actor_id=p_actor AND report_id=p_report) THEN RETURN true; END IF;
  INSERT INTO equista.dismissed_watch_listings(actor_id,report_id)
    SELECT p_actor,s.id FROM equista.watch_suggestions(p_actor) s WHERE s.id=p_report
    ON CONFLICT DO NOTHING;
  RETURN FOUND;
END; $$;

-- Based on 0012_notifications.sql.
CREATE OR REPLACE FUNCTION equista.notify_claim_submission()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  event_key text := 'claim:' || NEW.id || ':submitted';
BEGIN
  PERFORM equista.create_notification(
    custodian.id, 'claim_submitted', 'New claim to review',
    'A new claim is waiting in the review queue.', '/workspace/review/' || NEW.id, event_key
  )
  FROM equista.profiles AS custodian
  WHERE custodian.role = 'Custodian'
    AND NOT equista.claim_review_conflict(custodian.id, NEW.id)
  ORDER BY custodian.id;

  PERFORM equista.create_notification(
    report.owner_id, 'claim_submitted', 'New claim on your found report',
    'A claim was submitted for an item you reported. A custodian will review it.',
    '/workspace/reports/' || report.id, event_key
  )
  FROM equista.reports AS report WHERE report.id = NEW.found_report_id;

  RETURN NEW;
END;
$$;

-- Based on 0012_notifications.sql.
CREATE OR REPLACE VIEW equista.inbox_entries AS
SELECT n.recipient_id, n.id, 'notification'::text AS source, n.kind, n.title, n.body,
  n.href, n.created_at, n.read_at, NULL::text AS preset
FROM equista.notifications AS n
UNION ALL
SELECT a.recipient_id, a.id, 'match', 'match', a.listing_title, 'Possible match',
  '/workspace/reports/' || a.report_id || '/matches/' || a.candidate_id,
  a.created_at, a.read_at, NULL
FROM equista.active_match_alerts AS a
JOIN equista.profiles AS reporter ON reporter.id = a.recipient_id
UNION ALL
SELECT r.owner_id, t.handover_id, 'thanks', 'return_thanks', 'Private thank-you', NULL,
  NULL, t.sent_at, t.read_at, t.preset
FROM equista.return_thanks AS t
JOIN equista.handovers AS h ON h.id = t.handover_id AND h.outcome = 'Completed'
JOIN equista.reports AS r ON r.id = h.found_report_id AND NOT r.hidden
JOIN equista.profiles AS finder ON finder.id = r.owner_id;

-- Based on 0012_notifications.sql.
CREATE OR REPLACE FUNCTION equista.mark_all_inbox_read(p_actor uuid)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);

  UPDATE equista.notifications SET read_at = now()
  WHERE recipient_id = p_actor AND read_at IS NULL;

  UPDATE equista.match_alerts AS a SET read_at = now()
  FROM equista.active_match_alerts AS active
  JOIN equista.profiles AS reporter ON reporter.id = active.recipient_id
  WHERE active.id = a.id AND a.recipient_id = p_actor AND a.read_at IS NULL;

  UPDATE equista.return_thanks AS t SET read_at = now()
  FROM equista.inbox_entries AS e
  WHERE e.recipient_id = p_actor AND e.source = 'thanks'
    AND e.id = t.handover_id AND t.read_at IS NULL;
END;
$$;
