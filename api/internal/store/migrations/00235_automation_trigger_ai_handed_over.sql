-- +goose Up
ALTER TABLE automation_rules DROP CONSTRAINT automation_rules_trigger_check,
    ADD CONSTRAINT automation_rules_trigger_check CHECK (trigger IN ('conversation_created', 'message_received', 'status_changed', 'idle', 'mail_received', 'ai_handed_over'));

-- A draft that a newer one replaced or whose source changed is deleted too, but nobody discarded it.
ALTER TABLE ai_runs ADD COLUMN draft_discarded_at timestamptz;

-- +goose Down
ALTER TABLE ai_runs DROP COLUMN draft_discarded_at;
DELETE FROM automation_rules WHERE trigger = 'ai_handed_over';
ALTER TABLE automation_rules DROP CONSTRAINT automation_rules_trigger_check,
    ADD CONSTRAINT automation_rules_trigger_check CHECK (trigger IN ('conversation_created', 'message_received', 'status_changed', 'idle', 'mail_received'));
