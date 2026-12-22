-- name: GetAiConnection :one
SELECT * FROM ai_connections WHERE workspace_id = $1;

-- name: LockAiConnection :one
SELECT * FROM ai_connections WHERE workspace_id = $1 FOR UPDATE;

-- name: SaveAiConnection :exec
-- Replacing the key keeps the budget.
INSERT INTO ai_connections (workspace_id, provider, region, price_factor, sealed_key, key_hint, provider_workspace_id, has_stronger,
                            checked_at, connected_by_member_id, connected_at, created_at, updated_at)
VALUES (@workspace_id, @provider, @region, sqlc.narg(price_factor), @sealed_key, @key_hint, sqlc.narg(provider_workspace_id), @has_stronger,
        @now::timestamptz, sqlc.narg(member_id), @now::timestamptz, @now::timestamptz, @now::timestamptz)
ON CONFLICT (workspace_id) DO UPDATE SET
    provider = excluded.provider, region = excluded.region, price_factor = excluded.price_factor, sealed_key = excluded.sealed_key,
    key_hint = excluded.key_hint, provider_workspace_id = excluded.provider_workspace_id, has_stronger = excluded.has_stronger,
    state = 'ok', failing_since = NULL, failing_notified_at = NULL, last_error = NULL, last_error_at = NULL,
    checked_at = excluded.checked_at, connected_by_member_id = excluded.connected_by_member_id, connected_at = excluded.connected_at,
    updated_at = excluded.updated_at;

-- name: SetAiConnectionOk :exec
UPDATE ai_connections SET state = 'ok', failing_since = NULL, failing_notified_at = NULL, last_error = NULL, last_error_at = NULL,
    has_stronger = @has_stronger, price_factor = coalesce(sqlc.narg(price_factor), price_factor),
    checked_at = @now::timestamptz, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id;

-- name: SetAiConnectionFailing :exec
UPDATE ai_connections SET state = 'failing', failing_since = coalesce(failing_since, @now::timestamptz), last_error = @last_error::text,
    last_error_at = @now::timestamptz, checked_at = @now::timestamptz, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id;

-- name: TouchAiConnectionCheck :exec
UPDATE ai_connections SET checked_at = @now::timestamptz WHERE workspace_id = @workspace_id;

-- name: SetAiBudget :exec
UPDATE ai_connections SET monthly_budget_usd = @monthly_budget_usd, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id;

-- name: DeleteAiConnection :one
DELETE FROM ai_connections WHERE workspace_id = $1 RETURNING provider;

-- name: ListAiConnectionsToTest :many
SELECT a.workspace_id FROM ai_connections a JOIN workspaces w ON w.id = a.workspace_id
WHERE a.state = 'failing' AND a.checked_at <= @due::timestamptz AND a.failing_since > @since::timestamptz AND w.deleted_at IS NULL
ORDER BY a.checked_at, a.workspace_id
LIMIT @lim;

-- name: ClaimAiFailingNotice :execrows
UPDATE ai_connections SET failing_notified_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND state = 'failing' AND failing_notified_at IS NULL;

-- name: GetAiBudget :one
SELECT * FROM ai_budgets WHERE workspace_id = @workspace_id AND month = @month::date;

-- ReserveAiBudget adds a call's highest cost to the month and, for a run a customer's message started,
-- to the day, and returns no row when either would pass its limit: a fifth of the budget for the day. A
-- replica whose clock is behind at midnight counts in the newer day.
-- name: ReserveAiBudget :one
INSERT INTO ai_budgets AS b (workspace_id, month, spent_micros, day, day_customer_micros)
SELECT @workspace_id, @month::date, @micros::bigint, @day::date, CASE WHEN @customer::boolean THEN @micros::bigint ELSE 0 END
WHERE @unlimited::boolean OR EXISTS (
    SELECT 1 FROM ai_connections c WHERE c.workspace_id = @workspace_id
      AND @micros::bigint <= c.monthly_budget_usd::bigint * 1000000
      AND (NOT @customer::boolean OR @micros::bigint <= c.monthly_budget_usd::bigint * 200000))
ON CONFLICT (workspace_id, month) DO UPDATE SET
    spent_micros = b.spent_micros + excluded.spent_micros,
    day_customer_micros = CASE WHEN b.day < excluded.day THEN 0 ELSE b.day_customer_micros END + excluded.day_customer_micros,
    day_stopped_at = CASE WHEN b.day < excluded.day THEN NULL ELSE b.day_stopped_at END,
    day_stopped_micros = CASE WHEN b.day < excluded.day THEN '{}' ELSE b.day_stopped_micros END,
    day = greatest(b.day, excluded.day), stopped_at = NULL
WHERE @unlimited::boolean OR EXISTS (
    SELECT 1 FROM ai_connections c WHERE c.workspace_id = @workspace_id
      AND b.spent_micros + @micros::bigint <= c.monthly_budget_usd::bigint * 1000000
      AND (NOT @customer::boolean
           OR CASE WHEN b.day < @day::date THEN 0 ELSE b.day_customer_micros END + @micros::bigint <= c.monthly_budget_usd::bigint * 200000))
RETURNING day;

-- OpenAiBudget locks the month's row for a refused call, made or moved to the day when needed.
-- name: OpenAiBudget :one
INSERT INTO ai_budgets AS b (workspace_id, month, spent_micros, day, day_customer_micros)
VALUES (@workspace_id, @month::date, 0, @day::date, 0)
ON CONFLICT (workspace_id, month) DO UPDATE SET
    day_customer_micros = CASE WHEN b.day < excluded.day THEN 0 ELSE b.day_customer_micros END,
    day_stopped_at = CASE WHEN b.day < excluded.day THEN NULL ELSE b.day_stopped_at END,
    day_stopped_micros = CASE WHEN b.day < excluded.day THEN '{}' ELSE b.day_stopped_micros END,
    day = greatest(b.day, excluded.day)
RETURNING *;

-- StopAiMonth and StopAiDay keep when a call was refused first and, for each model that customers' runs use, the
-- smallest that was. An empty model keeps only the time.
-- name: StopAiMonth :exec
UPDATE ai_budgets SET stopped_at = coalesce(stopped_at, @now::timestamptz), stopped_micros = CASE WHEN @model::text = '' THEN stopped_micros
    ELSE stopped_micros || jsonb_build_object(@model::text, least((stopped_micros ->> @model::text)::bigint, @micros::bigint)) END
WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: StopAiDay :exec
UPDATE ai_budgets SET day_stopped_at = coalesce(day_stopped_at, @now::timestamptz), day_stopped_micros = CASE WHEN @model::text = '' THEN day_stopped_micros
    ELSE day_stopped_micros || jsonb_build_object(@model::text, least((day_stopped_micros ->> @model::text)::bigint, @micros::bigint)) END
WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: ResumeAiBudget :exec
UPDATE ai_budgets SET stopped_at = NULL, stopped_micros = '{}', day_stopped_at = NULL, day_stopped_micros = '{}'
WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: SettleAiBudget :exec
UPDATE ai_budgets SET spent_micros = spent_micros + @delta::bigint,
    day_customer_micros = day_customer_micros + CASE WHEN @customer::boolean AND day = @day::date THEN @delta::bigint ELSE 0 END
WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: ClaimAiWarning :one
UPDATE ai_budgets b SET warned_at = @now::timestamptz FROM ai_connections c
WHERE b.workspace_id = @workspace_id AND b.month = @month::date AND b.warned_at IS NULL
  AND c.workspace_id = b.workspace_id AND b.spent_micros >= c.monthly_budget_usd::bigint * 800000
RETURNING b.spent_micros, c.monthly_budget_usd;

-- name: AddAiUsage :exec
INSERT INTO ai_usage_daily AS u (workspace_id, day, inbox_id, purpose, model, calls, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_micros)
VALUES (@workspace_id, @day::date, (SELECT i.id FROM inboxes i WHERE i.workspace_id = @workspace_id AND i.id = sqlc.narg(inbox_id)::uuid),
        @purpose, @model, 1, @input_tokens, @cache_read_tokens, @cache_write_tokens, @output_tokens, @cost_micros)
ON CONFLICT (workspace_id, day, inbox_id, purpose, model) DO UPDATE SET
    calls = u.calls + 1, input_tokens = u.input_tokens + excluded.input_tokens,
    cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
    cache_write_tokens = u.cache_write_tokens + excluded.cache_write_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens, cost_micros = u.cost_micros + excluded.cost_micros;

-- name: SetAiPriceFactor :exec
UPDATE ai_connections SET price_factor = @price_factor::smallint
WHERE workspace_id = @workspace_id AND sealed_key = @sealed_key AND price_factor IS DISTINCT FROM @price_factor::smallint;

-- name: GetAiInbox :one
SELECT * FROM ai_inboxes WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: LockAiInbox :one
SELECT * FROM ai_inboxes WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id FOR UPDATE;

-- name: CreateAiInbox :execrows
INSERT INTO ai_inboxes (workspace_id, inbox_id, created_at, updated_at)
VALUES (@workspace_id, @inbox_id, @now::timestamptz, @now::timestamptz)
ON CONFLICT (workspace_id, inbox_id) DO NOTHING;

-- name: UpdateAiInbox :one
UPDATE ai_inboxes SET name = @name, instructions = @instructions, model = @model, handover_text = @handover_text,
    handover_translations = @handover_translations, privacy_url = sqlc.narg(privacy_url), ask_consent = @ask_consent,
    other_languages = @other_languages, use_help_center = @use_help_center, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id
RETURNING *;

-- name: SetAiTitleIDs :exec
UPDATE ai_inboxes SET title_ids = @title_ids::uuid[], titles_picked_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: CountAiDocuments :one
SELECT count(*) FROM ai_documents WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: CreateAiDocument :one
INSERT INTO ai_documents (id, workspace_id, inbox_id, title, locale, kind, audience, body, state, storage_key, filename, size_bytes, pages, read_id, cost_limit_micros,
                          created_by_member_id, created_at, updated_at)
VALUES (@id, @workspace_id, @inbox_id, @title, @locale, @kind, @audience, @body, @state, sqlc.narg(storage_key), sqlc.narg(filename),
        sqlc.narg(size_bytes), sqlc.narg(pages), sqlc.narg(read_id), @cost_limit_micros, sqlc.narg(member_id), @now::timestamptz, @now::timestamptz)
RETURNING *;

-- ReplaceAiDocumentFile makes the document that of another file, which nobody has checked yet.
-- name: ReplaceAiDocumentFile :one
UPDATE ai_documents SET kind = @kind, body = @body, state = @state, storage_key = @storage_key, filename = @filename, size_bytes = @size_bytes,
    pages = sqlc.narg(pages), read_id = sqlc.narg(read_id), error = NULL, cost_micros = 0, cost_limit_micros = @cost_limit_micros, reviewed_at = NULL, reviewed_by_member_id = NULL,
    updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: ListAiDocuments :many
SELECT id, workspace_id, inbox_id, title, locale, kind, audience, length(body)::integer AS characters, state, filename, size_bytes, pages, error,
       cost_micros, cost_limit_micros, reviewed_at, reviewed_by_member_id, created_by_member_id, created_at, updated_at
FROM ai_documents
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id
  AND (sqlc.narg(before)::timestamptz IS NULL OR (created_at, id) < (sqlc.narg(before)::timestamptz, sqlc.narg(before_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT @lim;

-- name: GetAiDocument :one
SELECT * FROM ai_documents WHERE workspace_id = @workspace_id AND id = @id;

-- name: LockAiDocument :one
SELECT * FROM ai_documents WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND id = @id FOR UPDATE;

-- name: UpdateAiDocument :one
UPDATE ai_documents SET title = @title, locale = @locale, audience = @audience, body = @body, state = @state, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: SetAiDocumentState :exec
UPDATE ai_documents SET state = @state WHERE workspace_id = @workspace_id AND id = @id;

-- name: ReviewAiDocument :one
UPDATE ai_documents SET state = @state, reviewed_at = @now::timestamptz, reviewed_by_member_id = @member_id::uuid
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: AddAiDocumentParts :exec
INSERT INTO ai_document_parts (workspace_id, inbox_id, document_id, first_page, pages)
SELECT @workspace_id, @inbox_id, @document_id, unnest(@first_pages::integer[]), unnest(@pages::integer[]);

-- name: DeleteAiDocumentParts :exec
DELETE FROM ai_document_parts
WHERE workspace_id = @workspace_id AND document_id = @document_id AND (sqlc.narg(first_page)::integer IS NULL OR first_page = sqlc.narg(first_page)::integer);

-- NextAiDocumentPart is the first part without a text.
-- name: NextAiDocumentPart :one
SELECT * FROM ai_document_parts WHERE workspace_id = @workspace_id AND document_id = @document_id AND body IS NULL ORDER BY first_page LIMIT 1;

-- name: SetAiDocumentPart :exec
UPDATE ai_document_parts SET body = sqlc.narg(body), attempts = @attempts
WHERE workspace_id = @workspace_id AND document_id = @document_id AND first_page = @first_page;

-- name: ListAiDocumentPartTexts :many
SELECT body::text FROM ai_document_parts WHERE workspace_id = @workspace_id AND document_id = @document_id AND body IS NOT NULL ORDER BY first_page;

-- HoldAiDocumentCost counts the most a call can cost, unless that passes what was confirmed.
-- name: HoldAiDocumentCost :execrows
UPDATE ai_documents SET cost_micros = cost_micros + @micros
WHERE workspace_id = @workspace_id AND id = @id AND read_id = @read_id::uuid AND state = 'reading' AND cost_micros + @micros <= cost_limit_micros;

-- name: SettleAiDocumentCost :exec
UPDATE ai_documents SET cost_micros = cost_micros + @delta WHERE workspace_id = @workspace_id AND id = @id AND read_id = @read_id::uuid;

-- FinishAiDocument gives a PDF the text of its parts, or the reason why there is none.
-- name: FinishAiDocument :exec
UPDATE ai_documents SET body = @body, state = @state, error = sqlc.narg(error), updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id;

-- ResetAiDocumentParts gives the parts that are still to be read their attempts again; with again, all of them are.
-- name: ResetAiDocumentParts :many
UPDATE ai_document_parts SET attempts = 0, body = NULL
WHERE workspace_id = @workspace_id AND document_id = @document_id AND (body IS NULL OR @again::bool)
RETURNING pages;

-- name: RetryAiDocument :one
UPDATE ai_documents SET state = 'reading', error = NULL, read_id = @read_id::uuid, cost_limit_micros = @cost_limit_micros, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: DeleteAiDocument :exec
DELETE FROM ai_documents WHERE workspace_id = @workspace_id AND id = @id;

-- name: ShareHelpCenter :one
SELECT * FROM help_centers WHERE workspace_id = @workspace_id AND id = @id FOR SHARE;

-- name: GetHelpArticleCenter :one
SELECT center_id FROM help_articles WHERE workspace_id = @workspace_id AND id = @id;

-- name: ShareHelpArticle :one
SELECT id, visibility, ai_use FROM help_articles WHERE workspace_id = @workspace_id AND center_id = @center_id AND id = @id FOR SHARE;

-- name: ListPublishedHelpTexts :many
SELECT t.locale, t.published_title, t.published_body, t.published_keywords, t.search_config FROM help_article_translations t
WHERE t.workspace_id = @workspace_id AND t.article_id = @article_id AND t.published_at IS NOT NULL
ORDER BY t.locale;

-- ListAiHelpArticleIDs are the published articles the agent may use.
-- name: ListAiHelpArticleIDs :many
SELECT a.id FROM help_articles a
WHERE a.workspace_id = @workspace_id AND a.center_id = @center_id AND a.ai_use <> 'never'
  AND EXISTS (SELECT 1 FROM help_article_translations t
              WHERE t.workspace_id = a.workspace_id AND t.article_id = a.id AND t.published_at IS NOT NULL)
ORDER BY a.id;

-- name: CountWaitingAiArticles :one
SELECT count(*) FROM help_articles a
JOIN help_centers c ON c.workspace_id = a.workspace_id AND c.id = a.center_id AND c.inbox_id = @inbox_id
WHERE a.workspace_id = @workspace_id AND a.ai_use <> 'never'
  AND EXISTS (SELECT 1 FROM help_article_translations t
              WHERE t.workspace_id = a.workspace_id AND t.article_id = a.id AND t.published_at IS NOT NULL AND t.published_body ~ '[^[:space:]]')
  AND NOT EXISTS (SELECT 1 FROM ai_passages p WHERE p.workspace_id = a.workspace_id AND p.article_id = a.id);

-- AiSourceHashes tells what is stored of one article or document, to skip it when nothing changed.
-- name: AiSourceHashes :many
SELECT locale, position, audience, hash FROM ai_passages
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id
  AND article_id IS NOT DISTINCT FROM sqlc.narg(article_id)::uuid AND document_id IS NOT DISTINCT FROM sqlc.narg(document_id)::uuid
ORDER BY locale, position;

-- name: DeleteAiSourcePassages :execrows
DELETE FROM ai_passages
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id
  AND article_id IS NOT DISTINCT FROM sqlc.narg(article_id)::uuid AND document_id IS NOT DISTINCT FROM sqlc.narg(document_id)::uuid
  AND (sqlc.narg(locale)::text IS NULL OR locale = sqlc.narg(locale)::text);

-- name: DeleteAiArticlePassages :many
DELETE FROM ai_passages WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND article_id IS NOT NULL
RETURNING article_id::uuid AS article_id;

-- name: SetAiDocumentAudience :exec
UPDATE ai_passages SET audience = @audience
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND document_id = @document_id::uuid;

-- name: CountAiPassages :one
SELECT count(*) FROM ai_passages
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND id = ANY(@ids::uuid[]) AND (NOT @customers_only::boolean OR audience = 'customers');

-- name: AddAiPassages :exec
INSERT INTO ai_passages (id, workspace_id, inbox_id, article_id, document_id, locale, position, audience, title, heading, keywords, body, hash, tokens, search_config)
SELECT unnest(@ids::uuid[]), @workspace_id, @inbox_id, sqlc.narg(article_id)::uuid, sqlc.narg(document_id)::uuid, unnest(@locales::text[]),
       unnest(@positions::integer[]), @audience, unnest(@titles::text[]), unnest(@headings::text[]), unnest(@keywords::text[]),
       unnest(@bodies::text[]), unnest(@hashes::text[]), unnest(@tokens::integer[]), unnest(@search_configs::text[]);

-- ReadAiPassages is the only query that hands out passages, for Server.aiPassages: the workspace, inbox and
-- audience filter is here and nowhere else. An article is there in one language. Without concepts it is every
-- passage by source and position, or those of ids. With them, form i belongs to concept concepts[i]; a passage ranks by the
-- rarity of the concepts it has, as ts_rank knows no rare words.
-- name: ReadAiPassages :many
WITH reach AS (
    SELECT p.* FROM ai_passages p
    WHERE p.workspace_id = @workspace_id AND p.inbox_id = @inbox_id AND (NOT @customers_only::boolean OR p.audience = 'customers')
), languages AS (
    SELECT DISTINCT ON (l.article_id) l.article_id, l.locale
    FROM (SELECT DISTINCT r.article_id, r.locale FROM reach r WHERE r.article_id IS NOT NULL) l
    ORDER BY l.article_id, array_position(@locales::text[], l.locale) NULLS LAST, l.locale
), known AS (
    SELECT r.* FROM reach r LEFT JOIN languages l ON l.article_id = r.article_id
    WHERE r.article_id IS NULL OR r.locale = l.locale
), forms AS (
    SELECT f.concept, plainto_tsquery(CAST(@config::text AS regconfig), translate(f.form, 'İı', 'ii'))
        || plainto_tsquery(CAST(@fallback_config::text AS regconfig), translate(f.form, 'İı', 'ii'))
        || plainto_tsquery('simple', ai_fold(f.form)) || to_tsquery('simple', ai_fold(f.prefix)) AS query
    FROM (SELECT unnest(@concepts::integer[]) AS concept, unnest(@forms::text[]) AS form, unnest(@prefixes::text[]) AS prefix) f
), wanted AS (
    SELECT f.concept, string_agg(f.query::text, ' | ')::tsquery AS query FROM forms f WHERE numnode(f.query) > 0 GROUP BY f.concept
), matches AS (
    SELECT k.id, ts_rank(k.search, w.query) AS rank, count(*) OVER (PARTITION BY w.concept) AS having_it
    FROM known k JOIN wanted w ON k.search @@ w.query
), ranked AS (
    SELECT m.id, sum(ln(1 + (SELECT count(*) FROM known)::float8 / m.having_it)) AS score, sum(m.rank) AS rank FROM matches m GROUP BY m.id
)
SELECT k.id, k.article_id, k.document_id, k.locale, k.position, k.audience, k.title, k.heading,
       (CASE WHEN @with_bodies::boolean THEN k.body ELSE '' END)::text AS body, k.tokens, k.hash
FROM known k LEFT JOIN ranked r ON r.id = k.id
WHERE (cardinality(@concepts::integer[]) = 0 OR r.id IS NOT NULL) AND (cardinality(@ids::uuid[]) = 0 OR k.id = ANY(@ids::uuid[]))
ORDER BY r.score DESC NULLS LAST, r.rank DESC NULLS LAST, coalesce(k.article_id, k.document_id), k.position
LIMIT sqlc.narg(lim)::integer;

-- name: AiArticleViews :many
SELECT d.article_id, sum(d.views)::bigint AS views FROM help_article_daily d
JOIN help_centers c ON c.workspace_id = d.workspace_id AND c.id = d.center_id
WHERE d.workspace_id = @workspace_id AND c.inbox_id = @inbox_id AND d.day >= @since::date
GROUP BY d.article_id;

-- ListAiTurns is what a prompt holds of a conversation, newest first: the public messages up to the customer's
-- last one with a text, or up to mail, then without the customer's messages that are no proven mail.
-- name: ListAiTurns :many
WITH asked AS (
    SELECT q.created_at, q.id FROM messages q
    WHERE q.workspace_id = @workspace_id AND q.conversation_id = @conversation_id AND q.kind = 'message' AND q.direction = 'in'
      AND NOT q.draft AND NOT q.history AND q.redacted_at IS NULL AND q.body ~ '\S'
      AND (sqlc.narg(mail)::uuid IS NULL OR q.id = sqlc.narg(mail)::uuid)
    ORDER BY q.created_at DESC, q.id DESC LIMIT 1
)
SELECT m.id, (m.direction = 'out')::boolean AS team, left(m.body, @chars::integer)::text AS body
FROM messages m, asked
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.author_type <> 'system'
  AND NOT m.draft AND m.redacted_at IS NULL AND m.body ~ '\S' AND (m.created_at, m.id) <= (asked.created_at, asked.id)
  AND (sqlc.narg(mail)::uuid IS NULL OR m.direction = 'out' OR EXISTS (
      SELECT 1 FROM message_emails e WHERE e.workspace_id = m.workspace_id AND e.message_id = m.id AND NOT e.auto AND e.dmarc = 'pass'))
ORDER BY m.created_at DESC, m.id DESC
LIMIT @lim;

-- name: CountAiCustomerFiles :one
SELECT count(*) FROM attachments f JOIN messages m ON m.workspace_id = f.workspace_id AND m.id = f.message_id
WHERE f.workspace_id = @workspace_id AND f.conversation_id = @conversation_id AND NOT f.inline
  AND m.kind = 'message' AND m.direction = 'in' AND NOT m.draft;

-- GetAiArticleTitle names the article a conversation came from, while it is published in this inbox's center.
-- name: GetAiArticleTitle :one
SELECT t.published_title::text AS title FROM help_articles a
JOIN help_centers c ON c.workspace_id = a.workspace_id AND c.id = a.center_id AND c.inbox_id = @inbox_id AND c.published
JOIN help_article_translations t ON t.workspace_id = a.workspace_id AND t.article_id = a.id AND t.published_at IS NOT NULL
WHERE a.workspace_id = @workspace_id AND a.id = @article_id AND a.visibility = 'public'
ORDER BY (t.locale = c.default_locale) DESC, t.locale
LIMIT 1;

-- name: ListAiArticleAddresses :many
SELECT a.id, a.number, t.locale, t.published_slug::text AS slug FROM help_articles a
JOIN help_article_translations t ON t.workspace_id = a.workspace_id AND t.article_id = a.id AND t.published_at IS NOT NULL AND t.published_slug IS NOT NULL
WHERE a.workspace_id = @workspace_id AND a.center_id = @center_id AND a.visibility = 'public' AND a.id = ANY (@article_ids::uuid[]);

-- name: GetAiContext :one
SELECT * FROM ai_contexts WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND audience = @audience AND kind = @kind;

-- name: SaveAiContext :one
INSERT INTO ai_contexts (workspace_id, inbox_id, audience, kind, body, hash, tokens, provider, ref_ids, built_at)
VALUES (@workspace_id, @inbox_id, @audience, @kind, @body, @hash, @tokens, @provider, @ref_ids::uuid[], @now::timestamptz)
ON CONFLICT (workspace_id, inbox_id, audience, kind) DO UPDATE SET
    body = excluded.body, hash = excluded.hash, tokens = excluded.tokens, provider = excluded.provider, ref_ids = excluded.ref_ids,
    built_at = excluded.built_at
RETURNING *;

-- name: SetAiContextTokens :exec
UPDATE ai_contexts SET tokens = @tokens
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND audience = @audience AND kind = @kind AND hash = @hash AND provider = @provider;

-- name: DeleteAiContexts :exec
DELETE FROM ai_contexts WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: GetAiChannel :one
SELECT * FROM ai_channels WHERE workspace_id = @workspace_id AND channel_id = @channel_id;

-- name: ListAiChannels :many
SELECT c.id AS channel_id, coalesce(a.mode, 'off')::text AS mode, a.closed_mode FROM channels c
LEFT JOIN ai_channels a ON a.workspace_id = c.workspace_id AND a.channel_id = c.id
WHERE c.workspace_id = @workspace_id AND c.inbox_id = @inbox_id
ORDER BY c.created_at, c.id;

-- name: SetAiChannel :one
INSERT INTO ai_channels (workspace_id, channel_id, mode, closed_mode, updated_at)
VALUES (@workspace_id, @channel_id, @mode, sqlc.narg(closed_mode), @now::timestamptz)
ON CONFLICT (workspace_id, channel_id) DO UPDATE SET mode = excluded.mode, closed_mode = excluded.closed_mode, updated_at = excluded.updated_at
RETURNING *;

-- name: TurnOffAiChannels :exec
UPDATE ai_channels SET mode = 'off', closed_mode = NULL, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND (mode <> 'off' OR closed_mode <> 'off');

-- name: ShareLockAiConnection :one
SELECT * FROM ai_connections WHERE workspace_id = $1 FOR SHARE;

-- name: LockAiChannel :one
SELECT * FROM ai_channels WHERE workspace_id = @workspace_id AND channel_id = @channel_id FOR UPDATE;

-- name: ShareLockAiChannel :exec
SELECT 1 FROM ai_channels WHERE workspace_id = @workspace_id AND channel_id = @channel_id FOR SHARE;

-- name: ShareLockAiInbox :one
SELECT * FROM ai_inboxes WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id FOR SHARE;

-- Ends handling, for leaveHandling only.
-- name: LeaveAiHandling :one
UPDATE conversations SET ai_state = sqlc.narg(state), ai_reason = sqlc.narg(reason), ai_since = sqlc.narg(since)::timestamptz, ai_deadline = NULL,
    ai_held = @held, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id AND ai_state = 'handling'
RETURNING *;

-- Everything but the end of handling.
-- name: SetConversationAiState :one
UPDATE conversations SET ai_state = sqlc.narg(state), ai_reason = sqlc.narg(reason), ai_since = sqlc.narg(since)::timestamptz, ai_deadline = NULL,
    ai_held = false
WHERE workspace_id = @workspace_id AND id = @id AND ai_state IS DISTINCT FROM 'handling'
RETURNING *;

-- name: ClearAiHeld :one
UPDATE conversations SET ai_held = false WHERE workspace_id = @workspace_id AND id = @id RETURNING *;

-- The customer's last message that waits for an answer, as WaitingConversations defines it, also while the AI's
-- answer left the conversation pending.
-- name: LastWaitingMessage :one
SELECT m.id FROM messages m JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.direction = 'in' AND NOT m.history
  AND c.status IN ('open', 'pending') AND NOT c.spam AND NOT c.automatic AND c.trashed_at IS NULL
  AND m.created_at > coalesce((
      SELECT max(r.created_at) FROM messages r
      WHERE r.workspace_id = m.workspace_id AND r.conversation_id = m.conversation_id AND r.kind = 'message' AND r.direction = 'out'
        AND NOT r.draft AND r.author_type IN ('member', 'bot')), '-infinity'::timestamptz)
ORDER BY (m.redacted_at IS NOT NULL), m.created_at DESC, m.id DESC
LIMIT 1;

-- Conversations the AI may handle no longer: past their deadline, or nothing in their channel answers by itself any
-- more. The sweep asks for every workspace.
-- name: ListAiHandlingDue :many
SELECT c.workspace_id, c.id, (@off::bool OR answers.mode IS NULL)::bool AS turned_off
FROM conversations c
JOIN workspaces w ON w.id = c.workspace_id AND w.deleted_at IS NULL
LEFT JOIN ai_channels answers ON answers.workspace_id = c.workspace_id AND answers.channel_id = c.channel_id
    AND (answers.mode = 'automatic' OR answers.closed_mode = 'automatic')
WHERE c.ai_state = 'handling' AND (@off::bool OR answers.mode IS NULL OR c.ai_deadline < @now::timestamptz)
  AND (sqlc.narg(workspace_id)::uuid IS NULL OR c.workspace_id = sqlc.narg(workspace_id)::uuid)
  AND (sqlc.narg(id)::uuid IS NULL OR c.id = sqlc.narg(id)::uuid)
ORDER BY c.ai_since, c.id
LIMIT @lim;

-- name: AiAnswerLanguage :one
SELECT language FROM ai_runs
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND purpose <> 'summary'
ORDER BY created_at DESC, id DESC LIMIT 1;

-- The customer agreed; the first time counts.
-- name: SetAiConsent :exec
UPDATE conversations SET ai_consent_at = coalesce(ai_consent_at, @now::timestamptz) WHERE workspace_id = @workspace_id AND id = @id;

-- name: SetConversationAiMessage :exec
UPDATE conversations SET ai_message_id = @message_id::uuid WHERE workspace_id = @workspace_id AND id = @id;

-- name: HasAiRun :one
SELECT EXISTS (SELECT 1 FROM ai_runs WHERE workspace_id = @workspace_id AND message_id = @message_id AND purpose = @purpose) AS finished;

-- name: CountRequestedAiRuns :one
SELECT count(*) FROM ai_runs WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND requested;

-- CountUsableAiMessages counts those of a prompt's messages that still stand in the conversation as they were read.
-- name: CountUsableAiMessages :one
SELECT count(*) FROM messages
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND id = ANY(@ids::uuid[]) AND redacted_at IS NULL;

-- AiMessageAnswered says whether a member, key or assistant replied after the message; what a rule sent is no reply.
-- name: AiMessageAnswered :one
SELECT EXISTS (
    SELECT 1 FROM messages q JOIN messages r ON r.workspace_id = q.workspace_id AND r.conversation_id = @conversation_id
    WHERE q.workspace_id = @workspace_id AND q.id = @message_id AND r.kind = 'message' AND r.direction = 'out' AND NOT r.draft
      AND r.author_type IN ('member', 'bot') AND r.rule IS NULL AND (r.created_at, r.id) > (q.created_at, q.id)
) AS answered;

-- AiAsked says whether a sent text of the agent asked the customer something.
-- name: AiAsked :one
SELECT EXISTS (
    SELECT 1 FROM ai_runs WHERE workspace_id = @workspace_id AND reply_message_id = @message_id::uuid AND outcome IN ('ask', 'greeting')
) AS asked;

-- name: ListAiPassageHashes :many
SELECT id, audience, hash FROM ai_passages WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND id = ANY(@ids::uuid[]);

-- name: ListPendingAiDrafts :many
SELECT m.id, (r.draft_edited_at IS NOT NULL)::boolean AS edited FROM messages m
LEFT JOIN ai_runs r ON r.workspace_id = m.workspace_id AND r.reply_message_id = m.id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.draft AND m.author_ai
ORDER BY m.created_at, m.id;

-- ListAiDraftsFromSources are the pending drafts written for an inbox whose run was given one of the articles or documents.
-- name: ListAiDraftsFromSources :many
SELECT m.id, m.conversation_id FROM messages m
JOIN ai_runs r ON r.workspace_id = m.workspace_id AND r.reply_message_id = m.id AND r.inbox_id = @inbox_id
WHERE m.workspace_id = @workspace_id AND m.draft AND m.author_ai AND r.given_ids && @ids::uuid[]
ORDER BY m.conversation_id, m.id;

-- name: MarkAiDraftEdited :exec
UPDATE ai_runs SET draft_edited_at = coalesce(draft_edited_at, @now::timestamptz)
WHERE workspace_id = @workspace_id AND reply_message_id = @message_id::uuid;

-- AiDraftSent says whether a member's reply written from the draft was sent, in one conversation or in any.
-- name: AiDraftSent :one
SELECT EXISTS (
    SELECT 1 FROM messages
    WHERE workspace_id = @workspace_id AND ai_draft_id = @ai_draft_id::uuid AND ai_draft AND NOT draft
      AND (sqlc.narg(conversation_id)::uuid IS NULL OR conversation_id = sqlc.narg(conversation_id)::uuid)
) AS sent;

-- UseAiDraft gives the draft's run the reply that was sent from it.
-- name: UseAiDraft :exec
UPDATE ai_runs SET reply_message_id = @reply_id::uuid,
    draft_edited_at = CASE WHEN @edited::boolean THEN coalesce(draft_edited_at, @now::timestamptz) ELSE draft_edited_at END
WHERE workspace_id = @workspace_id AND reply_message_id = @ai_draft_id::uuid;

-- MarkAiDraftDiscarded runs before the draft is deleted, which takes its id from the run.
-- name: MarkAiDraftDiscarded :exec
UPDATE ai_runs SET draft_discarded_at = @now::timestamptz WHERE workspace_id = @workspace_id AND reply_message_id = @message_id::uuid;

-- name: MarkAiSourceWithdrawn :exec
UPDATE ai_runs SET source_withdrawn_at = coalesce(source_withdrawn_at, @now::timestamptz)
WHERE workspace_id = @workspace_id AND reply_message_id = @message_id::uuid;

-- name: CreateAiRun :execrows
INSERT INTO ai_runs (id, workspace_id, conversation_id, message_id, inbox_id, purpose, requested, requested_by_member_id, mode, outcome, reason,
                     language, passage_ids, given_ids, article_ids, document_ids, team_content, model, prompt_version,
                     input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_micros, ms, created_at)
VALUES (@id, @workspace_id, @conversation_id, @message_id, @inbox_id, @purpose, @requested, sqlc.narg(requested_by_member_id), @mode, @outcome,
        sqlc.narg(reason), @language, @passage_ids::uuid[], @given_ids::uuid[], @article_ids::uuid[], @document_ids::uuid[], @team_content,
        sqlc.narg(model), @prompt_version, @input_tokens, @cache_read_tokens, @cache_write_tokens, @output_tokens, @cost_micros, @ms,
        @created_at::timestamptz)
ON CONFLICT DO NOTHING;

-- name: SetAiRunReply :exec
UPDATE ai_runs SET reply_message_id = @message_id::uuid WHERE workspace_id = @workspace_id AND id = @id;

-- name: ListAiRuns :many
SELECT * FROM ai_runs
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id
  AND (sqlc.narg(before)::timestamptz IS NULL OR (created_at, id) < (sqlc.narg(before)::timestamptz, sqlc.narg(before_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT @lim;

-- name: GetAiRun :one
SELECT * FROM ai_runs WHERE workspace_id = @workspace_id AND id = @id;

-- SetAiRunVerdict finds nothing when the run went to another conversation.
-- name: SetAiRunVerdict :one
UPDATE ai_runs SET verdict = @verdict::text, verdict_by_member_id = @member_id::uuid
WHERE workspace_id = @workspace_id AND id = @id AND conversation_id = @conversation_id
RETURNING *;

-- name: ListAiSourceTitles :many
SELECT d.id, d.title FROM ai_documents d WHERE d.workspace_id = @workspace_id AND d.id = ANY(@ids::uuid[])
UNION ALL
SELECT t.article_id, t.title FROM (
    SELECT DISTINCT ON (a.id) a.id AS article_id, t.published_title::text AS title FROM help_articles a
    JOIN help_centers c ON c.workspace_id = a.workspace_id AND c.id = a.center_id
    JOIN help_article_translations t ON t.workspace_id = a.workspace_id AND t.article_id = a.id AND t.published_at IS NOT NULL
    WHERE a.workspace_id = @workspace_id AND a.id = ANY(@ids::uuid[])
    ORDER BY a.id, (t.locale = c.default_locale) DESC, t.locale) t;

-- DeleteOldAiRuns keeps the run of a draft that still waits: it says that somebody edited it and what it was given.
-- name: DeleteOldAiRuns :execrows
DELETE FROM ai_runs r
WHERE r.workspace_id = sqlc.arg(workspace_id)::uuid AND r.id IN (
    SELECT o.id FROM ai_runs o
    WHERE o.workspace_id = sqlc.arg(workspace_id)::uuid AND o.created_at < sqlc.arg(before)::timestamptz
      AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id = o.workspace_id AND m.id = o.reply_message_id AND m.draft)
    LIMIT sqlc.arg(lim)::int);

-- ListLaterAiTexts are the drafts and notes of the agent in a conversation from after a message: they may repeat it.
-- name: ListLaterAiTexts :many
SELECT id, draft FROM messages
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND author_ai AND (draft OR kind = 'note')
  AND redacted_at IS NULL AND (created_at, id) > (@after::timestamptz, @after_id::uuid)
ORDER BY created_at, id;

-- ListLaterAiDraftCopies are the drafts of the agent, and those members wrote from one, from after a message that are
-- gone, of which only events are left.
-- name: ListLaterAiDraftCopies :many
SELECT DISTINCT (e.payload->>'id')::uuid AS id FROM events e
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @conversation_id::uuid AND e.type LIKE 'draft.%'
  AND (e.payload->'author'->>'ai' = 'true' OR e.payload->>'ai_draft_id' IS NOT NULL)
  AND ((e.payload->>'created_at')::timestamptz, (e.payload->>'id')::uuid) > (@after::timestamptz, @after_id::uuid)
  AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id = e.workspace_id AND m.id = (e.payload->>'id')::uuid)
ORDER BY 1;

-- ListDeletedDraftsFrom are the drafts members wrote from one of the agent's and deleted, of which only events are left.
-- name: ListDeletedDraftsFrom :many
SELECT DISTINCT (e.payload->>'id')::uuid AS id FROM events e
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @conversation_id::uuid AND e.type LIKE 'draft.%'
  AND e.payload->>'ai_draft_id' = @ai_draft_id::text
  AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id = e.workspace_id AND m.id = (e.payload->>'id')::uuid)
ORDER BY 1;

-- SettleMergedAiConsent, before the messages move, keeps consent only when every conversation that holds a customer's
-- message has it, and then the first.
-- name: SettleMergedAiConsent :exec
UPDATE conversations t SET ai_consent_at = asked.first
FROM (
    SELECT count(*) AS n, CASE WHEN count(*) = count(c.ai_consent_at) THEN min(c.ai_consent_at) END AS first FROM conversations c
    WHERE c.workspace_id = @workspace_id AND (c.id = @target_id OR c.id = ANY(@source_ids::uuid[])) AND EXISTS (
        SELECT 1 FROM messages m WHERE m.workspace_id = c.workspace_id AND m.conversation_id = c.id AND m.kind = 'message' AND m.direction = 'in' AND NOT m.draft)
) asked
WHERE t.workspace_id = @workspace_id AND t.id = @target_id AND asked.n > 0;

-- name: MoveMergedAiRuns :exec
UPDATE ai_runs SET conversation_id = @target_id::uuid WHERE workspace_id = @workspace_id AND conversation_id = ANY(@source_ids::uuid[]);

-- name: MoveSplitAiRuns :exec
UPDATE ai_runs SET conversation_id = @target_id::uuid
WHERE workspace_id = @workspace_id AND conversation_id = @source_id AND message_id = ANY(@message_ids::uuid[]);

-- name: ListAiDocumentKeys :many
SELECT storage_key::text FROM ai_documents
WHERE workspace_id = @workspace_id AND (sqlc.narg(inbox_id)::uuid IS NULL OR inbox_id = sqlc.narg(inbox_id)::uuid) AND storage_key IS NOT NULL;

-- name: CountAiQuestions :one
SELECT count(*) FROM ai_questions WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: CreateAiQuestion :one
INSERT INTO ai_questions (id, workspace_id, inbox_id, question, locale, expect, expected_article_ids, expected_document_ids, message_id, read_message_ids,
                          created_by_member_id, created_at, updated_at)
VALUES (@id, @workspace_id, @inbox_id, @question, @locale, @expect, @expected_article_ids, @expected_document_ids, sqlc.narg(message_id), @read_message_ids,
        sqlc.narg(member_id), @now::timestamptz, @now::timestamptz)
RETURNING *;

-- name: ListAiQuestions :many
SELECT * FROM ai_questions
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id
  AND (sqlc.narg(before)::timestamptz IS NULL OR (created_at, id) < (sqlc.narg(before)::timestamptz, sqlc.narg(before_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT @lim;

-- name: ListAiQuestionTexts :many
SELECT question FROM ai_questions WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id ORDER BY created_at, id;

-- name: LockAiQuestionTexts :many
SELECT question FROM ai_questions WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id ORDER BY created_at, id FOR UPDATE;

-- name: GetAiQuestion :one
SELECT * FROM ai_questions WHERE workspace_id = @workspace_id AND id = @id;

-- name: LockAiQuestion :one
SELECT * FROM ai_questions WHERE workspace_id = @workspace_id AND id = @id FOR UPDATE;

-- UpdateAiQuestion drops the results of a question whose text changed and takes it out of the run whose cost was
-- confirmed for the text before.
-- name: UpdateAiQuestion :one
UPDATE ai_questions SET question = @question, locale = @locale, expect = @expect, expected_article_ids = @expected_article_ids,
    expected_document_ids = @expected_document_ids, read_message_ids = @read_message_ids, updated_at = @now::timestamptz,
    verdict = CASE WHEN question = @question THEN sqlc.narg(verdict)::text END,
    verdict_by_member_id = CASE WHEN question = @question THEN sqlc.narg(verdict_by_member_id)::uuid END,
    run_id = CASE WHEN question = @question THEN run_id END,
    run_at = CASE WHEN question = @question THEN run_at END,
    run_error = CASE WHEN question = @question THEN run_error END,
    outcome = CASE WHEN question = @question THEN outcome END,
    reason = CASE WHEN question = @question THEN reason END,
    answer = CASE WHEN question = @question THEN answer END,
    language = CASE WHEN question = @question THEN language END,
    article_ids = CASE WHEN question = @question THEN article_ids ELSE '{}' END,
    document_ids = CASE WHEN question = @question THEN document_ids ELSE '{}' END,
    model = CASE WHEN question = @question THEN model END,
    cost_micros = CASE WHEN question = @question THEN cost_micros ELSE 0 END,
    ran_at = CASE WHEN question = @question THEN ran_at END,
    previous_outcome = CASE WHEN question = @question THEN previous_outcome END,
    previous_reason = CASE WHEN question = @question THEN previous_reason END,
    previous_answer = CASE WHEN question = @question THEN previous_answer END,
    previous_verdict = CASE WHEN question = @question THEN previous_verdict END,
    previous_ran_at = CASE WHEN question = @question THEN previous_ran_at END
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: DeleteAiQuestion :exec
DELETE FROM ai_questions WHERE workspace_id = @workspace_id AND id = @id;

-- DeleteAiQuestionsOfMessage deletes the questions made from a message or from texts that may repeat it.
-- name: DeleteAiQuestionsOfMessage :exec
DELETE FROM ai_questions WHERE workspace_id = @workspace_id AND (message_id = @message_id::uuid OR @message_id::uuid = ANY(read_message_ids));

-- DeleteAiQuestionsOfConversations deletes the questions made from a message of these conversations or from texts that may
-- repeat one.
-- name: DeleteAiQuestionsOfConversations :exec
DELETE FROM ai_questions q
WHERE q.workspace_id = @workspace_id AND EXISTS (
    SELECT 1 FROM messages m WHERE m.workspace_id = q.workspace_id AND m.id = ANY(array_append(q.read_message_ids, q.message_id))
      AND m.conversation_id = ANY(@conversation_ids::uuid[]));

-- name: CountAiQuestionSources :one
SELECT (SELECT count(*) FROM help_articles a JOIN help_centers c ON c.workspace_id = a.workspace_id AND c.id = a.center_id
        WHERE a.workspace_id = @workspace_id AND c.inbox_id = @inbox_id AND a.id = ANY(@article_ids::uuid[]))::bigint AS articles,
       (SELECT count(*) FROM ai_documents d
        WHERE d.workspace_id = @workspace_id AND d.inbox_id = @inbox_id AND d.id = ANY(@document_ids::uuid[]))::bigint AS documents;

-- name: ListAiQuestionConversations :many
SELECT id, conversation_id FROM messages WHERE workspace_id = @workspace_id AND id = ANY(@message_ids::uuid[]);

-- ListAiReadMessages are the public messages up to one, as a prompt or a member would read them.
-- name: ListAiReadMessages :many
SELECT m.id FROM messages m JOIN messages q ON q.workspace_id = m.workspace_id AND q.conversation_id = m.conversation_id AND q.id = @message_id
WHERE m.workspace_id = @workspace_id AND m.kind = 'message' AND NOT m.draft AND (m.created_at, m.id) <= (q.created_at, q.id)
ORDER BY m.created_at, m.id;

-- AiQuestionRunUnderWay counts what the newest run has yet to answer and says when it last got on.
-- name: AiQuestionRunUnderWay :one
SELECT count(*) FILTER (WHERE run_id IS NOT NULL) AS waiting,
       coalesce(max(greatest(run_at, ran_at)) FILTER (WHERE run_id IS NOT NULL OR ran_at IS NOT NULL), 'epoch')::timestamptz AS moved_at
FROM ai_questions WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: StartAiQuestionRun :execrows
UPDATE ai_questions SET run_id = @run_id::uuid, run_at = @now::timestamptz, run_error = NULL WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: NextAiQuestion :one
SELECT * FROM ai_questions WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND run_id = @run_id::uuid ORDER BY created_at, id LIMIT 1;

-- StopAiQuestionRun ends the run for the questions it has yet to answer, or for one of them.
-- name: StopAiQuestionRun :exec
UPDATE ai_questions SET run_id = NULL, run_at = NULL, run_error = @run_error::text
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND run_id = @run_id::uuid AND (sqlc.narg(id)::uuid IS NULL OR id = sqlc.narg(id)::uuid);

-- SaveAiQuestionResult stores nothing when the question was changed or taken over by a newer run meanwhile.
-- name: SaveAiQuestionResult :exec
UPDATE ai_questions SET run_id = NULL, run_at = NULL, run_error = NULL,
    previous_outcome = outcome, previous_reason = reason, previous_answer = answer, previous_verdict = verdict, previous_ran_at = ran_at,
    outcome = @outcome, reason = sqlc.narg(reason), answer = sqlc.narg(answer), language = @language::text, article_ids = @article_ids,
    document_ids = @document_ids, model = sqlc.narg(model), cost_micros = @cost_micros, ran_at = @now::timestamptz, verdict = NULL, verdict_by_member_id = NULL
WHERE workspace_id = @workspace_id AND id = @id AND run_id = @run_id::uuid AND question = @question;

-- The agent has the conversation until the deadline to answer the customer's message.
-- name: ClaimAiHandling :one
UPDATE conversations SET ai_since = CASE WHEN ai_state = 'handling' THEN ai_since ELSE @now::timestamptz END,
    ai_state = 'handling', ai_reason = NULL, ai_deadline = @deadline::timestamptz, ai_message_id = @message_id::uuid,
    assign_waiting_since = NULL, assign_after_rules = false, updated_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- Its text is sent, so nothing is due until the customer writes again.
-- name: ClearAiDeadline :one
UPDATE conversations SET ai_deadline = NULL WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- What a rule sent is no reply.
-- name: TeamRepliedSinceClose :one
SELECT EXISTS (
    SELECT 1 FROM messages m JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
    WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.direction = 'out' AND NOT m.draft
      AND m.author_type IN ('member', 'bot') AND NOT m.author_ai AND m.rule IS NULL AND (c.closed_at IS NULL OR m.created_at > c.closed_at)
) AS replied;

-- name: ConversationWasAssigned :one
SELECT EXISTS (
    SELECT 1 FROM messages
    WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND kind = 'event' AND event->>'type' IN ('assigned', 'unassigned')
) AS was;

-- name: CountAiAnswersSinceClose :one
SELECT count(*) FROM messages m JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.direction = 'out' AND NOT m.draft
  AND m.author_ai AND (c.closed_at IS NULL OR m.created_at > c.closed_at);

-- One automatic answer of the agent or of a rule by mail at a time for a contact, in all of their conversations.
-- name: LockAiMail :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_ai_mail:' || sqlc.arg(workspace_id)::uuid::text || ':' || sqlc.arg(contact_id)::uuid::text, 0));

-- AiMailStanding is what decides whether one more mail may go out by itself. recent counts the replies of rules and of the
-- agent to the contact in every e-mail conversation, answers the agent's in this one, whenever they were.
-- name: AiMailStanding :one
SELECT (
    SELECT count(*) FROM messages m JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
    WHERE c.workspace_id = @workspace_id AND c.contact_id = @contact_id AND c.channel_kind = 'email' AND c.updated_at > @since::timestamptz
      AND m.kind = 'message' AND m.direction = 'out' AND NOT m.draft AND (m.author_ai OR m.rule IS NOT NULL) AND m.created_at > @since::timestamptz
)::int AS recent, (
    SELECT count(*) FROM messages m
    WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.direction = 'out' AND NOT m.draft
      AND m.author_ai
)::int AS answers;

-- AiMailsItself says whether the agent may answer mail by itself anywhere in the workspace.
-- name: AiMailsItself :one
SELECT EXISTS (
    SELECT 1 FROM ai_channels a
    JOIN channels c ON c.workspace_id = a.workspace_id AND c.id = a.channel_id AND c.kind = 'email'
    JOIN ai_connections n ON n.workspace_id = a.workspace_id
    WHERE a.workspace_id = @workspace_id AND (a.mode = 'automatic' OR a.closed_mode = 'automatic')
) AS itself;

-- name: AiAnsweredSince :one
SELECT EXISTS (
    SELECT 1 FROM messages WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND kind = 'message' AND direction = 'out'
      AND NOT draft AND author_ai AND created_at > @since::timestamptz
) AS answered;

-- AutomaticReplyAfter says whether the server or a rule already wrote to the customer after a message.
-- name: AutomaticReplyAfter :one
SELECT EXISTS (
    SELECT 1 FROM messages q JOIN messages r ON r.workspace_id = q.workspace_id AND r.conversation_id = q.conversation_id
    WHERE q.workspace_id = @workspace_id AND q.id = @message_id AND r.kind = 'message' AND r.direction = 'out' AND NOT r.draft
      AND (r.author_type = 'system' OR r.rule IS NOT NULL) AND r.created_at >= q.created_at
) AS replied;

-- AiHeldGreeting is the mail whose greeting waits for the agent: the customer's first one, which it took at since, while
-- no person, key, rule or agent wrote to them.
-- name: AiHeldGreeting :one
SELECT m.id FROM messages m
JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id AND NOT e.auto AND e.dmarc = 'pass'
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.direction = 'in' AND NOT m.draft
  AND m.created_at <= @since::timestamptz AND NOT EXISTS (
    SELECT 1 FROM messages o
    WHERE o.workspace_id = m.workspace_id AND o.conversation_id = m.conversation_id AND o.id <> m.id AND NOT o.draft
      AND (o.direction = 'in' AND o.kind IN ('message', 'forward') AND o.created_at <= @since::timestamptz
        OR o.direction = 'out' AND o.kind = 'message' AND (o.author_type <> 'system' OR o.rule IS NOT NULL)));

-- AiGreetedMail is such a mail when its greeting is about to be sent, wherever a merge or split put it.
-- name: AiGreetedMail :one
SELECT m.conversation_id, m.author_contact_id, e.channel_id, EXISTS (
    SELECT 1 FROM messages o
    WHERE o.workspace_id = m.workspace_id AND o.conversation_id = m.conversation_id AND o.kind = 'message' AND o.direction = 'out' AND NOT o.draft
      AND (o.author_type <> 'system' OR o.rule IS NOT NULL) AND o.created_at >= m.created_at
) AS answered
FROM messages m JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id
WHERE m.workspace_id = @workspace_id AND m.id = @message_id AND m.redacted_at IS NULL;

-- Whether the customer read an answer of the agent in the conversation before.
-- name: AiSpokeBefore :one
SELECT EXISTS (
    SELECT 1 FROM messages WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id AND kind = 'message' AND direction = 'out'
      AND NOT draft AND author_ai AND redacted_at IS NULL
) AS spoke;

-- name: AiThankedSinceClose :one
SELECT EXISTS (
    SELECT 1 FROM ai_runs r JOIN conversations c ON c.workspace_id = r.workspace_id AND c.id = r.conversation_id
    WHERE r.workspace_id = @workspace_id AND r.conversation_id = @conversation_id AND r.purpose = 'answer' AND r.outcome = 'thanks' AND r.id <> @run_id
      AND (c.closed_at IS NULL OR r.created_at > c.closed_at)
) AS thanked;

-- What an answer the agent sent by itself cost on average, for the models with enough of them.
-- name: MeasureAiAnswers :many
SELECT model::text AS model, count(*) AS answers, avg(cost_micros)::float8 AS average_micros FROM ai_runs
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND purpose = 'answer' AND outcome = 'answer' AND model IS NOT NULL
GROUP BY model HAVING count(*) >= @least::bigint
ORDER BY model;
