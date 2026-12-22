-- +goose Up
ALTER TABLE help_articles ADD COLUMN ai_use text NOT NULL DEFAULT 'default' CHECK (ai_use IN ('default', 'never', 'answers'));
-- Team-only articles were not read before. The jobs wait until a server of the version before is gone, which would
-- skip these articles; River's own tables may not exist yet on a new database.
-- +goose StatementBegin
DO $$ BEGIN
    IF to_regclass('river_job') IS NOT NULL THEN
        INSERT INTO river_job (kind, args, queue, max_attempts, state, scheduled_at)
        SELECT 'ai_index_inbox', jsonb_build_object('workspace_id', a.workspace_id, 'inbox_id', a.inbox_id), 'ai_index', 25, 'scheduled'::river_job_state,
               now() + interval '10 minutes'
        FROM ai_inboxes a
        JOIN help_centers c ON c.workspace_id = a.workspace_id AND c.inbox_id = a.inbox_id
        WHERE a.use_help_center
          AND EXISTS (SELECT 1 FROM help_articles h WHERE h.workspace_id = c.workspace_id AND h.center_id = c.id AND h.visibility = 'internal');
    END IF;
END $$;
-- +goose StatementEnd

-- +goose Down
DELETE FROM ai_contexts c USING ai_passages p, help_articles h
WHERE p.workspace_id = c.workspace_id AND p.inbox_id = c.inbox_id AND h.workspace_id = p.workspace_id AND h.id = p.article_id AND h.visibility = 'internal';
DELETE FROM ai_passages p USING help_articles h
WHERE h.workspace_id = p.workspace_id AND h.id = p.article_id AND h.visibility = 'internal';
ALTER TABLE help_articles DROP COLUMN ai_use;
