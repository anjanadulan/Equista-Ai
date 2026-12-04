-- Fixed-window counters for sensitive actions. Rows hold only an opaque actor id,
-- an action key and a window start: no report, claim or evidence content.
CREATE TABLE equista.rate_limit_buckets (
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 64),
  window_start timestamptz NOT NULL,
  count integer NOT NULL CHECK (count >= 1),
  PRIMARY KEY (actor_id, action, window_start)
);

-- Deletes windows that ended more than one day ago. Every window is at most one day long,
-- so these rows can no longer affect any decision.
CREATE FUNCTION equista.prune_rate_limit_buckets()
RETURNS bigint LANGUAGE sql SET search_path = pg_catalog, equista, pg_temp AS $$
  WITH removed AS (
    DELETE FROM equista.rate_limit_buckets
    WHERE window_start < clock_timestamp() - interval '1 day'
    RETURNING 1
  )
  SELECT count(*) FROM removed
$$;

-- Returns true and counts the attempt while the window is under its limit; false once it is full.
-- The upsert locks the bucket row, so concurrent calls cannot exceed the limit.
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

REVOKE ALL ON equista.rate_limit_buckets FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.prune_rate_limit_buckets(), equista.consume_rate_limit(uuid,text,integer,interval) FROM PUBLIC;
