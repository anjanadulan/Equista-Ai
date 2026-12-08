SET check_function_bodies = off;
-- Identity: profiles (roles, locale, soft deletion) and the append-only audit trail.

CREATE TABLE equista.profiles (
  id uuid PRIMARY KEY,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
  role equista.account_role NOT NULL DEFAULT 'Reporter',
  created_at timestamptz NOT NULL DEFAULT now(),
  role_revision integer NOT NULL DEFAULT 1,
  deleted_at timestamptz,
  locale text CONSTRAINT profiles_locale_check CHECK (locale IN ('en', 'si', 'ta')),
  CONSTRAINT deleted_profile_name CHECK (deleted_at IS NULL OR display_name = 'Deleted user')
);

CREATE TABLE equista.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES equista.profiles(id),
  action text NOT NULL CHECK (btrim(action) <> ''),
  subject_type text NOT NULL CHECK (subject_type IN ('report', 'claim', 'handover', 'profile', 'category', 'zone')),
  subject_id uuid NOT NULL,
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_subject_idx ON equista.audit_events (subject_type, subject_id, occurred_at DESC);

CREATE FUNCTION equista.audit_role_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM equista.record_audit('role_changed', 'profile', NEW.id,
    jsonb_build_object('from', OLD.role, 'to', NEW.role));
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.bump_profile_role_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.role_revision := OLD.role_revision + 1;
  RETURN NEW;
END;
$$;

CREATE FUNCTION equista.set_profile_locale(p_actor uuid, p_locale text)
RETURNS boolean LANGUAGE sql SET search_path = pg_catalog, equista, pg_temp AS $$
  WITH updated AS (
    UPDATE equista.profiles
    SET locale = p_locale
    WHERE id = p_actor AND deleted_at IS NULL AND p_locale IN ('en', 'si', 'ta')
    RETURNING id
  )
  SELECT EXISTS (SELECT 1 FROM updated)
$$;

CREATE FUNCTION equista.staff_directory(p_actor uuid)
RETURNS TABLE (id uuid, display_name text, role equista.account_role, role_revision integer, email text)
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.profiles AS actor WHERE actor.id = p_actor AND actor.role = 'Administrator') THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT profile.id, profile.display_name, profile.role, profile.role_revision, lower(btrim(identity.email))
  FROM equista.profiles AS profile
  JOIN neon_auth."user" AS identity ON identity.id = profile.id
  WHERE identity."emailVerified" AND char_length(btrim(identity.email)) <= 254
    AND lower(btrim(identity.email)) ~ '^[^[:space:]@]+@(student[.]nibm[.]lk|nibm[.]lk)$';
END;
$$;

CREATE FUNCTION equista.assign_staff_role(
  p_actor uuid, p_target uuid, p_role equista.account_role, p_expected_revision integer
) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp
AS $$
DECLARE
  target_revision integer;
BEGIN
  PERFORM equista.lock_workflow_now();
  PERFORM 1 FROM equista.profiles WHERE id = p_actor AND role = 'Administrator' FOR SHARE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF p_actor = p_target THEN RETURN 'conflict'; END IF;
  IF p_role IS NULL THEN RETURN 'invalid'; END IF;
  IF NOT EXISTS (SELECT 1 FROM equista.staff_directory(p_actor) WHERE id = p_target) THEN RETURN 'unavailable'; END IF;
  SELECT role_revision INTO target_revision FROM equista.profiles WHERE id = p_target FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF target_revision IS DISTINCT FROM p_expected_revision THEN RETURN 'conflict'; END IF;

  PERFORM set_config('equista.actor_id', p_actor::text, true);
  UPDATE equista.profiles SET role = p_role WHERE id = p_target AND role <> p_role;
  RETURN 'saved';
END;
$$;

CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON equista.audit_events
  FOR EACH ROW EXECUTE FUNCTION equista.reject_history_change();
CREATE TRIGGER profiles_audit_role AFTER UPDATE OF role ON equista.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION equista.audit_role_change();
CREATE TRIGGER profiles_role_revision BEFORE UPDATE OF role ON equista.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION equista.bump_profile_role_revision();

REVOKE ALL ON FUNCTION equista.audit_role_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.bump_profile_role_revision() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.set_profile_locale(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.staff_directory(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.assign_staff_role(uuid, uuid, equista.account_role, integer) FROM PUBLIC;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON TABLE equista.audit_events FROM PUBLIC;
REVOKE ALL ON TABLE equista.profiles FROM PUBLIC;
