-- +goose Up
CREATE TABLE conversation_followers (
    workspace_id    uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    conversation_id uuid        NOT NULL,
    member_id       uuid        NOT NULL,
    created_at      timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, conversation_id, member_id),
    FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX conversation_followers_member_idx ON conversation_followers (workspace_id, member_id, conversation_id);
ALTER TABLE members
    ADD COLUMN follow_on_reply   boolean NOT NULL DEFAULT false,
    ADD COLUMN follow_on_mention boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE members DROP COLUMN follow_on_mention, DROP COLUMN follow_on_reply;
DROP TABLE conversation_followers;
