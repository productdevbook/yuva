-- +goose Up
ALTER TABLE email_channels
    ADD COLUMN send_failures integer NOT NULL DEFAULT 0,
    ADD COLUMN failing_since timestamptz,
    ADD COLUMN last_send_error text,
    ADD COLUMN last_send_error_at timestamptz,
    ADD COLUMN failing_notified_at timestamptz;
ALTER TABLE webhook_endpoints ADD COLUMN disabled_notified_at timestamptz;

-- +goose Down
ALTER TABLE webhook_endpoints DROP COLUMN disabled_notified_at;
ALTER TABLE email_channels
    DROP COLUMN send_failures,
    DROP COLUMN failing_since,
    DROP COLUMN last_send_error,
    DROP COLUMN last_send_error_at,
    DROP COLUMN failing_notified_at;
