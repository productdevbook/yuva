-- +goose Up
CREATE TABLE ai_connections (
    workspace_id           uuid PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
    provider               text NOT NULL CHECK (provider IN ('anthropic', 'openai')),
    region                 text NOT NULL DEFAULT 'global' CHECK (region IN ('global', 'us', 'eu')),
    price_factor           smallint CHECK (price_factor BETWEEN 100 AND 1000),
    sealed_key             bytea NOT NULL,
    key_hint               text NOT NULL CHECK (length(key_hint) BETWEEN 1 AND 4),
    provider_workspace_id  text CHECK (length(provider_workspace_id) BETWEEN 1 AND 100),
    has_stronger           boolean NOT NULL,
    state                  text NOT NULL DEFAULT 'ok' CHECK (state IN ('ok', 'failing')),
    failing_since          timestamptz,
    failing_notified_at    timestamptz,
    last_error             text CHECK (last_error IN ('key', 'credit', 'model')),
    last_error_at          timestamptz,
    checked_at             timestamptz NOT NULL,
    monthly_budget_usd     integer NOT NULL DEFAULT 10 CHECK (monthly_budget_usd BETWEEN 1 AND 10000),
    connected_by_member_id uuid,
    connected_at           timestamptz NOT NULL,
    created_at             timestamptz NOT NULL,
    updated_at             timestamptz NOT NULL,
    FOREIGN KEY (workspace_id, connected_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (connected_by_member_id),
    CHECK (region = 'global' OR provider = 'openai'),
    CHECK (provider_workspace_id IS NULL OR provider = 'anthropic'),
    CHECK ((state = 'failing') = (failing_since IS NOT NULL AND last_error IS NOT NULL AND last_error_at IS NOT NULL))
);

-- +goose Down
DROP TABLE ai_connections;
