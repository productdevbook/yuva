-- +goose Up
-- Contacts a member or key marked as spam: mail from them starts new conversations in Spam.
CREATE TABLE spam_senders (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    contact_id   uuid NOT NULL,
    created_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, contact_id),
    FOREIGN KEY (workspace_id, contact_id) REFERENCES contacts (workspace_id, id) ON DELETE CASCADE
);
-- spam_sender marks a conversation flagged because its sender is spam; lifting the sender lifts it.
ALTER TABLE conversations ADD COLUMN spam_sender boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE conversations DROP COLUMN spam_sender;
DROP TABLE spam_senders;
