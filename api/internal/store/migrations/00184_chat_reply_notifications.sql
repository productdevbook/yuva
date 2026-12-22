-- +goose Up
ALTER TABLE chat_channels
    ADD COLUMN reply_preview boolean NOT NULL DEFAULT true,
    ADD COLUMN reply_sound   boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE chat_channels
    DROP COLUMN reply_sound,
    DROP COLUMN reply_preview;
