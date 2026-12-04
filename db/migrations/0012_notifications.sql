-- Stable API for workflow triggers and retention migration 0014:
-- equista.create_notification(uuid, text, text, text, text, text) RETURNS uuid.
-- Callers supply generic copy, an internal workspace path, and a stable event key.
CREATE TABLE equista.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES equista.profiles(id),
  kind text NOT NULL CHECK (btrim(kind) <> ''),
  title text NOT NULL CHECK (btrim(title) <> ''),
  body text NOT NULL CHECK (btrim(body) <> ''),
  href text NOT NULL CHECK (href ~ '^/workspace/' AND href !~ '[[:space:][:cntrl:]]' AND strpos(href, chr(92)) = 0),
  dedupe_key text NOT NULL CHECK (btrim(dedupe_key) <> ''),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz,
  UNIQUE (recipient_id, dedupe_key)
);

CREATE INDEX notifications_recipient_recent_idx
  ON equista.notifications (recipient_id, created_at DESC, id DESC);
CREATE INDEX notifications_recipient_unread_idx
  ON equista.notifications (recipient_id) WHERE read_at IS NULL;

CREATE TABLE equista.notification_outbox (
  notification_id uuid PRIMARY KEY REFERENCES equista.notifications(id) ON DELETE CASCADE,
  attempt_count integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  sent_at timestamptz,
  failed_at timestamptz
);

CREATE INDEX notification_outbox_pending_idx
  ON equista.notification_outbox (next_attempt_at, notification_id)
  WHERE sent_at IS NULL AND failed_at IS NULL;

CREATE FUNCTION equista.create_notification(
  p_recipient uuid, p_kind text, p_title text, p_body text, p_href text, p_dedupe_key text
) RETURNS uuid LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  notification uuid;
BEGIN
  INSERT INTO equista.notifications (recipient_id, kind, title, body, href, dedupe_key)
  VALUES (p_recipient, p_kind, p_title, p_body, p_href, p_dedupe_key)
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING
  RETURNING id INTO notification;

  IF FOUND THEN
    INSERT INTO equista.notification_outbox (notification_id) VALUES (notification);
  ELSE
    SELECT id INTO STRICT notification FROM equista.notifications
    WHERE recipient_id = p_recipient AND dedupe_key = p_dedupe_key;
  END IF;

  RETURN notification;
END;
$$;

CREATE FUNCTION equista.notify_claim_submission()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  event_key text := 'claim:' || NEW.id || ':submitted';
BEGIN
  -- A finder who has since become a Custodian gets the review link once.
  PERFORM equista.create_notification(
    custodian.id, 'claim_submitted', 'New claim to review',
    'A new claim is waiting in the review queue.', '/workspace/review/' || NEW.id, event_key
  )
  FROM equista.profiles AS custodian WHERE custodian.role = 'Custodian'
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

CREATE TRIGGER claims_notify_submission AFTER INSERT ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.notify_claim_submission();

CREATE FUNCTION equista.notify_claim_status()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  notification_kind text;
  notification_title text;
BEGIN
  CASE NEW.status
    WHEN 'Approved' THEN
      notification_kind := 'claim_approved';
      notification_title := 'Claim approved';
    WHEN 'Rejected' THEN
      IF OLD.status = 'Approved' THEN
        notification_kind := 'claim_revoked';
        notification_title := 'Claim approval revoked';
      ELSE
        notification_kind := 'claim_rejected';
        notification_title := 'Claim rejected';
      END IF;
    WHEN 'Withdrawn' THEN
      notification_kind := 'claim_withdrawn';
      notification_title := 'Claim withdrawn';
    ELSE
      RETURN NEW; -- The handover trigger covers completion for both participants.
  END CASE;

  PERFORM equista.create_notification(
    NEW.claimant_id, notification_kind, notification_title, 'Open your claim for details.',
    '/workspace/claims/' || NEW.id, 'claim:' || NEW.id || ':' || OLD.status || ':' || NEW.status
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER claims_notify_status AFTER UPDATE OF status ON equista.claims
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION equista.notify_claim_status();

CREATE FUNCTION equista.notify_handover()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  event_key text := 'claim:' || NEW.claim_id || ':handover:' || NEW.outcome;
BEGIN
  IF NEW.outcome = 'Completed' THEN
    PERFORM equista.create_notification(
      claim.claimant_id, 'handover_completed', 'Handover completed',
      'A custodian confirmed the item was returned.',
      '/workspace/claims/' || claim.id, event_key
    )
    FROM equista.claims AS claim WHERE claim.id = NEW.claim_id;

    PERFORM equista.create_notification(
      report.owner_id, 'handover_completed', 'Handover completed',
      'A custodian confirmed the return of an item you reported.',
      '/workspace/reports/' || report.id, event_key
    )
    FROM equista.reports AS report WHERE report.id = NEW.found_report_id;
  ELSE
    PERFORM equista.create_notification(
      claim.claimant_id, 'handover_incomplete', 'Handover incomplete',
      'A custodian recorded an incomplete handover attempt.',
      '/workspace/claims/' || claim.id, event_key || ':' || NEW.id
    )
    FROM equista.claims AS claim WHERE claim.id = NEW.claim_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER handovers_notify AFTER INSERT ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.notify_handover();

CREATE FUNCTION equista.notify_report_visibility()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM equista.create_notification(
    NEW.owner_id,
    CASE WHEN NEW.hidden THEN 'report_hidden' ELSE 'report_restored' END,
    CASE WHEN NEW.hidden THEN 'Report hidden' ELSE 'Report restored' END,
    CASE WHEN NEW.hidden THEN 'A custodian hid your report from campus listings.'
      ELSE 'A custodian restored the visibility of your report.' END,
    '/workspace/reports/' || NEW.id,
    'report:' || NEW.id || ':visibility:' || NEW.visibility_revision || ':' || NEW.hidden
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER reports_notify_visibility AFTER UPDATE OF hidden ON equista.reports
  FOR EACH ROW WHEN (OLD.hidden IS DISTINCT FROM NEW.hidden)
  EXECUTE FUNCTION equista.notify_report_visibility();

ALTER TABLE equista.return_thanks ADD COLUMN read_at timestamptz;

-- Preserve the existing private thank-you visibility and active-match filtering.
CREATE VIEW equista.inbox_entries AS
SELECT n.recipient_id, n.id, 'notification'::text AS source, n.kind, n.title, n.body,
  n.href, n.created_at, n.read_at, NULL::text AS preset
FROM equista.notifications AS n
UNION ALL
SELECT a.recipient_id, a.id, 'match', 'match', a.listing_title, 'Possible match',
  '/workspace/reports/' || a.report_id || '/matches/' || a.candidate_id,
  a.created_at, a.read_at, NULL
FROM equista.active_match_alerts AS a
JOIN equista.profiles AS reporter ON reporter.id = a.recipient_id AND reporter.role = 'Reporter'
UNION ALL
SELECT r.owner_id, t.handover_id, 'thanks', 'return_thanks', 'Private thank-you', NULL,
  NULL, t.sent_at, t.read_at, t.preset
FROM equista.return_thanks AS t
JOIN equista.handovers AS h ON h.id = t.handover_id AND h.outcome = 'Completed'
JOIN equista.reports AS r ON r.id = h.found_report_id AND NOT r.hidden
JOIN equista.profiles AS finder ON finder.id = r.owner_id AND finder.role = 'Reporter';

CREATE FUNCTION equista.mark_inbox_read(p_actor uuid, p_source text, p_id uuid)
RETURNS TABLE(href text) LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF p_source = 'notification' THEN
    RETURN QUERY UPDATE equista.notifications AS n
      SET read_at = coalesce(n.read_at, now())
      WHERE n.recipient_id = p_actor AND n.id = p_id RETURNING n.href;
  ELSIF p_source = 'thanks' THEN
    PERFORM pg_advisory_xact_lock(1855627294, 2);
    RETURN QUERY UPDATE equista.return_thanks AS t
      SET read_at = coalesce(t.read_at, now())
      FROM equista.inbox_entries AS e
      WHERE e.recipient_id = p_actor AND e.source = 'thanks'
        AND e.id = p_id AND t.handover_id = e.id RETURNING NULL::text;
  END IF;
END;
$$;

CREATE FUNCTION equista.mark_all_inbox_read(p_actor uuid)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);

  UPDATE equista.notifications SET read_at = now()
  WHERE recipient_id = p_actor AND read_at IS NULL;

  UPDATE equista.match_alerts AS a SET read_at = now()
  FROM equista.active_match_alerts AS active
  JOIN equista.profiles AS reporter ON reporter.id = active.recipient_id AND reporter.role = 'Reporter'
  WHERE active.id = a.id AND a.recipient_id = p_actor AND a.read_at IS NULL;

  UPDATE equista.return_thanks AS t SET read_at = now()
  FROM equista.inbox_entries AS e
  WHERE e.recipient_id = p_actor AND e.source = 'thanks'
    AND e.id = t.handover_id AND t.read_at IS NULL;
END;
$$;

-- Each lease is short-lived. Stop ambiguous retries before Resend's 24-hour
-- dedupe window expires, even if the provider succeeded and the worker crashed.
CREATE FUNCTION equista.lease_notification_emails()
RETURNS TABLE(notification_id uuid, lease_token uuid, recipient_id uuid, title text)
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  UPDATE equista.notification_outbox AS o
  SET failed_at = now(), lease_token = NULL, lease_until = NULL
  WHERE o.sent_at IS NULL AND o.failed_at IS NULL
    AND (o.lease_until IS NULL OR o.lease_until <= now())
    AND (o.attempt_count >= 8 OR o.first_attempt_at <= now() - interval '23 hours');

  RETURN QUERY
  WITH due AS (
    SELECT o.notification_id FROM equista.notification_outbox AS o
    WHERE o.sent_at IS NULL AND o.failed_at IS NULL AND o.next_attempt_at <= now()
      AND (o.lease_until IS NULL OR o.lease_until <= now())
    ORDER BY o.next_attempt_at, o.notification_id LIMIT 5 FOR UPDATE SKIP LOCKED
  ), leased AS (
    UPDATE equista.notification_outbox AS o
    SET lease_token = gen_random_uuid(), lease_until = now() + interval '2 minutes',
      attempt_count = o.attempt_count + 1, first_attempt_at = coalesce(o.first_attempt_at, now())
    FROM due WHERE due.notification_id = o.notification_id
    RETURNING o.notification_id, o.lease_token
  )
  SELECT leased.notification_id, leased.lease_token, n.recipient_id, n.title
  FROM leased JOIN equista.notifications AS n ON n.id = leased.notification_id;
END;
$$;

CREATE FUNCTION equista.finish_notification_email(p_notification uuid, p_lease uuid, p_result text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent', 'retry', 'failed') THEN
    RAISE EXCEPTION 'Invalid delivery result' USING ERRCODE = '22023';
  END IF;

  UPDATE equista.notification_outbox
  SET sent_at = CASE WHEN p_result = 'sent' THEN now() END,
    failed_at = CASE WHEN p_result = 'failed' OR (p_result = 'retry' AND attempt_count >= 8)
      THEN now() END,
    next_attempt_at = CASE WHEN p_result = 'retry'
      THEN now() + interval '1 minute' * power(2, attempt_count - 1) ELSE next_attempt_at END,
    lease_until = NULL, lease_token = NULL
  WHERE notification_id = p_notification AND lease_token = p_lease
    AND sent_at IS NULL AND failed_at IS NULL;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON equista.notifications, equista.notification_outbox, equista.inbox_entries FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.create_notification(uuid, text, text, text, text, text),
  equista.notify_claim_submission(), equista.notify_claim_status(), equista.notify_handover(),
  equista.notify_report_visibility(), equista.mark_inbox_read(uuid, text, uuid),
  equista.mark_all_inbox_read(uuid), equista.lease_notification_emails(),
  equista.finish_notification_email(uuid, uuid, text) FROM PUBLIC;
