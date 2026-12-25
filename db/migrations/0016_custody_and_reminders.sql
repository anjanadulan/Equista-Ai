SET check_function_bodies = off;
-- Custody of items that a student reported online, the messages between approval and handover,
-- and delivery windows that fit a job which runs once a day.

-- False for an item that somebody reported online and staff received later. Its finder keeps
-- the report, the reward and the rule that nobody decides claims on their own find, until they
-- delete their account.
ALTER TABLE equista.desk_items ADD COLUMN logged_by_desk boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION equista.is_desk_report(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT EXISTS (SELECT 1 FROM equista.desk_items WHERE report_id = p_report AND logged_by_desk) $$;

-- The finder cannot close a report while staff hold the item.
CREATE OR REPLACE FUNCTION equista.transition_report(
  p_actor uuid, p_report uuid, p_expected_revision integer, p_status equista.report_status
) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  PERFORM 1 FROM equista.reports WHERE id = p_report AND owner_id = p_actor;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM equista.desk_items WHERE report_id = p_report AND (logged_by_desk OR ended_at IS NULL))
    THEN RETURN 'desk_custody'; END IF;
  RETURN equista.apply_report_transition(p_actor, p_report, p_expected_revision, p_status);
END;
$$;

-- Items at the desk are left out here and in the reminders: desk_disposal_days governs them.
CREATE OR REPLACE FUNCTION equista.close_stale_reports(p_limit integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  closed integer := 0;
BEGIN
  PERFORM equista.lock_workflow_now();
  FOR target IN
    SELECT r.id, r.current_revision FROM equista.reports r
    JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
    CROSS JOIN equista.settings policy
    WHERE r.status = 'Open'
      AND rev.created_at <= statement_timestamp() - make_interval(days => policy.report_idle_days)
      AND NOT equista.report_has_approved_claim(r.id)
      AND NOT EXISTS (SELECT 1 FROM equista.desk_items WHERE report_id = r.id AND ended_at IS NULL)
    ORDER BY rev.created_at, r.id LIMIT greatest(0, least(100, coalesce(p_limit, 0)))
  LOOP
    IF equista.apply_report_transition(NULL, target.id, target.current_revision, 'Closed') = 'saved' THEN
      closed := closed + 1;
    END IF;
  END LOOP;
  RETURN closed;
END;
$$;

CREATE OR REPLACE FUNCTION equista.send_retention_reminders(p_limit integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  sent integer := 0;
BEGIN
  PERFORM equista.lock_workflow_now();
  FOR target IN
    SELECT r.id, r.owner_id, reminder.event_key
    FROM equista.reports r
    JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
    JOIN equista.profiles owner ON owner.id = r.owner_id AND owner.deleted_at IS NULL
    CROSS JOIN equista.settings policy
    CROSS JOIN LATERAL (
      SELECT 'report:' || r.id || ':retention:' || r.current_revision AS event_key,
        rev.created_at + make_interval(days => policy.report_idle_days) AS expires_at
    ) reminder
    WHERE r.status = 'Open' AND NOT equista.report_has_approved_claim(r.id)
      AND NOT EXISTS (SELECT 1 FROM equista.desk_items WHERE report_id = r.id AND ended_at IS NULL)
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

-- As before, but an item at the desk stays listed so that its owner can still claim it. The report
-- keeps its deleted owner: owners are immutable, and a new one could read, edit and export the
-- finder's private text.
CREATE OR REPLACE FUNCTION equista.delete_account(p_actor uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  previous_actor text;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  IF EXISTS (SELECT 1 FROM equista.claims WHERE claimant_id = p_actor AND status IN ('Pending', 'Approved'))
    OR EXISTS (
      SELECT 1 FROM equista.reports r WHERE r.owner_id = p_actor AND r.status = 'Open'
        AND equista.report_has_approved_claim(r.id)
    ) THEN
    RETURN 'active_claim';
  END IF;

  FOR target IN
    SELECT r.id, r.current_revision, desk.report_id IS NOT NULL AS held
    FROM equista.reports r
    LEFT JOIN equista.desk_items desk ON desk.report_id = r.id AND desk.ended_at IS NULL
    WHERE r.owner_id = p_actor AND r.status = 'Open' ORDER BY r.id
  LOOP
    IF target.held THEN
      -- It counts as the desk's own item from now on, so nobody earns points for it.
      UPDATE equista.desk_items SET logged_by_desk = true WHERE report_id = target.id;
      -- The photo is deleted soon, so matching must not wait for it or send it anywhere.
      UPDATE equista.report_photos photo SET matching_approval_model = NULL
      WHERE photo.report_id = target.id AND NOT EXISTS (
        SELECT 1 FROM equista.report_embeddings embedding
        WHERE (embedding.report_id, embedding.revision, embedding.model_version)
          = (photo.report_id, photo.revision, photo.matching_approval_model) AND embedding.modality = 'image'
      );
    ELSIF equista.apply_report_transition(p_actor, target.id, target.current_revision, 'Cancelled') <> 'saved' THEN
      RAISE EXCEPTION 'Account report cancellation failed';
    END IF;
  END LOOP;

  DELETE FROM equista.reward_participants WHERE profile_id = p_actor;
  DELETE FROM equista.campus_watches WHERE actor_id = p_actor;
  DELETE FROM equista.dismissed_watch_listings WHERE actor_id = p_actor;
  -- Deliveries for these notifications cascade with them.
  DELETE FROM equista.notifications WHERE recipient_id = p_actor;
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

-- A deleted owner's photos go even while the report is still open for an item at the desk.
CREATE OR REPLACE FUNCTION equista.photo_purge_allowed(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports r
    JOIN equista.profiles owner ON owner.id = r.owner_id
    CROSS JOIN equista.settings policy
    WHERE r.id = p_report
      AND (owner.deleted_at IS NOT NULL OR (r.status IN ('Closed', 'Cancelled')
        AND r.closed_at <= statement_timestamp() - make_interval(days => policy.photo_grace_days)))
      AND NOT EXISTS (
        SELECT 1 FROM equista.claims c WHERE c.status IN ('Pending', 'Approved')
          AND p_report IN (c.found_report_id, c.lost_report_id)
      )
  )
$$;

-- As before, and nothing is written for a deleted account whose item is still at the desk.
CREATE OR REPLACE FUNCTION equista.create_notification(
  p_recipient uuid, p_kind text, p_title text, p_body text, p_href text, p_dedupe_key text
) RETURNS uuid LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  notification uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM equista.profiles WHERE id = p_recipient AND deleted_at IS NOT NULL) THEN
    RETURN NULL;
  END IF;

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

-- Same people as claim_review_conflict: nobody takes in an item they found or claim themselves.
CREATE FUNCTION equista.may_receive_item(p_actor uuid, p_report uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM equista.reports AS found
    JOIN equista.profiles AS staff ON staff.id = p_actor AND staff.role = 'Custodian' AND staff.deleted_at IS NULL
    WHERE found.id = p_report AND found.kind = 'Found' AND found.owner_id <> p_actor
      AND NOT EXISTS (
        SELECT 1 FROM equista.claims
        WHERE found_report_id = p_report AND claimant_id = p_actor AND status IN ('Pending', 'Approved')
      )
  )
$$;

CREATE FUNCTION equista.receive_desk_item(p_actor uuid, p_report uuid, p_location uuid)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  location_name text;
  receipt_time timestamptz;
  held_location uuid;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor FOR SHARE;
  IF NOT equista.may_receive_item(p_actor, p_report) THEN RETURN 'unavailable'; END IF;
  -- Repeating a receipt is fine. Another place would hide where the item really is.
  SELECT location_id INTO held_location FROM equista.desk_items WHERE report_id = p_report AND ended_at IS NULL;
  IF FOUND THEN
    RETURN CASE WHEN held_location = p_location THEN 'saved' ELSE 'conflict' END;
  END IF;
  PERFORM 1 FROM equista.reports WHERE id = p_report AND status = 'Open' AND NOT hidden FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'conflict'; END IF;
  SELECT name INTO location_name FROM equista.desk_locations WHERE id = p_location AND retired_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'desk_location'; END IF;

  receipt_time := clock_timestamp();
  INSERT INTO equista.desk_items (report_id, location_id, received_at, logged_by_desk)
  VALUES (p_report, p_location, receipt_time, false);
  INSERT INTO equista.desk_custody_events (report_id, location_id, location_name, actor_id, event, occurred_at)
  VALUES (p_report, p_location, location_name, p_actor, 'received', receipt_time);
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('desk_item_received', 'report', p_report, jsonb_build_object('location_id', p_location));

  PERFORM equista.create_notification(
    claimant_id, 'item_ready', 'Your item is at the desk. You can collect it',
    'Open your claim for details.', '/workspace/claims/' || id, 'claim:' || id || ':item_ready'
  )
  FROM equista.claims WHERE found_report_id = p_report AND status = 'Approved';
  RETURN 'saved';
END;
$$;

-- As before, and the custodian who received an item cannot record its disposal either.
CREATE OR REPLACE FUNCTION equista.record_desk_event(
  p_actor uuid, p_report uuid, p_event text, p_location uuid, p_note text
) RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  item record;
  location_name text;
  transition_result text;
  event_time timestamptz;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Custodian' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  p_note := nullif(btrim(p_note), '');
  IF p_event IS NULL OR p_event NOT IN ('moved', 'disposed', 'donated')
    OR char_length(p_note) > 1200 OR (p_event <> 'moved' AND p_note IS NULL) THEN
    RETURN 'invalid';
  END IF;

  SELECT desk.location_id, desk.received_at, desk.ended_at, r.owner_id, r.current_revision, r.status INTO item
  FROM equista.desk_items desk JOIN equista.reports r ON r.id = desk.report_id
  WHERE desk.report_id = p_report FOR UPDATE OF desk;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF item.ended_at IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM equista.desk_custody_events WHERE report_id = p_report AND event = p_event
      AND event IN ('disposed', 'donated') AND actor_id = p_actor AND note = p_note) THEN
      RETURN 'saved';
    END IF;
    RETURN 'unavailable';
  END IF;

  IF p_event = 'moved' THEN
    SELECT name INTO location_name FROM equista.desk_locations WHERE id = p_location AND retired_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RETURN 'desk_location'; END IF;
    IF p_location = item.location_id THEN RETURN 'saved'; END IF;
    UPDATE equista.desk_items SET location_id = p_location WHERE report_id = p_report;
  ELSE
    IF item.owner_id = p_actor OR EXISTS (SELECT 1 FROM equista.desk_custody_events
      WHERE report_id = p_report AND event = 'received' AND actor_id = p_actor)
      THEN RETURN 'independent_staff'; END IF;
    IF NOT coalesce(equista.desk_disposal_due(item.received_at), false) THEN RETURN 'not_due'; END IF;
    IF EXISTS (SELECT 1 FROM equista.claims WHERE found_report_id = p_report AND status IN ('Pending', 'Approved'))
      THEN RETURN 'active_claim'; END IF;
    -- Account deletion used to cancel the listing while staff still held the item.
    transition_result := equista.apply_report_transition(p_actor, p_report, item.current_revision,
      CASE WHEN item.status = 'Cancelled' THEN 'Cancelled'::equista.report_status ELSE 'Closed' END);
    IF transition_result <> 'saved' THEN RETURN transition_result; END IF;
    p_location := item.location_id;
    SELECT name INTO location_name FROM equista.desk_locations WHERE id = p_location;
  END IF;

  event_time := clock_timestamp();
  IF p_event <> 'moved' THEN
    UPDATE equista.desk_items SET ended_at = event_time WHERE report_id = p_report;
  END IF;
  INSERT INTO equista.desk_custody_events (report_id, location_id, location_name, actor_id, event, occurred_at, note)
  VALUES (p_report, p_location, location_name, p_actor, p_event, event_time, p_note);
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('desk_item_' || p_event, 'report', p_report, jsonb_build_object('location_id', p_location));
  RETURN 'saved';
END;
$$;

-- As before, and an approval says whether the item is at the desk. When it is not, the finder
-- is asked to bring it.
CREATE OR REPLACE FUNCTION equista.notify_claim_status()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE
  notification_kind text;
  notification_title text;
  waiting boolean := NEW.status = 'Approved' AND NOT EXISTS (
    SELECT 1 FROM equista.desk_items WHERE report_id = NEW.found_report_id AND ended_at IS NULL
  );
BEGIN
  CASE NEW.status
    WHEN 'Approved' THEN
      notification_kind := CASE WHEN waiting THEN 'claim_approved_wait' ELSE 'claim_approved' END;
      notification_title := CASE WHEN waiting THEN 'Claim approved. Please wait until the item is at the desk'
        ELSE 'Claim approved' END;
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
  IF waiting THEN
    PERFORM equista.create_notification(
      report.owner_id, 'item_wanted', 'We found the owner. Please bring the item to the desk',
      'The owner of an item you reported collects it at the desk.',
      '/workspace/reports/' || report.id, 'claim:' || NEW.id || ':item_wanted'
    )
    FROM equista.reports AS report WHERE report.id = NEW.found_report_id;
  END IF;
  RETURN NEW;
END;
$$;

-- A message is worth sending for three days: one skipped daily run and a late start lose
-- nothing, and turning delivery on later does not send months of old messages.
CREATE OR REPLACE FUNCTION equista.lease_push_deliveries()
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
      AND n.created_at >= greatest(s.created_at, clock_timestamp() - interval '3 days')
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

-- The provider forgets our idempotency key after 24 hours, so an attempt that may have been
-- sent is repeated only within 23. 'refused' means the provider answered that it did not send
-- the email. That one is safe to repeat the next day.
CREATE OR REPLACE FUNCTION equista.lease_notification_emails()
RETURNS TABLE(notification_id uuid, lease_token uuid, recipient_id uuid, title text)
LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  UPDATE equista.notification_deliveries AS o
  SET failed_at = now(), lease_token = NULL, lease_until = NULL
  WHERE o.channel = 'email' AND o.delivered_at IS NULL AND o.failed_at IS NULL
    AND (o.lease_until IS NULL OR o.lease_until <= now())
    AND (o.attempts >= 8 OR o.first_attempt_at <= now() - interval '23 hours'
      OR EXISTS (SELECT 1 FROM equista.notifications AS n
        WHERE n.id = o.notification_id AND n.created_at <= now() - interval '3 days'));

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

CREATE OR REPLACE FUNCTION equista.finish_notification_email(p_notification uuid, p_lease uuid, p_result text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent', 'retry', 'refused', 'failed') THEN
    RAISE EXCEPTION 'Invalid delivery result' USING ERRCODE = '22023';
  END IF;

  UPDATE equista.notification_deliveries
  SET delivered_at = CASE WHEN p_result = 'sent' THEN now() END,
    failed_at = CASE WHEN p_result = 'failed' OR (p_result IN ('retry', 'refused') AND attempts >= 8)
      THEN now() END,
    -- Only when this attempt opened the window. An earlier one may still have been sent.
    first_attempt_at = CASE WHEN p_result = 'refused' AND first_attempt_at = lease_until - interval '2 minutes'
      THEN NULL ELSE first_attempt_at END,
    next_attempt_at = CASE WHEN p_result IN ('retry', 'refused')
      THEN now() + interval '1 minute' * power(2, attempts - 1) ELSE next_attempt_at END,
    lease_until = NULL, lease_token = NULL
  WHERE notification_id = p_notification AND channel = 'email' AND lease_token = p_lease
    AND delivered_at IS NULL AND failed_at IS NULL;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION equista.may_receive_item(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.receive_desk_item(uuid, uuid, uuid) FROM PUBLIC;
