-- +goose Up
CREATE TABLE ai_inboxes (
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id              uuid NOT NULL,
    name                  text NOT NULL DEFAULT 'AI agent' CHECK (length(name) BETWEEN 1 AND 40),
    instructions          text NOT NULL DEFAULT '' CHECK (length(instructions) <= 4000),
    model                 text NOT NULL DEFAULT 'economy' CHECK (model IN ('economy', 'stronger')),
    handover_text         text NOT NULL DEFAULT '' CHECK (length(handover_text) <= 500),
    handover_translations jsonb NOT NULL DEFAULT '{}',
    privacy_url           text CHECK (length(privacy_url) <= 2000),
    ask_consent           boolean NOT NULL DEFAULT false,
    other_languages       boolean NOT NULL DEFAULT false,
    use_help_center       boolean NOT NULL DEFAULT true,
    -- The articles and documents in the order they are chosen for the list of titles when it cannot hold
    -- them all; decided at most once a day, as every change of the list is paid for.
    title_ids             uuid[] NOT NULL DEFAULT '{}',
    titles_picked_at      timestamptz,
    created_at            timestamptz NOT NULL,
    updated_at            timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, inbox_id),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE ai_inboxes;
