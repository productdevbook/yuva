-- +goose Up
-- transcript_conversation_ids has no foreign key: a merge deletes a conversation it names, and the
-- confirmation follows conversation_redirects to the one that took its messages.
ALTER TABLE chat_channels
    ADD COLUMN transcript boolean NOT NULL DEFAULT true;
ALTER TABLE email_confirmations
    ADD COLUMN transcript_conversation_ids uuid[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE email_confirmations
    DROP COLUMN transcript_conversation_ids;
ALTER TABLE chat_channels
    DROP COLUMN transcript;
