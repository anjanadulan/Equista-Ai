CREATE TABLE equista.match_feedback (
  candidate_id uuid NOT NULL REFERENCES equista.match_candidates(id),
  actor_id uuid NOT NULL REFERENCES equista.profiles(id),
  lost_id uuid NOT NULL,
  lost_revision integer NOT NULL,
  found_id uuid NOT NULL,
  found_revision integer NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('confirmed', 'rejected')),
  reason text CHECK (reason IS NULL OR (
    verdict = 'rejected' AND reason IN ('different_item', 'wrong_colour', 'wrong_place', 'other')
  )),
  suggestion_rank bigint NOT NULL CHECK (suggestion_rank > 0),
  ranker_version text NOT NULL,
  band text NOT NULL,
  factors jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (candidate_id, actor_id)
);

CREATE FUNCTION equista.save_match_feedback(
  p_actor uuid, p_report uuid, p_candidate uuid, p_verdict text, p_reason text
) RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, equista, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1855627294, 2);
  INSERT INTO equista.match_feedback (
    candidate_id, actor_id, lost_id, lost_revision, found_id, found_revision,
    verdict, reason, suggestion_rank, ranker_version, band, factors
  )
  SELECT id, p_actor, lost_id, lost_revision, found_id, found_revision,
    p_verdict, p_reason, rank, ranker_version,
    CASE WHEN score >= 0.649771 THEN 'Strong' ELSE 'Possible' END, factors
  FROM (
    SELECT pair.*, row_number() OVER (ORDER BY score DESC,
      CASE WHEN lost_id = p_report THEN found_id ELSE lost_id END) AS rank
    FROM equista.active_match_candidates AS pair
    WHERE ((lost_id = p_report AND lost_owner = p_actor)
       OR (found_id = p_report AND found_owner = p_actor))
      AND (pair.id = p_candidate OR NOT EXISTS (
        SELECT 1 FROM equista.match_feedback AS feedback
        WHERE feedback.candidate_id = pair.id AND feedback.actor_id = p_actor
          AND feedback.verdict = 'rejected'
      ))
  ) AS ranked
  WHERE id = p_candidate
  ON CONFLICT (candidate_id, actor_id) DO UPDATE
  SET verdict = excluded.verdict, reason = excluded.reason;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION equista.report_suggestions(p_actor uuid, p_report uuid, p_candidate uuid DEFAULT NULL)
RETURNS TABLE (
  candidate_id uuid, report_revision integer, score numeric, factors jsonb, listing_id uuid,
  kind equista.report_kind, title text, summary text, category_id uuid, category_name text,
  zone_id uuid, zone_name text, event_date date
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
  SELECT pair.id, direction.source_revision, pair.score, pair.factors, listing.id,
    listing.kind, rev.title, rev.safe_summary, category.id, category.name, zone.id, zone.name,
    (rev.event_at AT TIME ZONE 'Asia/Colombo')::date
  FROM equista.active_match_candidates AS pair
  CROSS JOIN LATERAL (VALUES
    (pair.lost_id, pair.lost_revision, pair.lost_owner, pair.found_id, pair.found_revision),
    (pair.found_id, pair.found_revision, pair.found_owner, pair.lost_id, pair.lost_revision)
  ) AS direction(source_id, source_revision, owner_id, listing_id, listing_revision)
  JOIN equista.reports AS listing ON listing.id = direction.listing_id
  JOIN equista.report_revisions AS rev
    ON (rev.report_id, rev.revision) = (direction.listing_id, direction.listing_revision)
  JOIN equista.categories AS category ON category.id = rev.category_id
  JOIN equista.zones AS zone ON zone.id = rev.zone_id
  WHERE (pair.lost_id = p_report OR pair.found_id = p_report)
    AND direction.owner_id = p_actor AND direction.source_id = p_report
    AND (p_candidate IS NULL OR pair.id = p_candidate)
    AND NOT EXISTS (
      SELECT 1 FROM equista.match_feedback AS feedback
      WHERE feedback.candidate_id = pair.id AND feedback.actor_id = p_actor
        AND feedback.verdict = 'rejected'
    )
$$;
CREATE OR REPLACE VIEW equista.active_match_alerts AS
SELECT alert.*, CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.lost_id ELSE pair.found_id END AS report_id,
  rev.title AS listing_title
FROM equista.match_alerts AS alert
JOIN equista.active_match_candidates AS pair ON pair.id = alert.candidate_id
JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) =
  (CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.found_id ELSE pair.lost_id END,
   CASE WHEN alert.recipient_id = pair.lost_owner THEN pair.found_revision ELSE pair.lost_revision END)
WHERE alert.recipient_id IN (pair.lost_owner, pair.found_owner)
  AND NOT EXISTS (
    SELECT 1 FROM equista.match_feedback AS feedback
    WHERE feedback.candidate_id = pair.id AND feedback.actor_id = alert.recipient_id
      AND feedback.verdict = 'rejected'
  );

CREATE VIEW equista.match_feedback_metrics AS
WITH outcomes AS (
  SELECT feedback.*, EXISTS (
    SELECT 1 FROM equista.claims AS claim
    WHERE claim.claimant_id = feedback.actor_id AND claim.found_report_id = feedback.found_id
      AND claim.lost_report_id = feedback.lost_id AND claim.created_at >= feedback.created_at
  ) AS claimed, EXISTS (
    SELECT 1 FROM equista.claims AS claim
    JOIN equista.handovers AS handover ON handover.claim_id = claim.id
    WHERE claim.claimant_id = feedback.actor_id AND claim.found_report_id = feedback.found_id
      AND claim.lost_report_id = feedback.lost_id AND claim.created_at >= feedback.created_at
      AND handover.outcome = 'Completed'
  ) AS handed_over
  FROM equista.match_feedback AS feedback
)
SELECT ranker_version, band, count(*)::integer AS suggestions,
  avg((verdict = 'confirmed')::integer) FILTER (WHERE suggestion_rank = 1) AS precision_at_1,
  avg((verdict = 'confirmed')::integer) FILTER (WHERE suggestion_rank <= 5) AS precision_at_5,
  avg((verdict = 'confirmed')::integer) AS confirmed_rate,
  count(*) FILTER (WHERE claimed)::integer AS claims,
  count(*) FILTER (WHERE handed_over)::integer AS handovers
FROM outcomes GROUP BY ranker_version, band;

CREATE FUNCTION equista.read_match_feedback_metrics(p_actor uuid)
RETURNS SETOF equista.match_feedback_metrics LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT metrics.* FROM equista.match_feedback_metrics AS metrics
  WHERE EXISTS (
    SELECT 1 FROM equista.profiles
    WHERE id = p_actor AND role = 'Administrator' AND deleted_at IS NULL
  )
  ORDER BY ranker_version, band;
$$;

CREATE FUNCTION equista.search_listings_by_photo(p_embedding public.vector, p_category uuid, p_zone uuid)
RETURNS TABLE (
  id uuid, kind equista.report_kind, title text, safe_summary text,
  category_id uuid, category_name text, zone_id uuid, zone_name text, event_date date,
  similarity_band text
)
LANGUAGE sql STABLE
SET search_path = pg_catalog, equista, pg_temp AS $$
  SELECT report.id, report.kind, rev.title, rev.safe_summary, category.id, category.name,
    zone.id, zone.name, (rev.event_at AT TIME ZONE 'Asia/Colombo')::date,
    CASE WHEN (embedding.embedding OPERATOR(public.<=>) p_embedding) <= 0.2
      THEN 'High photo similarity' ELSE 'Possible photo similarity' END
  FROM equista.reports AS report
  JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
  JOIN equista.categories AS category ON category.id = rev.category_id
  JOIN equista.zones AS zone ON zone.id = rev.zone_id
  JOIN equista.report_embeddings AS embedding ON (embedding.report_id, embedding.revision) = (rev.report_id, rev.revision)
  JOIN equista.report_photos AS photo ON (photo.report_id, photo.revision) = (rev.report_id, rev.revision)
  WHERE report.status = 'Open' AND NOT report.hidden AND report.kind = 'Found'
    AND embedding.modality = 'image' AND embedding.model_version = equista.matching_clip_version()
    AND photo.matching_approved AND photo.matching_approval_model = embedding.model_version
    AND (p_category IS NULL OR rev.category_id = p_category)
    AND (p_zone IS NULL OR rev.zone_id = p_zone)
  ORDER BY embedding.embedding OPERATOR(public.<=>) p_embedding, report.id
  LIMIT 24;
$$;

REVOKE ALL ON equista.match_feedback, equista.match_feedback_metrics FROM PUBLIC;
REVOKE ALL ON FUNCTION equista.save_match_feedback(uuid, uuid, uuid, text, text),
  equista.read_match_feedback_metrics(uuid),
  equista.search_listings_by_photo(public.vector, uuid, uuid) FROM PUBLIC;
