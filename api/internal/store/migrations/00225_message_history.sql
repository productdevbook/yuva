-- +goose Up
-- A customer's message an API key stored with reopen: false: nobody is asked to answer it.
ALTER TABLE messages ADD COLUMN history boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE messages DROP COLUMN history;
