-- +goose Up
ALTER TABLE broadcasts ADD COLUMN goal_id uuid,
    ADD FOREIGN KEY (workspace_id, goal_id) REFERENCES analytics_goals (workspace_id, id) ON DELETE SET NULL (goal_id);
CREATE INDEX broadcast_deliveries_sent_idx ON broadcast_deliveries (workspace_id, broadcast_id, (coalesce(sent_at, bounced_at)))
    WHERE sent_at IS NOT NULL OR bounced_at IS NOT NULL;

-- +goose Down
DROP INDEX broadcast_deliveries_sent_idx;
ALTER TABLE broadcasts DROP COLUMN goal_id;
