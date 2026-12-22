-- +goose Up
-- 00194 validates the conversations constraint and builds its index outside a transaction, so
-- conversations is not scanned while it is locked.
CREATE TABLE proactive_messages (
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    id                  uuid NOT NULL,
    channel_id          uuid NOT NULL,
    name                text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    text                text NOT NULL CHECK (length(text) BETWEEN 1 AND 500),
    translations        jsonb NOT NULL DEFAULT '{}',
    url_patterns        text[] NOT NULL CHECK (cardinality(url_patterns) BETWEEN 1 AND 10),
    delay_seconds       integer NOT NULL CHECK (delay_seconds BETWEEN 0 AND 3600),
    business_hours_only boolean NOT NULL DEFAULT false,
    enabled             boolean NOT NULL DEFAULT true,
    position            integer NOT NULL,
    revision            integer NOT NULL DEFAULT 1,
    created_at          timestamptz NOT NULL,
    updated_at          timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, id),
    FOREIGN KEY (workspace_id, channel_id) REFERENCES chat_channels (workspace_id, channel_id) ON DELETE CASCADE
);
CREATE INDEX proactive_messages_channel_idx ON proactive_messages (workspace_id, channel_id, position);
ALTER TABLE conversations
    ADD COLUMN proactive_message_id uuid,
    ADD CONSTRAINT conversations_proactive_message_fkey FOREIGN KEY (workspace_id, proactive_message_id)
        REFERENCES proactive_messages (workspace_id, id) ON DELETE SET NULL (proactive_message_id) NOT VALID;

-- +goose Down
ALTER TABLE conversations
    DROP CONSTRAINT conversations_proactive_message_fkey,
    DROP COLUMN proactive_message_id;
DROP TABLE proactive_messages;
