-- +goose Up
ALTER TABLE sla_policies ADD COLUMN notify_member_ids uuid[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE sla_policies DROP COLUMN notify_member_ids;
