-- +goose NO TRANSACTION
-- +goose Up
-- A number per conversation, from 1 in each workspace and never reused.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS number bigint;
ALTER TABLE conversation_redirects ADD COLUMN IF NOT EXISTS from_number bigint;
CREATE TABLE IF NOT EXISTS conversation_counters (
    workspace_id uuid PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
    last_number  bigint NOT NULL
);

-- The counter row stays locked until the creating transaction ends. A creator also writes to its contact and shares
-- its inbox after the insert, so both are locked before the counter: two creators can then never wait for each other.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION conversation_number() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM contacts WHERE workspace_id = NEW.workspace_id AND id = NEW.contact_id FOR NO KEY UPDATE;
    PERFORM 1 FROM inboxes WHERE workspace_id = NEW.workspace_id AND id = NEW.inbox_id FOR KEY SHARE;
    INSERT INTO conversation_counters AS n (workspace_id, last_number) VALUES (NEW.workspace_id, 1)
    ON CONFLICT (workspace_id) DO UPDATE SET last_number = n.last_number + 1
    RETURNING n.last_number INTO NEW.number;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

-- The numbers of the conversations that exist are planned once, while nothing is created, and written afterwards in
-- batches; conversations created meanwhile count on from the plan's end. A second run finds the trigger and the plan.
CREATE TABLE IF NOT EXISTS conversation_number_backfill (
    conversation_id uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL,
    number          bigint NOT NULL
);
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'conversations'::regclass AND tgname = 'conversations_number') THEN
        RETURN;
    END IF;
    LOCK TABLE conversations IN SHARE ROW EXCLUSIVE MODE;
    INSERT INTO conversation_number_backfill (conversation_id, workspace_id, number)
    SELECT id, workspace_id, row_number() OVER (PARTITION BY workspace_id ORDER BY created_at, id) FROM conversations;
    INSERT INTO conversation_counters (workspace_id, last_number)
    SELECT workspace_id, max(number) FROM conversation_number_backfill GROUP BY workspace_id;
    CREATE TRIGGER conversations_number BEFORE INSERT ON conversations
        FOR EACH ROW EXECUTE FUNCTION conversation_number();
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
DO $$
DECLARE
    batch uuid[];
    last  uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
    LOOP
        SELECT array_agg(b.conversation_id ORDER BY b.conversation_id) INTO batch
        FROM (SELECT conversation_id FROM conversation_number_backfill WHERE conversation_id > last ORDER BY conversation_id LIMIT 1000) b;
        EXIT WHEN batch IS NULL;
        PERFORM 1 FROM conversations c WHERE c.id = ANY(batch) ORDER BY c.id FOR NO KEY UPDATE;
        UPDATE conversations c SET number = b.number
        FROM conversation_number_backfill b
        WHERE b.conversation_id = ANY(batch) AND c.workspace_id = b.workspace_id AND c.id = b.conversation_id AND c.number IS NULL;
        last := batch[cardinality(batch)];
        COMMIT;
    END LOOP;
END $$;
-- +goose StatementEnd

DROP INDEX CONCURRENTLY IF EXISTS conversations_number_idx;
CREATE UNIQUE INDEX CONCURRENTLY conversations_number_idx ON conversations (workspace_id, number);
DROP INDEX CONCURRENTLY IF EXISTS conversation_redirects_number_idx;
CREATE UNIQUE INDEX CONCURRENTLY conversation_redirects_number_idx ON conversation_redirects (workspace_id, from_number) WHERE from_number IS NOT NULL;

-- The validated check spares SET NOT NULL a scan of the table under an exclusive lock.
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_number_check;
ALTER TABLE conversations ADD CONSTRAINT conversations_number_check CHECK (number IS NOT NULL) NOT VALID;
ALTER TABLE conversations VALIDATE CONSTRAINT conversations_number_check;
ALTER TABLE conversations ALTER COLUMN number SET NOT NULL;
ALTER TABLE conversations DROP CONSTRAINT conversations_number_check;
DROP TABLE conversation_number_backfill;

-- +goose Down
DROP TRIGGER IF EXISTS conversations_number ON conversations;
DROP FUNCTION IF EXISTS conversation_number();
DROP TABLE IF EXISTS conversation_number_backfill;
DROP INDEX CONCURRENTLY IF EXISTS conversations_number_idx;
DROP INDEX CONCURRENTLY IF EXISTS conversation_redirects_number_idx;
ALTER TABLE conversations DROP COLUMN IF EXISTS number;
ALTER TABLE conversation_redirects DROP COLUMN IF EXISTS from_number;
DROP TABLE IF EXISTS conversation_counters;
