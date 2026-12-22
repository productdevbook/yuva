-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_snoozed_by_fkey;
ALTER TABLE member_feed VALIDATE CONSTRAINT member_feed_event_check;
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_snoozed_by_idx ON conversations (workspace_id, snoozed_by_member_id) WHERE snoozed_by_member_id IS NOT NULL;
-- For the failed reply notices; here because each statement commits alone, so messages is never locked together with another table.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS failure_notified boolean NOT NULL DEFAULT false;
ALTER TABLE notification_emails ADD COLUMN IF NOT EXISTS failed_through timestamptz NOT NULL DEFAULT 'epoch';

-- +goose Down
ALTER TABLE notification_emails DROP COLUMN IF EXISTS failed_through;
ALTER TABLE messages DROP COLUMN IF EXISTS failure_notified;
DROP INDEX CONCURRENTLY IF EXISTS conversations_snoozed_by_idx;
