-- +goose NO TRANSACTION
-- +goose Up
ALTER TABLE saved_views ADD COLUMN IF NOT EXISTS object text NOT NULL DEFAULT 'conversation';
ALTER TABLE contact_external_ids ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'unknown';
ALTER TABLE list_imports ALTER COLUMN list_id DROP NOT NULL;

-- +goose StatementBegin
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_views_object_check') THEN
        ALTER TABLE saved_views ADD CONSTRAINT saved_views_object_check CHECK (object IN ('conversation', 'contact')) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contact_external_ids_source_check') THEN
        ALTER TABLE contact_external_ids ADD CONSTRAINT contact_external_ids_source_check
            CHECK (source IN ('token', 'api', 'import', 'unknown')) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'list_imports_consent_check') THEN
        ALTER TABLE list_imports ADD CONSTRAINT list_imports_consent_check CHECK (
            (list_id IS NULL AND attestation = '' AND consent_source = '' AND NOT reconfirm)
            OR (list_id IS NOT NULL AND length(attestation) BETWEEN 1 AND 2000 AND length(consent_source) BETWEEN 1 AND 1000)
        ) NOT VALID;
    END IF;
END $$;
-- +goose StatementEnd

ALTER TABLE saved_views VALIDATE CONSTRAINT saved_views_object_check;
ALTER TABLE contact_external_ids VALIDATE CONSTRAINT contact_external_ids_source_check;
ALTER TABLE list_imports VALIDATE CONSTRAINT list_imports_consent_check;
ALTER TABLE list_imports DROP CONSTRAINT IF EXISTS list_imports_attestation_check;
ALTER TABLE list_imports DROP CONSTRAINT IF EXISTS list_imports_consent_source_check;

CREATE TABLE IF NOT EXISTS contact_duplicate_dismissals (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    contact_a    uuid NOT NULL,
    contact_b    uuid NOT NULL,
    member_id    uuid,
    created_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, contact_a, contact_b),
    CHECK (contact_a < contact_b),
    FOREIGN KEY (workspace_id, contact_a) REFERENCES contacts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, contact_b) REFERENCES contacts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (member_id)
);
CREATE INDEX IF NOT EXISTS contact_duplicate_dismissals_b_idx ON contact_duplicate_dismissals (workspace_id, contact_b);

DROP INDEX CONCURRENTLY IF EXISTS contacts_attributes_idx;
CREATE INDEX CONCURRENTLY IF NOT EXISTS contacts_attributes_idx ON contacts USING gin (attributes jsonb_path_ops);

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS contacts_attributes_idx;
DROP TABLE IF EXISTS contact_duplicate_dismissals;
DELETE FROM list_imports WHERE list_id IS NULL;
ALTER TABLE list_imports DROP CONSTRAINT IF EXISTS list_imports_consent_check;
ALTER TABLE list_imports ADD CONSTRAINT list_imports_attestation_check CHECK (length(attestation) BETWEEN 1 AND 2000);
ALTER TABLE list_imports ADD CONSTRAINT list_imports_consent_source_check CHECK (length(consent_source) BETWEEN 1 AND 1000);
ALTER TABLE list_imports ALTER COLUMN list_id SET NOT NULL;
ALTER TABLE contact_external_ids DROP CONSTRAINT IF EXISTS contact_external_ids_source_check;
ALTER TABLE contact_external_ids DROP COLUMN IF EXISTS source;
ALTER TABLE saved_views DROP CONSTRAINT IF EXISTS saved_views_object_check;
ALTER TABLE saved_views DROP COLUMN IF EXISTS object;
