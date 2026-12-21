-- +goose Up
-- 00177 validates both constraints and builds the index outside a transaction, so neither table is
-- scanned while conversations is locked.
ALTER TABLE conversations
    ADD COLUMN snoozed_by_member_id uuid,
    ADD COLUMN snooze_returned_at   timestamptz,
    ADD CONSTRAINT conversations_snoozed_by_fkey FOREIGN KEY (workspace_id, snoozed_by_member_id)
        REFERENCES members (workspace_id, id) ON DELETE SET NULL (snoozed_by_member_id) NOT VALID;
ALTER TABLE member_feed
    DROP CONSTRAINT member_feed_event_check,
    ADD CONSTRAINT member_feed_event_check CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed',
        'mail_forwarded', 'broadcast_approval_requested', 'discussion_post', 'broadcast_changes_requested', 'broadcast_approved',
        'snooze_returned', 'followed_activity', 'reply_failed', 'assigned_to_my_team', 'rated_bad')) NOT VALID;

-- +goose Down
DELETE FROM member_feed WHERE event IN ('snooze_returned', 'followed_activity', 'reply_failed', 'assigned_to_my_team', 'rated_bad');
ALTER TABLE member_feed
    DROP CONSTRAINT member_feed_event_check,
    ADD CONSTRAINT member_feed_event_check CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed',
        'mail_forwarded', 'broadcast_approval_requested', 'discussion_post', 'broadcast_changes_requested', 'broadcast_approved'));
ALTER TABLE conversations
    DROP CONSTRAINT conversations_snoozed_by_fkey,
    DROP COLUMN snooze_returned_at,
    DROP COLUMN snoozed_by_member_id;
