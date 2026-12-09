-- +goose Up
CREATE TABLE channel_origins (
    workspace_id uuid NOT NULL,
    channel_id uuid NOT NULL,
    origin text NOT NULL CHECK (length(origin) <= 300),
    allowed boolean NOT NULL,
    first_seen_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, channel_id, origin),
    FOREIGN KEY (workspace_id, channel_id) REFERENCES channels (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX channel_origins_last_seen_idx ON channel_origins (workspace_id, last_seen_at);

-- +goose Down
DROP TABLE channel_origins;
