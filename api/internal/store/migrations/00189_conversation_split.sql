-- +goose Up
-- 00190 validates the constraint and builds the index outside a transaction, so conversations is not
-- scanned while it is locked.
ALTER TABLE conversations
    ADD COLUMN split_from_id uuid,
    ADD COLUMN split_at      timestamptz,
    ADD CONSTRAINT conversations_split_from_fkey FOREIGN KEY (workspace_id, split_from_id)
        REFERENCES conversations (workspace_id, id) ON DELETE SET NULL (split_from_id) NOT VALID;

-- +goose Down
ALTER TABLE conversations
    DROP CONSTRAINT conversations_split_from_fkey,
    DROP COLUMN split_at,
    DROP COLUMN split_from_id;
