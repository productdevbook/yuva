-- +goose Up
CREATE TABLE ai_documents (
    id                   uuid PRIMARY KEY,
    workspace_id         uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id             uuid NOT NULL,
    title                text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
    locale               text NOT NULL,
    kind                 text NOT NULL CHECK (kind IN ('text')),
    audience             text NOT NULL CHECK (audience IN ('customers', 'team')),
    body                 text NOT NULL CHECK (length(body) BETWEEN 1 AND 100000),
    state                text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'ready')),
    created_by_member_id uuid,
    created_at           timestamptz NOT NULL,
    updated_at           timestamptz NOT NULL,
    UNIQUE (workspace_id, inbox_id, id),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES ai_inboxes (workspace_id, inbox_id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, created_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (created_by_member_id)
);
CREATE INDEX ai_documents_list_idx ON ai_documents (workspace_id, inbox_id, created_at DESC, id DESC);

-- +goose Down
DROP TABLE ai_documents;
