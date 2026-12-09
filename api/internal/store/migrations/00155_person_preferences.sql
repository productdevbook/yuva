-- +goose Up
ALTER TABLE people
    ADD COLUMN time_zone text CHECK (length(time_zone) BETWEEN 1 AND 64),
    ADD COLUMN availability_until timestamptz,
    ADD COLUMN notifications_paused_until timestamptz,
    ADD COLUMN quiet_hours jsonb,
    ADD COLUMN avatar_key text,
    ADD COLUMN avatar_version int NOT NULL DEFAULT 0,
    ADD CONSTRAINT people_availability_until_check CHECK (availability_until IS NULL OR availability = 'away');
CREATE INDEX people_availability_until_idx ON people (availability_until) WHERE availability_until IS NOT NULL;

-- +goose Down
DROP INDEX people_availability_until_idx;
ALTER TABLE people
    DROP CONSTRAINT people_availability_until_check,
    DROP COLUMN avatar_version,
    DROP COLUMN avatar_key,
    DROP COLUMN quiet_hours,
    DROP COLUMN notifications_paused_until,
    DROP COLUMN availability_until,
    DROP COLUMN time_zone;
