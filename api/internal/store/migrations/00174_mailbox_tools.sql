-- +goose NO TRANSACTION
-- +goose Up
-- Each statement commits alone: ingest reads message_emails and then writes contacts, so a migration
-- that holds the one while it waits for the other can deadlock with it.

-- When each sender was last told that the mailbox's owner is away.
CREATE TABLE IF NOT EXISTS out_of_office_replies (
    workspace_id uuid        NOT NULL,
    contact_id   uuid        NOT NULL,
    inbox_id     uuid        NOT NULL,
    sent_at      timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, contact_id, inbox_id),
    FOREIGN KEY (workspace_id, contact_id) REFERENCES contacts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS mailbox_out_of_office (
    workspace_id uuid        NOT NULL,
    inbox_id     uuid        NOT NULL,
    enabled      boolean     NOT NULL,
    starts_at    timestamptz NOT NULL,
    ends_at      timestamptz NOT NULL CHECK (ends_at > starts_at),
    subject      text        NOT NULL DEFAULT '' CHECK (length(subject) <= 200),
    body         text        NOT NULL CHECK (length(body) <= 5000),
    updated_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, inbox_id),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE,
    CHECK (NOT enabled OR body <> '')
);

-- Files of an inbound mail that were not kept ([{filename, size, reason}]; NULL when all were), and
-- when a member left its sender's mailing list.
ALTER TABLE message_emails
    ADD COLUMN IF NOT EXISTS skipped_attachments jsonb,
    ADD COLUMN IF NOT EXISTS unsubscribed_at timestamptz;

-- +goose Down
ALTER TABLE message_emails DROP COLUMN IF EXISTS unsubscribed_at, DROP COLUMN IF EXISTS skipped_attachments;
DROP TABLE IF EXISTS mailbox_out_of_office;
DROP TABLE IF EXISTS out_of_office_replies;
