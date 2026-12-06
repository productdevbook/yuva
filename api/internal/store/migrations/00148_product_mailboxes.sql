-- +goose Up
ALTER TABLE inboxes
    ADD COLUMN product_inbox_id uuid,
    ADD CONSTRAINT inboxes_product_inbox_fkey FOREIGN KEY (workspace_id, product_inbox_id)
        REFERENCES inboxes (workspace_id, id) ON DELETE SET NULL (product_inbox_id),
    ADD CONSTRAINT inboxes_product_mail_check CHECK (product_inbox_id IS NULL OR purpose = 'mail'),
    ADD CONSTRAINT inboxes_product_self_check CHECK (product_inbox_id <> id);
CREATE INDEX inboxes_product_inbox_idx ON inboxes (workspace_id, product_inbox_id) WHERE product_inbox_id IS NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION inbox_purpose_product() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.purpose = 'mail' THEN
        UPDATE inboxes SET product_inbox_id = NULL WHERE workspace_id = NEW.workspace_id AND product_inbox_id = NEW.id;
    ELSE
        NEW.product_inbox_id := NULL;
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd
CREATE TRIGGER inboxes_purpose_product BEFORE UPDATE OF purpose ON inboxes
    FOR EACH ROW WHEN (OLD.purpose IS DISTINCT FROM NEW.purpose) EXECUTE FUNCTION inbox_purpose_product();

-- +goose Down
DROP TRIGGER inboxes_purpose_product ON inboxes;
DROP FUNCTION inbox_purpose_product();
DROP INDEX inboxes_product_inbox_idx;
ALTER TABLE inboxes
    DROP CONSTRAINT inboxes_product_self_check,
    DROP CONSTRAINT inboxes_product_mail_check,
    DROP CONSTRAINT inboxes_product_inbox_fkey,
    DROP COLUMN product_inbox_id;
