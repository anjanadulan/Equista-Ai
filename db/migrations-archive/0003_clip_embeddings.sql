CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

CREATE TYPE equista.embedding_modality AS ENUM ('image', 'text');

CREATE TABLE equista.report_embeddings (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  modality equista.embedding_modality NOT NULL,
  model_version text NOT NULL CHECK (btrim(model_version) <> ''),
  embedding public.vector(512) NOT NULL CHECK (public.vector_norm(embedding) > 0),
  photo_revision integer GENERATED ALWAYS AS (CASE WHEN modality = 'image' THEN revision END) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, revision, modality, model_version),
  FOREIGN KEY (report_id, revision) REFERENCES equista.report_revisions (report_id, revision),
  FOREIGN KEY (report_id, photo_revision) REFERENCES equista.report_photos (report_id, revision)
);

CREATE FUNCTION equista.rank_clip(
  source_report_id uuid,
  target_model_version text,
  target_modality equista.embedding_modality,
  max_results integer DEFAULT 10
)
RETURNS TABLE (report_id uuid, revision integer, similarity double precision)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, public
AS $$
  WITH source AS (
    SELECT report.kind, revision.category_id, vector.embedding
    FROM equista.reports AS report
    JOIN equista.report_revisions AS revision
      ON (revision.report_id, revision.revision) = (report.id, report.current_revision)
    JOIN equista.report_embeddings AS vector
      ON (vector.report_id, vector.revision) = (report.id, report.current_revision)
    WHERE report.id = source_report_id AND report.status = 'Open' AND NOT report.hidden
      AND vector.model_version = target_model_version AND vector.modality = target_modality
  )
  SELECT candidate.id, candidate.current_revision, 1 - (vector.embedding <=> source.embedding)
  FROM source
  JOIN equista.report_revisions AS revision ON revision.category_id = source.category_id
  JOIN equista.reports AS candidate
    ON (candidate.id, candidate.current_revision) = (revision.report_id, revision.revision)
  JOIN equista.report_embeddings AS vector
    ON (vector.report_id, vector.revision) = (candidate.id, candidate.current_revision)
  WHERE candidate.kind = CASE source.kind WHEN 'Lost' THEN 'Found'::equista.report_kind ELSE 'Lost'::equista.report_kind END
    AND candidate.status = 'Open' AND NOT candidate.hidden
    AND vector.model_version = target_model_version AND vector.modality = target_modality
  ORDER BY vector.embedding <=> source.embedding, candidate.id
  LIMIT least(greatest(coalesce(max_results, 10), 0), 100)
$$;

REVOKE ALL ON FUNCTION equista.rank_clip(uuid, text, equista.embedding_modality, integer) FROM PUBLIC;
