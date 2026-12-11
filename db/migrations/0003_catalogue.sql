SET check_function_bodies = off;
-- Catalogue: report categories, campus zones with map shapes and adjacency, and desk locations.

CREATE TABLE equista.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  retired_at timestamptz
);
CREATE UNIQUE INDEX categories_name_unique ON equista.categories (lower(name));

CREATE TABLE equista.zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  retired_at timestamptz,
  map_shape_id text,
  CONSTRAINT zone_map_shape_known CHECK (map_shape_id IN (
    'library', 'canteen', 'auditorium', 'car-park', 'lecture-a', 'lecture-b', 'security', 'sports'
  ))
);
CREATE UNIQUE INDEX zones_name_unique ON equista.zones (lower(name));
CREATE UNIQUE INDEX zones_active_map_shape_unique ON equista.zones (map_shape_id)
  WHERE retired_at IS NULL AND map_shape_id IS NOT NULL;

CREATE TABLE equista.zone_adjacency (
  zone_a uuid NOT NULL REFERENCES equista.zones(id) ON DELETE CASCADE,
  zone_b uuid NOT NULL REFERENCES equista.zones(id) ON DELETE CASCADE,
  PRIMARY KEY (zone_a, zone_b),
  CHECK (zone_a < zone_b)
);

CREATE TABLE equista.desk_locations (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  retired_at timestamptz
);
CREATE UNIQUE INDEX desk_location_active_name ON equista.desk_locations (lower(name)) WHERE retired_at IS NULL;

CREATE OR REPLACE FUNCTION equista.manage_taxonomy(p_actor uuid, p_kind text, p_id uuid, p_action text, p_name text)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  subject text;
  previous_name text;
  previous_retired_at timestamptz;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Administrator' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  subject := CASE p_kind WHEN 'categories' THEN 'category' WHEN 'zones' THEN 'zone' END;
  IF subject IS NULL OR p_id IS NULL OR p_action IS NULL
    OR p_action NOT IN ('create', 'rename', 'retire') THEN
    RETURN 'invalid';
  END IF;
  p_name := btrim(p_name);
  IF p_action <> 'retire' AND (p_name IS NULL OR char_length(p_name) NOT BETWEEN 1 AND 45) THEN
    RETURN 'invalid';
  END IF;

  EXECUTE format('SELECT name, retired_at FROM equista.%I WHERE id = $1', p_kind)
    INTO previous_name, previous_retired_at USING p_id;
  IF p_action = 'create' THEN
    IF previous_name IS NOT NULL THEN
      IF previous_name = p_name THEN RETURN 'saved'; END IF;
      RETURN 'conflict';
    END IF;
    EXECUTE format('INSERT INTO equista.%I (id, slug, name) VALUES ($1, $1::text, $2)', p_kind)
      USING p_id, p_name;
  ELSE
    IF previous_name IS NULL THEN RETURN 'unavailable'; END IF;
    IF p_action = 'rename' THEN
      IF previous_name = p_name THEN RETURN 'saved'; END IF;
      EXECUTE format('UPDATE equista.%I SET name = $2 WHERE id = $1', p_kind) USING p_id, p_name;
    ELSE
      IF previous_retired_at IS NOT NULL THEN RETURN 'saved'; END IF;
      EXECUTE format('UPDATE equista.%I SET retired_at = now() WHERE id = $1', p_kind) USING p_id;
    END IF;
  END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('taxonomy_' || p_action, subject, p_id,
    jsonb_build_object('active', p_action <> 'retire' AND previous_retired_at IS NULL));
  RETURN 'saved';
EXCEPTION WHEN unique_violation THEN
  RETURN 'duplicate';
END;
$$;

CREATE FUNCTION equista.manage_desk_location(p_actor uuid, p_location uuid, p_action text, p_name text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor
    AND role IN ('Custodian', 'Administrator') AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  p_name := btrim(p_name);
  IF p_location IS NULL OR p_action IS NULL OR p_action NOT IN ('add', 'rename', 'retire')
    OR (p_action <> 'retire' AND (p_name IS NULL OR char_length(p_name) NOT BETWEEN 1 AND 100)) THEN
    RETURN 'invalid';
  END IF;

  IF p_action = 'add' THEN
    INSERT INTO equista.desk_locations (id, name) VALUES (p_location, p_name)
    ON CONFLICT (id) DO NOTHING;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM equista.desk_locations WHERE id = p_location AND name = p_name AND retired_at IS NULL)
        THEN RETURN 'saved'; END IF;
      RETURN 'unavailable';
    END IF;
  ELSIF p_action = 'rename' THEN
    UPDATE equista.desk_locations SET name = p_name WHERE id = p_location AND retired_at IS NULL;
    IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  ELSE
    UPDATE equista.desk_locations SET retired_at = clock_timestamp() WHERE id = p_location AND retired_at IS NULL;
    IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  END IF;
  RETURN 'saved';
EXCEPTION WHEN unique_violation THEN
  RETURN 'duplicate';
END;
$$;

CREATE FUNCTION equista.set_zone_map_shape(p_actor uuid, p_zone uuid, p_shape text)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  previous_shape text;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor
    AND role = 'Administrator' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  SELECT map_shape_id INTO previous_shape FROM equista.zones
    WHERE id = p_zone AND retired_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF previous_shape IS NOT DISTINCT FROM p_shape THEN RETURN 'saved'; END IF;

  UPDATE equista.zones SET map_shape_id = p_shape WHERE id = p_zone;
  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('zone_map_shape_changed', 'zone', p_zone,
    jsonb_build_object('from', previous_shape, 'to', p_shape));
  RETURN 'saved';
EXCEPTION
  WHEN unique_violation THEN RETURN 'duplicate';
  WHEN check_violation THEN RETURN 'invalid';
END;
$$;

CREATE FUNCTION equista.set_zone_neighbour(
  p_actor uuid, p_zone uuid, p_neighbour uuid, p_adjacent boolean
)
RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  first_zone uuid := least(p_zone, p_neighbour);
  second_zone uuid := greatest(p_zone, p_neighbour);
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor
    AND role = 'Administrator' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  IF p_zone IS NULL OR p_neighbour IS NULL OR p_zone = p_neighbour OR p_adjacent IS NULL THEN
    RETURN 'invalid';
  END IF;
  PERFORM 1 FROM equista.zones WHERE id = p_zone AND retired_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  PERFORM 1 FROM equista.zones WHERE id = p_neighbour
    AND (NOT p_adjacent OR retired_at IS NULL) FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  -- The scorer normalizes both directions to the same ordered pair.
  IF p_adjacent THEN
    INSERT INTO equista.zone_adjacency (zone_a, zone_b) VALUES (first_zone, second_zone)
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM equista.zone_adjacency WHERE (zone_a, zone_b) = (first_zone, second_zone);
  END IF;
  IF NOT FOUND THEN RETURN 'saved'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  PERFORM equista.record_audit('zone_adjacency_changed', 'zone', p_zone,
    jsonb_build_object('neighbour_id', p_neighbour, 'adjacent', p_adjacent));
  RETURN 'saved';
END;
$$;

REVOKE ALL ON FUNCTION equista.manage_taxonomy(uuid, text, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.manage_desk_location(uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.set_zone_map_shape(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.set_zone_neighbour(uuid, uuid, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON TABLE equista.zone_adjacency FROM PUBLIC;
REVOKE ALL ON TABLE equista.desk_locations FROM PUBLIC;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON TABLE equista.categories FROM PUBLIC;
REVOKE ALL ON TABLE equista.zones FROM PUBLIC;
