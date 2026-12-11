CREATE SCHEMA equista;
REVOKE ALL ON SCHEMA equista FROM PUBLIC;

CREATE TYPE equista.account_role AS ENUM ('Reporter', 'Custodian', 'Administrator');
CREATE TYPE equista.report_kind AS ENUM ('Lost', 'Found');
CREATE TYPE equista.report_status AS ENUM ('Open', 'Closed', 'Cancelled');
CREATE TYPE equista.claim_status AS ENUM ('Pending', 'Approved', 'Rejected', 'Withdrawn', 'Handed over');
CREATE TYPE equista.handover_outcome AS ENUM ('Incomplete', 'Completed');

CREATE TABLE equista.profiles (
  id uuid PRIMARY KEY,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
  role equista.account_role NOT NULL DEFAULT 'Reporter',
  created_at timestamptz NOT NULL DEFAULT now()
);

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
  retired_at timestamptz
);
CREATE UNIQUE INDEX zones_name_unique ON equista.zones (lower(name));

CREATE TABLE equista.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES equista.profiles(id),
  kind equista.report_kind NOT NULL,
  status equista.report_status NOT NULL DEFAULT 'Open',
  hidden boolean NOT NULL DEFAULT false,
  moderation_reason text CHECK (moderation_reason IS NULL OR btrim(moderation_reason) <> ''),
  current_revision integer NOT NULL DEFAULT 1 CHECK (current_revision > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reports_owner_idx ON equista.reports (owner_id);
CREATE INDEX reports_matching_idx ON equista.reports (kind, id, current_revision)
  WHERE status = 'Open' AND NOT hidden;

CREATE TABLE equista.report_revisions (
  report_id uuid NOT NULL REFERENCES equista.reports(id),
  revision integer NOT NULL CHECK (revision > 0),
  category_id uuid NOT NULL REFERENCES equista.categories(id),
  zone_id uuid NOT NULL REFERENCES equista.zones(id),
  event_at timestamptz NOT NULL,
  title text NOT NULL CHECK (btrim(title) <> ''),
  safe_summary text NOT NULL CHECK (btrim(safe_summary) <> ''),
  private_details text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, revision)
);
CREATE INDEX report_revisions_category_idx ON equista.report_revisions (category_id, report_id, revision);

ALTER TABLE equista.reports ADD CONSTRAINT reports_current_revision_fkey
  FOREIGN KEY (id, current_revision) REFERENCES equista.report_revisions (report_id, revision)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE equista.report_photos (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  object_key text NOT NULL UNIQUE CHECK (btrim(object_key) <> ''),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, revision),
  FOREIGN KEY (report_id, revision) REFERENCES equista.report_revisions (report_id, revision)
);

CREATE TABLE equista.claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  found_report_id uuid NOT NULL REFERENCES equista.reports(id),
  lost_report_id uuid REFERENCES equista.reports(id),
  claimant_id uuid NOT NULL REFERENCES equista.profiles(id),
  status equista.claim_status NOT NULL DEFAULT 'Pending',
  linked_lost_verified boolean NOT NULL DEFAULT false,
  decision_reason text CHECK (decision_reason IS NULL OR btrim(decision_reason) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, found_report_id),
  CHECK (lost_report_id IS DISTINCT FROM found_report_id),
  CHECK (NOT linked_lost_verified OR lost_report_id IS NOT NULL)
);
CREATE UNIQUE INDEX claims_one_approval_per_found ON equista.claims (found_report_id) WHERE status = 'Approved';
CREATE UNIQUE INDEX claims_one_approval_per_lost ON equista.claims (lost_report_id)
  WHERE status = 'Approved' AND lost_report_id IS NOT NULL;
CREATE INDEX claims_found_idx ON equista.claims (found_report_id);
CREATE INDEX claims_lost_idx ON equista.claims (lost_report_id) WHERE lost_report_id IS NOT NULL;
CREATE INDEX claims_claimant_idx ON equista.claims (claimant_id);

CREATE TABLE equista.claim_evidence (
  claim_id uuid PRIMARY KEY REFERENCES equista.claims(id),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) > 16),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  key_version integer NOT NULL CHECK (key_version > 0),
  UNIQUE (key_version, nonce)
);
REVOKE ALL ON equista.claim_evidence FROM PUBLIC;

CREATE FUNCTION equista.read_claim_evidence(actor_id uuid, target_claim_id uuid)
RETURNS TABLE (ciphertext bytea, nonce bytea, key_version integer)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista
AS $$
  SELECT evidence.ciphertext, evidence.nonce, evidence.key_version
  FROM equista.claim_evidence AS evidence
  JOIN equista.claims AS claim ON claim.id = evidence.claim_id
  JOIN equista.profiles AS actor ON actor.id = actor_id
  WHERE evidence.claim_id = target_claim_id
    AND (actor.role = 'Custodian' OR (actor.role = 'Reporter' AND claim.claimant_id = actor.id))
$$;
REVOKE ALL ON FUNCTION equista.read_claim_evidence(uuid, uuid) FROM PUBLIC;

CREATE TABLE equista.handovers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL,
  found_report_id uuid NOT NULL,
  custodian_id uuid NOT NULL REFERENCES equista.profiles(id),
  outcome equista.handover_outcome NOT NULL,
  occurred_at timestamptz NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (claim_id, found_report_id) REFERENCES equista.claims (id, found_report_id),
  CHECK (outcome <> 'Incomplete' OR nullif(btrim(note), '') IS NOT NULL)
);
CREATE UNIQUE INDEX handovers_one_completion_per_found ON equista.handovers (found_report_id) WHERE outcome = 'Completed';

CREATE TABLE equista.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES equista.profiles(id),
  action text NOT NULL CHECK (btrim(action) <> ''),
  subject_type text NOT NULL CHECK (subject_type IN ('report', 'claim', 'handover', 'profile')),
  subject_id uuid NOT NULL,
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_subject_idx ON equista.audit_events (subject_type, subject_id, occurred_at DESC);
