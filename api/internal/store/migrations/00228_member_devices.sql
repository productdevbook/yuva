-- +goose Up
CREATE TABLE member_devices (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    member_id       uuid NOT NULL,
    grant_id        uuid NOT NULL,
    platform        text NOT NULL CHECK (platform IN ('ios', 'android')),
    environment     text NOT NULL CHECK (environment IN ('production', 'sandbox')),
    token           text NOT NULL,
    app_id          text NOT NULL,
    key             bytea NOT NULL,
    name            text NOT NULL,
    created_at      timestamptz NOT NULL,
    updated_at      timestamptz NOT NULL,
    last_success_at timestamptz,
    last_failure_at timestamptz,
    last_error      text,
    UNIQUE (workspace_id, token),
    UNIQUE (workspace_id, grant_id),
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, grant_id) REFERENCES oauth_grants (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX member_devices_member_idx ON member_devices (workspace_id, member_id);

-- The server's own key at each push relay: it belongs to no workspace.
CREATE TABLE push_relay_keys (
    relay_url  text PRIMARY KEY,
    server_id  text NOT NULL,
    key        bytea NOT NULL,
    created_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE push_relay_keys;
DROP TABLE member_devices;
