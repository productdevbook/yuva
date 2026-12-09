-- +goose Up
CREATE TABLE conversation_redirects (
    from_id      uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    to_id        uuid NOT NULL,
    email_token  text,
    created_at   timestamptz NOT NULL,
    FOREIGN KEY (workspace_id, to_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX conversation_redirects_to_idx ON conversation_redirects (workspace_id, to_id);
CREATE INDEX conversation_redirects_token_idx ON conversation_redirects (workspace_id, email_token) WHERE email_token IS NOT NULL;

-- +goose Down
DROP TABLE conversation_redirects;
