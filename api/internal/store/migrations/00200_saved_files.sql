-- +goose Up
ALTER TABLE canned_replies ADD CONSTRAINT canned_replies_workspace_id_id_key UNIQUE (workspace_id, id);

CREATE TABLE saved_files (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    canned_reply_id uuid,
    macro_id        uuid,
    storage_key     text NOT NULL UNIQUE,
    filename        text NOT NULL CHECK (length(filename) BETWEEN 1 AND 255),
    content_type    text NOT NULL,
    size_bytes      bigint NOT NULL CHECK (size_bytes >= 0),
    created_at      timestamptz NOT NULL,
    CHECK (num_nonnulls(canned_reply_id, macro_id) = 1),
    FOREIGN KEY (workspace_id, canned_reply_id) REFERENCES canned_replies (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, macro_id) REFERENCES macros (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX saved_files_canned_reply_idx ON saved_files (workspace_id, canned_reply_id) WHERE canned_reply_id IS NOT NULL;
CREATE INDEX saved_files_macro_idx ON saved_files (workspace_id, macro_id) WHERE macro_id IS NOT NULL;

-- +goose Down
DROP TABLE saved_files;
ALTER TABLE canned_replies DROP CONSTRAINT canned_replies_workspace_id_id_key;
