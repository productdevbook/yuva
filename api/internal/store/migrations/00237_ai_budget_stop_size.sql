-- +goose Up
ALTER TABLE ai_budgets ADD COLUMN stopped_micros bigint CHECK (stopped_micros > 0),
    ADD COLUMN day_stopped_micros bigint CHECK (day_stopped_micros > 0);

-- +goose Down
ALTER TABLE ai_budgets DROP COLUMN stopped_micros, DROP COLUMN day_stopped_micros;
