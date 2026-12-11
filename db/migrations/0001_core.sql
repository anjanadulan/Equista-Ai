SET check_function_bodies = off;
-- Core: schema, extension, enum types and the shared workflow, audit and liveness helpers.

CREATE SCHEMA equista;
REVOKE ALL ON SCHEMA equista FROM PUBLIC;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

CREATE TYPE equista.account_role AS ENUM ('Reporter', 'Custodian', 'Administrator');
CREATE TYPE equista.report_kind AS ENUM ('Lost', 'Found');
CREATE TYPE equista.report_status AS ENUM ('Open', 'Closed', 'Cancelled');
CREATE TYPE equista.claim_status AS ENUM ('Pending', 'Approved', 'Rejected', 'Withdrawn', 'Handed over');
CREATE TYPE equista.handover_outcome AS ENUM ('Incomplete', 'Completed');
CREATE TYPE equista.embedding_modality AS ENUM ('image', 'text');
CREATE TYPE equista.matching_state AS ENUM ('queued', 'processing', 'complete', 'failed', 'paused', 'superseded');

-- Singleton operational settings: campus rewards (enabled only after campus approval, never
-- backfilled), report retention windows, and front-desk disposal.
CREATE TABLE equista.settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  rewards_enabled boolean NOT NULL DEFAULT false,
  report_idle_days integer NOT NULL DEFAULT 60 CHECK (report_idle_days > 0),
  reminder_lead_days integer NOT NULL DEFAULT 7 CHECK (reminder_lead_days >= 0),
  photo_grace_days integer NOT NULL DEFAULT 30 CHECK (photo_grace_days >= 0),
  desk_disposal_days integer NOT NULL DEFAULT 90 CHECK (desk_disposal_days BETWEEN 1 AND 36500),
  CHECK (reminder_lead_days < report_idle_days)
);
INSERT INTO equista.settings DEFAULT VALUES;

CREATE FUNCTION equista.actor_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('equista.actor_id', true), '')::uuid $$;

-- The workflow advisory lock: writers that must serialise take this helper.
-- (Push leasing uses a try-lock on key (1855627294, 3) in 0009.)
CREATE FUNCTION equista.lock_workflow_now() RETURNS void
LANGUAGE sql AS $$ SELECT pg_advisory_xact_lock(1855627294, 2) $$;

CREATE FUNCTION equista.lock_workflow() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM equista.lock_workflow_now();
  RETURN NULL;
END;
$$;

CREATE FUNCTION equista.record_audit(action text, subject_type text, subject_id uuid, outcome jsonb)
RETURNS void
LANGUAGE sql
AS $$
  INSERT INTO equista.audit_events (actor_id, action, subject_type, subject_id, outcome)
  VALUES (equista.actor_id(), action, subject_type, subject_id, outcome)
$$;

CREATE FUNCTION equista.reject_history_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% history is append-only', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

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

REVOKE ALL ON FUNCTION equista.actor_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.lock_workflow() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.record_audit(text, text, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.reject_history_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.guard_live_profile() FROM PUBLIC;

-- Privileges: no PUBLIC access to anything in this file.
REVOKE ALL ON FUNCTION equista.lock_workflow_now() FROM PUBLIC;
REVOKE ALL ON TABLE equista.settings FROM PUBLIC;
