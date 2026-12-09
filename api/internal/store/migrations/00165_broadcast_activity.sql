-- +goose Up
CREATE TABLE broadcast_activity (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    broadcast_id uuid NOT NULL,
    kind         text NOT NULL CHECK (kind IN ('comment', 'test_sent', 'signoff_requested', 'signoff_changes_requested',
                                               'signoff_approved', 'signoff_withdrawn', 'scheduled', 'unscheduled',
                                               'paused', 'resumed', 'cancelled')),
    actor        text NOT NULL CHECK (actor IN ('member', 'api_key', 'system')),
    member_id    uuid,
    api_key_id   uuid,
    via          text,
    body         text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
    detail       jsonb NOT NULL DEFAULT '{}',
    created_at   timestamptz NOT NULL,
    FOREIGN KEY (workspace_id, broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (member_id),
    FOREIGN KEY (workspace_id, api_key_id) REFERENCES api_keys (workspace_id, id) ON DELETE SET NULL (api_key_id)
);
CREATE INDEX broadcast_activity_broadcast_idx ON broadcast_activity (workspace_id, broadcast_id, created_at DESC, id DESC);
CREATE INDEX broadcast_activity_markers_idx ON broadcast_activity (workspace_id, kind, created_at)
    WHERE kind IN ('paused', 'resumed', 'cancelled', 'scheduled');

-- +goose Down
DROP TABLE broadcast_activity;
