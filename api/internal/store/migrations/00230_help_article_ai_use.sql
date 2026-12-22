-- +goose Up
-- 00232 validates the constraint outside a transaction, so help_articles is not scanned while it is locked.
ALTER TABLE help_articles
    ADD COLUMN ai_use text NOT NULL DEFAULT 'default',
    ADD CONSTRAINT help_articles_ai_use_check CHECK (ai_use IN ('default', 'never', 'answers')) NOT VALID;

-- +goose Down
DELETE FROM ai_contexts c USING ai_passages p, help_articles h
WHERE p.workspace_id = c.workspace_id AND p.inbox_id = c.inbox_id AND h.workspace_id = p.workspace_id AND h.id = p.article_id AND h.visibility = 'internal';
DELETE FROM ai_passages p USING help_articles h
WHERE h.workspace_id = p.workspace_id AND h.id = p.article_id AND h.visibility = 'internal';
ALTER TABLE help_articles DROP COLUMN ai_use;
