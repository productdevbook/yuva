-- +goose Up
-- ai_fold writes Latin letters without their accents, and Turkish ı as i. Both the passages and the words
-- looked for go through it. Its result is stored in ai_passages.search: a change needs the passages made again.
CREATE FUNCTION ai_fold(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
    SELECT normalize(translate(regexp_replace(normalize(t, NFD), '[\u0300-\u036f]', '', 'g'),
        'ıßẞøØłŁđĐħĦŧŦæÆœŒðÐþÞ', 'issoOlLdDhHtTaAoOdDtT'), NFC)
$$;

CREATE TABLE ai_passages (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id      uuid NOT NULL,
    article_id    uuid,
    document_id   uuid,
    locale        text NOT NULL,
    position      integer NOT NULL,
    audience      text NOT NULL CHECK (audience IN ('customers', 'team')),
    title         text NOT NULL,
    heading       text NOT NULL,
    keywords      text NOT NULL,
    body          text NOT NULL,
    hash          text NOT NULL,
    tokens        integer NOT NULL CHECK (tokens > 0),
    -- The text search configuration of the locale's language, simple for languages without one.
    search_config text NOT NULL CHECK (search_config ~ '^[a-z_]{1,63}$'),
    search        tsvector NOT NULL DEFAULT ''::tsvector,
    UNIQUE NULLS NOT DISTINCT (workspace_id, inbox_id, article_id, document_id, locale, position),
    CHECK (num_nonnulls(article_id, document_id) = 1),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES ai_inboxes (workspace_id, inbox_id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, article_id) REFERENCES help_articles (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, inbox_id, document_id) REFERENCES ai_documents (workspace_id, inbox_id, id) ON DELETE CASCADE
);
CREATE INDEX ai_passages_search_idx ON ai_passages USING gin (search);
CREATE INDEX ai_passages_article_idx ON ai_passages (workspace_id, article_id) WHERE article_id IS NOT NULL;
CREATE INDEX ai_passages_document_idx ON ai_passages (workspace_id, inbox_id, document_id) WHERE document_id IS NOT NULL;

-- As help_translation_search, with the words as written also without accents.
-- +goose StatementBegin
CREATE FUNCTION ai_passage_search() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    cfg regconfig := NEW.search_config::regconfig;
BEGIN
    NEW.search :=
        setweight(to_tsvector(cfg, translate(NEW.title, 'İı', 'ii')), 'A') ||
        setweight(to_tsvector('simple', ai_fold(NEW.title)), 'A') ||
        setweight(to_tsvector(cfg, translate(NEW.heading || ' ' || NEW.keywords, 'İı', 'ii')), 'B') ||
        setweight(to_tsvector('simple', ai_fold(NEW.heading || ' ' || NEW.keywords)), 'B') ||
        setweight(to_tsvector(cfg, translate(NEW.body, 'İı', 'ii')), 'C') ||
        setweight(to_tsvector('simple', ai_fold(NEW.body)), 'C');
    RETURN NEW;
END
$$;
-- +goose StatementEnd
CREATE TRIGGER ai_passages_search
    BEFORE INSERT OR UPDATE OF title, heading, keywords, body, search_config ON ai_passages
    FOR EACH ROW EXECUTE FUNCTION ai_passage_search();

CREATE TABLE ai_contexts (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    inbox_id     uuid NOT NULL,
    audience     text NOT NULL CHECK (audience IN ('customers', 'team')),
    kind         text NOT NULL CHECK (kind IN ('titles', 'whole')),
    body         text NOT NULL,
    hash         text NOT NULL,
    tokens       integer NOT NULL,
    -- The provider whose tokens they are.
    provider     text NOT NULL,
    -- What the numbers in body stand for, from 1: passages in whole, articles and documents in titles.
    ref_ids      uuid[] NOT NULL,
    built_at     timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, inbox_id, audience, kind),
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES ai_inboxes (workspace_id, inbox_id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE ai_contexts;
DROP TABLE ai_passages;
DROP FUNCTION ai_passage_search();
DROP FUNCTION ai_fold(text);
