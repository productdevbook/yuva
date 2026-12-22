-- +goose NO TRANSACTION
-- +goose Up
DROP INDEX CONCURRENTLY IF EXISTS messages_ai_handed_over_idx;
CREATE INDEX CONCURRENTLY messages_ai_handed_over_idx ON messages (workspace_id, created_at)
    WHERE kind = 'event' AND event->>'type' = 'ai_handed_over';

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS messages_ai_handed_over_idx;
