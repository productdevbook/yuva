-- +goose Up
ALTER TABLE member_feed
    ALTER COLUMN conversation_id DROP NOT NULL,
    ADD COLUMN broadcast_id       uuid,
    ADD COLUMN discussion_id      uuid,
    ADD COLUMN sla_target         text CHECK (sla_target IN ('first_reply', 'next_reply', 'resolution')),
    ADD COLUMN sla_policy_id      uuid,
    ADD COLUMN sla_target_minutes integer,
    ADD COLUMN done_at            timestamptz,
    ADD COLUMN snoozed_until      timestamptz,
    ADD COLUMN snooze_until_reply boolean NOT NULL DEFAULT false,
    ADD COLUMN returned_at        timestamptz,
    ADD COLUMN sort_at            timestamptz;
UPDATE member_feed SET sort_at = created_at;
ALTER TABLE member_feed
    ALTER COLUMN sort_at SET NOT NULL,
    ADD CONSTRAINT member_feed_subject_check CHECK (num_nonnulls(conversation_id, broadcast_id, discussion_id) = 1),
    ADD CONSTRAINT member_feed_broadcast_fk FOREIGN KEY (workspace_id, broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE CASCADE,
    ADD CONSTRAINT member_feed_discussion_fk FOREIGN KEY (workspace_id, discussion_id) REFERENCES discussions (workspace_id, id) ON DELETE CASCADE,
    ADD CONSTRAINT member_feed_sla_policy_fk FOREIGN KEY (workspace_id, sla_policy_id) REFERENCES sla_policies (workspace_id, id) ON DELETE SET NULL (sla_policy_id),
    DROP CONSTRAINT member_feed_event_check,
    ADD CONSTRAINT member_feed_event_check CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed',
        'mail_forwarded', 'broadcast_approval_requested', 'discussion_post'));
DROP INDEX member_feed_member_idx;
CREATE INDEX member_feed_member_idx ON member_feed (workspace_id, member_id, sort_at DESC, id DESC);
CREATE INDEX member_feed_snoozed_idx ON member_feed (workspace_id, snoozed_until) WHERE snoozed_until IS NOT NULL;
CREATE INDEX member_feed_broadcast_idx ON member_feed (workspace_id, broadcast_id) WHERE broadcast_id IS NOT NULL;
CREATE INDEX member_feed_discussion_idx ON member_feed (workspace_id, discussion_id) WHERE discussion_id IS NOT NULL;
CREATE INDEX member_feed_sla_policy_idx ON member_feed (workspace_id, sla_policy_id) WHERE sla_policy_id IS NOT NULL;

-- +goose Down
DELETE FROM member_feed WHERE conversation_id IS NULL OR event IN ('broadcast_approval_requested', 'discussion_post');
DROP INDEX member_feed_sla_policy_idx;
DROP INDEX member_feed_discussion_idx;
DROP INDEX member_feed_broadcast_idx;
DROP INDEX member_feed_snoozed_idx;
DROP INDEX member_feed_member_idx;
CREATE INDEX member_feed_member_idx ON member_feed (workspace_id, member_id, created_at DESC, id DESC);
ALTER TABLE member_feed
    DROP CONSTRAINT member_feed_event_check,
    ADD CONSTRAINT member_feed_event_check CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed', 'mail_forwarded')),
    DROP CONSTRAINT member_feed_subject_check,
    DROP COLUMN broadcast_id,
    DROP COLUMN discussion_id,
    DROP COLUMN sla_target,
    DROP COLUMN sla_policy_id,
    DROP COLUMN sla_target_minutes,
    DROP COLUMN done_at,
    DROP COLUMN snoozed_until,
    DROP COLUMN snooze_until_reply,
    DROP COLUMN returned_at,
    DROP COLUMN sort_at,
    ALTER COLUMN conversation_id SET NOT NULL;
