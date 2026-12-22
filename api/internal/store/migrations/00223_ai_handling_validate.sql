-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_ai_state_check;
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_ai_since_check;
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_ai_reason_check;
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_ai_deadline_check;
DROP INDEX CONCURRENTLY IF EXISTS conversations_ai_handling_idx;
CREATE INDEX CONCURRENTLY conversations_ai_handling_idx ON conversations (workspace_id, ai_deadline) WHERE ai_state = 'handling';

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_ai_handling_idx;
