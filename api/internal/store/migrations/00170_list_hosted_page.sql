-- +goose Up
ALTER TABLE mailing_lists
    ADD COLUMN hosted_page boolean NOT NULL DEFAULT false,
    ADD COLUMN page_token text NOT NULL DEFAULT substr(md5(gen_random_uuid()::text), 1, 20);
CREATE UNIQUE INDEX mailing_lists_page_token_idx ON mailing_lists (page_token);

-- +goose Down
DROP INDEX mailing_lists_page_token_idx;
ALTER TABLE mailing_lists DROP COLUMN hosted_page, DROP COLUMN page_token;
