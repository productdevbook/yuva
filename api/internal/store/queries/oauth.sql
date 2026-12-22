-- name: CreateOAuthClient :one
INSERT INTO oauth_clients (id, client_id, kind, name, client_uri, redirect_uris, created_at, fetched_at)
VALUES (@id, @client_id, @kind, @name, sqlc.narg(client_uri), @redirect_uris, @created_at, sqlc.narg(fetched_at))
RETURNING *;

-- name: SaveMetadataClient :one
INSERT INTO oauth_clients (id, client_id, kind, name, client_uri, redirect_uris, created_at, fetched_at)
VALUES (@id, @client_id, 'metadata', @name, sqlc.narg(client_uri), @redirect_uris, @now::timestamptz, @now::timestamptz)
ON CONFLICT (client_id) DO UPDATE SET name = EXCLUDED.name, client_uri = EXCLUDED.client_uri,
    redirect_uris = EXCLUDED.redirect_uris, fetched_at = EXCLUDED.fetched_at
RETURNING *;

-- name: GetOAuthClientByClientID :one
SELECT * FROM oauth_clients WHERE client_id = $1;

-- name: CreateOAuthRequest :exec
INSERT INTO oauth_requests (id, client_id, redirect_uri, redirect_uri_sent, state, code_challenge, scopes, resource, device_name, workspace_hint, created_at, expires_at)
VALUES (@id, @client_id, @redirect_uri, @redirect_uri_sent, sqlc.narg(state), @code_challenge, sqlc.narg(scopes), @resource, sqlc.narg(device_name),
        sqlc.narg(workspace_hint), @created_at, @expires_at);

-- name: GetOAuthRequest :one
SELECT r.id, r.redirect_uri, r.redirect_uri_sent, r.state, r.code_challenge, r.scopes, r.resource, r.device_name, r.workspace_hint, r.created_at, r.expires_at,
       c.id AS client_ref, c.client_id AS client_key, c.name AS client_name, c.client_uri
FROM oauth_requests r JOIN oauth_clients c ON c.id = r.client_id
WHERE r.id = @id AND r.expires_at > @now::timestamptz;

-- name: DeleteOAuthRequest :execrows
DELETE FROM oauth_requests WHERE id = $1;

-- name: UpsertOAuthGrant :one
INSERT INTO oauth_grants (workspace_id, id, member_id, client_id, scopes, resource, created_at, sso_settings_id, drafts_only, inbox_limited)
VALUES (@workspace_id, @id, @member_id, @client_id, @scopes, @resource, @created_at, sqlc.narg(sso_settings_id), @drafts_only, @inbox_limited)
ON CONFLICT (workspace_id, member_id, client_id) WHERE revoked_at IS NULL AND NOT per_device
DO UPDATE SET scopes = EXCLUDED.scopes, resource = EXCLUDED.resource, sso_settings_id = EXCLUDED.sso_settings_id,
    drafts_only = EXCLUDED.drafts_only, inbox_limited = EXCLUDED.inbox_limited
RETURNING *;

-- name: LockDeviceGrants :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_device_grants:' || sqlc.arg(member_id)::uuid::text, 0));

-- name: CreateDeviceGrant :one
INSERT INTO oauth_grants (workspace_id, id, member_id, client_id, scopes, resource, created_at, sso_settings_id, per_device, device_name)
VALUES (@workspace_id, @id, @member_id, @client_id, @scopes, @resource, @created_at, sqlc.narg(sso_settings_id), true, @device_name::text)
RETURNING *;

-- name: ListDeviceGrantsPast :many
-- The live device grants of a member other than keep, past the first most recently used ones.
SELECT g.id, g.device_name, cl.name AS client_name
FROM oauth_grants g JOIN oauth_clients cl ON cl.id = g.client_id
WHERE g.workspace_id = @workspace_id AND g.member_id = @member_id AND g.per_device AND g.revoked_at IS NULL AND g.id <> @keep
ORDER BY COALESCE(g.last_used_at, g.created_at) DESC, g.created_at DESC, g.id DESC
OFFSET @first::int;

-- name: ListPersonGrants :many
-- Every live grant of a person across workspaces, or in one workspace, most recently used first.
SELECT g.workspace_id, g.id, g.member_id, g.per_device, g.device_name, g.created_at, g.last_used_at,
       cl.client_id AS client_key, cl.name AS client_name, w.name AS workspace_name
FROM members m
JOIN oauth_grants g ON g.workspace_id = m.workspace_id AND g.member_id = m.id AND g.revoked_at IS NULL
JOIN oauth_clients cl ON cl.id = g.client_id
JOIN workspaces w ON w.id = m.workspace_id AND w.deleted_at IS NULL
WHERE m.person_id = @person_id AND (sqlc.narg(workspace_id)::uuid IS NULL OR m.workspace_id = sqlc.narg(workspace_id)::uuid)
ORDER BY COALESCE(g.last_used_at, g.created_at) DESC, g.created_at DESC, g.id DESC;

-- name: RevokeDeadDeviceGrants :execrows
-- Device grants nobody can refresh any more; before spares a sign-in whose code is not exchanged yet.
UPDATE oauth_grants g SET revoked_at = @now::timestamptz
WHERE g.workspace_id = @workspace_id AND g.per_device AND g.revoked_at IS NULL AND g.created_at < @before::timestamptz
  AND NOT EXISTS (
      SELECT 1 FROM oauth_tokens t
      WHERE t.workspace_id = g.workspace_id AND t.grant_id = g.id AND t.kind = 'refresh' AND t.expires_at > @now::timestamptz);

-- name: ClearOAuthGrantInboxes :exec
DELETE FROM oauth_grant_inboxes WHERE workspace_id = @workspace_id AND grant_id = @grant_id;

-- name: AddOAuthGrantInboxes :exec
INSERT INTO oauth_grant_inboxes (workspace_id, grant_id, inbox_id)
SELECT @workspace_id, @grant_id, unnest(@inbox_ids::uuid[]);

-- name: ListOAuthGrantInboxes :many
SELECT grant_id, inbox_id FROM oauth_grant_inboxes
WHERE workspace_id = @workspace_id AND grant_id = ANY(@grant_ids::uuid[])
ORDER BY grant_id, inbox_id;

-- name: ListGrantableInboxes :many
-- The inboxes a grant of member_id may be limited to: the inbox_viewers branch for grants, before any grant exists.
SELECT i.id, i.name, i.personal FROM inboxes i
JOIN members m ON m.workspace_id = i.workspace_id AND m.id = @member_id
WHERE i.workspace_id = @workspace_id
  AND CASE WHEN i.personal THEN i.owner_member_id = m.id
           ELSE m.role IN ('owner', 'admin') OR EXISTS (
               SELECT 1 FROM member_inbox_access a
               WHERE a.workspace_id = i.workspace_id AND a.inbox_id = i.id AND a.member_id = m.id)
      END
ORDER BY i.name, i.id;

-- name: CreateOAuthCode :exec
INSERT INTO oauth_codes (workspace_id, id, grant_id, code_hash, redirect_uri, redirect_uri_sent, code_challenge, created_at, expires_at)
VALUES (@workspace_id, @id, @grant_id, @code_hash, @redirect_uri, @redirect_uri_sent, @code_challenge, @created_at, @expires_at);

-- name: LockOAuthCodeGrant :exec
-- Taken before the code, the order a revocation locks in.
SELECT g.id FROM oauth_grants g
WHERE (g.workspace_id, g.id) IN (SELECT oc.workspace_id, oc.grant_id FROM oauth_codes oc WHERE oc.code_hash = $1)
  AND g.revoked_at IS NULL
FOR NO KEY UPDATE OF g;

-- name: LockOAuthCode :one
SELECT oc.workspace_id, oc.id, oc.grant_id, oc.redirect_uri, oc.redirect_uri_sent, oc.code_challenge, oc.expires_at, oc.used_at,
       g.scopes, g.resource, g.member_id, g.sso_settings_id, g.per_device, g.created_at AS granted_at, cl.client_id AS client_key
FROM oauth_codes oc
JOIN oauth_grants g ON g.workspace_id = oc.workspace_id AND g.id = oc.grant_id
JOIN oauth_clients cl ON cl.id = g.client_id
WHERE oc.code_hash = $1 AND g.revoked_at IS NULL
FOR UPDATE OF oc;

-- name: MarkOAuthCodeUsed :exec
UPDATE oauth_codes SET used_at = @now::timestamptz WHERE workspace_id = @workspace_id AND id = @id;

-- name: CreateOAuthToken :exec
INSERT INTO oauth_tokens (workspace_id, id, grant_id, kind, token_hash, created_at, expires_at)
VALUES (@workspace_id, @id, @grant_id, @kind, @token_hash, @created_at, @expires_at);

-- name: LockOAuthRefreshGrant :exec
-- Taken before the token, the order a revocation locks in.
SELECT g.id FROM oauth_grants g
WHERE (g.workspace_id, g.id) IN (SELECT t.workspace_id, t.grant_id FROM oauth_tokens t WHERE t.token_hash = $1 AND t.kind = 'refresh')
  AND g.revoked_at IS NULL
FOR NO KEY UPDATE OF g;

-- name: LockOAuthRefreshToken :one
SELECT t.workspace_id, t.id, t.grant_id, t.expires_at, t.used_at, t.successor_id, g.scopes, g.resource, g.member_id,
       g.sso_settings_id, g.per_device, g.created_at AS granted_at, cl.client_id AS client_key
FROM oauth_tokens t
JOIN oauth_grants g ON g.workspace_id = t.workspace_id AND g.id = t.grant_id
JOIN oauth_clients cl ON cl.id = g.client_id
WHERE t.token_hash = $1 AND t.kind = 'refresh' AND g.revoked_at IS NULL
FOR UPDATE OF t;

-- name: MarkOAuthTokenUsed :exec
UPDATE oauth_tokens SET used_at = @now::timestamptz WHERE workspace_id = @workspace_id AND id = @id;

-- name: SetOAuthTokenSuccessor :exec
UPDATE oauth_tokens SET successor_id = @successor_id::uuid WHERE workspace_id = @workspace_id AND id = @id;

-- name: ReplaceUnusedTokenPair :one
-- Spends an unused refresh token without a successor, so presenting it later is reuse, and deletes the
-- access token issued with it, in the same instant.
WITH spent AS (
    UPDATE oauth_tokens u SET used_at = @now::timestamptz
    WHERE u.workspace_id = @workspace_id AND u.id = @refresh_id AND u.used_at IS NULL
    RETURNING u.workspace_id, u.grant_id, u.created_at
), gone AS (
    DELETE FROM oauth_tokens t USING spent s
    WHERE t.workspace_id = s.workspace_id AND t.grant_id = s.grant_id AND t.kind = 'access' AND t.created_at = s.created_at
)
SELECT EXISTS (SELECT 1 FROM spent);

-- name: GetOAuthTokenByHash :one
SELECT t.workspace_id, t.id, t.grant_id, t.kind, cl.client_id AS client_key
FROM oauth_tokens t
JOIN oauth_grants g ON g.workspace_id = t.workspace_id AND g.id = t.grant_id
JOIN oauth_clients cl ON cl.id = g.client_id
WHERE t.token_hash = $1;

-- name: DeleteOAuthToken :exec
DELETE FROM oauth_tokens WHERE workspace_id = $1 AND id = $2;

-- name: RevokeOAuthGrant :execrows
UPDATE oauth_grants SET revoked_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id AND revoked_at IS NULL;

-- name: DeleteOAuthGrantTokens :exec
DELETE FROM oauth_tokens WHERE workspace_id = $1 AND grant_id = $2;

-- name: DeleteOAuthGrantCodes :exec
DELETE FROM oauth_codes WHERE workspace_id = $1 AND grant_id = $2;

-- name: GetOAuthAccess :one
SELECT t.expires_at, g.workspace_id, g.id AS grant_id, g.scopes, g.resource, g.sso_settings_id, g.drafts_only, g.inbox_limited, m.id AS member_id, m.person_id, m.role,
       m.last_active_at, cl.name AS client_name, cl.client_id AS client_key, w.bots_may_send, w.broadcasts_by_keys
FROM oauth_tokens t
JOIN oauth_grants g ON g.workspace_id = t.workspace_id AND g.id = t.grant_id
JOIN members m ON m.workspace_id = g.workspace_id AND m.id = g.member_id
JOIN oauth_clients cl ON cl.id = g.client_id
JOIN workspaces w ON w.id = g.workspace_id
WHERE t.token_hash = $1 AND t.kind = 'access' AND g.revoked_at IS NULL AND w.deleted_at IS NULL
  AND (g.sso_settings_id IS NULL OR EXISTS (SELECT 1 FROM sso_settings s WHERE s.workspace_id = g.workspace_id AND s.id = g.sso_settings_id));

-- name: CountOAuthGrantRequest :exec
UPDATE oauth_grants SET last_used_at = @now::timestamptz,
    request_count = CASE WHEN request_month = @month::date THEN request_count + 1 ELSE 1 END,
    request_month = @month::date
WHERE workspace_id = @workspace_id AND id = @id;

-- name: ListOAuthGrants :many
SELECT g.id, g.member_id, g.device_name, g.scopes, g.resource, g.drafts_only, g.inbox_limited, g.created_at, g.last_used_at, g.request_month, g.request_count,
       cl.client_id AS client_key, cl.name AS client_name, cl.client_uri
FROM oauth_grants g JOIN oauth_clients cl ON cl.id = g.client_id
WHERE g.workspace_id = @workspace_id AND g.revoked_at IS NULL
  AND (sqlc.narg(member_id)::uuid IS NULL OR g.member_id = sqlc.narg(member_id)::uuid)
ORDER BY g.created_at, g.id;

-- name: GetOAuthGrant :one
SELECT * FROM oauth_grants WHERE workspace_id = $1 AND id = $2 AND revoked_at IS NULL;

-- name: DeleteExpiredOAuthTokens :execrows
DELETE FROM oauth_tokens WHERE workspace_id = $1 AND expires_at < @before::timestamptz;

-- name: DeleteExpiredOAuthCodes :execrows
DELETE FROM oauth_codes WHERE workspace_id = $1 AND expires_at < @before::timestamptz;

-- name: DeleteExpiredOAuthRequests :execrows
DELETE FROM oauth_requests WHERE expires_at < @before::timestamptz;

-- name: DeleteUnusedOAuthClients :execrows
DELETE FROM oauth_clients c
WHERE c.created_at < @before::timestamptz AND c.kind <> 'builtin'
  AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM oauth_requests r WHERE r.client_id = c.id);

-- name: GetOAuthGrantClientKey :one
SELECT c.client_id FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
WHERE g.workspace_id = @workspace_id AND g.id = @id;

-- name: GetOAuthGrantClientName :one
SELECT c.name FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
WHERE g.workspace_id = @workspace_id AND g.id = @id;
