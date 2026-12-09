-- +goose Up
-- last_period is the first day of the week or month the last scheduled summary covered, so each
-- period is mailed once even when several processes run the job.
CREATE TABLE report_subscriptions (
    workspace_id uuid NOT NULL,
    member_id    uuid NOT NULL,
    cadence      text NOT NULL CHECK (cadence IN ('weekly', 'monthly')),
    inbox_ids    uuid[] NOT NULL DEFAULT '{}',
    last_period  date,
    last_sent_at timestamptz,
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, member_id),
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE report_subscriptions;
