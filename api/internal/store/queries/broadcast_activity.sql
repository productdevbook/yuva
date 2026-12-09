-- name: InsertBroadcastActivity :one
WITH a AS (
    INSERT INTO broadcast_activity (id, workspace_id, broadcast_id, kind, actor, member_id, api_key_id, via, body, detail, created_at)
    VALUES (@id, @workspace_id, @broadcast_id, @kind, @actor, sqlc.narg(member_id), sqlc.narg(api_key_id), sqlc.narg(via), @body, @detail, @now)
    RETURNING *)
SELECT a.id, a.workspace_id, a.broadcast_id, a.kind, a.actor, a.member_id, a.api_key_id, a.via, a.body, a.detail, a.created_at,
       coalesce(p.name, ak.bot_name, ak.name, '')::text AS actor_name
FROM a
LEFT JOIN members m ON m.workspace_id = a.workspace_id AND m.id = a.member_id
LEFT JOIN people p ON p.id = m.person_id
LEFT JOIN api_keys ak ON ak.workspace_id = a.workspace_id AND ak.id = a.api_key_id;

-- name: ListBroadcastActivity :many
SELECT a.id, a.workspace_id, a.broadcast_id, a.kind, a.actor, a.member_id, a.api_key_id, a.via, a.body, a.detail, a.created_at,
       coalesce(p.name, ak.bot_name, ak.name, '')::text AS actor_name
FROM broadcast_activity a
LEFT JOIN members m ON m.workspace_id = a.workspace_id AND m.id = a.member_id
LEFT JOIN people p ON p.id = m.person_id
LEFT JOIN api_keys ak ON ak.workspace_id = a.workspace_id AND ak.id = a.api_key_id
WHERE a.workspace_id = @workspace_id AND a.broadcast_id = @broadcast_id
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (a.created_at, a.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY a.created_at DESC, a.id DESC
LIMIT @lim;

-- name: LockBroadcastActivity :one
SELECT * FROM broadcast_activity WHERE workspace_id = @workspace_id AND broadcast_id = @broadcast_id AND id = @id FOR UPDATE;

-- name: DeleteBroadcastActivity :exec
DELETE FROM broadcast_activity WHERE workspace_id = @workspace_id AND id = @id;

-- name: GetMemberName :one
SELECT p.name FROM members m JOIN people p ON p.id = m.person_id WHERE m.workspace_id = @workspace_id AND m.id = @id;
