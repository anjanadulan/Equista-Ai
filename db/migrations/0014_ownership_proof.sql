SET check_function_bodies = off;
-- Leak-aware ownership proof: one rule for who sees a report photo and how clearly,
-- sealed hidden details on found reports, sealed answers on claims, and the neutral
-- facts a custodian sees beside them. See docs/ownership-proof.md.

-- Up to four questions about a found item, sealed together. The database never holds a
-- question or an answer in plain text, only how many there are.
CREATE TABLE equista.ownership_details (
  report_id uuid PRIMARY KEY REFERENCES equista.reports(id),
  -- Changes on every save, so a claim is always tied to the exact questions it answered.
  stamp uuid NOT NULL DEFAULT gen_random_uuid(),
  detail_count integer NOT NULL CHECK (detail_count BETWEEN 1 AND 4),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 17 AND 65536),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  key_version integer NOT NULL CHECK (key_version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (key_version, nonce)
);

-- The claimant's answers, the expected answers at that moment and the assessment, sealed
-- together and never changed afterwards.
CREATE TABLE equista.claim_answers (
  claim_id uuid PRIMARY KEY REFERENCES equista.claims(id),
  -- 0 when the item had no hidden details and only the free text was assessed.
  question_count integer NOT NULL CHECK (question_count BETWEEN 0 AND 4),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 17 AND 65536),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  key_version integer NOT NULL CHECK (key_version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (key_version, nonce)
);
CREATE TRIGGER claim_answers_append_only BEFORE UPDATE OR DELETE ON equista.claim_answers
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();

-- Nobody decides claims on an item they are claiming themselves. Without the last part a
-- custodian could reject everyone else and be the only claimant left. Every path that decides
-- a claim, hands an item over or tells staff about a new claim already asks this function.
CREATE OR REPLACE FUNCTION equista.claim_review_conflict(p_actor uuid, p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.reports AS found ON found.id = claim.found_report_id
    LEFT JOIN equista.reports AS lost ON lost.id = claim.lost_report_id
    WHERE claim.id = p_claim
      AND (p_actor = claim.claimant_id
        OR (p_actor = found.owner_id AND NOT equista.is_desk_report(found.id))
        OR p_actor = lost.owner_id
        OR EXISTS (
          SELECT 1 FROM equista.claims AS own
          WHERE own.found_report_id = claim.found_report_id AND own.claimant_id = p_actor
            AND own.status IN ('Pending', 'Approved')
        ))
  )
$$;

-- Who may open sealed answers, clear photos and signals for a claim. Stricter than
-- claim_review_conflict: a withdrawn or rejected claim counts as well, because the custodian
-- could read the answers here and claim the item again.
CREATE FUNCTION equista.may_review_ownership(p_actor uuid, p_claim uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.profiles AS actor ON actor.id = p_actor
      AND actor.role = 'Custodian' AND actor.deleted_at IS NULL
    WHERE claim.id = p_claim AND NOT equista.claim_review_conflict(p_actor, p_claim)
      AND NOT EXISTS (
        SELECT 1 FROM equista.claims AS own
        WHERE own.found_report_id = claim.found_report_id AND own.claimant_id = p_actor
      )
  )
$$;

-- A custodian who may not decide a claim no longer reads its evidence either.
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
    AND (claim.claimant_id = actor.id
      OR (actor.role = 'Custodian' AND NOT equista.claim_review_conflict(actor.id, claim.id)))
$$;

-- A custodian who once claimed the item may decide other claims on it but not read the answers.
-- They still learn that there are some, with no ciphertext, so the server can refuse an approval
-- made without them.
CREATE FUNCTION equista.read_claim_answers(p_actor uuid, p_claim uuid)
RETURNS TABLE (question_count integer, ciphertext bytea, nonce bytea, key_version integer)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT answers.question_count, CASE WHEN access.allowed THEN answers.ciphertext END,
    CASE WHEN access.allowed THEN answers.nonce END,
    CASE WHEN access.allowed THEN answers.key_version END
  FROM equista.claim_answers AS answers
  JOIN equista.claims AS claim ON claim.id = answers.claim_id
  JOIN equista.profiles AS actor ON actor.id = p_actor AND actor.deleted_at IS NULL
  CROSS JOIN LATERAL (
    SELECT claim.claimant_id = actor.id OR equista.may_review_ownership(actor.id, claim.id) AS allowed
  ) AS access
  WHERE answers.claim_id = p_claim
    AND (access.allowed
      OR (actor.role = 'Custodian' AND NOT equista.claim_review_conflict(actor.id, claim.id)))
$$;

-- Records that somebody opened protected evidence, at most once an hour per person and
-- subject so that reloading a page does not flood the audit trail.
CREATE FUNCTION equista.record_evidence_view(p_actor uuid, p_action text, p_subject_type text, p_subject uuid)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  previous_actor text := current_setting('equista.actor_id', true);
BEGIN
  IF EXISTS (
    SELECT 1 FROM equista.audit_events
    WHERE subject_type = p_subject_type AND subject_id = p_subject AND actor_id = p_actor
      AND action = p_action AND occurred_at > now() - interval '1 hour'
  ) THEN
    RETURN;
  END IF;
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit(p_action, p_subject_type, p_subject, '{}'::jsonb);
  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
END;
$$;

-- The only rule for report photos. 'clear' goes to the report's owner, to a custodian who may
-- review a claim on the item, and to the claimant once the claim is approved. The other person
-- in an active match gets 'preview', which the server blurs beyond recovery. No row: no photo.
CREATE FUNCTION equista.report_photo_access(p_viewer uuid, p_report uuid, p_revision integer)
RETURNS TABLE (object_key text, content_type text, variant text, reviewing boolean)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT photo.object_key, photo.content_type,
    CASE WHEN access.owns OR access.returned OR access.reviews THEN 'clear' ELSE 'preview' END,
    access.reviews AND NOT access.owns AND NOT access.returned
  FROM equista.reports AS report
  JOIN equista.profiles AS viewer ON viewer.id = p_viewer AND viewer.deleted_at IS NULL
  JOIN equista.profiles AS owner ON owner.id = report.owner_id
  JOIN equista.report_photos AS photo
    ON (photo.report_id, photo.revision) = (report.id, report.current_revision)
  CROSS JOIN LATERAL (
    SELECT
      report.owner_id = p_viewer AS owns,
      EXISTS (
        SELECT 1 FROM equista.claims AS claim
        WHERE report.id IN (claim.found_report_id, claim.lost_report_id)
          AND equista.may_review_ownership(p_viewer, claim.id)
      ) AS reviews,
      NOT report.hidden AND owner.deleted_at IS NULL AND EXISTS (
        SELECT 1 FROM equista.claims AS claim
        WHERE claim.found_report_id = report.id AND claim.claimant_id = p_viewer
          AND claim.status IN ('Approved', 'Handed over')
      ) AS returned,
      owner.deleted_at IS NULL
        AND photo.matching_approval_model = equista.matching_model_version()
        AND EXISTS (
          SELECT 1 FROM equista.active_match_candidates AS pair
          WHERE ((pair.found_id = report.id AND pair.lost_owner = p_viewer)
              OR (pair.lost_id = report.id AND pair.found_owner = p_viewer))
            AND NOT EXISTS (
              SELECT 1 FROM equista.match_feedback AS feedback
              WHERE feedback.candidate_id = pair.id AND feedback.actor_id = p_viewer
                AND feedback.verdict = 'rejected'
            )
        ) AS matched
  ) AS access
  WHERE report.id = p_report AND report.current_revision = p_revision
    AND (access.owns OR access.returned OR access.reviews OR access.matched)
    AND NOT EXISTS (
      SELECT 1 FROM equista.purged_photos AS purged WHERE purged.object_key = photo.object_key
    )
$$;

CREATE FUNCTION equista.open_report_photo(p_viewer uuid, p_report uuid, p_revision integer)
RETURNS TABLE (object_key text, content_type text, variant text)
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  access record;
BEGIN
  SELECT * INTO access FROM equista.report_photo_access(p_viewer, p_report, p_revision);
  IF NOT FOUND THEN RETURN; END IF;
  IF access.reviewing THEN
    PERFORM equista.record_evidence_view(p_viewer, 'report_photo_opened', 'report', p_report);
  END IF;
  RETURN QUERY SELECT access.object_key, access.content_type, access.variant;
END;
$$;

-- Everything the app has ever shown about a listing, in every revision.
CREATE FUNCTION equista.report_public_texts(p_report uuid)
RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(concat_ws(E'\n', rev.title, rev.safe_summary, category.name, zone.name)
    ORDER BY rev.revision), '[]'::jsonb)
  FROM equista.report_revisions AS rev
  JOIN equista.categories AS category ON category.id = rev.category_id
  JOIN equista.zones AS zone ON zone.id = rev.zone_id
  WHERE rev.report_id = p_report
$$;

-- Hidden details belong to the finder and to custodians without a claim of their own.
CREATE FUNCTION equista.may_edit_ownership_details(p_actor uuid, p_report uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS report
    JOIN equista.profiles AS actor ON actor.id = p_actor AND actor.deleted_at IS NULL
    WHERE report.id = p_report AND report.kind = 'Found'
      AND (report.owner_id = p_actor OR actor.role = 'Custodian')
      AND NOT EXISTS (
        SELECT 1 FROM equista.claims WHERE found_report_id = p_report AND claimant_id = p_actor
      )
  )
$$;

-- A first set may still be added while claims are only Pending. Otherwise the first person to
-- claim a new listing would stop the finder from ever asking anything.
CREATE FUNCTION equista.ownership_details_locked(p_report uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM equista.reports WHERE id = p_report AND status = 'Open')
    OR EXISTS (
      SELECT 1 FROM equista.claims
      WHERE found_report_id = p_report AND (status = 'Approved' OR (status = 'Pending'
        AND EXISTS (SELECT 1 FROM equista.ownership_details WHERE report_id = p_report)))
    )
$$;

-- One row for anyone who may work on the details, with a null stamp when there are none yet.
CREATE FUNCTION equista.read_ownership_details(p_actor uuid, p_report uuid)
RETURNS TABLE (stamp uuid, ciphertext bytea, nonce bytea, key_version integer,
  locked boolean, owns_report boolean, public_texts jsonb)
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  is_owner boolean;
BEGIN
  IF NOT equista.may_edit_ownership_details(p_actor, p_report) THEN RETURN; END IF;
  SELECT owner_id = p_actor INTO is_owner FROM equista.reports WHERE id = p_report;
  IF NOT is_owner AND EXISTS (SELECT 1 FROM equista.ownership_details WHERE report_id = p_report) THEN
    PERFORM equista.record_evidence_view(p_actor, 'ownership_details_opened', 'report', p_report);
  END IF;
  RETURN QUERY
  SELECT details.stamp, details.ciphertext, details.nonce, details.key_version,
    equista.ownership_details_locked(p_report), is_owner AND NOT equista.is_desk_report(p_report),
    equista.report_public_texts(p_report)
  FROM (SELECT 1) AS one
  LEFT JOIN equista.ownership_details AS details ON details.report_id = p_report;
END;
$$;

CREATE FUNCTION equista.save_ownership_details(
  p_actor uuid, p_report uuid, p_expected_stamp uuid, p_count integer,
  p_ciphertext bytea, p_nonce bytea, p_key_version integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  current_stamp uuid;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT equista.may_edit_ownership_details(p_actor, p_report) THEN RETURN 'unavailable'; END IF;
  IF equista.ownership_details_locked(p_report) THEN RETURN 'locked'; END IF;
  SELECT stamp INTO current_stamp FROM equista.ownership_details WHERE report_id = p_report;
  IF current_stamp IS DISTINCT FROM p_expected_stamp THEN RETURN 'stale'; END IF;

  IF p_count = 0 THEN
    IF current_stamp IS NULL THEN RETURN 'saved'; END IF;
    DELETE FROM equista.ownership_details WHERE report_id = p_report;
  ELSIF p_count BETWEEN 1 AND 4 AND octet_length(p_ciphertext) BETWEEN 17 AND 65536
    AND octet_length(p_nonce) = 12 AND p_key_version > 0 THEN
    INSERT INTO equista.ownership_details (report_id, detail_count, ciphertext, nonce, key_version)
    VALUES (p_report, p_count, p_ciphertext, p_nonce, p_key_version)
    ON CONFLICT (report_id) DO UPDATE SET stamp = gen_random_uuid(), detail_count = excluded.detail_count,
      ciphertext = excluded.ciphertext, nonce = excluded.nonce, key_version = excluded.key_version,
      updated_at = clock_timestamp();
  ELSE
    RETURN 'invalid';
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('ownership_details_saved', 'report', p_report,
    jsonb_build_object('count', p_count));
  RETURN 'saved';
END;
$$;

-- Claims keep their own copy, so the questions have no purpose once the listing ends.
CREATE FUNCTION equista.drop_ownership_details() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  DELETE FROM equista.ownership_details WHERE report_id = NEW.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reports_drop_ownership_details AFTER UPDATE OF status ON equista.reports
  FOR EACH ROW WHEN (OLD.status = 'Open' AND NEW.status <> 'Open')
  EXECUTE FUNCTION equista.drop_ownership_details();

CREATE FUNCTION equista.next_claim_attempt(p_actor uuid, p_found uuid)
RETURNS integer LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT count(*)::integer + 1
  FROM equista.claims AS claim
  JOIN equista.claim_answers AS answers ON answers.claim_id = claim.id AND answers.question_count > 0
  WHERE claim.claimant_id = p_actor AND claim.found_report_id = p_found
$$;

-- Whether the app may have shown this person the answers before p_before. Opening any claim on
-- the item counts, because the review page shows what every answer should be.
CREATE FUNCTION equista.may_know_ownership_details(p_actor uuid, p_found uuid, p_before timestamptz)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.profiles AS actor JOIN equista.reports AS found ON found.id = p_found
    WHERE actor.id = p_actor AND (actor.role = 'Custodian' OR found.owner_id = actor.id)
  ) OR EXISTS (
    SELECT 1 FROM equista.audit_events AS event
    WHERE event.actor_id = p_actor AND event.occurred_at < p_before
      AND ((event.subject_type = 'report' AND event.subject_id = p_found AND event.action IN
          ('ownership_details_saved', 'ownership_details_opened', 'report_photo_opened', 'desk_note_opened',
            'desk_item_received', 'desk_item_moved'))
        OR (event.subject_type = 'claim' AND event.action = 'claim_evidence_opened' AND EXISTS (
          SELECT 1 FROM equista.claims AS seen
          WHERE seen.id = event.subject_id AND seen.found_report_id = p_found)))
  ) OR EXISTS (
    -- An approval that was later revoked already opened the clear photo.
    SELECT 1 FROM equista.claims AS earlier
    JOIN equista.audit_events AS event ON event.subject_type = 'claim' AND event.subject_id = earlier.id
      AND event.action = 'claim_status_changed' AND event.outcome->>'to' = 'Approved'
      AND event.occurred_at < p_before
    WHERE earlier.claimant_id = p_actor AND earlier.found_report_id = p_found
  )
$$;

-- Server-side context for showing and scoring a challenge. No row when the claim cannot be
-- started or was already saved.
CREATE FUNCTION equista.ownership_challenge(
  p_actor uuid, p_claim uuid, p_found uuid, p_lost uuid, p_source uuid, p_candidate uuid
) RETURNS TABLE (stamp uuid, ciphertext bytea, nonce bytea, key_version integer,
  attempt integer, insider boolean, public_texts jsonb, prior_texts jsonb, other_texts jsonb)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT details.stamp, details.ciphertext, details.nonce, details.key_version,
    equista.next_claim_attempt(p_actor, p_found),
    equista.may_know_ownership_details(p_actor, p_found, 'infinity'),
    equista.report_public_texts(p_found),
    (
      SELECT coalesce(jsonb_agg(concat_ws(E'\n', rev.title, rev.safe_summary, rev.private_details)
        ORDER BY rev.revision), '[]'::jsonb)
      FROM equista.reports AS lost
      JOIN equista.report_revisions AS rev ON rev.report_id = lost.id
      WHERE lost.id = p_lost AND lost.owner_id = p_actor AND lost.kind = 'Lost'
        AND rev.created_at < found.created_at
    ),
    -- Their other lost reports, so that one report per colour is noticed.
    (
      SELECT coalesce(jsonb_agg(concat_ws(E'\n', rev.title, rev.safe_summary, rev.private_details)
        ORDER BY rev.created_at, rev.report_id, rev.revision), '[]'::jsonb)
      FROM equista.reports AS other
      JOIN equista.report_revisions AS rev ON rev.report_id = other.id
      WHERE other.owner_id = p_actor AND other.kind = 'Lost' AND other.id IS DISTINCT FROM p_lost
        AND rev.created_at < found.created_at
    )
  FROM equista.reports AS found
  LEFT JOIN equista.ownership_details AS details ON details.report_id = found.id
  WHERE found.id = p_found
    AND equista.claim_entry_eligible(p_actor, p_found, p_source, p_candidate)
    AND NOT EXISTS (SELECT 1 FROM equista.claims WHERE id = p_claim)
$$;

-- Same function with the answers added. The new arguments have defaults, so callers without
-- answers keep working, but an item with hidden details can no longer be claimed that way.
DROP FUNCTION equista.submit_claim(uuid, uuid, uuid, uuid, uuid, uuid, bytea, bytea, integer);
CREATE FUNCTION equista.submit_claim(
  p_actor uuid, p_claim uuid, p_found uuid, p_lost uuid, p_source uuid, p_candidate uuid,
  p_ciphertext bytea, p_nonce bytea, p_key_version integer,
  p_details_stamp uuid DEFAULT NULL, p_attempt integer DEFAULT NULL, p_question_count integer DEFAULT 0,
  p_answers_ciphertext bytea DEFAULT NULL, p_answers_nonce bytea DEFAULT NULL,
  p_answers_key_version integer DEFAULT NULL
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  existing equista.claims%ROWTYPE;
  details equista.ownership_details%ROWTYPE;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  SELECT * INTO existing FROM equista.claims WHERE id = p_claim;
  IF FOUND THEN
    IF existing.claimant_id = p_actor AND existing.found_report_id = p_found
      AND existing.lost_report_id IS NOT DISTINCT FROM p_lost
      AND (EXISTS (SELECT 1 FROM equista.claim_evidence WHERE claim_id = p_claim)
        OR EXISTS (SELECT 1 FROM equista.claim_answers WHERE claim_id = p_claim)) THEN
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

  SELECT * INTO details FROM equista.ownership_details WHERE report_id = p_found;
  IF details.stamp IS DISTINCT FROM p_details_stamp
    OR (details.stamp IS NOT NULL AND (p_answers_ciphertext IS NULL
      OR p_question_count IS DISTINCT FROM details.detail_count))
    OR (p_answers_ciphertext IS NOT NULL
      AND p_attempt IS DISTINCT FROM equista.next_claim_attempt(p_actor, p_found)) THEN
    RETURN 'questions';
  END IF;

  -- The free text is optional only when the claimant answered questions instead.
  IF p_claim IS NULL OR (p_ciphertext IS NULL AND details.stamp IS NULL)
    OR (p_ciphertext IS NOT NULL AND (octet_length(p_ciphertext) NOT BETWEEN 17 AND 4816
      OR p_nonce IS NULL OR octet_length(p_nonce) <> 12 OR coalesce(p_key_version, 0) < 1))
    OR (p_answers_ciphertext IS NOT NULL AND (octet_length(p_answers_ciphertext) NOT BETWEEN 17 AND 65536
      OR p_answers_nonce IS NULL OR octet_length(p_answers_nonce) <> 12
      OR coalesce(p_answers_key_version, 0) < 1
      OR (details.stamp IS NULL AND p_question_count IS DISTINCT FROM 0))) THEN
    RETURN 'invalid';
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  INSERT INTO equista.claims (id, found_report_id, lost_report_id, claimant_id)
  VALUES (p_claim, p_found, p_lost, p_actor);
  IF p_ciphertext IS NOT NULL THEN
    INSERT INTO equista.claim_evidence (claim_id, ciphertext, nonce, key_version)
    VALUES (p_claim, p_ciphertext, p_nonce, p_key_version);
  END IF;
  IF p_answers_ciphertext IS NOT NULL THEN
    INSERT INTO equista.claim_answers (claim_id, question_count, ciphertext, nonce, key_version)
    VALUES (p_claim, p_question_count, p_answers_ciphertext, p_answers_nonce, p_answers_key_version);
  END IF;
  RETURN 'saved';
END;
$$;

CREATE OR REPLACE FUNCTION equista.claim_can_approve(p_claim uuid)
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
      AND (EXISTS (SELECT 1 FROM equista.claim_evidence AS evidence WHERE evidence.claim_id = claim.id)
        OR EXISTS (SELECT 1 FROM equista.claim_answers AS answers
          WHERE answers.claim_id = claim.id AND answers.question_count > 0))
      AND (claim.lost_report_id IS NULL OR
        equista.claim_lost_eligible(claim.claimant_id, found.id, claim.lost_report_id))
  )
$$;

-- Neutral facts for the reviewing custodian, in the ClaimSignal shape of lib/ownership/model.ts.
-- They describe activity, never intent, and nothing in the workflow acts on them.
CREATE FUNCTION equista.claim_signals(p_actor uuid, p_claim uuid)
RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(signal.fact ORDER BY signal.position), '[]'::jsonb)
  FROM equista.claims AS claim
  JOIN equista.reports AS found ON found.id = claim.found_report_id
  LEFT JOIN equista.reports AS lost ON lost.id = claim.lost_report_id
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
      ceil(extract(epoch FROM lost.created_at - found.created_at) / 3600)::integer AS hours_after,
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
      jsonb_build_object('kind', 'sent_before_questions'))
  ) AS signal(position, applies, fact)
  WHERE claim.id = p_claim AND signal.applies
    AND equista.may_review_ownership(p_actor, p_claim)
$$;

-- Sealed records for the account download: details the person wrote on their own found
-- reports, and the answers they gave. The server opens them and drops the assessment.
CREATE FUNCTION equista.account_ownership_export(p_actor uuid) RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT jsonb_build_object(
    'hidden_details', coalesce((
      SELECT jsonb_agg(jsonb_build_object('report_id', details.report_id,
        'ciphertext', encode(details.ciphertext, 'hex'), 'nonce', encode(details.nonce, 'hex'),
        'key_version', details.key_version) ORDER BY details.report_id)
      FROM equista.ownership_details AS details
      JOIN equista.reports AS report ON report.id = details.report_id AND report.owner_id = p_actor
      WHERE equista.may_edit_ownership_details(p_actor, report.id)
    ), '[]'::jsonb),
    'claim_answers', coalesce((
      SELECT jsonb_agg(jsonb_build_object('claim_id', answers.claim_id,
        'ciphertext', encode(answers.ciphertext, 'hex'), 'nonce', encode(answers.nonce, 'hex'),
        'key_version', answers.key_version) ORDER BY answers.claim_id)
      FROM equista.claim_answers AS answers
      JOIN equista.claims AS claim ON claim.id = answers.claim_id AND claim.claimant_id = p_actor
      WHERE answers.question_count > 0
    ), '[]'::jsonb)
  )
  FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL
$$;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON TABLE equista.ownership_details, equista.claim_answers FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.may_review_ownership(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.read_claim_answers(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.record_evidence_view(uuid, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.report_photo_access(uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.open_report_photo(uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.report_public_texts(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.may_edit_ownership_details(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.ownership_details_locked(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.read_ownership_details(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_ownership_details(uuid, uuid, uuid, integer, bytea, bytea, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.drop_ownership_details() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.next_claim_attempt(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.may_know_ownership_details(uuid, uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.ownership_challenge(uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.submit_claim(uuid, uuid, uuid, uuid, uuid, uuid, bytea, bytea, integer, uuid, integer, integer, bytea, bytea, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.claim_signals(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.account_ownership_export(uuid) FROM PUBLIC;
