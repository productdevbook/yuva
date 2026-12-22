-- ListAiReportInboxes are the inboxes the agent can work in that the viewer sees.
-- name: ListAiReportInboxes :many
SELECT i.id FROM inboxes i
WHERE i.workspace_id = @workspace_id AND i.purpose = 'support' AND ((@all_inboxes::bool AND NOT i.personal) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv WHERE iv.workspace_id = i.workspace_id AND iv.inbox_id = i.id AND iv.viewer_id = @viewer_id::uuid));

-- A draft that was sent is the reply of its run and marked as one of the agent's. A run counts where its conversation
-- is now, as every fact of ReportFacts does: what happened after a move is only for those who see the new inbox.
-- name: AiReportRuns :one
SELECT count(DISTINCT r.conversation_id) FILTER (WHERE r.purpose = 'answer' AND r.outcome = 'answer') AS answered,
    count(*) FILTER (WHERE r.verdict = 'wrong' AND r.purpose IN ('answer', 'draft')) AS marked_wrong,
    count(*) FILTER (WHERE m.ai_draft AND NOT m.draft AND r.draft_edited_at IS NULL) AS sent_unchanged,
    count(*) FILTER (WHERE m.ai_draft AND NOT m.draft AND r.draft_edited_at IS NOT NULL) AS sent_edited,
    count(*) FILTER (WHERE r.draft_discarded_at IS NOT NULL) AS discarded
FROM ai_runs r
JOIN conversations c ON c.workspace_id = r.workspace_id AND c.id = r.conversation_id AND c.trashed_at IS NULL
LEFT JOIN messages m ON m.workspace_id = r.workspace_id AND m.id = r.reply_message_id
WHERE r.workspace_id = @workspace_id AND c.inbox_id = ANY(@inbox_ids::uuid[])
  AND r.created_at >= @since::timestamptz AND r.created_at < @until::timestamptz;

-- AiReportClosedAlone counts the conversations closed after their last answer of the period, before settled, with no
-- member's reply since the close before that answer and neither a reply nor a reopening in the 72 hours after.
-- name: AiReportClosedAlone :one
SELECT count(*) FROM (
    SELECT DISTINCT ON (r.conversation_id) r.conversation_id, r.created_at AS answered_at FROM ai_runs r
    JOIN conversations c ON c.workspace_id = r.workspace_id AND c.id = r.conversation_id AND c.trashed_at IS NULL
    WHERE r.workspace_id = @workspace_id AND c.inbox_id = ANY(@inbox_ids::uuid[]) AND r.purpose = 'answer' AND r.outcome = 'answer'
      AND r.created_at >= @since::timestamptz AND r.created_at < @until::timestamptz
    ORDER BY r.conversation_id, r.created_at DESC) a
JOIN LATERAL (
    SELECT min(x.created_at) AS at FROM messages x
    WHERE x.workspace_id = @workspace_id AND x.conversation_id = a.conversation_id AND x.kind = 'event' AND x.event->>'type' = 'status_changed'
      AND x.event->>'status' = 'closed' AND x.created_at >= a.answered_at) closed ON closed.at <= @settled::timestamptz
LEFT JOIN LATERAL (
    SELECT max(x.created_at) AS at FROM messages x
    WHERE x.workspace_id = @workspace_id AND x.conversation_id = a.conversation_id AND x.kind = 'event' AND x.event->>'type' = 'status_changed'
      AND x.event->>'status' = 'closed' AND x.created_at < a.answered_at) before ON true
WHERE NOT EXISTS (
    SELECT 1 FROM messages x
    WHERE x.workspace_id = @workspace_id AND x.conversation_id = a.conversation_id AND x.created_at <= closed.at + interval '72 hours' AND (
        (x.kind = 'event' AND x.event->>'type' = 'status_changed' AND x.event->>'previous_status' = 'closed' AND x.event->>'status' <> 'closed'
            AND x.created_at > closed.at)
        OR (x.kind = 'message' AND x.direction = 'out' AND NOT x.draft AND (x.author_type = 'member' OR x.sent_by_member_id IS NOT NULL)
            AND x.created_at > coalesce(before.at, '-infinity'))));

-- Many handovers have no run: the customer asked for a person, a limit, a deadline, the mode turned off. The event of each says why.
-- name: AiReportHandovers :many
SELECT (m.event->>'ai_reason')::text AS reason, count(*) AS n FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id AND c.trashed_at IS NULL
WHERE m.workspace_id = @workspace_id AND c.inbox_id = ANY(@inbox_ids::uuid[]) AND m.kind = 'event' AND m.event->>'type' = 'ai_handed_over'
  AND m.created_at >= @since::timestamptz AND m.created_at < @until::timestamptz
GROUP BY 1
ORDER BY n DESC, reason;

-- AiReportRatings splits the ratings by who wrote in the turn that was rated: since the last but one close before it.
-- name: AiReportRatings :one
SELECT count(*) FILTER (WHERE w.team AND r.rating = 'good') AS team_good, count(*) FILTER (WHERE w.team AND r.rating = 'bad') AS team_bad,
    count(*) FILTER (WHERE w.ai AND NOT w.team AND r.rating = 'good') AS ai_good,
    count(*) FILTER (WHERE w.ai AND NOT w.team AND r.rating = 'bad') AS ai_bad
FROM conversations r
LEFT JOIN LATERAL (
    SELECT x.created_at AS at FROM messages x
    WHERE x.workspace_id = r.workspace_id AND x.conversation_id = r.id AND x.kind = 'event' AND x.event->>'type' = 'status_changed'
      AND x.event->>'status' = 'closed' AND x.created_at <= r.rated_at
    ORDER BY x.created_at DESC OFFSET 1 LIMIT 1) before ON true
CROSS JOIN LATERAL (
    SELECT coalesce(bool_or(x.author_type = 'member' OR x.sent_by_member_id IS NOT NULL), false) AS team, coalesce(bool_or(x.author_ai), false) AS ai
    FROM messages x
    WHERE x.workspace_id = r.workspace_id AND x.conversation_id = r.id AND x.kind = 'message' AND x.direction = 'out' AND NOT x.draft
      AND x.created_at > coalesce(before.at, '-infinity') AND x.created_at <= r.rated_at) w
WHERE r.workspace_id = @workspace_id AND r.inbox_id = ANY(@inbox_ids::uuid[]) AND r.rated_at >= @since::timestamptz AND r.rated_at < @until::timestamptz
  AND NOT r.spam AND r.kind <> 'feedback' AND r.trashed_at IS NULL;

-- AiReportCost sums the daily totals three times: by day, by inbox, empty for tests of the key, and by purpose.
-- name: AiReportCost :many
WITH u AS (
    SELECT d.day, d.inbox_id, d.purpose, d.cost_micros FROM ai_usage_daily d
    WHERE d.workspace_id = @workspace_id AND d.day >= @from_day::date AND d.day <= @to_day::date
      AND (sqlc.narg(inbox_id)::uuid IS NULL OR d.inbox_id = sqlc.narg(inbox_id)::uuid)
)
SELECT 'day'::text AS part, u.day::text AS key, sum(u.cost_micros)::bigint AS micros FROM u GROUP BY u.day HAVING sum(u.cost_micros) > 0
UNION ALL
SELECT 'inbox', coalesce(u.inbox_id::text, ''), sum(u.cost_micros)::bigint FROM u GROUP BY u.inbox_id HAVING sum(u.cost_micros) > 0
UNION ALL
SELECT 'purpose', u.purpose, sum(u.cost_micros)::bigint FROM u GROUP BY u.purpose HAVING sum(u.cost_micros) > 0
ORDER BY 1, 2;
