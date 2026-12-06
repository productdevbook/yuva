-- name: InsertFeedItems :exec
INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, message_id, actor, created_at, read_at)
SELECT u.id, @workspace_id, u.member_id, @event, @conversation_id, sqlc.narg(message_id), @actor, @now,
    CASE WHEN sqlc.narg(message_id)::uuid IS NOT NULL AND r.last_read_at >= @now THEN r.last_read_at END
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@member_ids::uuid[]) AS member_id) u
LEFT JOIN conversation_reads r
    ON r.workspace_id = @workspace_id AND r.member_id = u.member_id AND r.conversation_id = @conversation_id
WHERE sqlc.narg(message_id)::uuid IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM member_feed x
    WHERE x.workspace_id = @workspace_id AND x.member_id = u.member_id AND x.conversation_id = @conversation_id
      AND x.event = @event AND x.message_id IS NULL AND x.read_at IS NULL)
ON CONFLICT (workspace_id, member_id, message_id, event) WHERE message_id IS NOT NULL DO NOTHING;

-- name: ListFeed :many
SELECT f.id, f.event, f.conversation_id, f.message_id, f.actor, f.created_at, (f.read_at IS NOT NULL)::bool AS read,
       coalesce(left(m.body, 1000), '')::text AS body, coalesce(m.kind, '')::text AS message_kind
FROM member_feed f
JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
LEFT JOIN messages m ON m.workspace_id = f.workspace_id AND m.id = f.message_id AND m.redacted_at IS NULL
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id
  AND (NOT @only_unread::bool OR f.read_at IS NULL)
  AND (cardinality(@events::text[]) = 0 OR f.event = ANY(@events::text[]))
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = c.workspace_id AND pmb.id = c.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = c.workspace_id AND iv.inbox_id = c.inbox_id AND iv.viewer_id = @member_id))
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (f.created_at, f.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY f.created_at DESC, f.id DESC
LIMIT @lim;

-- name: CountUnreadFeed :one
SELECT count(*) FROM member_feed f
JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.read_at IS NULL
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = c.workspace_id AND pmb.id = c.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = c.workspace_id AND iv.inbox_id = c.inbox_id AND iv.viewer_id = @member_id));

-- name: MarkFeedRead :execrows
UPDATE member_feed f SET read_at = @now
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.read_at IS NULL
  AND (@every::bool OR f.id = ANY(@ids::uuid[]) OR f.conversation_id = sqlc.narg(conversation_id)::uuid);

-- name: MarkFeedReadUpTo :exec
UPDATE member_feed SET read_at = @now
WHERE workspace_id = @workspace_id AND member_id = @member_id AND conversation_id = @conversation_id
  AND read_at IS NULL AND (created_at <= @up_to OR message_id IS NULL OR event = 'scheduled_send_failed');

-- name: DeleteOldFeed :execrows
DELETE FROM member_feed WHERE workspace_id = @workspace_id AND created_at < @before;
