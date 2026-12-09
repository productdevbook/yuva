-- +goose Up
ALTER TABLE list_imports
    ADD COLUMN constants jsonb NOT NULL DEFAULT '[]',
    ADD COLUMN size_bytes bigint CHECK (size_bytes >= 0);

-- +goose Down
ALTER TABLE list_imports DROP COLUMN constants, DROP COLUMN size_bytes;
