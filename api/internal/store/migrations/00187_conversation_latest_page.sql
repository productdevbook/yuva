-- +goose Up
-- 00188 validates both checks, so the table is not scanned while conversations is locked.
ALTER TABLE conversations
    ADD COLUMN latest_page_url   text,
    ADD COLUMN latest_page_title text,
    ADD COLUMN latest_page_at    timestamptz,
    ADD CONSTRAINT conversations_latest_page_url_check CHECK (length(latest_page_url) BETWEEN 1 AND 2000) NOT VALID,
    ADD CONSTRAINT conversations_latest_page_title_check CHECK (length(latest_page_title) <= 300) NOT VALID;

-- +goose Down
ALTER TABLE conversations
    DROP COLUMN latest_page_at,
    DROP COLUMN latest_page_title,
    DROP COLUMN latest_page_url;
