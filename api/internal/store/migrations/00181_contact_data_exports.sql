-- +goose Up
-- A contact deleted by a path that does not know of exports leaves the row without its contact, so
-- the retention job still finds the file; storage_key is set before the file is written for the same reason.
CREATE TABLE contact_data_exports (
    id                     uuid PRIMARY KEY,
    workspace_id           uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    contact_id             uuid,
    include_internal_notes boolean     NOT NULL,
    include_attachments    boolean     NOT NULL,
    status                 text        NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    size_bytes             bigint      NOT NULL DEFAULT 0,
    storage_key            text        NOT NULL,
    error                  text        CHECK (error IN ('too_large', 'internal')),
    created_by             uuid,
    created_at             timestamptz NOT NULL,
    finished_at            timestamptz,
    expires_at             timestamptz NOT NULL,
    FOREIGN KEY (workspace_id, contact_id) REFERENCES contacts (workspace_id, id) ON DELETE SET NULL (contact_id),
    FOREIGN KEY (workspace_id, created_by) REFERENCES members (workspace_id, id) ON DELETE SET NULL (created_by)
);
CREATE INDEX contact_data_exports_contact_idx ON contact_data_exports (workspace_id, contact_id, created_at DESC);
CREATE INDEX contact_data_exports_expires_idx ON contact_data_exports (workspace_id, expires_at);

-- +goose Down
DROP TABLE contact_data_exports;
