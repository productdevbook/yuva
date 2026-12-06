-- +goose Up
CREATE TABLE member_feed (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    member_id       uuid NOT NULL,
    event           text NOT NULL CHECK (event IN ('assigned_to_me', 'mentioned', 'forward_answer', 'sla_breached', 'scheduled_send_failed', 'mail_forwarded')),
    conversation_id uuid NOT NULL,
    message_id      uuid,
    actor           text NOT NULL DEFAULT '',
    created_at      timestamptz NOT NULL,
    read_at         timestamptz,
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, message_id) REFERENCES messages (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX member_feed_member_idx ON member_feed (workspace_id, member_id, created_at DESC, id DESC);
CREATE INDEX member_feed_unread_idx ON member_feed (workspace_id, member_id, conversation_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX member_feed_message_key ON member_feed (workspace_id, member_id, message_id, event) WHERE message_id IS NOT NULL;
CREATE INDEX member_feed_message_idx ON member_feed (workspace_id, message_id) WHERE message_id IS NOT NULL;
CREATE INDEX member_feed_conversation_idx ON member_feed (workspace_id, conversation_id);

-- +goose Down
DROP TABLE member_feed;
