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

-- name: GetAiBudget :one
SELECT * FROM ai_budgets WHERE workspace_id = @workspace_id AND month = @month::date;

-- ReserveAiBudget adds a call's highest cost to the month and, for a run a customer's message started,
-- to the day, and returns no row when either would pass its limit: a fifth of the budget for the day. A
-- replica whose clock is behind at midnight counts in the newer day.
-- name: ReserveAiBudget :one
INSERT INTO ai_budgets AS b (workspace_id, month, spent_micros, day, day_customer_micros)
SELECT @workspace_id, @month::date, @micros::bigint, @day::date, CASE WHEN @customer::boolean THEN @micros::bigint ELSE 0 END
WHERE @unlimited::boolean OR EXISTS (
    SELECT 1 FROM ai_connections c WHERE c.workspace_id = @workspace_id
      AND @micros::bigint <= c.monthly_budget_usd::bigint * 1000000
      AND (NOT @customer::boolean OR @micros::bigint <= c.monthly_budget_usd::bigint * 200000))
ON CONFLICT (workspace_id, month) DO UPDATE SET
    spent_micros = b.spent_micros + excluded.spent_micros,
    day_customer_micros = CASE WHEN b.day < excluded.day THEN 0 ELSE b.day_customer_micros END + excluded.day_customer_micros,
    day_stopped_at = CASE WHEN b.day < excluded.day THEN NULL ELSE b.day_stopped_at END,
    day = greatest(b.day, excluded.day), stopped_at = NULL
WHERE @unlimited::boolean OR EXISTS (
    SELECT 1 FROM ai_connections c WHERE c.workspace_id = @workspace_id
      AND b.spent_micros + @micros::bigint <= c.monthly_budget_usd::bigint * 1000000
      AND (NOT @customer::boolean
           OR CASE WHEN b.day < @day::date THEN 0 ELSE b.day_customer_micros END + @micros::bigint <= c.monthly_budget_usd::bigint * 200000))
RETURNING day;

-- OpenAiBudget locks the month's row for a refused call, made or moved to the day when needed.
-- name: OpenAiBudget :one
INSERT INTO ai_budgets AS b (workspace_id, month, spent_micros, day, day_customer_micros)
VALUES (@workspace_id, @month::date, 0, @day::date, 0)
ON CONFLICT (workspace_id, month) DO UPDATE SET
    day_customer_micros = CASE WHEN b.day < excluded.day THEN 0 ELSE b.day_customer_micros END,
    day_stopped_at = CASE WHEN b.day < excluded.day THEN NULL ELSE b.day_stopped_at END,
    day = greatest(b.day, excluded.day)
RETURNING *;

-- name: StopAiMonth :exec
UPDATE ai_budgets SET stopped_at = @now::timestamptz WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: StopAiDay :exec
UPDATE ai_budgets SET day_stopped_at = @now::timestamptz WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: ResumeAiBudget :exec
UPDATE ai_budgets SET stopped_at = NULL, day_stopped_at = NULL WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: SettleAiBudget :exec
UPDATE ai_budgets SET spent_micros = spent_micros + @delta::bigint,
    day_customer_micros = day_customer_micros + CASE WHEN @customer::boolean AND day = @day::date THEN @delta::bigint ELSE 0 END
WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: ClaimAiWarning :one
UPDATE ai_budgets b SET warned_at = @now::timestamptz FROM ai_connections c
WHERE b.workspace_id = @workspace_id AND b.month = @month::date AND b.warned_at IS NULL
  AND c.workspace_id = b.workspace_id AND b.spent_micros >= c.monthly_budget_usd::bigint * 800000
RETURNING b.spent_micros, c.monthly_budget_usd;

-- name: AddAiUsage :exec
INSERT INTO ai_usage_daily AS u (workspace_id, day, inbox_id, purpose, model, calls, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_micros)
VALUES (@workspace_id, @day::date, (SELECT i.id FROM inboxes i WHERE i.workspace_id = @workspace_id AND i.id = sqlc.narg(inbox_id)::uuid),
        @purpose, @model, 1, @input_tokens, @cache_read_tokens, @cache_write_tokens, @output_tokens, @cost_micros)
ON CONFLICT (workspace_id, day, inbox_id, purpose, model) DO UPDATE SET
    calls = u.calls + 1, input_tokens = u.input_tokens + excluded.input_tokens,
    cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
    cache_write_tokens = u.cache_write_tokens + excluded.cache_write_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens, cost_micros = u.cost_micros + excluded.cost_micros;

-- name: SetAiPriceFactor :exec
UPDATE ai_connections SET price_factor = @price_factor::smallint
WHERE workspace_id = @workspace_id AND sealed_key = @sealed_key AND price_factor IS DISTINCT FROM @price_factor::smallint;
