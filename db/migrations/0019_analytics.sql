-- Administrator analytics. Read-only aggregates for the analytics page and CSV export.
-- Every breakdown cell with fewer than three items is returned as NULL so that a small group
-- cannot identify a person. The function returns counts, dates and taxonomy names only:
-- no names, emails, evidence, report text or claim identifiers.

CREATE FUNCTION equista.analytics_cell(p_count bigint)
RETURNS integer LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE WHEN p_count < 3 THEN NULL ELSE p_count::integer END
$$;

REVOKE ALL ON FUNCTION equista.analytics_cell(bigint) FROM PUBLIC;

-- Dates are Colombo calendar dates. Ranges are inclusive and capped at a hundred years.
CREATE FUNCTION equista.analytics_summary(p_actor uuid, p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, equista, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM equista.profiles AS actor WHERE actor.id = p_actor AND actor.role = 'Administrator') THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_to - p_from > 36600 THEN
    RAISE EXCEPTION 'Invalid analytics range' USING ERRCODE = '22023';
  END IF;

  RETURN (
    WITH reports_in AS (
      -- Reports created in range, with their current revision's category and zone.
      -- Hidden and cancelled reports are included: they were still reported.
      SELECT report.id, report.kind, report.created_at,
        (report.created_at AT TIME ZONE 'Asia/Colombo')::date AS created_on,
        rev.category_id, rev.zone_id
      FROM equista.reports AS report
      JOIN equista.report_revisions AS rev
        ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
      WHERE (report.created_at AT TIME ZONE 'Asia/Colombo')::date BETWEEN p_from AND p_to
    ),
    totals AS (
      SELECT count(*) AS reports,
        count(*) FILTER (WHERE kind = 'Lost') AS lost,
        count(*) FILTER (WHERE kind = 'Found') AS found
      FROM reports_in
    ),
    -- Return cohort: found reports created in range that have a completed handover.
    -- The unique index on completed handovers means one row per found report at most.
    returned_cohort AS (
      SELECT found.id AS found_id, found.created_at, handover.claim_id, handover.occurred_at
      FROM reports_in AS found
      JOIN equista.handovers AS handover
        ON handover.found_report_id = found.id AND handover.outcome = 'Completed'
      WHERE found.kind = 'Found'
    ),
    returned_total AS (
      SELECT count(*) AS n FROM returned_cohort
    ),
    -- A handover recorded before report creation counts as zero hours.
    timing AS (
      SELECT count(*) AS n,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY hours) AS median_hours,
        percentile_cont(0.9) WITHIN GROUP (ORDER BY hours) AS p90_hours
      FROM (
        SELECT greatest(0, extract(epoch FROM (occurred_at - created_at)) / 3600)::double precision AS hours
        FROM returned_cohort
      ) AS durations
    ),
    -- Claims submitted in range, with whether they were ever approved. Approval history comes
    -- from the append-only audit trail, so a claim approved and later rejected still counts.
    claims_in AS (
      SELECT claim.id, claim.status,
        (claim.status IN ('Approved', 'Handed over') OR EXISTS (
          SELECT 1 FROM equista.audit_events AS event
          WHERE event.subject_type = 'claim' AND event.subject_id = claim.id
            AND event.action = 'claim_status_changed' AND event.outcome->>'to' = 'Approved'
        )) AS was_approved
      FROM equista.claims AS claim
      WHERE (claim.created_at AT TIME ZONE 'Asia/Colombo')::date BETWEEN p_from AND p_to
    ),
    funnel AS (
      SELECT count(*) AS submitted,
        count(*) FILTER (WHERE was_approved) AS approved,
        count(*) FILTER (WHERE status = 'Handed over') AS handed_over,
        count(*) FILTER (WHERE status = 'Rejected') AS rejected,
        count(*) FILTER (WHERE status = 'Withdrawn') AS withdrawn
      FROM claims_in
    ),
    -- Suggestions are match_candidates rows published in range. A return counts as
    -- "after a suggestion" when the claim names a lost report that was already suggested
    -- as a match for that found report before the claim was filed.
    matching AS (
      SELECT
        (SELECT count(*) FROM equista.match_candidates AS candidate
          WHERE (candidate.created_at AT TIME ZONE 'Asia/Colombo')::date BETWEEN p_from AND p_to) AS suggestions,
        (SELECT count(*) FROM returned_cohort AS ret
          JOIN equista.claims AS claim ON claim.id = ret.claim_id
          WHERE claim.lost_report_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM equista.match_candidates AS candidate
              WHERE candidate.lost_id = claim.lost_report_id
                AND candidate.found_id = claim.found_report_id
                AND candidate.created_at <= claim.created_at
            )) AS after_suggestion
    ),
    -- Open items are a snapshot as of now, not limited to the selected range.
    open_items AS (
      SELECT
        count(*) FILTER (WHERE kind = 'Lost') AS lost_old,
        count(*) FILTER (WHERE kind = 'Found') AS found_old
      FROM equista.reports
      WHERE status = 'Open' AND created_at < now() - interval '30 days'
    ),
    pending_old AS (
      SELECT count(*) AS n FROM equista.claims
      WHERE status = 'Pending' AND created_at < now() - interval '30 days'
    ),
    categories AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
          'name', agg.name,
          'lost', equista.analytics_cell(agg.lost),
          'found', equista.analytics_cell(agg.found),
          'total', equista.analytics_cell(agg.total)
        ) ORDER BY agg.total DESC, agg.name), '[]'::jsonb) AS value
      FROM (
        SELECT category.name,
          count(r.id) FILTER (WHERE r.kind = 'Lost') AS lost,
          count(r.id) FILTER (WHERE r.kind = 'Found') AS found,
          count(r.id) AS total
        FROM equista.categories AS category
        LEFT JOIN reports_in AS r ON r.category_id = category.id
        WHERE category.retired_at IS NULL OR r.id IS NOT NULL
        GROUP BY category.id, category.name
      ) AS agg
    ),
    zones AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
          'name', agg.name,
          'lost', equista.analytics_cell(agg.lost)
        ) ORDER BY agg.lost DESC, agg.name), '[]'::jsonb) AS value
      FROM (
        SELECT zone.name, count(r.id) FILTER (WHERE r.kind = 'Lost') AS lost
        FROM equista.zones AS zone
        LEFT JOIN reports_in AS r ON r.zone_id = zone.id
        WHERE zone.retired_at IS NULL OR r.id IS NOT NULL
        GROUP BY zone.id, zone.name
      ) AS agg
    ),
    -- Weeks run Monday to Sunday in Colombo time, from the first report in range to the end.
    week_bounds AS (
      SELECT date_trunc('week', greatest(p_from, coalesce((SELECT min(created_on) FROM reports_in), p_to))::timestamp)::date AS first_week
    ),
    weeks AS (
      SELECT series::date AS week
      FROM week_bounds, generate_series(week_bounds.first_week::timestamp, p_to::timestamp, interval '7 days') AS series
    ),
    returned_by_week AS (
      SELECT date_trunc('week', (handover.occurred_at AT TIME ZONE 'Asia/Colombo'))::date AS week,
        count(*) AS n
      FROM equista.handovers AS handover
      WHERE handover.outcome = 'Completed'
        AND (handover.occurred_at AT TIME ZONE 'Asia/Colombo')::date BETWEEN p_from AND p_to
      GROUP BY 1
    ),
    trend_rows AS (
      SELECT weeks.week,
        count(r.id) FILTER (WHERE r.kind = 'Lost') AS lost,
        count(r.id) FILTER (WHERE r.kind = 'Found') AS found,
        coalesce(max(ret.n), 0) AS returned
      FROM weeks
      LEFT JOIN reports_in AS r ON date_trunc('week', r.created_on::timestamp)::date = weeks.week
      LEFT JOIN returned_by_week AS ret ON ret.week = weeks.week
      GROUP BY weeks.week
    ),
    trend AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
          'week', to_char(trend_rows.week::timestamp, 'YYYY-MM-DD'),
          'lost', equista.analytics_cell(trend_rows.lost),
          'found', equista.analytics_cell(trend_rows.found),
          'returned', equista.analytics_cell(trend_rows.returned)
        ) ORDER BY trend_rows.week), '[]'::jsonb) AS value
      FROM trend_rows
    )
    SELECT jsonb_build_object(
      'range', jsonb_build_object('from', to_char(p_from::timestamp, 'YYYY-MM-DD'), 'to', to_char(p_to::timestamp, 'YYYY-MM-DD'), 'timeZone', 'Asia/Colombo'),
      'generatedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'totals', jsonb_build_object(
        'reports', totals.reports,
        'lost', totals.lost,
        'found', totals.found,
        'returned', returned_total.n,
        'returnRate', round(returned_total.n::numeric / nullif(totals.found, 0), 4),
        'medianHours', CASE WHEN timing.n >= 3 THEN round(timing.median_hours::numeric, 1) END,
        'p90Hours', CASE WHEN timing.n >= 3 THEN round(timing.p90_hours::numeric, 1) END
      ),
      'categories', categories.value,
      'zones', zones.value,
      'trend', trend.value,
      'funnel', jsonb_build_object(
        'submitted', equista.analytics_cell(funnel.submitted),
        'approved', equista.analytics_cell(funnel.approved),
        'handedOver', equista.analytics_cell(funnel.handed_over),
        'rejected', equista.analytics_cell(funnel.rejected),
        'withdrawn', equista.analytics_cell(funnel.withdrawn)
      ),
      'matching', jsonb_build_object(
        'suggestions', equista.analytics_cell(matching.suggestions),
        'returns', returned_total.n,
        'returnsAfterSuggestion', equista.analytics_cell(matching.after_suggestion),
        'share', CASE WHEN returned_total.n >= 3 AND matching.after_suggestion >= 3
          THEN round(matching.after_suggestion::numeric / returned_total.n, 4) END
      ),
      'open', jsonb_build_object(
        'lostOver30Days', equista.analytics_cell(open_items.lost_old),
        'foundOver30Days', equista.analytics_cell(open_items.found_old),
        'pendingClaimsOver30Days', equista.analytics_cell(pending_old.n)
      )
    )
    FROM totals, returned_total, timing, funnel, matching, open_items, pending_old, categories, zones, trend
  );
END;
$$;

REVOKE ALL ON FUNCTION equista.analytics_summary(uuid, date, date) FROM PUBLIC;
