-- +goose Up
ALTER TABLE oauth_grants ADD COLUMN drafts_only boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE oauth_grants DROP COLUMN drafts_only;
