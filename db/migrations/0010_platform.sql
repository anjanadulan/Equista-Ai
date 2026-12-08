SET check_function_bodies = off;
-- Platform: fixed-window rate limits, retention policy and photo purge queue, with the
-- functions that prune, purge, remind, close stale reports, delete and export accounts.

-- Fixed-window counters for sensitive actions. Rows hold only an opaque actor id,
-- an action key and a window start: no report, claim or evidence content.
CREATE TABLE equista.rate_limit_buckets (
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 64),
  window_start timestamptz NOT NULL,
  count integer NOT NULL CHECK (count >= 1),
  PRIMARY KEY (actor_id, action, window_start)
);

CREATE TABLE equista.retention_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  report_idle_days integer NOT NULL DEFAULT 60 CHECK (report_idle_days > 0),
  reminder_lead_days integer NOT NULL DEFAULT 7 CHECK (reminder_lead_days >= 0),
  photo_grace_days integer NOT NULL DEFAULT 30 CHECK (photo_grace_days >= 0),
  CHECK (reminder_lead_days < report_idle_days)
);
INSERT INTO equista.retention_policy DEFAULT VALUES;

CREATE TABLE equista.purged_photos (
  object_key text PRIMARY KEY,
  purged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retry_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  blob_deleted_at timestamptz
);
CREATE INDEX purged_photos_due_idx ON equista.purged_photos (retry_at, object_key)
  WHERE blob_deleted_at IS NULL;

CREATE FUNCTION equista.prune_rate_limit_buckets()
RETURNS bigint LANGUAGE sql SET search_path = pg_catalog, equista, pg_temp AS $$
  WITH removed AS (
    DELETE FROM equista.rate_limit_buckets
    WHERE window_start < clock_timestamp() - interval '1 day'
    RETURNING 1
  )
  SELECT count(*) FROM removed
$$;

CREATE FUNCTION equista.consume_rate_limit(p_actor uuid, p_action text, p_limit integer, p_window interval)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE granted integer;
BEGIN
  IF p_actor IS NULL OR p_action IS NULL OR char_length(p_action) NOT BETWEEN 1 AND 64
    OR p_limit IS NULL OR p_limit < 1
    OR p_window IS NULL OR p_window <= interval '0 seconds' OR p_window > interval '1 day'
  THEN RETURN false; END IF;

  -- Opportunistic cleanup on roughly 2% of calls keeps the table small without a scheduler.
  IF random() < 0.02 THEN PERFORM equista.prune_rate_limit_buckets(); END IF;

  INSERT INTO equista.rate_limit_buckets AS b (actor_id, action, window_start, count)
  VALUES (p_actor, p_action, date_bin(p_window, clock_timestamp(), timestamptz '2000-01-01 00:00:00+00'), 1)
  ON CONFLICT (actor_id, action, window_start)
  DO UPDATE SET count = b.count + 1 WHERE b.count < p_limit
  RETURNING b.count INTO granted;

  RETURN granted IS NOT NULL;
END; $$;

CREATE FUNCTION equista.photo_purge_allowed(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports r
    JOIN equista.profiles owner ON owner.id = r.owner_id
    CROSS JOIN equista.retention_policy policy
    WHERE r.id = p_report AND r.status IN ('Closed', 'Cancelled')
      AND (owner.deleted_at IS NOT NULL OR
        r.closed_at <= statement_timestamp() - make_interval(days => policy.photo_grace_days))
      AND NOT EXISTS (
        SELECT 1 FROM equista.claims c WHERE c.status IN ('Pending', 'Approved')
          AND p_report IN (c.found_report_id, c.lost_report_id)
      )
  )
$$;

CREATE FUNCTION equista.mark_photos_for_purge(p_limit integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE marked integer;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  INSERT INTO equista.purged_photos (object_key)
  SELECT DISTINCT p.object_key FROM equista.report_photos p
  WHERE equista.photo_purge_allowed(p.report_id)
    AND NOT EXISTS (SELECT 1 FROM equista.purged_photos q WHERE q.object_key = p.object_key)
    AND NOT EXISTS (
      SELECT 1 FROM equista.report_photos sibling WHERE sibling.object_key = p.object_key
        AND sibling.report_id <> p.report_id AND NOT equista.photo_purge_allowed(sibling.report_id)
    )
  ORDER BY p.object_key LIMIT greatest(0, least(100, coalesce(p_limit, 0)))
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS marked = ROW_COUNT;
  RETURN marked;
END;
$$;

CREATE FUNCTION equista.take_photo_purges(p_limit integer) RETURNS TABLE(object_key text)
LANGUAGE sql AS $$
  WITH due AS (
    SELECT q.object_key FROM equista.purged_photos q
    WHERE q.blob_deleted_at IS NULL AND q.retry_at <= clock_timestamp()
    ORDER BY q.retry_at, q.object_key LIMIT greatest(0, least(100, coalesce(p_limit, 0)))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE equista.purged_photos q SET retry_at = clock_timestamp() + interval '10 minutes'
  FROM due WHERE q.object_key = due.object_key RETURNING q.object_key
$$;

CREATE FUNCTION equista.close_stale_reports(p_limit integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  closed integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  FOR target IN
    SELECT r.id, r.current_revision FROM equista.reports r
    JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
    CROSS JOIN equista.retention_policy policy
    WHERE r.status = 'Open'
      AND rev.created_at <= statement_timestamp() - make_interval(days => policy.report_idle_days)
      AND NOT equista.report_has_approved_claim(r.id)
    ORDER BY rev.created_at, r.id LIMIT greatest(0, least(100, coalesce(p_limit, 0)))
  LOOP
    IF equista.apply_report_transition(NULL, target.id, target.current_revision, 'Closed') = 'saved' THEN
      closed := closed + 1;
    END IF;
  END LOOP;
  RETURN closed;
END;
$$;

CREATE FUNCTION equista.send_retention_reminders(p_limit integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  sent integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  FOR target IN
    SELECT r.id, r.owner_id, reminder.event_key
    FROM equista.reports r
    JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
    JOIN equista.profiles owner ON owner.id = r.owner_id AND owner.deleted_at IS NULL
    CROSS JOIN equista.retention_policy policy
    CROSS JOIN LATERAL (
      SELECT 'report:' || r.id || ':retention:' || r.current_revision AS event_key,
        rev.created_at + make_interval(days => policy.report_idle_days) AS expires_at
    ) reminder
    WHERE r.status = 'Open' AND NOT equista.report_has_approved_claim(r.id)
      AND reminder.expires_at > statement_timestamp()
      AND reminder.expires_at <= statement_timestamp() + make_interval(days => policy.reminder_lead_days)
      AND NOT EXISTS (SELECT 1 FROM equista.notifications n
        WHERE n.recipient_id = r.owner_id AND n.dedupe_key = reminder.event_key)
    ORDER BY reminder.expires_at, r.id LIMIT greatest(0, least(100, coalesce(p_limit, 0)))
  LOOP
    PERFORM equista.create_notification(target.owner_id, 'report_retention_reminder',
      'Your report will close soon', 'Review and update your report if the item is still lost or unclaimed.',
      '/workspace/reports/' || target.id, target.event_key);
    sent := sent + 1;
  END LOOP;
  RETURN sent;
END;
$$;

CREATE FUNCTION equista.delete_account(p_actor uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  previous_actor text;
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  IF EXISTS (SELECT 1 FROM equista.claims WHERE claimant_id = p_actor AND status IN ('Pending', 'Approved'))
    OR EXISTS (
      SELECT 1 FROM equista.reports r WHERE r.owner_id = p_actor AND r.status = 'Open'
        AND equista.report_has_approved_claim(r.id)
    ) THEN
    RETURN 'active_claim';
  END IF;

  FOR target IN SELECT id, current_revision FROM equista.reports
    WHERE owner_id = p_actor AND status = 'Open' ORDER BY id
  LOOP
    IF equista.apply_report_transition(p_actor, target.id, target.current_revision, 'Cancelled') <> 'saved' THEN
      RAISE EXCEPTION 'Account report cancellation failed';
    END IF;
  END LOOP;

  DELETE FROM equista.reward_participants WHERE profile_id = p_actor;
  DELETE FROM equista.campus_watches WHERE actor_id = p_actor;
  -- This timestamp also queues all owned photos for the next retention batch,
  -- bypassing the normal grace period once any active claim has cleared.
  UPDATE equista.profiles SET display_name = 'Deleted user', deleted_at = clock_timestamp() WHERE id = p_actor;
  previous_actor := current_setting('equista.actor_id', true);
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('account_deleted', 'profile', p_actor, '{}'::jsonb);
  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
  RETURN 'deleted';
END;
$$;

CREATE FUNCTION equista.account_export(p_actor uuid) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'profile', jsonb_build_object('id', p.id, 'display_name', p.display_name, 'role', p.role,
      'created_at', p.created_at),
    'reports', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'status', r.status, 'hidden', r.hidden,
        'current_revision', r.current_revision, 'created_at', r.created_at, 'closed_at', r.closed_at,
        'revisions', (
          SELECT jsonb_agg(jsonb_build_object('revision', v.revision, 'title', v.title,
            'safe_summary', v.safe_summary, 'private_details', v.private_details,
            'category_id', v.category_id, 'zone_id', v.zone_id, 'event_at', v.event_at,
            'created_at', v.created_at) ORDER BY v.revision)
          FROM equista.report_revisions v WHERE v.report_id = r.id
        )
      ) ORDER BY r.created_at, r.id) FROM equista.reports r WHERE r.owner_id = p.id
    ), '[]'::jsonb),
    'claims', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'status', c.status, 'lost_report_id', c.lost_report_id,
        'linked_lost_verified', c.linked_lost_verified, 'created_at', c.created_at,
        'sealed_evidence', CASE WHEN e.claim_id IS NOT NULL THEN
          jsonb_build_object('ciphertext', encode(e.ciphertext, 'hex'),
            'nonce', encode(e.nonce, 'hex'), 'key_version', e.key_version)
        END
      ) ORDER BY c.created_at, c.id) FROM equista.claims c
      LEFT JOIN equista.claim_evidence e ON e.claim_id = c.id WHERE c.claimant_id = p.id
    ), '[]'::jsonb),
    'match_alerts', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'created_at', a.created_at, 'read_at', a.read_at)
        ORDER BY a.created_at, a.id) FROM equista.match_alerts a WHERE a.recipient_id = p.id
    ), '[]'::jsonb),
    'notifications', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body,
        'created_at', n.created_at, 'read_at', n.read_at) ORDER BY n.created_at, n.id)
      FROM equista.inbox_entries n WHERE n.recipient_id = p.id AND n.source = 'notification'
    ), '[]'::jsonb),
    'return_thanks', coalesce((
      SELECT jsonb_agg(jsonb_build_object('preset', n.preset, 'created_at', n.created_at, 'read_at', n.read_at)
        ORDER BY n.created_at, n.id)
      FROM equista.inbox_entries n WHERE n.recipient_id = p.id AND n.source = 'thanks'
    ), '[]'::jsonb),
    'reward_ledger', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', l.id::text, 'event', l.event, 'points', l.points,
        'policy_version', l.policy_version, 'effective_at', l.effective_at, 'recorded_at', l.recorded_at)
        ORDER BY l.id) FROM equista.reward_ledger l WHERE l.recipient_id = p.id
    ), '[]'::jsonb)
  )
  FROM equista.profiles p WHERE p.id = p_actor AND p.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION equista.prune_rate_limit_buckets() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.consume_rate_limit(uuid, text, integer, interval) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.photo_purge_allowed(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.mark_photos_for_purge(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.take_photo_purges(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.close_stale_reports(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.send_retention_reminders(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.delete_account(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.account_export(uuid) FROM PUBLIC;
REVOKE ALL ON TABLE equista.rate_limit_buckets, equista.retention_policy, equista.purged_photos FROM PUBLIC;
