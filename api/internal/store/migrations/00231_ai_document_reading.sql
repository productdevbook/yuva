-- +goose Up
ALTER TABLE ai_documents
    ADD COLUMN filename              text CHECK (length(filename) BETWEEN 1 AND 255),
    ADD COLUMN size_bytes            bigint CHECK (size_bytes > 0),
    ADD COLUMN pages                 integer CHECK (pages > 0),
    ADD COLUMN error                 text CHECK (error <> ''),
    ADD COLUMN cost_micros           bigint NOT NULL DEFAULT 0,
    -- The reading under way or the last one. A job of another reading stops.
    ADD COLUMN read_id               uuid,
    ADD COLUMN reviewed_at           timestamptz,
    ADD COLUMN reviewed_by_member_id uuid,
    ADD FOREIGN KEY (workspace_id, reviewed_by_member_id) REFERENCES members (workspace_id, id) ON DELETE SET NULL (reviewed_by_member_id),
    DROP CONSTRAINT ai_documents_kind_check,
    DROP CONSTRAINT ai_documents_state_check,
    DROP CONSTRAINT ai_documents_body_check,
    ADD CONSTRAINT ai_documents_kind_check CHECK (kind IN ('text', 'pdf', 'docx', 'markdown', 'html')),
    ADD CONSTRAINT ai_documents_state_check CHECK (state IN ('waiting', 'ready') OR kind = 'pdf' AND state IN ('reading', 'to_review', 'failed')),
    ADD CONSTRAINT ai_documents_failed_check CHECK ((state = 'failed') = (error IS NOT NULL)),
    ADD CONSTRAINT ai_documents_file_check CHECK (kind = 'text' OR num_nonnulls(storage_key, filename, size_bytes) = 3),
    ADD CONSTRAINT ai_documents_body_check CHECK (
        length(body) BETWEEN 1 AND CASE WHEN kind = 'text' THEN 100000 ELSE 400000 END OR body = '' AND state IN ('reading', 'failed'));

-- The pages of a PDF being read, a row for each call to the model. body is NULL until its text is there.
CREATE TABLE ai_document_parts (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id     uuid NOT NULL,
    document_id  uuid NOT NULL,
    first_page   integer NOT NULL CHECK (first_page > 0),
    pages        integer NOT NULL CHECK (pages > 0),
    attempts     integer NOT NULL DEFAULT 0,
    body         text,
    PRIMARY KEY (workspace_id, document_id, first_page),
    FOREIGN KEY (workspace_id, inbox_id, document_id) REFERENCES ai_documents (workspace_id, inbox_id, id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE ai_document_parts;
DELETE FROM ai_documents WHERE kind <> 'text';
ALTER TABLE ai_documents
    DROP CONSTRAINT ai_documents_kind_check,
    DROP CONSTRAINT ai_documents_state_check,
    DROP CONSTRAINT ai_documents_failed_check,
    DROP CONSTRAINT ai_documents_file_check,
    DROP CONSTRAINT ai_documents_body_check,
    DROP COLUMN filename, DROP COLUMN size_bytes, DROP COLUMN pages, DROP COLUMN error, DROP COLUMN cost_micros,
    DROP COLUMN read_id, DROP COLUMN reviewed_at, DROP COLUMN reviewed_by_member_id,
    ADD CONSTRAINT ai_documents_kind_check CHECK (kind IN ('text')),
    ADD CONSTRAINT ai_documents_state_check CHECK (state IN ('waiting', 'ready')),
    ADD CONSTRAINT ai_documents_body_check CHECK (length(body) BETWEEN 1 AND 100000);
