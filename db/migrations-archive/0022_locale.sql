ALTER TABLE equista.profiles
  ADD COLUMN locale text CONSTRAINT profiles_locale_check
    CHECK (locale IN ('en', 'si', 'ta'));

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

REVOKE ALL ON FUNCTION equista.set_profile_locale(uuid, text) FROM PUBLIC;
