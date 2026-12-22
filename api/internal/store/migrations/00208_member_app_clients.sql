-- +goose Up
ALTER TABLE oauth_clients DROP CONSTRAINT oauth_clients_kind_check;
ALTER TABLE oauth_clients ADD CONSTRAINT oauth_clients_kind_check CHECK (kind IN ('registered', 'metadata', 'builtin'));

INSERT INTO oauth_clients (id, client_id, kind, name, redirect_uris, created_at) VALUES
    (gen_random_uuid(), 'yuva_client_ios', 'builtin', 'Yuva for iOS', ARRAY['yuva://oauth/callback'], now()),
    (gen_random_uuid(), 'yuva_client_android', 'builtin', 'Yuva for Android', ARRAY['yuva://oauth/callback'], now());

ALTER TABLE oauth_requests
    ADD COLUMN device_name    text CHECK (length(device_name) BETWEEN 1 AND 100),
    ADD COLUMN workspace_hint uuid;

-- +goose Down
ALTER TABLE oauth_requests DROP COLUMN workspace_hint, DROP COLUMN device_name;
DELETE FROM oauth_clients WHERE kind = 'builtin';
ALTER TABLE oauth_clients DROP CONSTRAINT oauth_clients_kind_check;
ALTER TABLE oauth_clients ADD CONSTRAINT oauth_clients_kind_check CHECK (kind IN ('registered', 'metadata'));
