-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_latest_page_url_check;
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_latest_page_title_check;

-- +goose Down
