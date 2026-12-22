-- name: LockBroadcastAudiences :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_broadcast_audiences:' || sqlc.arg(inbox_id)::uuid::text, 0));

-- name: CountSavedAudiences :one
SELECT count(*) FROM broadcast_audiences WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: ListSavedAudiences :many
SELECT * FROM broadcast_audiences WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id ORDER BY lower(name), id;

-- name: GetSavedAudience :one
SELECT * FROM broadcast_audiences WHERE workspace_id = @workspace_id AND id = @id;

-- name: CreateSavedAudience :one
INSERT INTO broadcast_audiences (id, workspace_id, inbox_id, name, audience, created_at, updated_at)
VALUES (@id, @workspace_id, @inbox_id, @name, @audience, @now, @now)
RETURNING *;

-- name: UpdateSavedAudience :one
UPDATE broadcast_audiences SET name = COALESCE(sqlc.narg(name)::text, name), audience = COALESCE(sqlc.narg(audience)::jsonb, audience),
    updated_at = @now
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: DeleteSavedAudience :execrows
DELETE FROM broadcast_audiences WHERE workspace_id = @workspace_id AND id = @id;
