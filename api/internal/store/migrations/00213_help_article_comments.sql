-- +goose Up
ALTER TABLE help_centers ADD COLUMN article_comments boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE help_centers DROP COLUMN article_comments;
