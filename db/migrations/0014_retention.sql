CREATE TABLE equista.retention_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  report_idle_days integer NOT NULL DEFAULT 60 CHECK (report_idle_days > 0),
  reminder_lead_days integer NOT NULL DEFAULT 7 CHECK (reminder_lead_days >= 0),
  photo_grace_days integer NOT NULL DEFAULT 30 CHECK (photo_grace_days >= 0),
  CHECK (reminder_lead_days < report_idle_days)
);
INSERT INTO equista.retention_policy DEFAULT VALUES;

ALTER TABLE equista.profiles ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT deleted_profile_name CHECK (deleted_at IS NULL OR display_name = 'Deleted user');
ALTER TABLE equista.reports ADD COLUMN closed_at timestamptz;

-- A request authenticated just before deletion cannot recreate workflow or
-- participation data after the deletion transaction has committed.
CREATE FUNCTION equista.guard_live_profile() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  profile_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'campus_watches' THEN
    profile_id := NEW.actor_id;
  ELSIF TG_TABLE_NAME = 'reward_participants' THEN
    profile_id := NEW.profile_id;
  ELSE
    profile_id := equista.actor_id();
  END IF;
  IF profile_id IS NOT NULL THEN
    PERFORM 1 FROM equista.profiles p WHERE p.id = profile_id AND p.deleted_at IS NULL FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Profile is unavailable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reports_live_actor BEFORE INSERT OR UPDATE ON equista.reports
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();
CREATE TRIGGER claims_live_actor BEFORE INSERT OR UPDATE ON equista.claims
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();
CREATE TRIGGER handovers_live_actor BEFORE INSERT ON equista.handovers
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();
CREATE TRIGGER campus_watches_live_owner BEFORE INSERT OR UPDATE ON equista.campus_watches
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();
CREATE TRIGGER reward_participants_live_owner BEFORE INSERT ON equista.reward_participants
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();

-- Use the actual transition time where recorded. Unknown historical closure
-- dates get a full grace period starting at migration.
WITH last_closure AS (
  SELECT subject_id, max(occurred_at) AS closed_at FROM equista.audit_events
  WHERE subject_type = 'report' AND action = 'report_status_changed'
    AND outcome->>'to' IN ('Closed', 'Cancelled')
  GROUP BY subject_id
)
UPDATE equista.reports r SET closed_at = coalesce(
  (SELECT a.closed_at FROM last_closure a WHERE a.subject_id = r.id), now()
) WHERE r.status IN ('Closed', 'Cancelled');

CREATE FUNCTION equista.stamp_report_closure() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.closed_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER reports_stamp_closure BEFORE UPDATE OF status ON equista.reports
  FOR EACH ROW WHEN (OLD.status = 'Open' AND NEW.status IN ('Closed', 'Cancelled'))
  EXECUTE FUNCTION equista.stamp_report_closure();

-- Caller authorizes the transition and takes the existing workflow lock.
-- System transitions use a NULL actor. All callers use the same guards and triggers.
CREATE FUNCTION equista.apply_report_transition(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  existing equista.reports%ROWTYPE;
  previous_actor text;
BEGIN
  SELECT * INTO existing FROM equista.reports WHERE id = p_report FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('Closed', 'Cancelled') THEN RETURN 'locked'; END IF;
  IF existing.status = p_status THEN RETURN 'saved'; END IF;
  IF existing.status <> 'Open' OR equista.report_has_approved_claim(p_report) THEN RETURN 'locked'; END IF;
  IF p_expected_revision IS DISTINCT FROM existing.current_revision THEN RETURN 'stale'; END IF;

  previous_actor := current_setting('equista.actor_id', true);
  PERFORM set_config('equista.actor_id', coalesce(p_actor::text, ''), true);
  UPDATE equista.reports SET status = p_status WHERE id = p_report;
  PERFORM set_config('equista.actor_id', coalesce(previous_actor, ''), true);
  RETURN 'saved';
END;
$$;

CREATE OR REPLACE FUNCTION equista.transition_report(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Reporter' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  PERFORM 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  RETURN equista.apply_report_transition(p_actor, p_report, p_expected_revision, p_status);
END;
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

-- A kept photo can be shared by report revisions. One durable marker per blob
-- hides all references immediately and records when the physical delete succeeds.
CREATE TABLE equista.purged_photos (
  object_key text PRIMARY KEY,
  purged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retry_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  blob_deleted_at timestamptz
);
CREATE INDEX purged_photos_due_idx ON equista.purged_photos (retry_at, object_key)
  WHERE blob_deleted_at IS NULL;

CREATE OR REPLACE FUNCTION equista.owned_report_photo(p_owner uuid, p_report uuid, p_revision integer)
RETURNS TABLE (object_key text, content_type text)
LANGUAGE sql STABLE AS $$
  SELECT photo.object_key, photo.content_type
  FROM equista.reports AS report
  JOIN equista.profiles AS owner ON owner.id = report.owner_id AND owner.deleted_at IS NULL
  JOIN equista.report_photos AS photo
    ON (photo.report_id, photo.revision) = (report.id, report.current_revision)
  WHERE report.id = p_report AND report.owner_id = p_owner
    AND report.current_revision = p_revision
    AND NOT EXISTS (SELECT 1 FROM equista.purged_photos p WHERE p.object_key = photo.object_key)
$$;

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

REVOKE ALL ON equista.retention_policy, equista.purged_photos FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.stamp_report_closure(), equista.guard_live_profile(),
  equista.apply_report_transition(uuid, uuid, integer, equista.report_status),
  equista.close_stale_reports(integer), equista.photo_purge_allowed(uuid),
  equista.mark_photos_for_purge(integer), equista.take_photo_purges(integer),
  equista.delete_account(uuid), equista.account_export(uuid),
  equista.send_retention_reminders(integer) FROM PUBLIC;
