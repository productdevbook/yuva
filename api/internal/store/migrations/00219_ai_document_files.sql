-- +goose Up
ALTER TABLE ai_documents ADD COLUMN storage_key text CHECK (storage_key <> '');

-- +goose Down
ALTER TABLE ai_documents DROP COLUMN storage_key;
