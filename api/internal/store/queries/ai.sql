-- name: GetAiConnection :one
SELECT * FROM ai_connections WHERE workspace_id = $1;

-- name: LockAiConnection :one
SELECT * FROM ai_connections WHERE workspace_id = $1 FOR UPDATE;

-- name: SaveAiConnection :exec
-- Replacing the key keeps the budget.
INSERT INTO ai_connections (workspace_id, provider, region, price_factor, sealed_key, key_hint, provider_workspace_id, has_stronger,
                            checked_at, connected_by_member_id, connected_at, created_at, updated_at)
VALUES (@workspace_id, @provider, @region, sqlc.narg(price_factor), @sealed_key, @key_hint, sqlc.narg(provider_workspace_id), @has_stronger,
        @now::timestamptz, sqlc.narg(member_id), @now::timestamptz, @now::timestamptz, @now::timestamptz)
ON CONFLICT (workspace_id) DO UPDATE SET
    provider = excluded.provider, region = excluded.region, price_factor = excluded.price_factor, sealed_key = excluded.sealed_key,
    key_hint = excluded.key_hint, provider_workspace_id = excluded.provider_workspace_id, has_stronger = excluded.has_stronger,
    state = 'ok', failing_since = NULL, failing_notified_at = NULL, last_error = NULL, last_error_at = NULL,
    checked_at = excluded.checked_at, connected_by_member_id = excluded.connected_by_member_id, connected_at = excluded.connected_at,
    updated_at = excluded.updated_at;

-- name: SetAiConnectionOk :exec
UPDATE ai_connections SET state = 'ok', failing_since = NULL, failing_notified_at = NULL, last_error = NULL, last_error_at = NULL,
    has_stronger = @has_stronger, price_factor = coalesce(sqlc.narg(price_factor), price_factor),
    checked_at = @now::timestamptz, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id;

-- name: SetAiConnectionFailing :exec
UPDATE ai_connections SET state = 'failing', failing_since = coalesce(failing_since, @now::timestamptz), last_error = @last_error::text,
    last_error_at = @now::timestamptz, checked_at = @now::timestamptz, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id;

-- name: TouchAiConnectionCheck :exec
UPDATE ai_connections SET checked_at = @now::timestamptz WHERE workspace_id = @workspace_id;

-- name: SetAiBudget :exec
UPDATE ai_connections SET monthly_budget_usd = @monthly_budget_usd, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id;

-- name: DeleteAiConnection :one
DELETE FROM ai_connections WHERE workspace_id = $1 RETURNING provider;

-- name: ListAiConnectionsToTest :many
SELECT a.workspace_id FROM ai_connections a JOIN workspaces w ON w.id = a.workspace_id
WHERE a.state = 'failing' AND a.checked_at <= @due::timestamptz AND a.failing_since > @since::timestamptz AND w.deleted_at IS NULL
ORDER BY a.checked_at, a.workspace_id
LIMIT @lim;

-- name: ClaimAiFailingNotice :execrows
UPDATE ai_connections SET failing_notified_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND state = 'failing' AND failing_notified_at IS NULL;
