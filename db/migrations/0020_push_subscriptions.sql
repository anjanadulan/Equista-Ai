-- Web push for notifications. Push payloads carry only the fixed notification
-- title and the inbox path. Delivery reuses equista.notifications rows and leases
-- one delivery per notification and subscription, so retries never duplicate a push.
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

CREATE TABLE equista.notification_push_deliveries (
  notification_id uuid NOT NULL REFERENCES equista.notifications(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES equista.push_subscriptions(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  first_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  PRIMARY KEY (notification_id, subscription_id)
);

CREATE INDEX notification_push_deliveries_pending_idx
  ON equista.notification_push_deliveries (next_attempt_at)
  WHERE delivered_at IS NULL AND failed_at IS NULL;

-- Returns 'saved', 'limit' (ten endpoints per profile), or 'unavailable'.
-- An endpoint moves to the signed-in profile when the same browser signs in again.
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

-- Only the owning profile can remove an endpoint. Returns true when a row was removed.
CREATE FUNCTION equista.delete_push_subscription(p_actor uuid, p_endpoint text)
RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  DELETE FROM equista.push_subscriptions
  WHERE profile_id = p_actor AND endpoint = p_endpoint;
  RETURN FOUND;
END;
$$;

-- Subscriptions receive only notifications created after they were saved, so a new
-- device does not receive a backlog. Each lease lasts two minutes. The advisory lock
-- serialises lease selection; the lease token protects each send.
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
    LEFT JOIN equista.notification_push_deliveries AS d
      ON d.notification_id = n.id AND d.subscription_id = s.id
    WHERE d.notification_id IS NULL
      OR (d.delivered_at IS NULL AND d.failed_at IS NULL AND d.attempts < 8
        AND d.next_attempt_at <= clock_timestamp()
        AND (d.lease_until IS NULL OR d.lease_until <= clock_timestamp()))
    ORDER BY n.created_at, n.id, s.id
    LIMIT 20
  ), leased AS (
    INSERT INTO equista.notification_push_deliveries AS d
      (notification_id, subscription_id, attempts, first_attempt_at, lease_token, lease_until)
    SELECT c.candidate_notification_id, c.candidate_subscription_id, 1, clock_timestamp(),
      gen_random_uuid(), clock_timestamp() + interval '2 minutes'
    FROM candidates AS c
    ON CONFLICT (notification_id, subscription_id) DO UPDATE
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

-- Results: sent, retry (exponential backoff, failed after eight attempts), gone (removes
-- the subscription), or failed (permanent provider rejection). A stale lease returns false.
CREATE FUNCTION equista.finish_notification_push(
  p_notification uuid, p_subscription uuid, p_lease uuid, p_result text
) RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent', 'retry', 'gone', 'failed') THEN
    RAISE EXCEPTION 'Invalid push delivery result' USING ERRCODE = '22023';
  END IF;

  IF p_result = 'gone' THEN
    DELETE FROM equista.push_subscriptions AS s
    USING equista.notification_push_deliveries AS d
    WHERE s.id = p_subscription AND d.subscription_id = s.id
      AND d.notification_id = p_notification AND d.lease_token = p_lease
      AND d.delivered_at IS NULL AND d.failed_at IS NULL;
    RETURN FOUND;
  END IF;

  UPDATE equista.notification_push_deliveries AS d
  SET delivered_at = CASE WHEN p_result = 'sent' THEN clock_timestamp() END,
    failed_at = CASE WHEN p_result = 'failed' OR (p_result = 'retry' AND d.attempts >= 8)
      THEN clock_timestamp() END,
    next_attempt_at = CASE WHEN p_result = 'retry'
      THEN clock_timestamp() + interval '1 minute' * power(2, d.attempts - 1)
      ELSE d.next_attempt_at END,
    lease_token = NULL,
    lease_until = NULL
  WHERE d.notification_id = p_notification AND d.subscription_id = p_subscription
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

-- Soft-deleted accounts stop receiving pushes and their browser endpoints are removed.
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

REVOKE ALL ON equista.push_subscriptions, equista.notification_push_deliveries FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_push_subscription(uuid, text, text, text),
  equista.delete_push_subscription(uuid, text), equista.lease_push_deliveries(),
  equista.finish_notification_push(uuid, uuid, uuid, text),
  equista.remove_deleted_profile_push_subscriptions() FROM PUBLIC;
