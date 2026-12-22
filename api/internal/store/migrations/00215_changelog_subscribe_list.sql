-- +goose Up
ALTER TABLE changelogs
    ADD COLUMN subscribe_list_id uuid,
    ADD CONSTRAINT changelogs_subscribe_list_fkey FOREIGN KEY (workspace_id, subscribe_list_id)
        REFERENCES mailing_lists (workspace_id, id) ON DELETE SET NULL (subscribe_list_id);

-- +goose Down
ALTER TABLE changelogs
    DROP CONSTRAINT changelogs_subscribe_list_fkey,
    DROP COLUMN subscribe_list_id;
