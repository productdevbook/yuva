-- +goose Up
CREATE TABLE ai_budgets (
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    month               date NOT NULL CHECK (extract(day FROM month) = 1),
    spent_micros        bigint NOT NULL CHECK (spent_micros >= 0),
    day                 date NOT NULL,
    day_customer_micros bigint NOT NULL CHECK (day_customer_micros >= 0),
    warned_at           timestamptz,
    stopped_at          timestamptz,
    day_stopped_at      timestamptz,
    PRIMARY KEY (workspace_id, month)
);

CREATE TABLE ai_usage_daily (
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    day                date NOT NULL,
    inbox_id           uuid,
    purpose            text NOT NULL CHECK (purpose IN ('answer', 'draft', 'summary', 'try', 'question', 'file', 'test')),
    model              text NOT NULL,
    calls              bigint NOT NULL,
    input_tokens       bigint NOT NULL,
    cache_read_tokens  bigint NOT NULL,
    cache_write_tokens bigint NOT NULL,
    output_tokens      bigint NOT NULL,
    cost_micros        bigint NOT NULL,
    UNIQUE NULLS NOT DISTINCT (workspace_id, day, inbox_id, purpose, model),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX ai_usage_daily_inbox_idx ON ai_usage_daily (workspace_id, inbox_id, day);

-- +goose Down
DROP TABLE ai_usage_daily;
DROP TABLE ai_budgets;
