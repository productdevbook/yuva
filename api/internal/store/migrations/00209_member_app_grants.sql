-- +goose Up
ALTER TABLE oauth_grants
    ADD COLUMN per_device  boolean NOT NULL DEFAULT false,
    ADD COLUMN device_name text CHECK (length(device_name) BETWEEN 1 AND 200);

DROP INDEX oauth_grants_active_idx;
CREATE UNIQUE INDEX oauth_grants_active_idx ON oauth_grants (workspace_id, member_id, client_id) WHERE revoked_at IS NULL AND NOT per_device;
CREATE INDEX oauth_grants_member_idx ON oauth_grants (workspace_id, member_id) WHERE revoked_at IS NULL;

ALTER TABLE oauth_tokens ADD COLUMN successor_id uuid;

-- +goose Down
ALTER TABLE oauth_tokens DROP COLUMN successor_id;
DELETE FROM oauth_grants WHERE per_device;
DROP INDEX oauth_grants_member_idx;
DROP INDEX oauth_grants_active_idx;
CREATE UNIQUE INDEX oauth_grants_active_idx ON oauth_grants (workspace_id, member_id, client_id) WHERE revoked_at IS NULL;
ALTER TABLE oauth_grants DROP COLUMN device_name, DROP COLUMN per_device;
