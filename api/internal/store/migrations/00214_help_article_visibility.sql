-- +goose Up
ALTER TABLE help_articles ADD COLUMN visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal'));

-- +goose Down
ALTER TABLE help_articles DROP COLUMN visibility;
