-- name: LockContactDataExportSlots :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_contact_export_slots:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: CountUnfinishedContactDataExports :one
SELECT count(*) FROM contact_data_exports WHERE workspace_id = @workspace_id AND status IN ('queued', 'running') AND expires_at > @now;

-- name: CreateContactDataExport :one
INSERT INTO contact_data_exports (id, workspace_id, contact_id, include_internal_notes, include_attachments, storage_key, created_by, created_at, expires_at)
VALUES (@id, @workspace_id, @contact_id, @include_internal_notes, @include_attachments, @storage_key, sqlc.narg(created_by), @now, @expires_at)
RETURNING *;

-- name: ListContactDataExports :many
SELECT * FROM contact_data_exports
WHERE workspace_id = @workspace_id AND contact_id = @contact_id AND expires_at > @now
ORDER BY created_at DESC, id DESC
LIMIT 20;

-- name: GetContactDataExport :one
SELECT * FROM contact_data_exports WHERE workspace_id = @workspace_id AND contact_id = @contact_id AND id = @id AND expires_at > @now;

-- name: ContactDataExportExists :one
SELECT EXISTS (SELECT 1 FROM contact_data_exports WHERE workspace_id = @workspace_id AND id = @id) AS found;

-- name: LockContactDataExportReads :exec
-- Taken by a job before it reads anything: it waits for the redactions and deletions in progress
-- (ShareLockContactDataExportReads), which may have looked for exports before this one was queued.
SELECT pg_advisory_xact_lock(hashtextextended('yuva_contact_export_reads:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: ShareLockContactDataExportReads :exec
SELECT pg_advisory_xact_lock_shared(hashtextextended('yuva_contact_export_reads:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: StartContactDataExport :one
UPDATE contact_data_exports SET status = 'running', error = NULL
WHERE workspace_id = @workspace_id AND id = @id AND status IN ('queued', 'running') AND contact_id IS NOT NULL
RETURNING *;

-- name: FinishContactDataExport :execrows
UPDATE contact_data_exports SET status = 'done', size_bytes = @size_bytes, finished_at = sqlc.arg(now)::timestamptz, expires_at = @expires_at
WHERE workspace_id = @workspace_id AND id = @id AND status = 'running' AND contact_id IS NOT NULL;

-- name: FailContactDataExport :execrows
UPDATE contact_data_exports SET status = 'failed', error = sqlc.arg(error)::text, finished_at = sqlc.arg(now)::timestamptz
WHERE workspace_id = @workspace_id AND id = @id AND status IN ('queued', 'running');

-- A job that was discarded by an older server or killed on its last attempt leaves its export unfinished.
-- name: FailStuckContactDataExports :many
UPDATE contact_data_exports SET status = 'failed', error = 'internal', finished_at = sqlc.arg(now)::timestamptz
WHERE workspace_id = @workspace_id AND status IN ('queued', 'running') AND created_at <= @created_before
RETURNING storage_key;

-- name: DeleteContactDataExport :one
DELETE FROM contact_data_exports WHERE workspace_id = @workspace_id AND contact_id = @contact_id AND id = @id
RETURNING storage_key;

-- name: DeleteContactDataExports :many
DELETE FROM contact_data_exports WHERE workspace_id = @workspace_id AND contact_id = @contact_id
RETURNING storage_key;

-- name: DeleteConversationDataExports :many
-- The exports of everyone the conversations are about or who wrote in them.
DELETE FROM contact_data_exports e
WHERE e.workspace_id = @workspace_id AND (
    e.contact_id IN (SELECT c.contact_id FROM conversations c
                     WHERE c.workspace_id = @workspace_id AND c.id = ANY(@conversation_ids::uuid[]) AND c.draft_of IS NULL)
    OR e.contact_id IN (SELECT m.author_contact_id FROM messages m
                        WHERE m.workspace_id = @workspace_id AND m.conversation_id = ANY(@conversation_ids::uuid[]) AND m.author_contact_id IS NOT NULL))
RETURNING e.storage_key;

-- name: DeleteStaleContactDataExports :many
DELETE FROM contact_data_exports e
WHERE e.workspace_id = @workspace_id AND e.id IN (
    SELECT x.id FROM contact_data_exports x WHERE x.workspace_id = @workspace_id AND (x.expires_at <= @now OR x.contact_id IS NULL) LIMIT @max_rows)
RETURNING e.storage_key;

-- name: ListWorkspaceContactDataExportKeys :many
SELECT storage_key FROM contact_data_exports WHERE workspace_id = @workspace_id;

-- name: GetExportedContact :one
SELECT id, name, attributes, blocked, created_at, updated_at, locale, typed_email, typed_name, last_active_at, client_info, client_info_at
FROM contacts WHERE workspace_id = @workspace_id AND id = @id;

-- name: ListExportedExternalIDs :many
SELECT x.inbox_id, i.name AS inbox_name, x.external_id, x.source, x.created_at
FROM contact_external_ids x
JOIN inboxes i ON i.workspace_id = x.workspace_id AND i.id = x.inbox_id
WHERE x.workspace_id = @workspace_id AND x.contact_id = @contact_id
ORDER BY i.name, x.external_id;

-- name: ListExportedConversations :many
SELECT c.id, c.number, c.subject, i.name AS inbox_name, c.kind, c.channel_kind, c.status, c.spam, c.trashed_at, c.created_at,
       c.last_message_at, c.closed_at, c.rating, c.rating_comment, c.rated_at, c.feedback, c.fields, c.page_url, c.page_title,
       c.latest_page_url, c.latest_page_title, c.latest_page_at, c.split_from_id, c.split_at, c.client_info, c.client_info_at
FROM conversations c
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
WHERE c.workspace_id = @workspace_id AND c.contact_id = @contact_id AND NOT i.personal AND c.draft_of IS NULL
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (c.created_at, c.id) > (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY c.created_at, c.id
LIMIT @lim;

-- name: CountExportOmissions :one
SELECT (SELECT count(*) FROM conversations c
        JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
        WHERE c.workspace_id = @workspace_id AND i.personal AND c.draft_of IS NULL
          AND (c.contact_id = @contact_id OR EXISTS (
              SELECT 1 FROM messages m WHERE m.workspace_id = c.workspace_id AND m.conversation_id = c.id AND m.author_contact_id = @contact_id)))::bigint AS personal_mailbox_conversations,
       (SELECT count(*) FROM messages m
        JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
        JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
        WHERE m.workspace_id = @workspace_id AND c.contact_id = @contact_id AND NOT i.personal AND c.draft_of IS NULL
          AND m.kind = 'forward' AND NOT m.draft)::bigint AS forwards;

-- name: ListExportedMessages :many
SELECT m.id, m.conversation_id, m.kind, m.direction, m.author_type, m.author_contact_id, m.body, m.html, m.created_at, m.redacted_at,
       e.subject AS email_subject, coalesce(e.from_address, '')::text AS from_address, e.to_addresses, e.cc_addresses, e.bcc_addresses
FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
LEFT JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND NOT i.personal AND m.kind = 'message' AND NOT m.draft
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (m.created_at, m.id) > (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY m.created_at, m.id
LIMIT @lim;

-- name: ListExportedParticipationIDs :many
SELECT m.id FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
WHERE m.workspace_id = @workspace_id AND m.author_contact_id = sqlc.arg(contact_id)::uuid AND c.contact_id <> sqlc.arg(contact_id)::uuid
  AND m.kind = 'message' AND NOT m.draft AND NOT i.personal AND c.draft_of IS NULL
ORDER BY m.created_at, m.id;

-- name: ListExportedMessagesByID :many
SELECT m.id, m.conversation_id, m.kind, m.direction, m.author_type, m.author_contact_id, m.body, m.html, m.created_at, m.redacted_at,
       e.subject AS email_subject, coalesce(e.from_address, '')::text AS from_address, e.to_addresses, e.cc_addresses, e.bcc_addresses
FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
LEFT JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id
WHERE m.workspace_id = @workspace_id AND m.id = ANY(@ids::uuid[]) AND NOT i.personal
ORDER BY m.created_at, m.id;

-- name: ListExportedNotes :many
SELECT m.id, m.conversation_id, m.author_type, m.body, m.html, m.created_at, m.redacted_at
FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
WHERE m.workspace_id = @workspace_id AND c.contact_id = @contact_id AND NOT i.personal AND c.draft_of IS NULL
  AND m.kind = 'note' AND NOT m.draft
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (m.created_at, m.id) > (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY m.created_at, m.id
LIMIT @lim;

-- name: ListExportedSubscriptions :many
SELECT l.name AS list_name, l.kind AS list_kind, l.commercial, s.email, s.state, s.source, s.consent_at, s.confirmed_at, s.unsubscribed_at, s.unsubscribe_reason, s.created_at
FROM list_subscriptions s
JOIN mailing_lists l ON l.workspace_id = s.workspace_id AND l.id = s.list_id
WHERE s.workspace_id = @workspace_id AND s.contact_id = @contact_id
ORDER BY s.created_at, s.id;

-- name: ListExportedSuppressions :many
SELECT x.email, x.reason, x.detail, x.scope, x.created_at
FROM email_suppressions x
JOIN contact_emails e ON e.workspace_id = x.workspace_id AND e.email = x.email
WHERE x.workspace_id = @workspace_id AND e.contact_id = @contact_id
ORDER BY x.created_at, x.email;

-- name: ListExportedMailOptOuts :many
SELECT i.name AS inbox_name, o.source, o.created_at
FROM inbox_mail_optouts o
JOIN inboxes i ON i.workspace_id = o.workspace_id AND i.id = o.inbox_id
WHERE o.workspace_id = @workspace_id AND o.contact_id = @contact_id AND NOT i.personal
ORDER BY o.created_at, o.inbox_id;

-- name: ListExportedMailings :many
SELECT d.id, b.name AS broadcast_name, d.email, d.state, d.skip_reason, d.locale, d.created_at, d.sent_at, d.clicked_at, d.replied_at,
       d.unsubscribed_at, d.bounced_at, d.complained_at
FROM broadcast_deliveries d
JOIN broadcasts b ON b.workspace_id = d.workspace_id AND b.id = d.broadcast_id
WHERE d.workspace_id = @workspace_id AND d.contact_id = @contact_id
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (d.created_at, d.id) > (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY d.created_at, d.id
LIMIT @lim;

-- name: ListExportedEnrollments :many
SELECT b.name AS broadcast_name, e.triggered_at, e.state, e.skip_reason
FROM triggered_enrollments e
JOIN broadcasts b ON b.workspace_id = e.workspace_id AND b.id = e.broadcast_id
WHERE e.workspace_id = @workspace_id AND e.contact_id = @contact_id
ORDER BY e.triggered_at, e.broadcast_id;

-- name: ListExportedDiscussionPosts :many
SELECT p.id, p.discussion_id, d.kind AS discussion_kind, d.title, d.page, p.opening, p.body, p.state, p.created_at, p.edited_at
FROM discussion_posts p
JOIN discussions d ON d.workspace_id = p.workspace_id AND d.id = p.discussion_id
WHERE p.workspace_id = @workspace_id AND p.author_contact_id = sqlc.arg(contact_id)::uuid AND p.deleted_at IS NULL
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (p.created_at, p.id) > (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY p.created_at, p.id
LIMIT @lim;

-- name: ListExportedDiscussionVotes :many
SELECT v.post_id, p.discussion_id, d.kind AS discussion_kind, d.title, d.page, v.created_at
FROM discussion_votes v
JOIN discussion_posts p ON p.workspace_id = v.workspace_id AND p.id = v.post_id
JOIN discussions d ON d.workspace_id = p.workspace_id AND d.id = p.discussion_id
WHERE v.workspace_id = @workspace_id AND v.contact_id = sqlc.arg(contact_id)::uuid
ORDER BY v.created_at, v.post_id;

-- name: ListExportedPushDevices :many
SELECT platform, app_id, created_at, updated_at FROM push_devices
WHERE workspace_id = @workspace_id AND contact_id = @contact_id
ORDER BY created_at, id;

-- name: ListExportedSessions :many
SELECT identified, created_at, last_seen_at, expires_at, client_info FROM contact_sessions
WHERE workspace_id = @workspace_id AND contact_id = @contact_id
ORDER BY created_at, id;
