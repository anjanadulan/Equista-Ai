SET check_function_bodies = off;
-- Community: return thanks, campus watches and their dismissals, and the opt-in reward
-- programme (policy, append-only ledger, reviews, participants) with its functions and triggers.

-- Presets only. The sender and recipient come from the verified handover, never from a browser field.
CREATE TABLE equista.return_thanks (
  handover_id uuid PRIMARY KEY REFERENCES equista.handovers(id),
  preset text NOT NULL CHECK (preset IN ('grateful', 'made-day', 'campus-kindness')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE TABLE equista.campus_watches (
  actor_id uuid PRIMARY KEY REFERENCES equista.profiles(id) ON DELETE CASCADE,
  category_id uuid REFERENCES equista.categories(id),
  zone_id uuid REFERENCES equista.zones(id),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  quiet_from integer,
  quiet_to integer,
  CHECK (category_id IS NOT NULL OR zone_id IS NOT NULL),
  CHECK ((quiet_from IS NULL AND quiet_to IS NULL) OR
    (quiet_from IS NOT NULL AND quiet_to IS NOT NULL AND quiet_from BETWEEN 0 AND 23 AND quiet_to BETWEEN 0 AND 23 AND quiet_from <> quiet_to))
);
CREATE TRIGGER campus_watches_live_owner BEFORE INSERT OR UPDATE ON equista.campus_watches
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();

CREATE TABLE equista.dismissed_watch_listings (
  actor_id uuid NOT NULL REFERENCES equista.campus_watches(actor_id) ON DELETE CASCADE,
  report_id uuid NOT NULL REFERENCES equista.reports(id) ON DELETE CASCADE,
  PRIMARY KEY(actor_id, report_id)
);

-- A single NIBM campus. Never infer enrollment from traffic or a UI toggle.
-- The policy owner must explicitly enable this after campus approval (no backfill).
CREATE TABLE equista.reward_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO equista.reward_policy DEFAULT VALUES;

CREATE TABLE equista.reward_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  handover_id uuid NOT NULL REFERENCES equista.handovers(id),
  recipient_id uuid NOT NULL REFERENCES equista.profiles(id),
  event text NOT NULL CHECK (event IN ('return', 'reversal')),
  points smallint NOT NULL,
  policy_version smallint NOT NULL DEFAULT 1 CHECK (policy_version = 1),
  effective_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((event = 'return' AND points = 10) OR (event = 'reversal' AND points = -10)),
  UNIQUE (handover_id, event)
);
CREATE INDEX reward_ledger_recipient_idx ON equista.reward_ledger (recipient_id, recorded_at DESC, id DESC);
CREATE INDEX reward_month_idx ON equista.reward_ledger (effective_at, recipient_id) WHERE event = 'return';
CREATE TRIGGER reward_ledger_immutable BEFORE UPDATE OR DELETE ON equista.reward_ledger
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();

CREATE TABLE equista.reward_reviews (
  handover_id uuid PRIMARY KEY REFERENCES equista.handovers(id),
  status text NOT NULL CHECK (status IN ('active','disputed','reversed'))
);

CREATE TABLE equista.reward_participants (
  profile_id uuid PRIMARY KEY REFERENCES equista.profiles(id),
  alias text NOT NULL UNIQUE DEFAULT ('Campus Owl ' || upper(left(replace(gen_random_uuid()::text,'-',''),12)))
);
CREATE TRIGGER reward_participants_live_owner BEFORE INSERT ON equista.reward_participants
  FOR EACH ROW EXECUTE FUNCTION equista.guard_live_profile();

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

CREATE FUNCTION equista.send_return_thanks(p_actor uuid, p_claim uuid, p_preset text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
DECLARE target uuid;
BEGIN
  IF p_preset IS NULL OR p_preset NOT IN ('grateful','made-day','campus-kindness') THEN RETURN false; END IF;
  SELECT s.handover_id INTO target FROM equista.return_thanks_state(p_actor,p_claim) s;
  IF target IS NULL THEN RETURN false; END IF;
  INSERT INTO equista.return_thanks (handover_id,preset) VALUES (target,p_preset)
    ON CONFLICT (handover_id) DO NOTHING;
  RETURN true;
END; $$;

CREATE OR REPLACE FUNCTION equista.received_return_thanks(p_actor uuid)
RETURNS TABLE(preset text) LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT t.preset FROM equista.reports r
  JOIN equista.profiles finder ON finder.id = r.owner_id
  JOIN equista.handovers h ON h.found_report_id = r.id AND h.outcome = 'Completed'
  JOIN equista.return_thanks t ON t.handover_id = h.id
  WHERE finder.id = p_actor AND NOT r.hidden
  ORDER BY t.sent_at DESC, t.handover_id LIMIT 20
$$;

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

CREATE OR REPLACE FUNCTION equista.reward_completed_handover() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.reward_policy WHERE enabled) THEN RETURN NEW; END IF;
  INSERT INTO equista.reward_ledger(handover_id, recipient_id, event, points, effective_at)
  SELECT NEW.id, found.owner_id, 'return', 10, NEW.occurred_at
  FROM equista.claims c JOIN equista.reports found ON found.id = c.found_report_id
  WHERE c.id = NEW.claim_id AND c.status = 'Handed over' AND found.kind = 'Found' AND NOT found.held_by_desk
    AND NEW.found_report_id = found.id AND found.status = 'Closed' AND NOT found.hidden
    AND equista.reward_member(found.owner_id, 'Reporter')
    AND equista.reward_member(NEW.custodian_id, 'Custodian')
    AND equista.reward_member(c.claimant_id, 'Reporter')
    AND found.owner_id <> c.claimant_id AND found.owner_id <> NEW.custodian_id
    AND c.claimant_id <> NEW.custodian_id
    AND EXISTS (SELECT 1 FROM equista.audit_events approval
      WHERE approval.subject_type = 'claim' AND approval.subject_id = c.id
        AND approval.action = 'claim_status_changed' AND approval.outcome->>'to' = 'Approved'
        AND approval.actor_id NOT IN (found.owner_id, c.claimant_id))
  ON CONFLICT (handover_id, event) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.review_reward(p_actor uuid, p_handover uuid, p_decision text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  award equista.reward_ledger%ROWTYPE;
  prev text;
  next_state text;
BEGIN
  IF NOT (equista.reward_member(p_actor, 'Custodian') OR equista.reward_member(p_actor, 'Administrator'))
    THEN RETURN 'unavailable'; END IF;
  SELECT l.* INTO award FROM equista.reward_ledger l
    JOIN equista.handovers h ON h.id = l.handover_id JOIN equista.claims c ON c.id = h.claim_id
    WHERE l.handover_id = p_handover AND l.event = 'return'
      AND p_actor NOT IN (l.recipient_id, h.custodian_id, c.claimant_id)
      AND NOT EXISTS (SELECT 1 FROM equista.audit_events a WHERE a.subject_type = 'claim'
        AND a.subject_id = c.id AND a.outcome->>'to' = 'Approved' AND a.actor_id = p_actor)
    FOR UPDATE OF l;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  next_state := CASE p_decision WHEN 'dispute' THEN 'disputed' WHEN 'restore' THEN 'active' WHEN 'reverse' THEN 'reversed' END;
  IF next_state IS NULL THEN RETURN 'invalid'; END IF;
  SELECT r.status INTO prev FROM equista.reward_reviews r WHERE r.handover_id = p_handover;
  prev := coalesce(prev, 'active');
  IF prev = next_state THEN RETURN 'saved'; END IF;
  IF NOT ((prev = 'active' AND next_state = 'disputed') OR
    (prev = 'disputed' AND next_state IN ('active','reversed'))) THEN RETURN 'conflict'; END IF;
  INSERT INTO equista.reward_reviews(handover_id, status) VALUES (p_handover,next_state)
    ON CONFLICT (handover_id) DO UPDATE SET status = EXCLUDED.status;
  IF next_state = 'reversed' THEN
    INSERT INTO equista.reward_ledger(handover_id, recipient_id, event, points, effective_at)
      VALUES (p_handover, award.recipient_id, 'reversal', -award.points, award.effective_at);
  END IF;
  PERFORM set_config('equista.actor_id',p_actor::text,true);
  PERFORM equista.record_audit('reward_review','handover',p_handover,jsonb_build_object('from',prev,'to',next_state));
  RETURN 'saved';
END;
$$;

CREATE FUNCTION equista.set_reward_participation(p_actor uuid, p_opt_in boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_opt_in IS NULL OR NOT equista.reward_member(p_actor,'Reporter') THEN RETURN false; END IF;
  IF p_opt_in THEN
    IF NOT EXISTS (SELECT 1 FROM equista.reward_policy WHERE enabled) THEN RETURN false; END IF;
    INSERT INTO equista.reward_participants(profile_id) VALUES (p_actor) ON CONFLICT (profile_id) DO NOTHING;
  ELSE
    DELETE FROM equista.reward_participants WHERE profile_id = p_actor;
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION equista.reward_dashboard(p_actor uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH bounds AS (
    SELECT date_trunc('month',current_timestamp AT TIME ZONE 'Asia/Colombo') AS m
  ), period AS (
    SELECT m AT TIME ZONE 'Asia/Colombo' AS lo, (m + interval '1 month') AT TIME ZONE 'Asia/Colombo' AS hi,
      to_char(m,'YYYY-MM') AS label FROM bounds
  ), mine AS (
    SELECT count(*)::int AS n FROM equista.reward_ledger l
    LEFT JOIN equista.reward_reviews r USING (handover_id)
    WHERE l.recipient_id = p_actor AND l.event='return' AND coalesce(r.status,'active')='active'
  ), history AS (
    SELECT l.event, l.points, l.recorded_at AS at, l.id, coalesce(r.status,'active') AS status
    FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING (handover_id)
    WHERE l.recipient_id = p_actor ORDER BY l.recorded_at DESC,l.id DESC LIMIT 25
  ), monthly AS (
    SELECT l.recipient_id, count(*)::int AS n FROM equista.reward_ledger l CROSS JOIN period
    LEFT JOIN equista.reward_reviews r ON r.handover_id=l.handover_id
    WHERE l.event='return' AND l.effective_at>=period.lo AND l.effective_at<period.hi
      AND coalesce(r.status,'active')='active'
    GROUP BY l.recipient_id
  ), participants AS (
    SELECT p.alias, m.n*10 AS points, rank() OVER (ORDER BY m.n DESC) AS rank,
      CASE WHEN (SELECT count(*) FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING (handover_id)
        WHERE l.recipient_id=p.profile_id AND l.event='return' AND coalesce(r.status,'active')='active') >= 5
        THEN 'Campus Helper' ELSE 'First Return' END AS badge
    FROM monthly m JOIN equista.reward_participants p ON m.recipient_id=p.profile_id
    WHERE equista.reward_member(p.profile_id,'Reporter')
  ), board AS (
    SELECT count(*) >= 5 AS visible FROM participants
  )
  SELECT CASE WHEN NOT equista.reward_member(p_actor,'Reporter') OR NOT EXISTS (
    SELECT 1 FROM equista.reward_policy WHERE enabled
  ) THEN '{"enabled":false}'::jsonb ELSE jsonb_build_object(
    'enabled', true, 'points', mine.n*10, 'returns', mine.n, 'month', period.label,
    'badges', jsonb_build_array(jsonb_build_object('name','First Return','target',1,'earned',mine.n>=1),
      jsonb_build_object('name','Campus Helper','target',5,'earned',mine.n>=5)),
    'history', coalesce((SELECT jsonb_agg(jsonb_build_object('kind',event,'points',points,'at',at,'status',status)
      ORDER BY at DESC,id DESC) FROM history),'[]'::jsonb),
    'optedIn', EXISTS (SELECT 1 FROM equista.reward_participants WHERE profile_id=p_actor),
    'alias', (SELECT alias FROM equista.reward_participants WHERE profile_id=p_actor),
    'boardVisible',board.visible, 'board', CASE WHEN board.visible THEN coalesce((
      SELECT jsonb_agg(jsonb_build_object('rank',rank,'alias',alias,'points',points,'badge',badge) ORDER BY rank,alias)
      FROM (SELECT * FROM participants ORDER BY rank,alias LIMIT 50) AS published
    ),'[]'::jsonb) ELSE '[]'::jsonb END,
    'campus', jsonb_build_object('returns',(SELECT coalesce(sum(n),0) FROM monthly),'target',30)
  ) END FROM period CROSS JOIN mine CROSS JOIN board
$$;

CREATE TRIGGER handovers_reward AFTER INSERT ON equista.handovers
  FOR EACH ROW WHEN (NEW.outcome = 'Completed') EXECUTE FUNCTION equista.reward_completed_handover();

REVOKE ALL ON FUNCTION equista.return_thanks_state(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.send_return_thanks(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.received_return_thanks(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_campus_watch(uuid, uuid, uuid, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.watch_suggestions(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.dismiss_watch_suggestion(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_member(uuid, equista.account_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_completed_handover() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.review_reward(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.set_reward_participation(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_dashboard(uuid) FROM PUBLIC;
REVOKE ALL ON TABLE equista.return_thanks, equista.campus_watches, equista.dismissed_watch_listings, equista.reward_policy, equista.reward_ledger, equista.reward_reviews, equista.reward_participants FROM PUBLIC;
