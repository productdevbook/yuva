-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_snoozed_by_fkey;
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_snoozed_by_idx ON conversations (workspace_id, snoozed_by_member_id) WHERE snoozed_by_member_id IS NOT NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_snoozed_by_idx;
