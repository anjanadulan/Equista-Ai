-- Presets only. The sender and recipient come from the verified handover, never from a browser field.
CREATE TABLE equista.return_thanks (
  handover_id uuid PRIMARY KEY REFERENCES equista.handovers(id),
  preset text NOT NULL CHECK (preset IN ('grateful', 'made-day', 'campus-kindness')),
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION equista.return_thanks_state(p_actor uuid, p_claim uuid)
RETURNS TABLE(handover_id uuid, preset text)
LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT h.id, t.preset FROM equista.handovers h
  JOIN equista.claims c ON (c.id, c.found_report_id) = (h.claim_id, h.found_report_id)
  JOIN equista.reports r ON r.id = h.found_report_id
  JOIN equista.profiles actor ON actor.id = c.claimant_id AND actor.role = 'Reporter'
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

CREATE FUNCTION equista.received_return_thanks(p_actor uuid)
RETURNS TABLE(preset text) LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT t.preset FROM equista.reports r
  JOIN equista.profiles finder ON finder.id = r.owner_id AND finder.role = 'Reporter'
  JOIN equista.handovers h ON h.found_report_id = r.id AND h.outcome = 'Completed'
  JOIN equista.return_thanks t ON t.handover_id = h.id
  WHERE finder.id = p_actor AND NOT r.hidden
  ORDER BY t.sent_at DESC, t.handover_id LIMIT 20
$$;

-- One private, optional digest per reporter. No copied titles, timestamps of views, delivery jobs, or push messages.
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
CREATE TABLE equista.dismissed_watch_listings (
  actor_id uuid NOT NULL REFERENCES equista.campus_watches(actor_id) ON DELETE CASCADE,
  report_id uuid NOT NULL REFERENCES equista.reports(id) ON DELETE CASCADE,
  PRIMARY KEY(actor_id, report_id)
);
CREATE INDEX reports_watch_recent_idx ON equista.reports (created_at DESC, id)
  WHERE status = 'Open' AND NOT hidden;

CREATE FUNCTION equista.save_campus_watch(p_actor uuid, p_category uuid, p_zone uuid, p_from integer, p_to integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Reporter' FOR SHARE;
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

CREATE FUNCTION equista.watch_suggestions(p_actor uuid)
RETURNS TABLE(id uuid, title text) LANGUAGE sql STABLE SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT r.id, listing.title FROM equista.campus_watches w
  JOIN equista.profiles viewer ON viewer.id = w.actor_id AND viewer.role = 'Reporter'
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

CREATE FUNCTION equista.dismiss_watch_suggestion(p_actor uuid, p_report uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM 1 FROM equista.campus_watches w JOIN equista.profiles p ON p.id=w.actor_id AND p.role='Reporter'
    WHERE w.actor_id=p_actor FOR UPDATE OF w;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM equista.dismissed_watch_listings WHERE actor_id=p_actor AND report_id=p_report) THEN RETURN true; END IF;
  INSERT INTO equista.dismissed_watch_listings(actor_id,report_id)
    SELECT p_actor,s.id FROM equista.watch_suggestions(p_actor) s WHERE s.id=p_report
    ON CONFLICT DO NOTHING;
  RETURN FOUND;
END; $$;

REVOKE ALL ON equista.return_thanks,equista.campus_watches,equista.dismissed_watch_listings FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.return_thanks_state(uuid,uuid),equista.send_return_thanks(uuid,uuid,text),
  equista.received_return_thanks(uuid),equista.save_campus_watch(uuid,uuid,uuid,integer,integer),
  equista.watch_suggestions(uuid),equista.dismiss_watch_suggestion(uuid,uuid) FROM PUBLIC;
