-- The messages, notes and forwards of a conversation that a split may move, oldest first.
-- name: ListSplitMessages :many
SELECT id, kind, direction, author_type, created_at FROM messages
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND kind IN ('message', 'note', 'forward') AND NOT draft
ORDER BY created_at, id;

-- name: GetSplitSubject :one
SELECT subject FROM message_emails WHERE workspace_id = @workspace_id AND message_id = @message_id;

-- What the copy keeps from its source beside what CreateConversation sets; the continuity and push
-- marks so that a moved reply already sent on is not sent again.
-- name: FillSplitConversation :one
UPDATE conversations c SET split_from_id = s.id, split_at = @now::timestamptz, last_message_at = @last_message_at::timestamptz,
    channel_kind = s.channel_kind, team_id = sqlc.narg(team_id)::uuid, fields = s.fields, client_info = s.client_info, client_info_at = s.client_info_at,
    continuity_through = s.continuity_through, continuity_sent_at = s.continuity_sent_at, push_through = s.push_through, push_sent_at = s.push_sent_at
FROM conversations s
WHERE c.workspace_id = @workspace_id AND c.id = @id AND s.workspace_id = @workspace_id AND s.id = @source_id
RETURNING c.*;

-- name: MoveSplitMessages :execrows
UPDATE messages m SET conversation_id = @target_id::uuid
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @source_id AND m.id = ANY(@message_ids::uuid[]);

-- name: MoveSplitAttachments :exec
UPDATE attachments a SET conversation_id = @target_id::uuid
WHERE a.workspace_id = @workspace_id AND a.conversation_id = @source_id AND a.message_id = ANY(@message_ids::uuid[]);

-- name: MoveSplitMessageEmails :exec
UPDATE message_emails e SET conversation_id = @target_id::uuid
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @source_id AND e.message_id = ANY(@message_ids::uuid[]);

-- name: MoveSplitFeed :exec
UPDATE member_feed f SET conversation_id = @target_id::uuid
WHERE f.workspace_id = @workspace_id AND f.conversation_id = @source_id::uuid AND f.message_id = ANY(@message_ids::uuid[]);

-- Slack posts stay with the conversation they link to and are found through their message. An SLA
-- post recorded without one quoted the newest public message of its time.
-- name: NameSplitSlackPosts :exec
UPDATE slack_posts p SET message_id = m.id
FROM messages m
WHERE p.workspace_id = @workspace_id AND p.conversation_id = @source_id AND p.message_id IS NULL AND p.with_content
  AND m.workspace_id = @workspace_id AND m.id = ANY(@message_ids::uuid[]) AND m.id = (
      SELECT lm.id FROM messages lm
      WHERE lm.workspace_id = p.workspace_id AND lm.conversation_id = p.conversation_id AND lm.kind = 'message' AND NOT lm.draft
        AND lm.created_at <= p.created_at
      ORDER BY lm.created_at DESC, lm.id DESC
      LIMIT 1);

-- Events before their deliveries, as in a merge: the update waits for a fan-out that holds an event.
-- name: MoveSplitEvents :exec
UPDATE events e SET conversation_id = @target_id::uuid
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @source_id::uuid AND (e.type LIKE 'message.%' OR e.type LIKE 'draft.%')
  AND e.payload->>'id' = ANY(@message_ids::text[]);

-- name: MoveSplitWebhookDeliveries :exec
UPDATE webhook_deliveries d SET conversation_id = @target_id::uuid
WHERE d.workspace_id = @workspace_id AND d.conversation_id = @source_id::uuid AND (d.event_type LIKE 'message.%' OR d.event_type LIKE 'draft.%')
  AND d.payload::jsonb #>> '{data,message,id}' = ANY(@message_ids::text[]);

-- name: CopySplitReads :exec
INSERT INTO conversation_reads (workspace_id, member_id, conversation_id, last_read_message_id, last_read_at, updated_at)
SELECT r.workspace_id, r.member_id, @target_id::uuid, p.id, p.created_at, @now::timestamptz
FROM conversation_reads r
CROSS JOIN LATERAL (
    SELECT m.id, m.created_at FROM messages m
    WHERE m.workspace_id = r.workspace_id AND m.conversation_id = @target_id::uuid
      AND (m.created_at, m.id) <= (r.last_read_at, r.last_read_message_id)
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 1) p
WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id;

-- A read position on a moved message goes back to the message before it that stayed.
-- name: RewindSplitReads :exec
WITH p AS (
    SELECT r.member_id, x.id, x.created_at
    FROM conversation_reads r
    CROSS JOIN LATERAL (
        SELECT m.id, m.created_at FROM messages m
        WHERE m.workspace_id = r.workspace_id AND m.conversation_id = r.conversation_id AND NOT m.draft
          AND (m.created_at, m.id) <= (r.last_read_at, r.last_read_message_id)
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) x
    WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id AND r.last_read_message_id = ANY(@message_ids::uuid[]))
UPDATE conversation_reads r SET last_read_message_id = p.id, last_read_at = p.created_at
FROM p WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id AND r.member_id = p.member_id;

-- name: DropSplitReads :exec
DELETE FROM conversation_reads r
WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id AND r.last_read_message_id = ANY(@message_ids::uuid[]);

-- name: CopySplitContactRead :exec
WITH p AS (
    INSERT INTO contact_reads (workspace_id, conversation_id, last_read_message_id, last_read_at, updated_at)
    SELECT r.workspace_id, @target_id::uuid, x.id, x.created_at, @now::timestamptz
    FROM contact_reads r
    CROSS JOIN LATERAL (
        SELECT m.id, m.created_at FROM messages m
        WHERE m.workspace_id = r.workspace_id AND m.conversation_id = @target_id::uuid
          AND (m.created_at, m.id) <= (r.last_read_at, r.last_read_message_id)
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) x
    WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id
    RETURNING workspace_id, conversation_id, last_read_at)
UPDATE conversations c SET last_read_by_contact_at = p.last_read_at
FROM p WHERE c.workspace_id = p.workspace_id AND c.id = p.conversation_id;

-- name: RewindSplitContactRead :exec
WITH p AS (
    SELECT x.id, x.created_at
    FROM contact_reads r
    CROSS JOIN LATERAL (
        SELECT m.id, m.created_at FROM messages m
        WHERE m.workspace_id = r.workspace_id AND m.conversation_id = r.conversation_id AND m.kind = 'message' AND NOT m.draft
          AND (m.created_at, m.id) <= (r.last_read_at, r.last_read_message_id)
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) x
    WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id AND r.last_read_message_id = ANY(@message_ids::uuid[]))
UPDATE contact_reads r SET last_read_message_id = p.id, last_read_at = p.created_at
FROM p WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id;

-- name: DropSplitContactRead :exec
DELETE FROM contact_reads r
WHERE r.workspace_id = @workspace_id AND r.conversation_id = @source_id AND r.last_read_message_id = ANY(@message_ids::uuid[]);

-- name: SetSplitContactReadAt :exec
UPDATE conversations c SET last_read_by_contact_at = (
    SELECT r.last_read_at FROM contact_reads r WHERE r.workspace_id = c.workspace_id AND r.conversation_id = c.id)
WHERE c.workspace_id = @workspace_id AND c.id = @source_id AND c.last_read_by_contact_at IS NOT NULL;

-- The latest page goes with the message that brought it, the first one from the contact since it was
-- set; the original then goes back to the page it started on.
-- name: MoveSplitLatestPage :exec
UPDATE conversations c SET
    latest_page_url = CASE WHEN c.id = s.id THEN s.page_url ELSE s.latest_page_url END,
    latest_page_title = CASE WHEN c.id = s.id THEN s.page_title ELSE s.latest_page_title END,
    latest_page_at = CASE WHEN c.id <> s.id THEN s.latest_page_at WHEN s.page_url IS NOT NULL THEN s.created_at END
FROM conversations s
WHERE c.workspace_id = @workspace_id AND c.id IN (@source_id::uuid, @target_id::uuid)
  AND s.workspace_id = @workspace_id AND s.id = @source_id::uuid AND s.latest_page_at IS NOT NULL
  AND @target_id::uuid = (
      SELECT m.conversation_id FROM messages m
      WHERE m.workspace_id = @workspace_id AND m.conversation_id IN (@source_id::uuid, @target_id::uuid)
        AND m.kind = 'message' AND m.direction = 'in' AND m.created_at >= s.latest_page_at
      ORDER BY m.created_at, m.id
      LIMIT 1);

-- name: MarkConversationSplit :one
UPDATE conversations c SET split_at = @now::timestamptz, updated_at = @now::timestamptz,
    last_message_at = (SELECT max(m.created_at) FROM messages m
                       WHERE m.workspace_id = c.workspace_id AND m.conversation_id = c.id AND m.kind = 'message' AND NOT m.draft)
WHERE c.workspace_id = @workspace_id AND c.id = @id
RETURNING *;
