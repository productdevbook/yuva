-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_split_from_fkey;
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_split_from_idx ON conversations (workspace_id, split_from_id) WHERE split_from_id IS NOT NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_split_from_idx;
