-- +goose Up
-- The one address the Reply-To of a received mail names, when it is neither the sender nor ours.
-- copies_delivered is set when a sent mail bounced: its Cc and Bcc have it, so sending it again leaves them out.
ALTER TABLE message_emails
    ADD COLUMN reply_to text,
    ADD COLUMN copies_delivered boolean NOT NULL DEFAULT false;

-- format is how the body was written. draft_to is the To a reply draft keeps for its send; empty once that address
-- was erased with its contact, so the draft does not fall back to someone it was not written to.
ALTER TABLE messages
    ADD COLUMN format text NOT NULL DEFAULT 'text',
    ADD COLUMN draft_to text,
    ADD CONSTRAINT messages_format_check CHECK (format IN ('text', 'markdown')) NOT VALID;

-- +goose Down
ALTER TABLE messages
    DROP COLUMN format,
    DROP COLUMN draft_to;
ALTER TABLE message_emails
    DROP COLUMN reply_to,
    DROP COLUMN copies_delivered;
