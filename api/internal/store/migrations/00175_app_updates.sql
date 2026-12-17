-- +goose Up
-- What an app channel tells its users about new versions; a channel without a row has the defaults.
-- ios_lookup names the app and store the other ios_ columns were read for.
CREATE TABLE app_update_settings (
    workspace_id            uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    channel_id              uuid NOT NULL,
    prompt                  boolean NOT NULL DEFAULT true,
    message                 jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(message) = 'object'),
    ios_app_store_url       text CHECK (length(ios_app_store_url) BETWEEN 1 AND 500),
    ios_minimum_version     text CHECK (length(ios_minimum_version) BETWEEN 1 AND 50),
    android_latest_version  text CHECK (length(android_latest_version) BETWEEN 1 AND 50),
    android_minimum_version text CHECK (length(android_minimum_version) BETWEEN 1 AND 50),
    ios_lookup              text NOT NULL DEFAULT '' CHECK (length(ios_lookup) <= 200),
    ios_latest_version      text CHECK (length(ios_latest_version) BETWEEN 1 AND 50),
    ios_minimum_os_version  text CHECK (length(ios_minimum_os_version) BETWEEN 1 AND 50),
    ios_store_url           text CHECK (length(ios_store_url) BETWEEN 1 AND 500),
    ios_checked_at          timestamptz,
    ios_last_error          text CHECK (length(ios_last_error) <= 1000),
    updated_at              timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, channel_id),
    FOREIGN KEY (workspace_id, channel_id) REFERENCES channels (workspace_id, id) ON DELETE CASCADE,
    CHECK ((ios_latest_version IS NULL) = (ios_store_url IS NULL)),
    CHECK (android_minimum_version IS NULL OR android_latest_version IS NOT NULL)
);

-- +goose Down
DROP TABLE app_update_settings;
