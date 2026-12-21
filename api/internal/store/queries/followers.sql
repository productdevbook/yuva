-- The conversation is share-locked, so a move cannot pass between the access check and the row.
-- name: FollowConversation :execrows
INSERT INTO conversation_followers (workspace_id, conversation_id, member_id, created_at)
SELECT c.workspace_id, c.id, m.id, @now
FROM conversations c
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
JOIN members m ON m.workspace_id = c.workspace_id
WHERE c.workspace_id = @workspace_id AND c.id = @conversation_id AND m.id = @member_id
  AND ((m.role IN ('owner', 'admin') AND NOT i.personal) OR EXISTS (
      SELECT 1 FROM member_inbox_access a
      WHERE a.workspace_id = i.workspace_id AND a.inbox_id = i.id AND a.member_id = m.id))
FOR SHARE OF c
ON CONFLICT DO NOTHING;

-- name: FollowBySettings :execrows
INSERT INTO conversation_followers (workspace_id, conversation_id, member_id, created_at)
SELECT c.workspace_id, c.id, m.id, @now
FROM conversations c
JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
JOIN members m ON m.workspace_id = c.workspace_id
WHERE c.workspace_id = @workspace_id AND c.id = @conversation_id
  AND ((m.follow_on_reply AND m.id = sqlc.narg(author_id)::uuid)
       OR (m.follow_on_mention AND m.id = ANY(@mentions::uuid[]) AND m.id IS DISTINCT FROM sqlc.narg(author_id)::uuid))
  AND ((m.role IN ('owner', 'admin') AND NOT i.personal) OR EXISTS (
      SELECT 1 FROM member_inbox_access a
      WHERE a.workspace_id = i.workspace_id AND a.inbox_id = i.id AND a.member_id = m.id))
ON CONFLICT DO NOTHING;

-- name: UnfollowConversation :execrows
DELETE FROM conversation_followers WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND member_id = @member_id;

-- name: ListFollowers :many
SELECT conversation_id, member_id FROM conversation_followers
WHERE workspace_id = @workspace_id AND conversation_id = ANY(@conversation_ids::uuid[])
ORDER BY conversation_id, created_at, member_id;

-- name: KeepConversation :exec
SELECT 1 FROM conversations WHERE workspace_id = @workspace_id AND id = @id FOR KEY SHARE;

-- name: LockFollowers :many
SELECT member_id FROM conversation_followers
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND member_id = ANY(@member_ids::uuid[])
ORDER BY member_id
FOR UPDATE;

-- name: DeleteLostFollows :many
WITH gone AS (
    DELETE FROM conversation_followers f
    USING conversations c, inboxes i, members m
    WHERE f.workspace_id = @workspace_id AND f.member_id = ANY(@member_ids::uuid[])
      AND c.workspace_id = f.workspace_id AND c.id = f.conversation_id
      AND i.workspace_id = c.workspace_id AND i.id = c.inbox_id
      AND m.workspace_id = f.workspace_id AND m.id = f.member_id
      AND NOT ((m.role IN ('owner', 'admin') AND NOT i.personal) OR EXISTS (
          SELECT 1 FROM member_inbox_access a
          WHERE a.workspace_id = i.workspace_id AND a.inbox_id = i.id AND a.member_id = m.id))
    RETURNING f.conversation_id)
SELECT sqlc.embed(c) FROM conversations c
WHERE c.workspace_id = @workspace_id AND c.id IN (SELECT conversation_id FROM gone)
ORDER BY c.id;

-- name: DeleteLostFollowsOfConversation :exec
DELETE FROM conversation_followers f
USING conversations c, inboxes i, members m
WHERE f.workspace_id = @workspace_id AND f.conversation_id = @conversation_id
  AND c.workspace_id = f.workspace_id AND c.id = f.conversation_id
  AND i.workspace_id = c.workspace_id AND i.id = c.inbox_id
  AND m.workspace_id = f.workspace_id AND m.id = f.member_id
  AND NOT ((m.role IN ('owner', 'admin') AND NOT i.personal) OR EXISTS (
      SELECT 1 FROM member_inbox_access a
      WHERE a.workspace_id = i.workspace_id AND a.inbox_id = i.id AND a.member_id = m.id));

-- name: MoveMergedFollowers :exec
INSERT INTO conversation_followers (workspace_id, conversation_id, member_id, created_at)
SELECT f.workspace_id, @target_id::uuid, f.member_id, min(f.created_at)
FROM conversation_followers f
WHERE f.workspace_id = @workspace_id AND f.conversation_id = ANY(@source_ids::uuid[])
GROUP BY f.workspace_id, f.member_id
ON CONFLICT DO NOTHING;
