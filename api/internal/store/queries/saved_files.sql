-- name: CreateSavedFile :one
INSERT INTO saved_files (id, workspace_id, canned_reply_id, macro_id, storage_key, filename, content_type, size_bytes, created_at)
VALUES (@id, @workspace_id, sqlc.narg(canned_reply_id), sqlc.narg(macro_id), @storage_key, @filename, @content_type, @size_bytes, @created_at)
RETURNING *;

-- name: ListSavedFiles :many
SELECT * FROM saved_files
WHERE workspace_id = @workspace_id AND (canned_reply_id = ANY(@owner_ids::uuid[]) OR macro_id = ANY(@owner_ids::uuid[]))
ORDER BY created_at, id;

-- name: GetSavedFile :one
SELECT * FROM saved_files
WHERE workspace_id = @workspace_id AND id = @id AND (canned_reply_id = @owner_id::uuid OR macro_id = @owner_id::uuid);

-- name: ListUsableSavedFiles :many
SELECT sqlc.embed(f), coalesce(c.inbox_ids, m.inbox_ids)::uuid[] AS inbox_ids
FROM saved_files f
LEFT JOIN canned_replies c ON c.workspace_id = f.workspace_id AND c.id = f.canned_reply_id
LEFT JOIN macros m ON m.workspace_id = f.workspace_id AND m.id = f.macro_id
WHERE f.workspace_id = @workspace_id AND f.id = ANY(@ids::uuid[])
  AND (m.owner_member_id IS NULL OR m.owner_member_id = sqlc.narg(member_id)::uuid);

-- name: DeleteSavedFile :one
DELETE FROM saved_files
WHERE workspace_id = @workspace_id AND id = @id AND (canned_reply_id = @owner_id::uuid OR macro_id = @owner_id::uuid)
RETURNING storage_key;

-- name: DeleteSavedFilesOf :many
DELETE FROM saved_files
WHERE workspace_id = @workspace_id AND (canned_reply_id = ANY(@owner_ids::uuid[]) OR macro_id = ANY(@owner_ids::uuid[]))
RETURNING storage_key;

-- name: ListWorkspaceSavedFileKeys :many
SELECT storage_key FROM saved_files WHERE workspace_id = @workspace_id;

-- name: LockWorkspaceKey :one
-- A file's insert locks the workspace through its foreign key; taken before the owner's row, the
-- order removing a member keeps.
SELECT id FROM workspaces WHERE id = @id FOR KEY SHARE;

-- name: LockCannedReply :one
SELECT id FROM canned_replies WHERE workspace_id = @workspace_id AND id = @id FOR UPDATE;

-- name: LockMacro :one
SELECT id FROM macros WHERE workspace_id = @workspace_id AND id = @id FOR UPDATE;

-- name: SaveCannedReplyFiles :exec
UPDATE canned_replies SET saved_by_kind = @saved_by_kind, saved_by_member_id = sqlc.narg(saved_by_member_id),
    saved_by_api_key_id = sqlc.narg(saved_by_api_key_id), updated_at = @now
WHERE workspace_id = @workspace_id AND id = @id;

-- name: TouchMacro :exec
UPDATE macros SET updated_at = @now WHERE workspace_id = @workspace_id AND id = @id;

-- name: LockCannedRepliesOnlyIn :many
SELECT id FROM canned_replies WHERE workspace_id = @workspace_id AND inbox_ids = ARRAY[@inbox_id::uuid] ORDER BY id FOR UPDATE;

-- name: LockMacrosOnlyIn :many
SELECT id FROM macros WHERE workspace_id = @workspace_id AND inbox_ids = ARRAY[@inbox_id::uuid] ORDER BY id FOR UPDATE;

-- name: LockMemberRow :many
SELECT id FROM members WHERE workspace_id = @workspace_id AND id = @id FOR UPDATE;

-- name: LockMemberMacros :many
SELECT id FROM macros WHERE workspace_id = @workspace_id AND owner_member_id = @member_id::uuid ORDER BY id FOR UPDATE;
