-- +goose NO TRANSACTION
-- +goose Up
-- Automatic mail (notices, newsletters, delivery reports) that started a conversation in a mail inbox and nobody wrote in since.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS automatic boolean NOT NULL DEFAULT false;

-- Open conversations whose every message is automatic mail by what was stored of it, 1000 per transaction. The
-- sender rule is email.MachineSenderPattern. List-Post was never stored, so a mail whose only sign is List-Id or
-- Precedence: list may be a person's on a discussion list and is left alone; so is a contact form's.
-- +goose StatementBegin
DO $$
DECLARE
    machine CONSTANT text := '(^|[-_.+])(no[-_.+]?reply|do[-_.+]?not[-_.+]?reply|notifications?|notify|alerts?|mailer[-_.+]daemon|newsletter|bounces?)($|[-_.+])';
    ids uuid[];
    batch uuid[];
    done int := 0;
BEGIN
    SELECT array_agg(c.id ORDER BY c.id) INTO ids
    FROM inboxes i JOIN conversations c ON c.workspace_id = i.workspace_id AND c.inbox_id = i.id
    WHERE i.purpose = 'mail' AND c.status = 'open' AND c.broadcast_id IS NULL AND NOT c.automatic;
    WHILE done < coalesce(cardinality(ids), 0) LOOP
        batch := ids[done + 1:done + 1000];
        -- A message being stored holds a key share on its conversation, so this waits for it and the update below,
        -- a statement with its own snapshot, sees it.
        PERFORM 1 FROM conversations c WHERE c.id = ANY(batch) ORDER BY c.id FOR UPDATE;
        UPDATE conversations c SET automatic = true
        WHERE c.id = ANY(batch) AND c.status = 'open' AND c.broadcast_id IS NULL
          AND EXISTS (SELECT 1 FROM inboxes i WHERE i.workspace_id = c.workspace_id AND i.id = c.inbox_id AND i.purpose = 'mail')
          AND EXISTS (
              SELECT 1 FROM message_emails e
              WHERE e.workspace_id = c.workspace_id AND e.conversation_id = c.id AND e.direction = 'in')
          AND NOT EXISTS (
              SELECT 1 FROM messages m
              LEFT JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id
              CROSS JOIN LATERAL (
                  SELECT split_part(lower(e.from_address), '@', 1) AS local,
                         lower(btrim(split_part(coalesce(e.headers->>'Auto-Submitted', 'no'), ';', 1))) <> 'no' AS submitted,
                         lower(btrim(split_part(coalesce(e.headers->>'Precedence', ''), ';', 1))) AS precedence
              ) h
              WHERE m.workspace_id = c.workspace_id AND m.conversation_id = c.id AND m.kind IN ('message', 'forward') AND NOT m.draft
                AND (e.message_id IS NULL OR e.direction <> 'in' OR NOT CASE
                    WHEN h.local ~ machine THEN
                        h.submitted OR h.precedence IN ('bulk', 'junk') OR NOT EXISTS (
                            SELECT 1 FROM regexp_matches(lower(coalesce(e.headers->>'Reply-To', '')), '[^[:space:]<>,;:"()]+@[^[:space:]<>,;:"()]+', 'g') AS r(a)
                            WHERE r.a[1] <> lower(e.from_address) AND split_part(r.a[1], '@', 1) !~ machine)
                    WHEN e.headers ? 'List-Id' OR h.precedence = 'list' THEN
                        h.submitted OR h.precedence IN ('bulk', 'junk', 'auto_reply') OR h.local IN ('mailer-daemon', 'postmaster')
                        OR e.headers ?| ARRAY['X-Autoreply', 'X-Autorespond'] OR coalesce(btrim(e.headers->>'Return-Path'), '') = '<>'
                        OR lower(btrim(split_part(coalesce(e.headers->>'X-Auto-Response-Suppress', 'none'), ';', 1))) <> 'none'
                    ELSE e.auto END));
        done := done + 1000;
        COMMIT;
    END LOOP;
END $$;
-- +goose StatementEnd

CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_automatic_idx ON conversations (workspace_id, inbox_id) WHERE automatic;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS conversations_automatic_idx;
ALTER TABLE conversations DROP COLUMN IF EXISTS automatic;
