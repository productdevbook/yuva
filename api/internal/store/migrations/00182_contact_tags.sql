-- +goose Up
CREATE TABLE contact_tags (
    id           uuid PRIMARY KEY,
    workspace_id uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         text        NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    color        text        NOT NULL CHECK (color ~ '^#[0-9a-f]{6}$'),
    created_at   timestamptz NOT NULL,
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX contact_tags_name_idx ON contact_tags (workspace_id, lower(name));

CREATE TABLE contact_tag_assignments (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    contact_id   uuid NOT NULL,
    tag_id       uuid NOT NULL,
    PRIMARY KEY (workspace_id, contact_id, tag_id),
    FOREIGN KEY (workspace_id, contact_id) REFERENCES contacts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, tag_id) REFERENCES contact_tags (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX contact_tag_assignments_tag_idx ON contact_tag_assignments (workspace_id, tag_id);

-- +goose Down
DROP TABLE contact_tag_assignments;
DROP TABLE contact_tags;
