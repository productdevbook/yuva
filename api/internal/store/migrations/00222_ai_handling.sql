-- +goose Up
-- handling: the AI agent answers. handed_over and stopped keep it out until the conversation is closed.
-- ai_held: it left while the conversation was snoozed, spam or in the trash; the team hears of it when it is back.
-- 00223 validates the constraints and builds the index outside a transaction, so conversations is not
-- scanned while it is locked.
ALTER TABLE conversations
    ADD COLUMN ai_state text,
    ADD COLUMN ai_reason text,
    ADD COLUMN ai_since timestamptz,
    ADD COLUMN ai_deadline timestamptz,
    ADD COLUMN ai_held boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT conversations_ai_state_check CHECK (ai_state IN ('handling', 'handed_over', 'stopped')) NOT VALID,
    ADD CONSTRAINT conversations_ai_since_check CHECK ((ai_state IS NULL) = (ai_since IS NULL)) NOT VALID,
    ADD CONSTRAINT conversations_ai_reason_check CHECK ((ai_state IS NOT DISTINCT FROM 'handed_over') = (ai_reason IS NOT NULL)) NOT VALID,
    ADD CONSTRAINT conversations_ai_deadline_check CHECK (ai_deadline IS NULL OR ai_state IS NOT DISTINCT FROM 'handling') NOT VALID;

-- +goose Down
ALTER TABLE conversations DROP COLUMN ai_held, DROP COLUMN ai_state, DROP COLUMN ai_reason, DROP COLUMN ai_since, DROP COLUMN ai_deadline;
