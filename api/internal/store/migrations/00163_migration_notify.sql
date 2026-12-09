-- +goose Up
CREATE TABLE migration_notify (
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    migration_id     uuid NOT NULL,
    member_id        uuid NOT NULL,
    notify           boolean NOT NULL,
    mailed_at        timestamptz,
    mailed_reason    text NOT NULL DEFAULT '',
    copied_mailed_at timestamptz,
    updated_at       timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, migration_id, member_id),
    FOREIGN KEY (workspace_id, migration_id) REFERENCES migrations (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX migration_notify_member_idx ON migration_notify (workspace_id, member_id);

-- +goose Down
DROP TABLE migration_notify;
