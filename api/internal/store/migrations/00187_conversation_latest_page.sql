-- +goose Up
ALTER TABLE conversations
    ADD COLUMN latest_page_url   text CHECK (length(latest_page_url) BETWEEN 1 AND 2000),
    ADD COLUMN latest_page_title text CHECK (length(latest_page_title) <= 300),
    ADD COLUMN latest_page_at    timestamptz;

-- +goose Down
ALTER TABLE conversations
    DROP COLUMN latest_page_at,
    DROP COLUMN latest_page_title,
    DROP COLUMN latest_page_url;
