-- +goose NO TRANSACTION
-- +goose Up
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_ai_state_idx ON conversations (workspace_id, ai_state, last_activity_at DESC, id DESC)
    WHERE ai_state IS NOT NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_ai_state_idx;
