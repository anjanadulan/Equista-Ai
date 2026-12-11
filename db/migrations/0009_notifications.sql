SET check_function_bodies = off;
-- Notifications: inbox rows, web push subscriptions, one delivery row per channel with its lease,
-- the inbox view, and the functions and triggers that create and deliver notifications.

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

-- Push subscriptions must exist before the delivery table that references them.
CREATE TABLE equista.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES equista.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE CHECK (
    char_length(endpoint) BETWEEN 9 AND 2048 AND endpoint ~ '^https://[^[:space:][:cntrl:]]+$'
  ),
  p256dh text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_success_at timestamptz,
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0)
);

CREATE INDEX push_subscriptions_profile_idx ON equista.push_subscriptions (profile_id);

-- One delivery row per notification and channel: one email row, and one push row per subscription.
-- Each row carries its own lease, attempt count and backoff.
CREATE TABLE equista.notification_deliveries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  notification_id uuid NOT NULL REFERENCES equista.notifications(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'push')),
  subscription_id uuid REFERENCES equista.push_subscriptions(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  first_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  CHECK ((channel = 'push') = (subscription_id IS NOT NULL))
);
CREATE UNIQUE INDEX notification_deliveries_once ON equista.notification_deliveries (
  notification_id, channel, coalesce(subscription_id, '00000000-0000-0000-0000-000000000000'::uuid)
);
CREATE INDEX notification_deliveries_email_pending_idx
  ON equista.notification_deliveries (next_attempt_at, notification_id)
  WHERE channel = 'email' AND delivered_at IS NULL AND failed_at IS NULL;
CREATE INDEX notification_deliveries_push_pending_idx
  ON equista.notification_deliveries (next_attempt_at)
  WHERE channel = 'push' AND delivered_at IS NULL AND failed_at IS NULL;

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
    INSERT INTO equista.notification_deliveries (notification_id, channel) VALUES (notification, 'email');
  ELSE
    SELECT id INTO STRICT notification FROM equista.notifications
    WHERE recipient_id = p_recipient AND dedupe_key = p_dedupe_key;
  END IF;

  RETURN notification;
END;
$$;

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

CREATE FUNCTION equista.mark_inbox_read(p_actor uuid, p_source text, p_id uuid)
RETURNS TABLE(href text) LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF p_source = 'notification' THEN
    RETURN QUERY UPDATE equista.notifications AS n
      SET read_at = coalesce(n.read_at, now())
      WHERE n.recipient_id = p_actor AND n.id = p_id RETURNING n.href;
  ELSIF p_source = 'thanks' THEN
    PERFORM equista.lock_workflow_now();
    RETURN QUERY UPDATE equista.return_thanks AS t
      SET read_at = coalesce(t.read_at, now())
      FROM equista.inbox_entries AS e
      WHERE e.recipient_id = p_actor AND e.source = 'thanks'
        AND e.id = p_id AND t.handover_id = e.id RETURNING NULL::text;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION equista.mark_all_inbox_read(p_actor uuid)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM equista.lock_workflow_now();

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

CREATE FUNCTION equista.lease_notification_emails()
RETURNS TABLE(notification_id uuid, lease_token uuid, recipient_id uuid, title text)
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  UPDATE equista.notification_deliveries AS o
  SET failed_at = now(), lease_token = NULL, lease_until = NULL
  WHERE o.channel = 'email' AND o.delivered_at IS NULL AND o.failed_at IS NULL
    AND (o.lease_until IS NULL OR o.lease_until <= now())
    AND (o.attempts >= 8 OR o.first_attempt_at <= now() - interval '23 hours');

  RETURN QUERY
  WITH due AS (
    SELECT o.id FROM equista.notification_deliveries AS o
    WHERE o.channel = 'email' AND o.delivered_at IS NULL AND o.failed_at IS NULL
      AND o.next_attempt_at <= now()
      AND (o.lease_until IS NULL OR o.lease_until <= now())
    ORDER BY o.next_attempt_at, o.notification_id LIMIT 5 FOR UPDATE SKIP LOCKED
  ), leased AS (
    UPDATE equista.notification_deliveries AS o
    SET lease_token = gen_random_uuid(), lease_until = now() + interval '2 minutes',
      attempts = o.attempts + 1, first_attempt_at = coalesce(o.first_attempt_at, now())
    FROM due WHERE due.id = o.id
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

  UPDATE equista.notification_deliveries
  SET delivered_at = CASE WHEN p_result = 'sent' THEN now() END,
    failed_at = CASE WHEN p_result = 'failed' OR (p_result = 'retry' AND attempts >= 8)
      THEN now() END,
    next_attempt_at = CASE WHEN p_result = 'retry'
      THEN now() + interval '1 minute' * power(2, attempts - 1) ELSE next_attempt_at END,
    lease_until = NULL, lease_token = NULL
  WHERE notification_id = p_notification AND channel = 'email' AND lease_token = p_lease
    AND delivered_at IS NULL AND failed_at IS NULL;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION equista.save_push_subscription(
  p_actor uuid, p_endpoint text, p_p256dh text, p_auth text
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RETURN 'unavailable';
  END IF;

  IF (SELECT count(*) FROM equista.push_subscriptions WHERE profile_id = p_actor) >= 10
    AND NOT EXISTS (
      SELECT 1 FROM equista.push_subscriptions WHERE profile_id = p_actor AND endpoint = p_endpoint
    ) THEN
    RETURN 'limit';
  END IF;

  INSERT INTO equista.push_subscriptions AS s (profile_id, endpoint, p256dh, auth)
  VALUES (p_actor, p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE
    SET created_at = CASE WHEN s.profile_id IS DISTINCT FROM EXCLUDED.profile_id
          THEN clock_timestamp() ELSE s.created_at END,
      profile_id = EXCLUDED.profile_id,
      p256dh = EXCLUDED.p256dh,
      auth = EXCLUDED.auth,
      failure_count = 0;

  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.delete_push_subscription(p_actor uuid, p_endpoint text)
RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  DELETE FROM equista.push_subscriptions
  WHERE profile_id = p_actor AND endpoint = p_endpoint;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION equista.lease_push_deliveries()
RETURNS TABLE(out_notification_id uuid, out_subscription_id uuid, out_lease_token uuid,
  out_endpoint text, out_p256dh text, out_auth text, out_title text)
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF NOT pg_try_advisory_xact_lock(1855627294, 3) THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH candidates AS (
    SELECT n.id AS candidate_notification_id, s.id AS candidate_subscription_id, n.created_at AS created
    FROM equista.push_subscriptions AS s
    JOIN equista.notifications AS n ON n.recipient_id = s.profile_id
      AND n.created_at >= greatest(s.created_at, clock_timestamp() - interval '23 hours')
    LEFT JOIN equista.notification_deliveries AS d
      ON d.notification_id = n.id AND d.channel = 'push' AND d.subscription_id = s.id
    WHERE d.notification_id IS NULL
      OR (d.delivered_at IS NULL AND d.failed_at IS NULL AND d.attempts < 8
        AND d.next_attempt_at <= clock_timestamp()
        AND (d.lease_until IS NULL OR d.lease_until <= clock_timestamp()))
    ORDER BY n.created_at, n.id, s.id
    LIMIT 20
  ), leased AS (
    INSERT INTO equista.notification_deliveries AS d
      (notification_id, channel, subscription_id, attempts, first_attempt_at, lease_token, lease_until)
    SELECT c.candidate_notification_id, 'push', c.candidate_subscription_id, 1, clock_timestamp(),
      gen_random_uuid(), clock_timestamp() + interval '2 minutes'
    FROM candidates AS c
    ON CONFLICT (notification_id, channel,
      (coalesce(subscription_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    DO UPDATE
      SET attempts = d.attempts + 1,
        first_attempt_at = coalesce(d.first_attempt_at, clock_timestamp()),
        lease_token = EXCLUDED.lease_token,
        lease_until = EXCLUDED.lease_until
    RETURNING d.notification_id AS leased_notification_id,
      d.subscription_id AS leased_subscription_id, d.lease_token AS leased_token
  )
  SELECT l.leased_notification_id, l.leased_subscription_id, l.leased_token,
    s.endpoint, s.p256dh, s.auth, n.title
  FROM leased AS l
  JOIN equista.push_subscriptions AS s ON s.id = l.leased_subscription_id
  JOIN equista.notifications AS n ON n.id = l.leased_notification_id;
END;
$$;

CREATE FUNCTION equista.finish_notification_push(
  p_notification uuid, p_subscription uuid, p_lease uuid, p_result text
) RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent', 'retry', 'gone', 'failed') THEN
    RAISE EXCEPTION 'Invalid push delivery result' USING ERRCODE = '22023';
  END IF;

  IF p_result = 'gone' THEN
    DELETE FROM equista.push_subscriptions AS s
    USING equista.notification_deliveries AS d
    WHERE s.id = p_subscription AND d.channel = 'push' AND d.subscription_id = s.id
      AND d.notification_id = p_notification AND d.lease_token = p_lease
      AND d.delivered_at IS NULL AND d.failed_at IS NULL;
    RETURN FOUND;
  END IF;

  UPDATE equista.notification_deliveries AS d
  SET delivered_at = CASE WHEN p_result = 'sent' THEN clock_timestamp() END,
    failed_at = CASE WHEN p_result = 'failed' OR (p_result = 'retry' AND d.attempts >= 8)
      THEN clock_timestamp() END,
    next_attempt_at = CASE WHEN p_result = 'retry'
      THEN clock_timestamp() + interval '1 minute' * power(2, d.attempts - 1)
      ELSE d.next_attempt_at END,
    lease_token = NULL,
    lease_until = NULL
  WHERE d.channel = 'push' AND d.notification_id = p_notification AND d.subscription_id = p_subscription
    AND d.lease_token = p_lease AND d.delivered_at IS NULL AND d.failed_at IS NULL;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE equista.push_subscriptions AS s
  SET last_success_at = CASE WHEN p_result = 'sent' THEN clock_timestamp() ELSE s.last_success_at END,
    failure_count = CASE WHEN p_result = 'sent' THEN 0 ELSE s.failure_count + 1 END
  WHERE s.id = p_subscription;

  RETURN true;
END;
$$;

CREATE FUNCTION equista.remove_deleted_profile_push_subscriptions()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  DELETE FROM equista.push_subscriptions WHERE profile_id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_remove_push_subscriptions AFTER UPDATE OF deleted_at ON equista.profiles
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION equista.remove_deleted_profile_push_subscriptions();

REVOKE ALL ON TABLE equista.notifications, equista.notification_deliveries, equista.push_subscriptions, equista.inbox_entries FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.create_notification(uuid, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.notify_claim_submission() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.notify_claim_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.notify_handover() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.notify_report_visibility() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.mark_inbox_read(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.mark_all_inbox_read(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.lease_notification_emails() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.finish_notification_email(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_push_subscription(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.delete_push_subscription(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.lease_push_deliveries() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.finish_notification_push(uuid, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.remove_deleted_profile_push_subscriptions() FROM PUBLIC;
