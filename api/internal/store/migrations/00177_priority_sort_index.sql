-- +goose NO TRANSACTION
-- +goose Up
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_priority_idx ON conversations
    (workspace_id, array_position('{low,normal,high,urgent}'::text[], priority) DESC, last_activity_at DESC, id DESC);

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_priority_idx;
