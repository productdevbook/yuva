-- +goose Up
ALTER TABLE discussions
    ADD COLUMN assignee_id    uuid,
    ADD COLUMN merged_into_id uuid,
    ADD CONSTRAINT discussions_assignee_fk FOREIGN KEY (workspace_id, assignee_id)
        REFERENCES members (workspace_id, id) ON DELETE SET NULL (assignee_id),
    ADD CONSTRAINT discussions_merged_into_fk FOREIGN KEY (workspace_id, merged_into_id)
        REFERENCES discussions (workspace_id, id) ON DELETE SET NULL (merged_into_id);
CREATE INDEX discussions_assignee_idx ON discussions (workspace_id, assignee_id) WHERE assignee_id IS NOT NULL;
CREATE INDEX discussions_merged_into_idx ON discussions (workspace_id, merged_into_id) WHERE merged_into_id IS NOT NULL;

-- +goose Down
DROP INDEX discussions_merged_into_idx;
DROP INDEX discussions_assignee_idx;
ALTER TABLE discussions
    DROP CONSTRAINT discussions_merged_into_fk,
    DROP CONSTRAINT discussions_assignee_fk,
    DROP COLUMN merged_into_id,
    DROP COLUMN assignee_id;
