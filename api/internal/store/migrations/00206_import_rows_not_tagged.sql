-- +goose Up
ALTER TABLE list_import_errors
    DROP CONSTRAINT list_import_errors_reason_check,
    ADD CONSTRAINT list_import_errors_reason_check
        CHECK (reason IN ('invalid_email', 'no_mail_domain', 'role_address', 'duplicate', 'suppressed', 'opted_out', 'unsubscribed', 'not_tagged'));

-- +goose Down
DELETE FROM list_import_errors WHERE reason = 'not_tagged';
ALTER TABLE list_import_errors
    DROP CONSTRAINT list_import_errors_reason_check,
    ADD CONSTRAINT list_import_errors_reason_check
        CHECK (reason IN ('invalid_email', 'no_mail_domain', 'role_address', 'duplicate', 'suppressed', 'opted_out', 'unsubscribed'));
