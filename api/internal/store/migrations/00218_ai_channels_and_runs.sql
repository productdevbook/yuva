-- +goose Up
CREATE TABLE ai_channels (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    channel_id   uuid NOT NULL,
    mode         text NOT NULL CHECK (mode IN ('off', 'drafts', 'automatic')),
    closed_mode  text CHECK (closed_mode IN ('off', 'drafts', 'automatic')),
    updated_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, channel_id),
    FOREIGN KEY (workspace_id, channel_id) REFERENCES channels (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE ai_runs (
    id                     uuid PRIMARY KEY,
    workspace_id           uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    conversation_id        uuid NOT NULL,
    message_id             uuid NOT NULL,
    inbox_id               uuid NOT NULL,
    purpose                text NOT NULL CHECK (purpose IN ('answer', 'draft', 'summary')),
    -- Kept apart from the member's id, which goes when the member does.
    requested              boolean NOT NULL,
    requested_by_member_id uuid,
    mode                   text NOT NULL CHECK (mode IN ('off', 'drafts', 'automatic')),
    outcome                text NOT NULL CHECK (outcome IN ('answer', 'ask', 'greeting', 'thanks', 'hand_over')),
    reason                 text,
    language               text NOT NULL,
    reply_message_id       uuid,
    -- What the model was given: the passages, and the articles and documents they are of.
    passage_ids            uuid[] NOT NULL,
    given_ids              uuid[] NOT NULL,
    -- Those the text names.
    article_ids            uuid[] NOT NULL,
    document_ids           uuid[] NOT NULL,
    team_content           boolean NOT NULL,
    model                  text,
    prompt_version         integer NOT NULL,
    input_tokens           bigint NOT NULL,
    cache_read_tokens      bigint NOT NULL,
    cache_write_tokens     bigint NOT NULL,
    output_tokens          bigint NOT NULL,
    cost_micros            bigint NOT NULL,
    ms                     bigint NOT NULL,
    draft_edited_at        timestamptz,
    source_withdrawn_at    timestamptz,
    verdict                text CHECK (verdict IN ('right', 'wrong')),
    verdict_by_member_id   uuid,
    created_at             timestamptz NOT NULL,
    UNIQUE (workspace_id, id),
    CHECK ((outcome = 'hand_over') = (reason IS NOT NULL)),
    FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, message_id) REFERENCES messages (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, reply_message_id) REFERENCES messages (workspace_id, id) ON DELETE SET NULL (reply_message_id),
    FOREIGN KEY (workspace_id, requested_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (requested_by_member_id),
    FOREIGN KEY (workspace_id, verdict_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (verdict_by_member_id)
);
CREATE UNIQUE INDEX ai_runs_once_idx ON ai_runs (workspace_id, message_id, purpose) WHERE NOT requested;
CREATE INDEX ai_runs_message_idx ON ai_runs (workspace_id, message_id);
CREATE INDEX ai_runs_conversation_idx ON ai_runs (workspace_id, conversation_id, created_at DESC, id DESC);
CREATE INDEX ai_runs_inbox_idx ON ai_runs (workspace_id, inbox_id, created_at);
CREATE INDEX ai_runs_created_idx ON ai_runs (workspace_id, created_at);
CREATE INDEX ai_runs_reply_idx ON ai_runs (workspace_id, reply_message_id) WHERE reply_message_id IS NOT NULL;

-- The message the next run answers; it may be gone.
ALTER TABLE conversations
    ADD COLUMN ai_message_id uuid,
    ADD COLUMN ai_consent_at timestamptz;

ALTER TABLE messages
    ADD COLUMN author_ai boolean NOT NULL DEFAULT false,
    ADD COLUMN ai_draft boolean NOT NULL DEFAULT false;

-- +goose StatementBegin
CREATE FUNCTION ai_author_name(ws uuid, conversation uuid) RETURNS text LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT coalesce((SELECT a.name FROM conversations c
        JOIN ai_inboxes a ON a.workspace_id = c.workspace_id AND a.inbox_id = c.inbox_id
        WHERE c.workspace_id = ws AND c.id = conversation), 'AI agent')
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION ai_author_name(uuid, uuid);
ALTER TABLE messages DROP COLUMN author_ai, DROP COLUMN ai_draft;
ALTER TABLE conversations DROP COLUMN ai_message_id, DROP COLUMN ai_consent_at;
DROP TABLE ai_runs;
DROP TABLE ai_channels;
