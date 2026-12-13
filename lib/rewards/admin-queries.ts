// Only server code supplies actor IDs; the queries also verify current campus staff membership.
export const adminRewardSummaryQuery = `
  SELECT settings.rewards_enabled AS enabled,
    count(l.id) FILTER (WHERE coalesce(r.status, 'active') = 'active')::int AS active,
    count(l.id) FILTER (WHERE r.status = 'disputed')::int AS disputed,
    count(l.id) FILTER (WHERE r.status = 'reversed')::int AS reversed
  FROM equista.settings settings
  LEFT JOIN equista.reward_ledger l ON l.event = 'return'
  LEFT JOIN equista.reward_reviews r USING (handover_id)
  WHERE settings.singleton AND equista.reward_member($1::uuid, 'Administrator')
  GROUP BY settings.rewards_enabled
`

export const adminRewardListQuery = `
  SELECT l.handover_id AS id, CASE WHEN NOT report.hidden THEN report.title END AS title,
    l.effective_at::text AS at, l.points,
    coalesce(r.status, 'active') AS status,
    ($1::uuid NOT IN (l.recipient_id, h.custodian_id, c.claimant_id)
      AND NOT EXISTS (
        SELECT FROM equista.audit_events a
        WHERE a.subject_type = 'claim' AND a.subject_id = c.id
          AND a.outcome->>'to' = 'Approved' AND a.actor_id = $1::uuid
      )) AS "canReview"
  FROM equista.reward_ledger l
  LEFT JOIN equista.reward_reviews r USING (handover_id)
  JOIN equista.handovers h ON h.id = l.handover_id
  JOIN equista.claims c ON c.id = h.claim_id
  LEFT JOIN equista.current_reports report ON report.id = h.found_report_id
  WHERE l.event = 'return' AND equista.reward_member($1::uuid, 'Administrator')
    AND ($2::text IS NULL OR coalesce(r.status, 'active') = $2::text)
  ORDER BY l.effective_at DESC, l.id DESC
  LIMIT $3::int OFFSET $4::int
`

export const adminRewardDecisionQuery = `
  SELECT CASE WHEN equista.reward_member($1::uuid, 'Administrator')
    THEN equista.review_reward($1::uuid,$2::uuid,$3::text)
    ELSE 'unavailable' END AS result
`
