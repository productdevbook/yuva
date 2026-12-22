-- name: CreateCannedReply :one
INSERT INTO canned_replies (id, workspace_id, shortcut, title, body, inbox_ids, saved_by_kind, saved_by_member_id, saved_by_api_key_id, created_at, updated_at)
VALUES (@id, @workspace_id, @shortcut, @title, @body, @inbox_ids::uuid[], @saved_by_kind, sqlc.narg(saved_by_member_id), sqlc.narg(saved_by_api_key_id), @now, @now)
RETURNING *;

-- name: GetCannedReply :one
SELECT * FROM canned_replies WHERE workspace_id = $1 AND id = $2;

-- name: ListCannedReplies :many
SELECT * FROM canned_replies WHERE workspace_id = $1 ORDER BY shortcut;

-- name: UpdateCannedReply :one
UPDATE canned_replies SET shortcut = @shortcut, title = @title, body = @body,
    inbox_ids = coalesce(sqlc.narg(inbox_ids)::uuid[], inbox_ids),
    saved_by_kind = CASE WHEN @resaved::bool THEN sqlc.narg(saved_by_kind)::text ELSE saved_by_kind END,
    saved_by_member_id = CASE WHEN @resaved::bool THEN sqlc.narg(saved_by_member_id)::uuid ELSE saved_by_member_id END,
    saved_by_api_key_id = CASE WHEN @resaved::bool THEN sqlc.narg(saved_by_api_key_id)::uuid ELSE saved_by_api_key_id END, updated_at = @now
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: DeleteCannedReply :execrows
DELETE FROM canned_replies WHERE workspace_id = $1 AND id = $2;

-- name: DeleteCannedRepliesOnlyIn :exec
DELETE FROM canned_replies WHERE workspace_id = @workspace_id AND inbox_ids = ARRAY[@inbox_id::uuid];

-- name: StripInboxFromCannedReplies :exec
UPDATE canned_replies SET inbox_ids = array_remove(inbox_ids, @inbox_id::uuid), updated_at = @now
WHERE workspace_id = @workspace_id AND @inbox_id::uuid = ANY (inbox_ids);

-- name: CannedReplySentByRule :one
SELECT EXISTS (
    SELECT 1 FROM automation_rules
    WHERE workspace_id = @workspace_id
      AND actions @> jsonb_build_array(jsonb_build_object('type', 'send_reply', 'canned_reply_id', @canned_reply_id::uuid))
)::bool;
