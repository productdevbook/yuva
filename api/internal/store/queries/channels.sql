-- name: CreateChannel :one
INSERT INTO channels (id, workspace_id, inbox_id, kind, name, settings, attachment_max_bytes, attachment_types, created_at, updated_at)
VALUES (@id, @workspace_id, @inbox_id, @kind, @name, @settings, sqlc.narg(attachment_max_bytes), sqlc.narg(attachment_types)::text[], @now, @now)
RETURNING *;

-- name: GetChannel :one
SELECT * FROM channels WHERE workspace_id = $1 AND id = $2;

-- name: ListChannels :many
SELECT * FROM channels WHERE workspace_id = $1 AND inbox_id = $2 ORDER BY created_at, id;

-- name: UpdateChannel :one
UPDATE channels SET name = @name, settings = @settings,
    attachment_max_bytes = CASE WHEN @set_attachment_max_bytes::bool THEN sqlc.narg(attachment_max_bytes) ELSE attachment_max_bytes END,
    attachment_types = CASE WHEN @set_attachment_types::bool THEN sqlc.narg(attachment_types)::text[] ELSE attachment_types END,
    updated_at = @now
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: DeleteChannel :exec
DELETE FROM channels WHERE workspace_id = $1 AND id = $2;

-- name: GetChannelAttachmentLimits :one
SELECT attachment_max_bytes, attachment_types FROM channels WHERE workspace_id = $1 AND id = $2;

-- name: SeeAllowedChannelOrigin :one
INSERT INTO channel_origins AS o (workspace_id, channel_id, origin, allowed, first_seen_at, last_seen_at)
VALUES (@workspace_id, @channel_id, @origin, true, @now, @now)
ON CONFLICT (workspace_id, channel_id, origin) DO UPDATE SET allowed = true, last_seen_at = excluded.last_seen_at
WHERE NOT o.allowed OR o.last_seen_at < @stale_before
RETURNING (old.origin IS NULL OR NOT old.allowed)::bool AS changed;

-- name: SeeRefusedChannelOrigin :one
-- A new refused origin over the cap replaces the refused one seen longest ago, so junk origins
-- cannot keep a real one out.
WITH evict AS (
    DELETE FROM channel_origins d
    WHERE d.workspace_id = @workspace_id AND d.channel_id = @channel_id
      AND NOT EXISTS (SELECT 1 FROM channel_origins y WHERE y.workspace_id = @workspace_id AND y.channel_id = @channel_id AND y.origin = @origin)
      AND d.origin IN (
        SELECT r.origin FROM (
            SELECT x.origin, row_number() OVER (ORDER BY x.last_seen_at DESC, x.origin DESC) AS n FROM channel_origins x
            WHERE x.workspace_id = @workspace_id AND x.channel_id = @channel_id AND NOT x.allowed) r
        WHERE r.n >= @max_refused::int)
)
INSERT INTO channel_origins AS o (workspace_id, channel_id, origin, allowed, first_seen_at, last_seen_at)
VALUES (@workspace_id, @channel_id, @origin, false, @now, @now)
ON CONFLICT (workspace_id, channel_id, origin) DO UPDATE SET allowed = false, last_seen_at = excluded.last_seen_at
WHERE o.allowed OR o.last_seen_at < @stale_before
RETURNING (old.origin IS NULL OR old.allowed)::bool AS changed;

-- name: ListChannelOrigins :many
SELECT * FROM channel_origins WHERE workspace_id = @workspace_id AND channel_id = ANY(@channel_ids::uuid[])
ORDER BY channel_id, last_seen_at DESC, origin;

-- name: DeleteStaleChannelOrigins :execrows
DELETE FROM channel_origins WHERE workspace_id = @workspace_id AND last_seen_at < @before;
