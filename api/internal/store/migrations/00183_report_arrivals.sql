-- +goose Up
-- first_reply_asked rows are complete from this UTC day on; report_arrival_backfill moves it back a
-- day at a time and clears it when the whole history has them.
ALTER TABLE report_rollup_state ADD COLUMN arrival_from timestamptz;
UPDATE report_rollup_state SET arrival_from = date_trunc('day', built_until, 'UTC') + interval '24 hours';

-- +goose Down
ALTER TABLE report_rollup_state DROP COLUMN arrival_from;
DELETE FROM report_rollups WHERE metric = 'first_reply_asked';
