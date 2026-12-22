-- name: LockConversationExportSlot :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_conversation_export_slot:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: CountUnfinishedConversationExports :one
SELECT count(*) FROM conversation_exports WHERE workspace_id = @workspace_id AND state IN ('pending', 'running') AND expires_at > @now;

-- name: CreateConversationExport :one
INSERT INTO conversation_exports (id, workspace_id, format, inbox_id, inbox_ids, contact_id, since, until, include_notes, storage_key, created_by, created_at, expires_at)
VALUES (@id, @workspace_id, @format, sqlc.narg(inbox_id), sqlc.narg(inbox_ids)::uuid[], sqlc.narg(contact_id), sqlc.narg(since), sqlc.narg(until),
        @include_notes, @storage_key, sqlc.narg(created_by), @now, @expires_at)
RETURNING *;

-- name: ListSharedViewerInboxIDs :many
SELECT DISTINCT i.id FROM inboxes i
JOIN inbox_viewers iv ON iv.workspace_id = i.workspace_id AND iv.inbox_id = i.id
WHERE i.workspace_id = @workspace_id AND iv.viewer_id = @viewer_id AND NOT i.personal
ORDER BY i.id;

-- A caller limited to inboxes sees the exports made for inboxes it sees.
-- name: ListVisibleConversationExports :many
SELECT e.* FROM conversation_exports e
WHERE e.workspace_id = @workspace_id AND e.expires_at > @now AND (sqlc.narg(id)::uuid IS NULL OR e.id = sqlc.narg(id)::uuid)
  AND (@all_inboxes::bool OR (e.inbox_ids IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM unnest(e.inbox_ids) AS x (inbox_id)
      WHERE NOT EXISTS (
          SELECT 1 FROM inbox_viewers iv
          WHERE iv.workspace_id = e.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = @viewer_id))))
ORDER BY e.created_at DESC, e.id DESC
LIMIT 50;

-- name: ConversationExportExists :one
SELECT EXISTS (SELECT 1 FROM conversation_exports WHERE workspace_id = @workspace_id AND id = @id) AS found;

-- name: StartConversationExport :one
UPDATE conversation_exports SET state = 'running'
WHERE workspace_id = @workspace_id AND id = @id AND state IN ('pending', 'running')
RETURNING *;

-- name: ConversationExportCurrent :one
SELECT EXISTS (
    SELECT 1 FROM conversation_exports
    WHERE workspace_id = @workspace_id AND id = @id AND state = 'running' AND generation = @generation
) AS current;

-- name: FinishConversationExport :execrows
UPDATE conversation_exports SET state = 'done', conversations = @conversations, messages = @messages, size_bytes = @size_bytes,
    finished_at = sqlc.arg(now)::timestamptz, expires_at = @expires_at
WHERE workspace_id = @workspace_id AND id = @id AND state = 'running' AND generation = @generation;

-- name: FailConversationExport :execrows
UPDATE conversation_exports SET state = 'failed', error = sqlc.arg(error)::text, finished_at = sqlc.arg(now)::timestamptz
WHERE workspace_id = @workspace_id AND id = @id AND state IN ('pending', 'running');

-- A job that was discarded by an older server or killed on its last attempt leaves its export unfinished.
-- name: FailStuckConversationExports :many
UPDATE conversation_exports SET state = 'failed', error = 'internal', finished_at = sqlc.arg(now)::timestamptz
WHERE workspace_id = @workspace_id AND state IN ('pending', 'running') AND created_at <= @created_before
RETURNING storage_key;

-- name: DeleteConversationExport :one
DELETE FROM conversation_exports WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- Drafts of new conversations are never exported.
-- name: AnyExportableConversation :one
SELECT EXISTS (
    SELECT 1 FROM conversations WHERE workspace_id = @workspace_id AND id = ANY(@ids::uuid[]) AND draft_of IS NULL
) AS found;

-- Runs before DeleteFinishedConversationExports: an export that finishes between the two is deleted by it.
-- name: RestartConversationExports :exec
UPDATE conversation_exports SET generation = generation + 1 WHERE workspace_id = @workspace_id AND state IN ('pending', 'running');

-- name: DeleteFinishedConversationExports :many
DELETE FROM conversation_exports e
WHERE e.workspace_id = @workspace_id AND e.id IN (
    SELECT x.id FROM conversation_exports x WHERE x.workspace_id = @workspace_id AND x.state IN ('done', 'failed') ORDER BY x.id FOR UPDATE)
RETURNING e.storage_key;

-- name: DeleteExpiredConversationExports :many
DELETE FROM conversation_exports e
WHERE e.workspace_id = @workspace_id AND e.id IN (
    SELECT x.id FROM conversation_exports x WHERE x.workspace_id = @workspace_id AND x.expires_at <= @now ORDER BY x.id LIMIT @max_rows FOR UPDATE)
RETURNING e.storage_key;

-- name: ListWorkspaceConversationExportKeys :many
SELECT storage_key FROM conversation_exports WHERE workspace_id = @workspace_id;

-- name: ListConversationsToExport :many
SELECT c.id, c.number, c.subject, c.inbox_id, i.name AS inbox_name, c.contact_id, ct.name AS contact_name,
       (SELECT coalesce(array_agg(ce.email ORDER BY ce.email), '{}') FROM contact_emails ce
        WHERE ce.workspace_id = c.workspace_id AND ce.contact_id = c.contact_id)::text[] AS contact_emails,
       c.kind, c.channel_kind, c.status, c.priority, c.assignee_id, coalesce(nullif(p.name, ''), p.email, '')::text AS assignee_name,
       c.team_id, coalesce(t.name, '')::text AS team_name,
       (SELECT coalesce(array_agg(l.name ORDER BY l.name), '{}') FROM conversation_labels cl
        JOIN labels l ON l.workspace_id = cl.workspace_id AND l.id = cl.label_id
        WHERE cl.workspace_id = c.workspace_id AND cl.conversation_id = c.id)::text[] AS labels,
       c.created_at, c.last_message_at, c.closed_at, c.rating, c.rating_comment, c.rated_at, c.feedback, c.fields, c.page_url, c.page_title,
       c.latest_page_url, c.latest_page_title, c.latest_page_at, c.split_from_id, c.split_at, c.client_info, c.client_info_at
FROM conversations c
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
JOIN contacts ct ON ct.workspace_id = c.workspace_id AND ct.id = c.contact_id
LEFT JOIN members mb ON mb.workspace_id = c.workspace_id AND mb.id = c.assignee_id
LEFT JOIN people p ON p.id = mb.person_id
LEFT JOIN teams t ON t.workspace_id = c.workspace_id AND t.id = c.team_id
WHERE c.workspace_id = @workspace_id AND NOT i.personal AND NOT c.spam AND c.trashed_at IS NULL AND c.draft_of IS NULL
  AND (sqlc.narg(inbox_ids)::uuid[] IS NULL OR c.inbox_id = ANY(sqlc.narg(inbox_ids)::uuid[]))
  AND (sqlc.narg(contact_id)::uuid IS NULL OR c.contact_id = sqlc.narg(contact_id)::uuid)
  AND ((sqlc.narg(since)::timestamptz IS NULL AND sqlc.narg(until)::timestamptz IS NULL)
       OR EXISTS (
           SELECT 1 FROM messages m
           WHERE m.workspace_id = c.workspace_id AND m.conversation_id = c.id AND m.kind = ANY(@kinds::text[]) AND NOT m.draft
             AND (sqlc.narg(since)::timestamptz IS NULL OR m.created_at >= sqlc.narg(since)::timestamptz)
             AND (sqlc.narg(until)::timestamptz IS NULL OR m.created_at < sqlc.narg(until)::timestamptz))
       OR ((sqlc.narg(since)::timestamptz IS NULL OR c.created_at >= sqlc.narg(since)::timestamptz)
           AND (sqlc.narg(until)::timestamptz IS NULL OR c.created_at < sqlc.narg(until)::timestamptz)
           AND NOT EXISTS (
               SELECT 1 FROM messages m
               WHERE m.workspace_id = c.workspace_id AND m.conversation_id = c.id AND m.kind = ANY(@kinds::text[]) AND NOT m.draft)))
  AND c.number > @after_number
ORDER BY c.number
LIMIT @lim;

-- name: ListMessagesToExport :many
SELECT m.id, m.kind, m.direction, m.author_type, coalesce(m.author_member_id, m.author_contact_id, m.author_api_key_id) AS author_id,
       coalesce(nullif(p.name, ''), p.email, nullif(ct.name, ''), ak.bot_name, ak.name, nullif(m.imported_author ->> 'name', ''), m.imported_author ->> 'address', '')::text AS author_name,
       m.body, m.html, m.created_at, m.redacted_at, e.subject AS email_subject, coalesce(e.from_address, '')::text AS from_address,
       e.to_addresses, e.cc_addresses, e.bcc_addresses
FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
LEFT JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id
LEFT JOIN members mb ON mb.workspace_id = m.workspace_id AND mb.id = m.author_member_id
LEFT JOIN people p ON p.id = mb.person_id
LEFT JOIN contacts ct ON ct.workspace_id = m.workspace_id AND ct.id = m.author_contact_id
LEFT JOIN api_keys ak ON ak.workspace_id = m.workspace_id AND ak.id = m.author_api_key_id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND NOT i.personal AND m.kind = ANY(@kinds::text[]) AND NOT m.draft
  AND NOT c.spam AND c.trashed_at IS NULL AND (sqlc.narg(inbox_ids)::uuid[] IS NULL OR c.inbox_id = ANY(sqlc.narg(inbox_ids)::uuid[]))
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (m.created_at, m.id) > (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY m.created_at, m.id
LIMIT @lim;
