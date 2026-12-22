-- +goose Up
CREATE TABLE ai_questions (
    id                     uuid PRIMARY KEY,
    workspace_id           uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id               uuid NOT NULL,
    question               text NOT NULL CHECK (length(question) BETWEEN 1 AND 2000),
    locale                 text NOT NULL,
    expect                 text NOT NULL CHECK (expect IN ('answer', 'hand_over')),
    expected_article_ids   uuid[] NOT NULL,
    expected_document_ids  uuid[] NOT NULL,
    message_id             uuid,
    -- The messages its text may repeat: redacting one of them deletes the question.
    read_message_ids       uuid[] NOT NULL,
    created_by_member_id   uuid,
    created_at             timestamptz NOT NULL,
    updated_at             timestamptz NOT NULL,
    -- The run that has yet to answer it, and when that was asked for.
    run_id                 uuid,
    run_at                 timestamptz,
    run_error              text CHECK (run_error IN ('budget', 'provider', 'unavailable')),
    outcome                text CHECK (outcome IN ('answer', 'ask', 'greeting', 'thanks', 'hand_over')),
    reason                 text,
    answer                 text,
    language               text,
    article_ids            uuid[] NOT NULL DEFAULT '{}',
    document_ids           uuid[] NOT NULL DEFAULT '{}',
    model                  text,
    cost_micros            bigint NOT NULL DEFAULT 0,
    ran_at                 timestamptz,
    verdict                text CHECK (verdict IN ('right', 'wrong')),
    verdict_by_member_id   uuid,
    previous_outcome       text CHECK (previous_outcome IN ('answer', 'ask', 'greeting', 'thanks', 'hand_over')),
    previous_reason        text,
    previous_answer        text,
    previous_verdict       text CHECK (previous_verdict IN ('right', 'wrong')),
    previous_ran_at        timestamptz,
    CHECK (num_nulls(outcome, language, ran_at) IN (0, 3)),
    CHECK (num_nulls(previous_outcome, previous_ran_at) IN (0, 2)),
    CHECK (num_nulls(run_id, run_at) IN (0, 2)),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES ai_inboxes (workspace_id, inbox_id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, message_id) REFERENCES messages (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, created_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (created_by_member_id),
    FOREIGN KEY (workspace_id, verdict_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (verdict_by_member_id)
);
CREATE INDEX ai_questions_list_idx ON ai_questions (workspace_id, inbox_id, created_at DESC, id DESC);
CREATE INDEX ai_questions_message_idx ON ai_questions (workspace_id, message_id) WHERE message_id IS NOT NULL;

-- +goose Down
DROP TABLE ai_questions;
