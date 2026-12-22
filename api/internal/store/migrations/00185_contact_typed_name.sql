-- +goose Up
ALTER TABLE contacts ADD COLUMN typed_name text;
ALTER TABLE chat_channels
    ADD COLUMN pre_chat_name   text NOT NULL DEFAULT 'off' CHECK (pre_chat_name IN ('off', 'optional', 'required')),
    ADD COLUMN pre_chat_email  text NOT NULL DEFAULT 'off' CHECK (pre_chat_email IN ('off', 'optional', 'required')),
    ADD COLUMN pre_chat_timing text NOT NULL DEFAULT 'before_first_message'
        CHECK (pre_chat_timing IN ('before_first_message', 'after_first_message'));

-- +goose Down
ALTER TABLE chat_channels
    DROP COLUMN pre_chat_timing,
    DROP COLUMN pre_chat_email,
    DROP COLUMN pre_chat_name;
ALTER TABLE contacts DROP COLUMN typed_name;
