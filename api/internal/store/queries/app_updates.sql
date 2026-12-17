-- name: GetAppUpdateSettings :one
SELECT * FROM app_update_settings WHERE workspace_id = $1 AND channel_id = $2;

-- name: ListAppUpdateSettings :many
SELECT * FROM app_update_settings WHERE workspace_id = @workspace_id AND channel_id = ANY(@channel_ids::uuid[]);

-- name: SaveAppUpdateSettings :exec
INSERT INTO app_update_settings (workspace_id, channel_id, prompt, message, ios_app_store_url, ios_minimum_version,
                                 android_latest_version, android_minimum_version, ios_lookup, ios_latest_version,
                                 ios_minimum_os_version, ios_store_url, ios_checked_at, ios_last_error, updated_at)
VALUES (@workspace_id, @channel_id, @prompt, @message, sqlc.narg(ios_app_store_url), sqlc.narg(ios_minimum_version),
        sqlc.narg(android_latest_version), sqlc.narg(android_minimum_version), @ios_lookup, sqlc.narg(ios_latest_version),
        sqlc.narg(ios_minimum_os_version), sqlc.narg(ios_store_url), sqlc.narg(ios_checked_at), sqlc.narg(ios_last_error), @updated_at)
ON CONFLICT (workspace_id, channel_id) DO UPDATE SET
    prompt = excluded.prompt, message = excluded.message, ios_app_store_url = excluded.ios_app_store_url,
    ios_minimum_version = excluded.ios_minimum_version, android_latest_version = excluded.android_latest_version,
    android_minimum_version = excluded.android_minimum_version, ios_lookup = excluded.ios_lookup,
    ios_latest_version = excluded.ios_latest_version, ios_minimum_os_version = excluded.ios_minimum_os_version,
    ios_store_url = excluded.ios_store_url, ios_checked_at = excluded.ios_checked_at, ios_last_error = excluded.ios_last_error,
    updated_at = excluded.updated_at;

-- name: TouchAppStoreCheck :exec
UPDATE app_update_settings SET ios_checked_at = @now::timestamptz WHERE workspace_id = @workspace_id AND channel_id = @channel_id;

-- name: IsAppChannel :one
SELECT EXISTS (SELECT 1 FROM channels WHERE workspace_id = @workspace_id AND id = @id AND kind = 'app') AS is_app;

-- The channel's row is locked as a save of its settings locks it, so a lookup never overwrites one.
-- name: LockAppStoreChannel :one
SELECT c.inbox_id FROM channels c JOIN workspaces w ON w.id = c.workspace_id
WHERE c.workspace_id = @workspace_id AND c.id = @channel_id AND w.deleted_at IS NULL
FOR UPDATE OF c;

-- The sweep lists the due apps of every workspace (see "Hosting for others later" in docs/architecture.md).
-- name: DueAppStoreChecks :many
SELECT c.workspace_id, c.id AS channel_id, u.ios_app_store_url, p.apns_bundle_id FROM channels c
JOIN workspaces w ON w.id = c.workspace_id
LEFT JOIN app_update_settings u ON u.workspace_id = c.workspace_id AND u.channel_id = c.id
LEFT JOIN app_push_settings p ON p.workspace_id = c.workspace_id AND p.channel_id = c.id
WHERE c.kind = 'app' AND w.deleted_at IS NULL AND (u.ios_app_store_url IS NOT NULL OR p.apns_bundle_id IS NOT NULL)
  AND (u.ios_checked_at IS NULL OR u.ios_checked_at <= @checked_before::timestamptz)
ORDER BY u.ios_checked_at NULLS FIRST, c.id
LIMIT @lim;
