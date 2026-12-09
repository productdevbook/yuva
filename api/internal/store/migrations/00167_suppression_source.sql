-- +goose Up
ALTER TABLE email_suppressions
    ADD COLUMN source_broadcast_id uuid,
    ADD FOREIGN KEY (workspace_id, source_broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE SET NULL (source_broadcast_id);
CREATE INDEX email_suppressions_listed_idx ON email_suppressions (workspace_id, created_at DESC, email) WHERE scope <> 'confirmations';
CREATE INDEX email_suppressions_source_idx ON email_suppressions (workspace_id, source_broadcast_id) WHERE source_broadcast_id IS NOT NULL;

-- +goose Down
DROP INDEX email_suppressions_source_idx;
DROP INDEX email_suppressions_listed_idx;
ALTER TABLE email_suppressions DROP COLUMN source_broadcast_id;
