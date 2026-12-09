-- +goose Up
ALTER TABLE labels ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description) <= 500);
ALTER TABLE canned_replies ADD COLUMN inbox_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(inbox_ids) <= 100);
ALTER TABLE macros ADD COLUMN inbox_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(inbox_ids) <= 100);
ALTER TABLE custom_fields ADD COLUMN inbox_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(inbox_ids) <= 100);
ALTER TABLE inboxes ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000);
ALTER TABLE inboxes ADD COLUMN languages text[] NOT NULL DEFAULT '{}' CHECK (cardinality(languages) <= 20);

-- +goose Down
ALTER TABLE inboxes DROP COLUMN languages;
ALTER TABLE inboxes DROP COLUMN description;
ALTER TABLE custom_fields DROP COLUMN inbox_ids;
ALTER TABLE macros DROP COLUMN inbox_ids;
ALTER TABLE canned_replies DROP COLUMN inbox_ids;
ALTER TABLE labels DROP COLUMN description;
