-- Recognition is projected, not awarded: a review change takes effect on the next read.
-- No change to the ledger, policy version, award trigger or review procedure.
CREATE OR REPLACE FUNCTION equista.reward_level(n integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('key', key, 'next_key', next_key,
    'progress', CASE WHEN next_key IS NULL THEN 0 ELSE greatest(0, n) - floor END,
    'next_at', next_at)
  FROM (VALUES (0,'owlet','scout',2), (2,'scout','guardian',5),
               (5,'guardian','legend',15), (15,'legend',NULL,NULL)) levels(floor,key,next_key,next_at)
  WHERE floor <= greatest(0,n) ORDER BY floor DESC LIMIT 1
$$;

-- The board already orders equal scores by public alias. Follow that same order for
-- the single featured owl. Months with fewer than five eligible contributors stay private.
CREATE OR REPLACE FUNCTION equista.reward_month_winners(lo timestamptz, hi timestamptz)
RETURNS TABLE(month_start date, alias text, n integer)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH scores AS (
    SELECT date_trunc('month', l.effective_at AT TIME ZONE 'Asia/Colombo')::date AS month_start,
      p.alias, count(*)::integer AS n
    FROM equista.reward_ledger l JOIN equista.reward_participants p ON p.profile_id=l.recipient_id
    LEFT JOIN equista.reward_reviews r USING (handover_id)
    WHERE l.event='return' AND coalesce(r.status,'active')='active'
      AND l.effective_at>=lo AND l.effective_at<hi AND equista.reward_member(p.profile_id,'Reporter')
      AND lo=(date_trunc('month',lo AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo')
      AND hi=(date_trunc('month',hi AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo')
      AND hi <= (date_trunc('month',now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo')
    GROUP BY 1,2
  ), ranked AS (
    SELECT scores.*, count(*) OVER (PARTITION BY scores.month_start) AS cohort,
      row_number() OVER (PARTITION BY scores.month_start ORDER BY scores.n DESC,scores.alias) AS position
    FROM scores
  )
  SELECT ranked.month_start, ranked.alias, ranked.n FROM ranked WHERE cohort>=5 AND position=1
$$;

CREATE OR REPLACE FUNCTION equista.reward_badges(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE my_alias text; result jsonb;
  local_month timestamp := date_trunc('month', now() AT TIME ZONE 'Asia/Colombo');
BEGIN
  SELECT alias INTO my_alias FROM equista.reward_participants WHERE profile_id=p_actor;
  IF my_alias IS NULL OR NOT equista.reward_member(p_actor,'Reporter')
     OR NOT EXISTS (SELECT 1 FROM equista.settings WHERE rewards_enabled) THEN RETURN '[]'::jsonb; END IF;
  WITH mine AS MATERIALIZED (
    SELECT l.effective_at AS at, row_number() OVER (ORDER BY l.effective_at,l.id) AS nth,
      found.created_at, (l.effective_at AT TIME ZONE 'Asia/Colombo')::time AS local_time
    FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING(handover_id)
    JOIN equista.handovers h ON h.id=l.handover_id JOIN equista.reports found ON found.id=h.found_report_id
    WHERE l.recipient_id=p_actor AND l.event='return' AND coalesce(r.status,'active')='active'
  ), zones AS (
    SELECT l.recipient_id, rev.zone_id, count(*) AS n, max(l.effective_at) AS reached
    FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING(handover_id)
    JOIN equista.handovers h ON h.id=l.handover_id JOIN equista.reports found ON found.id=h.found_report_id
    JOIN equista.report_revisions rev ON (rev.report_id,rev.revision)=(found.id,found.current_revision)
    JOIN equista.reward_participants p ON p.profile_id=l.recipient_id
    WHERE l.event='return' AND coalesce(r.status,'active')='active' AND equista.reward_member(p.profile_id,'Reporter')
      AND l.effective_at >= local_month AT TIME ZONE 'Asia/Colombo'
      AND l.effective_at < (local_month + interval '1 month') AT TIME ZONE 'Asia/Colombo'
    GROUP BY l.recipient_id,rev.zone_id
  ), leaders AS (
    SELECT zones.*,rank() OVER (PARTITION BY zone_id ORDER BY n DESC) AS place FROM zones
  ), dates AS (
    SELECT min(at) FILTER (WHERE nth=1) AS first_return,
      min(at) FILTER (WHERE nth=5) AS trusted_finder, min(at) FILTER (WHERE nth=25) AS campus_guardian,
      min(at) FILTER (WHERE at BETWEEN created_at AND created_at+interval '24 hours') AS speed_finder,
      min(at) FILTER (WHERE local_time>=TIME '20:00' OR local_time<TIME '06:00') AS night_owl
    FROM mine
  ), earned AS (
    SELECT b.* FROM dates CROSS JOIN LATERAL (VALUES
      (1,'first_return',first_return),(2,'trusted_finder',trusted_finder),(3,'campus_guardian',campus_guardian),
      (4,'speed_finder',speed_finder),(5,'night_owl',night_owl),
      (6,'zone_hero',(SELECT min(reached) FROM leaders WHERE place=1 AND recipient_id=p_actor)),
      (7,'owl_of_month',(SELECT (min(w.month_start)+interval '1 month') AT TIME ZONE 'Asia/Colombo'
        FROM equista.reward_month_winners((SELECT date_trunc('month',min(at) AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo' FROM mine),
             local_month AT TIME ZONE 'Asia/Colombo') w WHERE w.alias=my_alias))
    ) b(ord,key,earned_at)
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('key',key,'earned_at',earned_at) ORDER BY ord)
    FILTER (WHERE earned_at IS NOT NULL),'[]'::jsonb) INTO result FROM earned;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION equista.reward_dashboard(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  local_month timestamp := date_trunc('month', now() AT TIME ZONE 'Asia/Colombo');
  lo timestamptz := local_month AT TIME ZONE 'Asia/Colombo';
  hi timestamptz := (local_month + interval '1 month') AT TIME ZONE 'Asia/Colombo';
  my_alias text; active_count int; dashboard jsonb;
BEGIN
  IF NOT equista.reward_member(p_actor,'Reporter') OR NOT EXISTS (
    SELECT 1 FROM equista.settings WHERE rewards_enabled
  ) THEN RETURN '{"enabled":false}'::jsonb; END IF;
  SELECT alias INTO my_alias FROM equista.reward_participants WHERE profile_id=p_actor;
  SELECT count(*)::int INTO active_count FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING (handover_id)
    WHERE l.recipient_id=p_actor AND l.event='return' AND coalesce(r.status,'active')='active';

  WITH history AS (
    SELECT l.event,l.points,l.recorded_at AS at,l.id,coalesce(r.status,'active') AS status
    FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING (handover_id)
    WHERE l.recipient_id=p_actor ORDER BY l.recorded_at DESC,l.id DESC LIMIT 25
  ), monthly AS (
    SELECT l.recipient_id,count(*)::integer AS n FROM equista.reward_ledger l
    LEFT JOIN equista.reward_reviews r USING (handover_id)
    WHERE l.event='return' AND l.effective_at>=lo AND l.effective_at<hi AND coalesce(r.status,'active')='active'
    GROUP BY l.recipient_id
  ), participants AS (
    SELECT p.profile_id,p.alias,m.n*10 AS points,rank() OVER (ORDER BY m.n DESC) AS rank
    FROM monthly m JOIN equista.reward_participants p ON m.recipient_id=p.profile_id
    WHERE my_alias IS NOT NULL AND equista.reward_member(p.profile_id,'Reporter')
  ), board AS (SELECT count(*) >= 5 AS visible FROM participants)
  SELECT jsonb_build_object('enabled',true,'points',active_count*10,'returns',active_count,'month',to_char(local_month,'YYYY-MM'),
    'optedIn',my_alias IS NOT NULL,'alias',my_alias,'boardVisible',board.visible,
    'board',CASE WHEN board.visible THEN (SELECT jsonb_agg(jsonb_build_object('rank',rank,'alias',alias,'points',points,
       'badge',CASE WHEN (SELECT count(*) FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING (handover_id)
         WHERE l.recipient_id=b.profile_id AND l.event='return' AND coalesce(r.status,'active')='active')>=5
         THEN 'Campus Helper' ELSE 'First Return' END) ORDER BY rank,alias)
      FROM (SELECT * FROM participants ORDER BY rank,alias LIMIT 50) b) ELSE '[]'::jsonb END,
    'campus',jsonb_build_object('returns',(SELECT coalesce(sum(n),0) FROM monthly),'target',30),
    'history',coalesce((SELECT jsonb_agg(jsonb_build_object('kind',event,'points',points,'at',at,'status',status)
        ORDER BY at DESC,id DESC) FROM history),'[]'::jsonb)
  ) INTO dashboard FROM board;
  IF my_alias IS NULL THEN RETURN dashboard; END IF;

  RETURN dashboard || jsonb_build_object('level',equista.reward_level(active_count),'badges',equista.reward_badges(p_actor),
    'thanks_received',(SELECT jsonb_build_object('count',count(*),'presets',jsonb_build_object(
      'grateful',count(*) FILTER(WHERE t.preset='grateful'),
      'made-day',count(*) FILTER(WHERE t.preset='made-day'),
      'campus-kindness',count(*) FILTER(WHERE t.preset='campus-kindness')))
      FROM equista.reward_ledger l LEFT JOIN equista.reward_reviews r USING (handover_id)
      JOIN equista.return_thanks t USING (handover_id)
      JOIN equista.handovers h ON h.id=l.handover_id JOIN equista.reports found ON found.id=h.found_report_id
      WHERE l.recipient_id=p_actor AND l.event='return' AND coalesce(r.status,'active')='active' AND NOT found.hidden),
    'owl_of_month',(SELECT jsonb_build_object('alias',w.alias,'count',w.n) FROM equista.reward_month_winners(
      (local_month-interval '1 month') AT TIME ZONE 'Asia/Colombo',lo) w));
END;
$$;

REVOKE ALL ON FUNCTION equista.reward_month_winners(timestamptz,timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_level(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_badges(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reward_dashboard(uuid) FROM PUBLIC;

-- Keep the helper calls executable by any explicitly provisioned application role
-- that could execute the pre-upgrade dashboard. No PUBLIC, worker or table grants.
DO $acl$
DECLARE role_name name;
BEGIN
  FOR role_name IN
    SELECT DISTINCT rol.rolname
    FROM pg_catalog.pg_proc p
    CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) a
    JOIN pg_catalog.pg_roles rol ON rol.oid = a.grantee
    WHERE p.oid='equista.reward_dashboard(uuid)'::regprocedure
      AND a.privilege_type='EXECUTE' AND rol.oid <> p.proowner
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION equista.reward_level(integer), equista.reward_badges(uuid), equista.reward_month_winners(timestamptz,timestamptz) TO %I',role_name);
  END LOOP;
END;
$acl$;
