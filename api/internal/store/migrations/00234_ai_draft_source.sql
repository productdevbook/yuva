-- +goose NO TRANSACTION
-- +goose Up
-- The AI agent's draft a member's own draft, or the reply it became, was written from. No foreign key: that draft is
-- deleted once it is used or discarded, and the id then tells that it is gone and finds its stored copies.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS ai_draft_id uuid;
DROP INDEX CONCURRENTLY IF EXISTS messages_ai_draft_idx;
CREATE INDEX CONCURRENTLY messages_ai_draft_idx ON messages (workspace_id, ai_draft_id) WHERE ai_draft_id IS NOT NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS messages_ai_draft_idx;
ALTER TABLE messages DROP COLUMN IF EXISTS ai_draft_id;
