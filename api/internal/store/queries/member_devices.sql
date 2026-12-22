-- name: LockMemberDevices :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_member_devices:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: LockLiveGrant :one
-- Keeps a revocation out until the device is saved, so it deletes the device too.
SELECT coalesce(g.device_name, cl.name)::text AS device_name
FROM oauth_grants g JOIN oauth_clients cl ON cl.id = g.client_id
WHERE g.workspace_id = @workspace_id AND g.id = @id AND g.revoked_at IS NULL
FOR SHARE OF g;

-- name: GetGrantDeviceID :one
SELECT id FROM member_devices WHERE workspace_id = @workspace_id AND grant_id = @grant_id;

-- name: DeleteOtherDevicesWithToken :exec
DELETE FROM member_devices WHERE workspace_id = @workspace_id AND token = @token AND grant_id <> @grant_id;

-- name: SaveMemberDevice :one
INSERT INTO member_devices (id, workspace_id, member_id, grant_id, platform, environment, token, app_id, key, name, created_at, updated_at)
VALUES (@id, @workspace_id, @member_id, @grant_id, @platform, @environment, @token, @app_id, @key, @name, @now, @now)
ON CONFLICT (workspace_id, grant_id) DO UPDATE SET platform = excluded.platform, environment = excluded.environment,
    token = excluded.token, app_id = excluded.app_id, key = excluded.key, name = excluded.name, updated_at = excluded.updated_at,
    last_failure_at = NULL, last_error = NULL
RETURNING *;

-- name: ListMemberDevices :many
SELECT * FROM member_devices WHERE workspace_id = @workspace_id AND member_id = @member_id ORDER BY created_at DESC, id DESC;

-- name: GetMemberDeviceClient :one
SELECT cl.client_id AS client_key, g.scopes FROM member_devices d
JOIN oauth_grants g ON g.workspace_id = d.workspace_id AND g.id = d.grant_id
JOIN oauth_clients cl ON cl.id = g.client_id
WHERE d.workspace_id = @workspace_id AND d.member_id = @member_id AND d.id = @id;

-- name: DeleteMemberDevice :execrows
DELETE FROM member_devices WHERE workspace_id = @workspace_id AND member_id = @member_id AND id = @id;

-- name: ListPushableDevices :many
SELECT d.id, cl.client_id AS client_key, g.scopes FROM member_devices d
JOIN oauth_grants g ON g.workspace_id = d.workspace_id AND g.id = d.grant_id AND g.revoked_at IS NULL
JOIN oauth_clients cl ON cl.id = g.client_id
WHERE d.workspace_id = @workspace_id AND d.member_id = @member_id
ORDER BY d.created_at, d.id;

-- name: GetLiveMemberDevice :one
-- The device while its app could still sign requests: what GetOAuthAccess asks of a grant, and a refresh token.
SELECT d.id, d.platform, d.environment, d.token, d.app_id, d.key, d.member_id, m.person_id, m.role,
       g.resource, g.scopes, g.sso_settings_id, g.drafts_only, g.inbox_limited, cl.client_id AS client_key
FROM member_devices d
JOIN oauth_grants g ON g.workspace_id = d.workspace_id AND g.id = d.grant_id AND g.revoked_at IS NULL
JOIN oauth_clients cl ON cl.id = g.client_id
JOIN members m ON m.workspace_id = d.workspace_id AND m.id = d.member_id
WHERE d.workspace_id = @workspace_id AND d.id = @id
  AND (g.sso_settings_id IS NULL OR EXISTS (SELECT 1 FROM sso_settings s WHERE s.workspace_id = g.workspace_id AND s.id = g.sso_settings_id))
  AND EXISTS (
      SELECT 1 FROM oauth_tokens t
      WHERE t.workspace_id = g.workspace_id AND t.grant_id = g.id AND t.kind = 'refresh' AND t.expires_at > @now::timestamptz);

-- name: DropMemberDevice :execrows
DELETE FROM member_devices WHERE workspace_id = @workspace_id AND id = @id AND token = @token;

-- name: DevicePushSucceeded :exec
UPDATE member_devices SET last_success_at = @now::timestamptz, last_error = NULL
WHERE workspace_id = @workspace_id AND id = @id AND token = @token;

-- name: DevicePushFailed :exec
UPDATE member_devices SET last_failure_at = @now::timestamptz, last_error = @error::text
WHERE workspace_id = @workspace_id AND id = @id AND token = @token;

-- name: DeleteGrantDevices :exec
DELETE FROM member_devices WHERE workspace_id = @workspace_id AND grant_id = @grant_id;

-- name: DeleteRevokedGrantDevices :exec
DELETE FROM member_devices d USING oauth_grants g
WHERE d.workspace_id = @workspace_id AND g.workspace_id = d.workspace_id AND g.id = d.grant_id AND g.revoked_at IS NOT NULL;

-- name: GetPushRelayKey :one
SELECT * FROM push_relay_keys WHERE relay_url = $1;

-- name: SavePushRelayKey :one
-- A key another process saved first stays.
INSERT INTO push_relay_keys (relay_url, server_id, key, created_at)
VALUES (@relay_url, @server_id, @key, @now)
ON CONFLICT (relay_url) DO UPDATE SET relay_url = excluded.relay_url
RETURNING *;

-- name: DropPushRelayKey :exec
DELETE FROM push_relay_keys WHERE relay_url = @relay_url AND server_id = @server_id;
