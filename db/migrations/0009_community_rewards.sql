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

CREATE FUNCTION equista.reward_member(p_actor uuid, p_role equista.account_role)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM equista.profiles p JOIN neon_auth."user" u ON u.id = p.id
    WHERE p.id = p_actor AND p.role = p_role AND u."emailVerified"
      AND char_length(btrim(u.email)) <= 254
      AND lower(btrim(u.email)) ~ '^[^[:space:]@]+@(student[.]nibm[.]lk|nibm[.]lk)$'
  );
END;
$$;

CREATE FUNCTION equista.reward_completed_handover() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.reward_policy WHERE enabled) THEN RETURN NEW; END IF;
  INSERT INTO equista.reward_ledger(handover_id, recipient_id, event, points, effective_at)
  SELECT NEW.id, found.owner_id, 'return', 10, NEW.occurred_at
  FROM equista.claims c JOIN equista.reports found ON found.id = c.found_report_id
  WHERE c.id = NEW.claim_id AND c.status = 'Handed over' AND found.kind = 'Found'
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
-- AFTER triggers run alphabetically: the existing handovers_apply has finished
-- and the whole handover, report closure, audit and award still commit or roll back together.
CREATE TRIGGER handovers_reward AFTER INSERT ON equista.handovers
  FOR EACH ROW WHEN (NEW.outcome = 'Completed') EXECUTE FUNCTION equista.reward_completed_handover();

-- Manual review affects recognition only, never changes claim/physical custody history.
-- Independent staff hold a credit before reversing. Both the decision and compensating
-- entry commit together. An abandoned review remains excluded from every total.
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

-- The server passes only the freshly authenticated actor. One statement/snapshot for
-- totals, threshold and rows: no cache, mixed-revision disclosure, IDs or claim evidence.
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

REVOKE ALL ON equista.reward_policy, equista.reward_ledger, equista.reward_reviews, equista.reward_participants FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_member(uuid,equista.account_role), equista.reward_completed_handover(),
  equista.review_reward(uuid,uuid,text), equista.set_reward_participation(uuid,boolean), equista.reward_dashboard(uuid) FROM PUBLIC;
