-- +goose Up
ALTER TABLE ai_budgets ADD COLUMN stopped_micros jsonb NOT NULL DEFAULT '{}',
    ADD COLUMN day_stopped_micros jsonb NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE ai_budgets DROP COLUMN stopped_micros, DROP COLUMN day_stopped_micros;
