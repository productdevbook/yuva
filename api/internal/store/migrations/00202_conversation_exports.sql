-- +goose Up
-- inbox_ids is NULL for every shared inbox. The filters have no foreign keys: an export never widens because
-- the contact or inbox it was limited to is gone. generation goes up when content was removed that a running
-- export may have read.
CREATE TABLE conversation_exports (
    id            uuid PRIMARY KEY,
    workspace_id  uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    format        text        NOT NULL CHECK (format IN ('json', 'csv')),
    inbox_id      uuid,
    inbox_ids     uuid[],
    contact_id    uuid,
    since         timestamptz,
    until         timestamptz,
    include_notes boolean     NOT NULL,
    state         text        NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'running', 'done', 'failed')),
    generation    integer     NOT NULL DEFAULT 0,
    conversations bigint      NOT NULL DEFAULT 0,
    messages      bigint      NOT NULL DEFAULT 0,
    size_bytes    bigint      NOT NULL DEFAULT 0,
    storage_key   text        NOT NULL,
    error         text        CHECK (error IN ('too_large', 'internal')),
    created_by    uuid,
    created_at    timestamptz NOT NULL,
    finished_at   timestamptz,
    expires_at    timestamptz NOT NULL,
    CHECK (since < until),
    FOREIGN KEY (workspace_id, created_by) REFERENCES members (workspace_id, id) ON DELETE SET NULL (created_by)
);
CREATE INDEX conversation_exports_created_idx ON conversation_exports (workspace_id, created_at DESC);
CREATE INDEX conversation_exports_expires_idx ON conversation_exports (workspace_id, expires_at);

-- +goose Down
DROP TABLE conversation_exports;
