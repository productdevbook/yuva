-- +goose Up
CREATE TABLE broadcast_audiences (
    id           uuid PRIMARY KEY,
    workspace_id uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id     uuid        NOT NULL,
    name         text        NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    audience     jsonb       NOT NULL,
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX broadcast_audiences_name_idx ON broadcast_audiences (workspace_id, inbox_id, lower(name));

-- A tag rule without tag_ids matches nobody: a server of the release before drops the field it does not know.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION broadcast_rules_match(workspace uuid, contact uuid, first_seen timestamptz, last_active timestamptz, rules jsonb,
                                                 timezone text, measured timestamptz, today timestamptz) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(rules) AS r (type text, op text, value text, broadcast_id uuid, tag_ids uuid[])
        WHERE NOT coalesce(CASE
            WHEN r.type IN ('first_seen', 'last_active') THEN broadcast_day_matches(
                ((CASE r.type WHEN 'last_active' THEN coalesce(last_active, first_seen) ELSE first_seen END) AT TIME ZONE timezone)::date,
                r.op, r.value, (measured AT TIME ZONE timezone)::date, (today AT TIME ZONE timezone)::date)
            WHEN r.type = 'clicked' THEN EXISTS (
                SELECT 1 FROM broadcast_deliveries d
                WHERE d.workspace_id = workspace AND d.broadcast_id = r.broadcast_id AND d.contact_id = contact
                  AND CASE r.op WHEN 'clicked' THEN d.clicked_at IS NOT NULL
                                WHEN 'not_clicked' THEN d.sent_at IS NOT NULL AND d.clicked_at IS NULL
                                ELSE false END)
            WHEN r.type = 'tag' AND r.op IN ('has', 'has_not') AND cardinality(r.tag_ids) > 0 THEN (r.op = 'has') = EXISTS (
                SELECT 1 FROM contact_tag_assignments a
                WHERE a.workspace_id = workspace AND a.contact_id = contact AND a.tag_id = ANY(r.tag_ids))
            ELSE false END, false))
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION broadcast_rules_match(workspace uuid, contact uuid, first_seen timestamptz, last_active timestamptz, rules jsonb,
                                                 timezone text, measured timestamptz, today timestamptz) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(rules) AS r (type text, op text, value text, broadcast_id uuid)
        WHERE NOT coalesce(CASE
            WHEN r.type IN ('first_seen', 'last_active') THEN broadcast_day_matches(
                ((CASE r.type WHEN 'last_active' THEN coalesce(last_active, first_seen) ELSE first_seen END) AT TIME ZONE timezone)::date,
                r.op, r.value, (measured AT TIME ZONE timezone)::date, (today AT TIME ZONE timezone)::date)
            WHEN r.type = 'clicked' THEN EXISTS (
                SELECT 1 FROM broadcast_deliveries d
                WHERE d.workspace_id = workspace AND d.broadcast_id = r.broadcast_id AND d.contact_id = contact
                  AND CASE r.op WHEN 'clicked' THEN d.clicked_at IS NOT NULL
                                WHEN 'not_clicked' THEN d.sent_at IS NOT NULL AND d.clicked_at IS NULL
                                ELSE false END)
            ELSE false END, false))
$$;
-- +goose StatementEnd
DROP TABLE broadcast_audiences;
