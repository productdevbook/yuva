-- +goose Up
CREATE TABLE broadcast_signoffs (
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    broadcast_id       uuid NOT NULL,
    state              text NOT NULL CHECK (state IN ('requested', 'changes_requested')),
    requested_by       uuid,
    requested_by_key   uuid,
    requested_at       timestamptz NOT NULL,
    reviewer_id        uuid,
    note               text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    send_at            timestamptz,
    requested_revision text NOT NULL,
    snapshot           jsonb NOT NULL,
    decided_by         uuid,
    decided_at         timestamptz,
    decided_comment    text NOT NULL DEFAULT '' CHECK (length(decided_comment) <= 1000),
    decided_snapshot   jsonb,
    PRIMARY KEY (workspace_id, broadcast_id),
    FOREIGN KEY (workspace_id, broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, requested_by) REFERENCES members (workspace_id, id) ON DELETE SET NULL (requested_by),
    FOREIGN KEY (workspace_id, requested_by_key) REFERENCES api_keys (workspace_id, id) ON DELETE SET NULL (requested_by_key),
    FOREIGN KEY (workspace_id, reviewer_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (reviewer_id),
    FOREIGN KEY (workspace_id, decided_by) REFERENCES members (workspace_id, id) ON DELETE SET NULL (decided_by)
);
CREATE INDEX broadcast_signoffs_requested_idx ON broadcast_signoffs (workspace_id, state) WHERE state = 'requested';
ALTER TABLE workspaces ADD COLUMN broadcasts_require_signoff boolean NOT NULL DEFAULT false;
ALTER TABLE member_feed
    ADD COLUMN body text NOT NULL DEFAULT '' CHECK (length(body) <= 300),
    DROP CONSTRAINT member_feed_event_check,
    ADD CONSTRAINT member_feed_event_check CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed',
        'mail_forwarded', 'broadcast_approval_requested', 'discussion_post', 'broadcast_changes_requested', 'broadcast_approved'));

-- +goose Down
DELETE FROM member_feed WHERE event IN ('broadcast_changes_requested', 'broadcast_approved');
ALTER TABLE member_feed
    DROP CONSTRAINT member_feed_event_check,
    ADD CONSTRAINT member_feed_event_check CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed',
        'mail_forwarded', 'broadcast_approval_requested', 'discussion_post')),
    DROP COLUMN body;
ALTER TABLE workspaces DROP COLUMN broadcasts_require_signoff;
DROP TABLE broadcast_signoffs;
