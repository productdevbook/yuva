-- A client_id already in the target, or in an earlier message of another source, is dropped from
-- the moved message so the target's (conversation, client_id) stays unique.
-- name: MoveMergedMessages :execrows
UPDATE messages m SET conversation_id = @target_id::uuid,
    client_id = CASE
        WHEN m.client_id IS NULL THEN NULL
        WHEN EXISTS (SELECT 1 FROM messages t
                     WHERE t.workspace_id = m.workspace_id AND t.conversation_id = @target_id::uuid AND t.client_id = m.client_id) THEN NULL
        WHEN EXISTS (SELECT 1 FROM messages e
                     WHERE e.workspace_id = m.workspace_id AND e.conversation_id = ANY(@source_ids::uuid[]) AND e.client_id = m.client_id
                       AND (e.created_at, e.id) < (m.created_at, m.id)) THEN NULL
        ELSE m.client_id END
WHERE m.workspace_id = @workspace_id AND m.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedAttachments :exec
UPDATE attachments SET conversation_id = @target_id::uuid
WHERE workspace_id = @workspace_id AND conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedMessageEmails :exec
UPDATE message_emails e SET conversation_id = @target_id::uuid
WHERE e.workspace_id = @workspace_id AND e.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedFeed :exec
UPDATE member_feed f SET conversation_id = @target_id::uuid
WHERE f.workspace_id = @workspace_id AND f.conversation_id = ANY(@source_ids::uuid[]);

-- Leaves each member one unread followed item per conversation: the one that came back from a snooze, else
-- the oldest. A row another transaction is reading, snoozing or waking is left alone.
-- name: DropRepeatedFollowedFeed :many
WITH live AS MATERIALIZED (
    SELECT x.id, x.member_id, x.conversation_id, x.returned_at, x.created_at
    FROM member_feed x
    WHERE x.workspace_id = @workspace_id AND x.conversation_id = ANY(@conversation_ids::uuid[]) AND x.event = 'followed_activity'
      AND x.read_at IS NULL AND x.done_at IS NULL AND x.snoozed_until IS NULL AND NOT x.snooze_until_reply
    FOR UPDATE SKIP LOCKED
), ranked AS (
    SELECT id, row_number() OVER (PARTITION BY member_id, conversation_id ORDER BY returned_at DESC NULLS LAST, created_at, id) AS n FROM live
)
DELETE FROM member_feed f USING ranked r
WHERE f.workspace_id = @workspace_id AND f.id = r.id AND r.n > 1
RETURNING f.member_id;

-- The union keeps an address active, and cc, when any of the conversations has it so.
-- name: UpdateMergedParticipants :exec
UPDATE conversation_participants p SET
    status = CASE WHEN s.active THEN 'active' ELSE p.status END,
    role = CASE WHEN s.cc THEN 'cc' ELSE p.role END
FROM (
    SELECT x.email, bool_or(x.status = 'active') AS active, bool_or(x.role = 'cc') AS cc
    FROM conversation_participants x
    WHERE x.workspace_id = @workspace_id AND x.conversation_id = ANY(@source_ids::uuid[])
    GROUP BY x.email
) s
WHERE p.workspace_id = @workspace_id AND p.conversation_id = @target_id::uuid AND p.email = s.email
  AND ((s.active AND p.status <> 'active') OR (s.cc AND p.role <> 'cc'));

-- Addresses the target lacks join oldest first, at most lim of them.
-- name: AddMergedParticipants :exec
INSERT INTO conversation_participants (workspace_id, conversation_id, email, role, status, created_at)
SELECT @workspace_id::uuid, @target_id::uuid, s.email, CASE WHEN s.cc THEN 'cc' ELSE s.first_role END,
       CASE WHEN s.active THEN 'active' ELSE 'suggested' END, s.created_at
FROM (
    SELECT x.email, bool_or(x.status = 'active') AS active, bool_or(x.role = 'cc') AS cc,
           (array_agg(x.role ORDER BY x.created_at, x.conversation_id))[1]::text AS first_role, min(x.created_at)::timestamptz AS created_at
    FROM conversation_participants x
    WHERE x.workspace_id = @workspace_id AND x.conversation_id = ANY(@source_ids::uuid[])
      AND NOT EXISTS (SELECT 1 FROM conversation_participants t
                      WHERE t.workspace_id = x.workspace_id AND t.conversation_id = @target_id::uuid AND t.email = x.email)
    GROUP BY x.email
) s
ORDER BY s.created_at, s.email
LIMIT @lim
ON CONFLICT DO NOTHING;

-- An outcome for a target and start the target conversation already has stays the target's.
-- name: MoveMergedSLAOutcomes :exec
UPDATE sla_outcomes o SET conversation_id = @target_id::uuid
WHERE o.workspace_id = @workspace_id AND o.conversation_id = ANY(@source_ids::uuid[])
  AND NOT EXISTS (SELECT 1 FROM sla_outcomes t
                  WHERE t.workspace_id = o.workspace_id AND t.conversation_id = @target_id::uuid
                    AND t.target = o.target AND t.started_at = o.started_at)
  AND NOT EXISTS (SELECT 1 FROM sla_outcomes e
                  WHERE e.workspace_id = o.workspace_id AND e.conversation_id = ANY(@source_ids::uuid[])
                    AND e.target = o.target AND e.started_at = o.started_at AND (e.at, e.id) < (o.at, o.id));

-- name: DeleteConversationSLA :exec
DELETE FROM conversation_sla s WHERE s.workspace_id = @workspace_id AND s.conversation_id = @conversation_id;

-- name: MoveMergedIncidentLinks :exec
INSERT INTO status_incident_conversations (workspace_id, incident_id, conversation_id, linked_by_member_id, linked_by_api_key_id, linked_at)
SELECT DISTINCT ON (l.incident_id) l.workspace_id, l.incident_id, @target_id::uuid, l.linked_by_member_id, l.linked_by_api_key_id, l.linked_at
FROM status_incident_conversations l
WHERE l.workspace_id = @workspace_id AND l.conversation_id = ANY(@source_ids::uuid[])
ORDER BY l.incident_id, l.linked_at, l.conversation_id
ON CONFLICT DO NOTHING;

-- name: MoveMergedIdeaLink :exec
UPDATE roadmap_idea_conversations r SET conversation_id = @target_id::uuid
WHERE r.workspace_id = @workspace_id AND r.conversation_id = (
        SELECT s.conversation_id FROM roadmap_idea_conversations s
        WHERE s.workspace_id = @workspace_id AND s.conversation_id = ANY(@source_ids::uuid[])
        ORDER BY s.linked_at, s.conversation_id
        LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM roadmap_idea_conversations t WHERE t.workspace_id = @workspace_id AND t.conversation_id = @target_id::uuid);

-- Issue links move only to a target without its own: at most max_links of them, each issue once.
-- name: MoveMergedIssueLinks :exec
UPDATE issue_links l SET conversation_id = @target_id::uuid
WHERE l.workspace_id = @workspace_id AND l.id IN (
        SELECT f.id FROM issue_links f
        WHERE f.workspace_id = @workspace_id AND f.conversation_id = ANY(@source_ids::uuid[])
          AND NOT EXISTS (SELECT 1 FROM issue_links e
                          WHERE e.workspace_id = f.workspace_id AND e.conversation_id = ANY(@source_ids::uuid[])
                            AND e.issue_id = f.issue_id AND (e.created_at, e.id) < (f.created_at, f.id))
        ORDER BY f.created_at, f.id
        LIMIT @max_links::int)
  AND NOT EXISTS (SELECT 1 FROM issue_links t WHERE t.workspace_id = @workspace_id AND t.conversation_id = @target_id::uuid);

-- name: DeleteMergedIssueLinks :many
DELETE FROM issue_links l WHERE l.workspace_id = @workspace_id AND l.conversation_id = ANY(@source_ids::uuid[])
RETURNING l.issue_id;

-- name: MoveMergedDeliveries :exec
UPDATE broadcast_deliveries d SET conversation_id = @target_id::uuid
WHERE d.workspace_id = @workspace_id AND d.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedNoticeDeliveries :exec
UPDATE status_notice_deliveries d SET conversation_id = @target_id::uuid
WHERE d.workspace_id = @workspace_id AND d.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedMigrationThreads :exec
UPDATE migration_threads t SET conversation_id = @target_id::uuid
WHERE t.workspace_id = @workspace_id AND t.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedRelated :exec
UPDATE conversations c SET related_conversation_id = CASE WHEN c.id = @target_id::uuid THEN NULL ELSE @target_id::uuid END
WHERE c.workspace_id = @workspace_id AND c.related_conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedDiscussion :exec
UPDATE discussions d SET conversation_id = @target_id::uuid
WHERE d.workspace_id = @workspace_id AND d.id = (
        SELECT s.id FROM discussions s
        WHERE s.workspace_id = @workspace_id AND s.conversation_id = ANY(@source_ids::uuid[])
        ORDER BY s.created_at, s.id
        LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM discussions t WHERE t.workspace_id = @workspace_id AND t.conversation_id = @target_id::uuid);

-- name: SetMergedConversationTimes :one
UPDATE conversations c SET last_message_at = sqlc.narg(last_message_at), last_activity_at = greatest(c.last_activity_at, @last_activity_at::timestamptz),
    latest_page_url = sqlc.narg(latest_page_url), latest_page_title = sqlc.narg(latest_page_title), latest_page_at = sqlc.narg(latest_page_at),
    updated_at = @now
WHERE c.workspace_id = @workspace_id AND c.id = @id
RETURNING *;

-- Redirects to a source follow it to the target before the source is deleted, so a chain of
-- merges resolves in one step.
-- name: RetargetConversationRedirects :exec
UPDATE conversation_redirects r SET to_id = @to_id
WHERE r.workspace_id = @workspace_id AND r.to_id = ANY(@from_ids::uuid[]);

-- name: CreateConversationRedirect :exec
INSERT INTO conversation_redirects (from_id, workspace_id, to_id, email_token, from_number, created_at)
VALUES (@from_id, @workspace_id, @to_id, sqlc.narg(email_token), @from_number::bigint, @now);

-- name: GetConversationRedirect :one
SELECT r.to_id FROM conversation_redirects r WHERE r.workspace_id = @workspace_id AND r.from_id = @from_id;

-- name: FindRedirectedConversationByEmailToken :one
SELECT c.* FROM conversation_redirects r
JOIN conversations c ON c.workspace_id = r.workspace_id AND c.id = r.to_id
WHERE r.workspace_id = @workspace_id AND r.email_token = ANY(@tokens::text[]) AND c.inbox_id = @inbox_id AND c.trashed_at IS NULL
ORDER BY (c.contact_id = @contact_id) DESC, r.created_at DESC, r.from_id
LIMIT 1;

-- name: FindRedirectedConversationByEmailTokenAnyInbox :one
SELECT c.* FROM conversation_redirects r
JOIN conversations c ON c.workspace_id = r.workspace_id AND c.id = r.to_id
WHERE r.workspace_id = @workspace_id AND r.email_token = ANY(@tokens::text[]) AND c.trashed_at IS NULL AND c.channel_id IS NOT NULL
ORDER BY r.created_at DESC, r.from_id
LIMIT 1;

-- A reply already finished for one source wins over a pending one, so the target is never sent it twice.
-- name: MoveMergedReplyTargets :many
INSERT INTO linked_reply_targets (workspace_id, reply_id, conversation_id, outcome, reason, finished_at)
SELECT DISTINCT ON (t.reply_id) t.workspace_id, t.reply_id, @target_id::uuid, t.outcome, t.reason, t.finished_at
FROM linked_reply_targets t
WHERE t.workspace_id = @workspace_id AND t.conversation_id = ANY(@source_ids::uuid[])
ORDER BY t.reply_id, t.outcome = 'pending', t.conversation_id
ON CONFLICT DO NOTHING
RETURNING reply_id, outcome;

-- name: MoveMergedSlackThreads :exec
UPDATE slack_threads s SET conversation_id = @target_id::uuid
WHERE s.workspace_id = @workspace_id AND s.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedSlackPosts :exec
UPDATE slack_posts s SET conversation_id = @target_id::uuid
WHERE s.workspace_id = @workspace_id AND s.conversation_id = ANY(@source_ids::uuid[]);

-- Events are re-filed before their deliveries: the update waits for a fan-out that holds an
-- event, so the deliveries it wrote are re-filed too.
-- name: MoveMergedEvents :exec
UPDATE events e SET conversation_id = @target_id::uuid
WHERE e.workspace_id = @workspace_id AND e.conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveMergedWebhookDeliveries :exec
UPDATE webhook_deliveries d SET conversation_id = @target_id::uuid
WHERE d.workspace_id = @workspace_id AND d.conversation_id = ANY(@source_ids::uuid[]);
