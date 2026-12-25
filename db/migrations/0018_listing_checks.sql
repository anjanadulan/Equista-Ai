SET check_function_bodies = off;
-- What our rules thought of the public text of each listing. Staff see only listings that need
-- a person. The offending words are never copied here or into the audit trail, only the reason.
-- See docs/custodian-desk.md.

CREATE TABLE equista.listing_checks (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  -- The rules in lib/language/listing-rules.ts, or the model that gave the second opinion.
  rules_version text NOT NULL CHECK (rules_version ~ '^[a-z0-9._-]{1,60}$'),
  outcome text NOT NULL CHECK (outcome IN ('clear', 'flagged', 'hidden')),
  reasons text[] NOT NULL CHECK (reasons <@ ARRAY[
    'phone', 'nic', 'id-number', 'email', 'card', 'link', 'name', 'account',
    'insult', 'threat', 'sexual', 'selling', 'other'
  ]),
  -- What a custodian decided about this text. NULL while nobody has looked.
  decision text CHECK (decision IN ('fine', 'hide')),
  checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (report_id, revision),
  FOREIGN KEY (report_id, revision) REFERENCES equista.report_revisions (report_id, revision),
  CHECK ((outcome = 'clear') = (cardinality(reasons) = 0))
);

-- moderation_reason is 'automatic-check' exactly while the app alone hid the listing. A listing
-- that a person already hid needs no second look.
CREATE VIEW equista.listings_to_check AS
SELECT report.id, report.owner_id
FROM equista.reports AS report
JOIN equista.listing_checks AS checked
  ON (checked.report_id, checked.revision) = (report.id, report.current_revision)
WHERE report.status = 'Open' AND checked.outcome <> 'clear' AND checked.decision IS NULL
  AND (NOT report.hidden OR report.moderation_reason = 'automatic-check');

-- The last custodian who read exactly this text in this report found it fine. Without a check to
-- answer, restoring the listing says the same. The audit trail also knows that from before this
-- migration, and its ids give the order, because every change waits for the workflow lock.
CREATE FUNCTION equista.listing_text_approved(p_report uuid, p_revision integer) RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT coalesce((
    SELECT checked.decision = 'fine'
    FROM equista.report_revisions AS current
    JOIN equista.report_revisions AS earlier ON earlier.report_id = current.report_id
      AND (earlier.title, earlier.safe_summary) = (current.title, current.safe_summary)
    JOIN equista.listing_checks AS checked
      ON (checked.report_id, checked.revision) = (earlier.report_id, earlier.revision)
    WHERE (current.report_id, current.revision) = (p_report, p_revision) AND checked.decision IS NOT NULL
    ORDER BY earlier.revision DESC LIMIT 1
  ), (
    SELECT event.outcome ->> 'to_hidden' = 'false'
    FROM equista.audit_events AS event
    JOIN equista.report_revisions AS shown ON shown.report_id = p_report AND shown.revision = coalesce((
      SELECT max((edit.outcome ->> 'to')::integer) FROM equista.audit_events AS edit
      WHERE (edit.subject_type, edit.subject_id, edit.action) = ('report', p_report, 'report_revised') AND edit.id < event.id
    ), 1)
    JOIN equista.report_revisions AS current ON (current.report_id, current.revision) = (p_report, p_revision)
      AND (current.title, current.safe_summary) = (shown.title, shown.safe_summary)
    WHERE (event.subject_type, event.subject_id, event.action) = ('report', p_report, 'report_visibility_changed')
      AND event.actor_id IS NOT NULL
    ORDER BY event.id DESC LIMIT 1
  ), false)
$$;

-- Stores the result for the current revision and acts on it. Called in the same statement as the
-- save, so a hidden listing was never visible and its matching job never ran.
-- `p_check` is {"version", "outcome", "reasons": []}.
CREATE FUNCTION equista.record_listing_check(p_report uuid, p_revision integer, p_check jsonb)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  report equista.reports%ROWTYPE;
  verdict text := p_check ->> 'outcome';
  why text[] := ARRAY(SELECT jsonb_array_elements_text(p_check -> 'reasons'));
  approved boolean;
  previous_actor text := current_setting('equista.actor_id', true);
BEGIN
  PERFORM equista.lock_workflow_now();
  SELECT * INTO report FROM equista.reports WHERE id = p_report FOR NO KEY UPDATE;
  IF NOT FOUND OR report.status <> 'Open' OR report.current_revision IS DISTINCT FROM p_revision THEN
    RETURN 'unavailable';
  END IF;

  approved := verdict <> 'clear' AND equista.listing_text_approved(p_report, p_revision);
  -- Somebody already depends on these listings, so a person decides: an approved claim, an item
  -- at the desk, and a tag find, whose owner was just sent to the listing.
  IF verdict = 'hidden' AND (approved OR equista.report_has_approved_claim(p_report)
    OR EXISTS (SELECT 1 FROM equista.desk_items WHERE report_id = p_report AND ended_at IS NULL)
    OR EXISTS (SELECT 1 FROM equista.item_tag_found_reports WHERE report_id = p_report)) THEN
    verdict := 'flagged';
  END IF;

  INSERT INTO equista.listing_checks (report_id, revision, rules_version, outcome, reasons, decision)
  VALUES (p_report, p_revision, p_check ->> 'version', verdict, why, CASE WHEN approved THEN 'fine' END)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 'checked'; END IF;

  -- The audit trail shows "System" for what the app does alone.
  PERFORM set_config('equista.actor_id', '', true);
  IF verdict <> 'clear' AND NOT approved THEN
    PERFORM equista.record_audit('listing_checked', 'report', p_report, jsonb_build_object(
      'outcome', verdict, 'reasons', array_to_string(why, ' '), 'rules', p_check ->> 'version', 'revision', p_revision));
  END IF;
  IF verdict = 'hidden' AND NOT report.hidden THEN
    UPDATE equista.reports SET hidden = true, moderation_reason = 'automatic-check' WHERE id = p_report;
  ELSIF (verdict = 'clear' OR approved) AND report.hidden AND report.moderation_reason = 'automatic-check' THEN
    -- The author changed the words. Only the app had hidden it, so nobody has to wait.
    UPDATE equista.reports SET hidden = false WHERE id = p_report;
  END IF;
  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
  RETURN verdict;
END;
$$;

-- The optional second opinion can only ask staff to look at a listing the rules passed.
CREATE FUNCTION equista.flag_listing(p_report uuid, p_revision integer, p_check jsonb)
RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  why text[] := ARRAY(SELECT jsonb_array_elements_text(p_check -> 'reasons'));
  previous_actor text := current_setting('equista.actor_id', true);
BEGIN
  PERFORM equista.lock_workflow_now();
  UPDATE equista.listing_checks AS checked
  SET outcome = 'flagged', reasons = why, rules_version = p_check ->> 'version', checked_at = clock_timestamp()
  FROM equista.reports AS report
  WHERE (checked.report_id, checked.revision) = (p_report, p_revision) AND checked.outcome = 'clear'
    AND report.id = p_report AND report.current_revision = p_revision AND report.status = 'Open'
    AND NOT equista.listing_text_approved(p_report, p_revision);
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM set_config('equista.actor_id', '', true);
  PERFORM equista.record_audit('listing_checked', 'report', p_report, jsonb_build_object(
    'outcome', 'flagged', 'reasons', array_to_string(why, ' '), 'rules', p_check ->> 'version', 'revision', p_revision));
  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
  RETURN true;
END;
$$;

-- Listings from before this migration, oldest first. A checked revision never comes back.
CREATE FUNCTION equista.unchecked_listings(p_limit integer)
RETURNS TABLE (id uuid, revision integer, title text, summary text)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT report.id, report.revision, report.title, report.safe_summary
  FROM equista.current_reports AS report
  WHERE report.status = 'Open' AND NOT EXISTS (
    SELECT 1 FROM equista.listing_checks AS checked
    WHERE (checked.report_id, checked.revision) = (report.id, report.revision)
  )
  ORDER BY report.created_at, report.id
  LIMIT greatest(0, least(200, coalesce(p_limit, 0)))
$$;

-- As before, and the decision also answers an open check. Agreeing with an automatic hide turns
-- it into a person's decision, and the author hears about that. Every decision raises the version,
-- so a colleague with an older page cannot reverse it without seeing it.
CREATE OR REPLACE FUNCTION equista.moderate_report(
  p_actor uuid, p_report uuid, p_hidden boolean, p_reason text, p_expected_revision integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  report equista.reports%ROWTYPE;
  verdict text := CASE WHEN p_hidden THEN 'hide' ELSE 'fine' END;
  decided boolean;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  p_reason := btrim(p_reason);
  IF p_hidden IS NULL OR p_reason IS NULL OR char_length(p_reason) NOT BETWEEN 1 AND 320 THEN
    RETURN 'invalid';
  END IF;
  SELECT * INTO report FROM equista.reports
  WHERE id = p_report AND owner_id <> p_actor FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF report.visibility_revision IS DISTINCT FROM p_expected_revision THEN RETURN 'conflict'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.listing_checks SET decision = verdict
  WHERE (report_id, revision) = (p_report, report.current_revision)
    AND outcome <> 'clear' AND decision IS DISTINCT FROM verdict;
  decided := FOUND;
  IF decided THEN
    PERFORM equista.record_audit('listing_check_decided', 'report', p_report,
      jsonb_build_object('outcome', verdict, 'revision', report.current_revision));
  END IF;
  UPDATE equista.reports
  SET hidden = p_hidden, moderation_reason = p_reason, visibility_revision = visibility_revision + 1
  WHERE id = p_report AND (decided OR hidden <> p_hidden);
  IF p_hidden AND report.hidden AND report.moderation_reason = 'automatic-check' THEN
    PERFORM equista.create_notification(report.owner_id, 'report_hidden', 'Report hidden',
      'A custodian hid your report from campus listings.', '/workspace/reports/' || p_report,
      'report:' || p_report || ':visibility:' || report.visibility_revision || ':confirmed');
  END IF;
  RETURN 'saved';
END;
$$;

-- A decision about the exact text that the custodian read. moderate_report only notices that
-- somebody else hid or restored the listing, not that its author changed it.
CREATE FUNCTION equista.review_listing(
  p_actor uuid, p_report uuid, p_hidden boolean, p_reason text, p_expected_visibility integer, p_expected_revision integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  IF EXISTS (
    SELECT 1 FROM equista.reports AS report
    JOIN equista.profiles AS actor ON actor.id = p_actor AND actor.role = 'Custodian'
    WHERE report.id = p_report AND report.owner_id <> p_actor
      AND report.current_revision IS DISTINCT FROM p_expected_revision
  ) THEN
    RETURN 'conflict';
  END IF;
  RETURN equista.moderate_report(p_actor, p_report, p_hidden, p_reason, p_expected_visibility);
END;
$$;

-- As before, except for what the app did alone: the author is told that staff will look, and
-- hears nothing when their own edit brought the listing back.
CREATE OR REPLACE FUNCTION equista.notify_report_visibility()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  automatic boolean := NEW.moderation_reason = 'automatic-check';
BEGIN
  IF automatic AND NOT NEW.hidden THEN RETURN NEW; END IF;
  PERFORM equista.create_notification(
    NEW.owner_id,
    CASE WHEN automatic THEN 'report_held' WHEN NEW.hidden THEN 'report_hidden' ELSE 'report_restored' END,
    CASE WHEN automatic THEN 'Staff will check your report' WHEN NEW.hidden THEN 'Report hidden' ELSE 'Report restored' END,
    CASE WHEN automatic THEN 'Only you can see it until then. You can also change its words.'
      WHEN NEW.hidden THEN 'A custodian hid your report from campus listings.'
      ELSE 'A custodian restored the visibility of your report.' END,
    '/workspace/reports/' || NEW.id,
    'report:' || NEW.id || ':visibility:' || NEW.visibility_revision || ':' || NEW.hidden
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON TABLE equista.listing_checks, equista.listings_to_check FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.listing_text_approved(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.record_listing_check(uuid, integer, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.flag_listing(uuid, integer, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.unchecked_listings(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.review_listing(uuid, uuid, boolean, text, integer, integer) FROM PUBLIC;
