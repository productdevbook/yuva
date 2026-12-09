-- +goose Up
ALTER TABLE workspaces
    ADD COLUMN timezone text CHECK (length(timezone) BETWEEN 1 AND 64),
    ADD COLUMN week_start text NOT NULL DEFAULT 'monday' CHECK (week_start IN ('monday', 'sunday', 'saturday')),
    ADD COLUMN logo_key text,
    ADD COLUMN logo_version int NOT NULL DEFAULT 0,
    ADD COLUMN join_role text NOT NULL DEFAULT 'agent' CHECK (join_role IN ('agent', 'admin'));

ALTER TABLE members ADD COLUMN last_active_at timestamptz;

-- People an owner or admin removed: they do not join again by domain until they accept an invite.
CREATE TABLE member_removals (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    person_id    uuid NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    removed_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, person_id)
);

ALTER TABLE teams ADD COLUMN handle text CHECK (handle ~ '^[a-z0-9][a-z0-9_-]{1,31}$');
CREATE UNIQUE INDEX teams_handle_key ON teams (workspace_id, lower(handle)) WHERE handle IS NOT NULL;

ALTER TABLE sso_domains
    ADD COLUMN "join" boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT sso_domains_join_check CHECK (NOT "join" OR verified_at IS NOT NULL);

-- +goose Down
ALTER TABLE sso_domains DROP CONSTRAINT sso_domains_join_check, DROP COLUMN "join";
DROP INDEX teams_handle_key;
ALTER TABLE teams DROP COLUMN handle;
DROP TABLE member_removals;
ALTER TABLE members DROP COLUMN last_active_at;
ALTER TABLE workspaces
    DROP COLUMN join_role,
    DROP COLUMN logo_version,
    DROP COLUMN logo_key,
    DROP COLUMN week_start,
    DROP COLUMN timezone;
