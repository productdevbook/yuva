-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_proactive_message_fkey;
DROP INDEX CONCURRENTLY IF EXISTS conversations_proactive_message_idx;
CREATE INDEX CONCURRENTLY conversations_proactive_message_idx ON conversations (workspace_id, proactive_message_id) WHERE proactive_message_id IS NOT NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_proactive_message_idx;
