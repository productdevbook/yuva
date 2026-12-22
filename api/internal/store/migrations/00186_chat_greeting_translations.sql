-- +goose Up
ALTER TABLE chat_channels ADD COLUMN greeting_translations jsonb NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE chat_channels DROP COLUMN greeting_translations;
