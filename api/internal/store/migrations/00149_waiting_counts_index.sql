-- +goose NO TRANSACTION
-- +goose Up
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_waiting_idx ON conversations (workspace_id, inbox_id, status) INCLUDE (kind, draft_of)
    WHERE status IN ('pending', 'snoozed') AND NOT spam AND trashed_at IS NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_waiting_idx;
