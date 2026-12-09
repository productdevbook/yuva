-- +goose NO TRANSACTION
-- +goose Up
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_open_chat_idx ON conversations (workspace_id, inbox_id)
    WHERE status = 'open' AND channel_kind = 'chat' AND kind = 'conversation' AND NOT spam AND trashed_at IS NULL AND draft_of IS NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_open_chat_idx;
