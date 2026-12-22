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
    day = greatest(b.day, excluded.day)
RETURNING *;

-- name: StopAiMonth :exec
UPDATE ai_budgets SET stopped_at = @now::timestamptz WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: StopAiDay :exec
UPDATE ai_budgets SET day_stopped_at = @now::timestamptz WHERE workspace_id = @workspace_id AND month = @month::date;

-- name: ResumeAiBudget :exec
UPDATE ai_budgets SET stopped_at = NULL, day_stopped_at = NULL WHERE workspace_id = @workspace_id AND month = @month::date;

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
INSERT INTO ai_documents (id, workspace_id, inbox_id, title, locale, kind, audience, body, created_by_member_id, created_at, updated_at)
VALUES (@id, @workspace_id, @inbox_id, @title, @locale, @kind, @audience, @body, sqlc.narg(member_id), @now::timestamptz, @now::timestamptz)
RETURNING *;

-- name: ListAiDocuments :many
SELECT id, workspace_id, inbox_id, title, locale, kind, audience, length(body)::integer AS characters, state, created_by_member_id, created_at, updated_at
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

-- name: SetAiDocumentReady :exec
UPDATE ai_documents SET state = 'ready' WHERE workspace_id = @workspace_id AND id = @id;

-- name: DeleteAiDocument :exec
DELETE FROM ai_documents WHERE workspace_id = @workspace_id AND id = @id;

-- name: ShareHelpCenter :one
SELECT * FROM help_centers WHERE workspace_id = @workspace_id AND id = @id FOR SHARE;

-- name: GetHelpArticleCenter :one
SELECT center_id FROM help_articles WHERE workspace_id = @workspace_id AND id = @id;

-- name: ShareHelpArticle :one
SELECT id FROM help_articles WHERE workspace_id = @workspace_id AND center_id = @center_id AND id = @id FOR SHARE;

-- name: ListPublishedHelpTexts :many
SELECT t.locale, t.published_title, t.published_body, t.published_keywords, t.search_config FROM help_article_translations t
JOIN help_articles a ON a.workspace_id = t.workspace_id AND a.id = t.article_id AND a.visibility = 'public'
WHERE t.workspace_id = @workspace_id AND t.article_id = @article_id AND t.published_at IS NOT NULL
ORDER BY t.locale;

-- name: ListPublishedHelpArticleIDs :many
SELECT a.id FROM help_articles a
WHERE a.workspace_id = @workspace_id AND a.center_id = @center_id AND a.visibility = 'public'
  AND EXISTS (SELECT 1 FROM help_article_translations t
              WHERE t.workspace_id = a.workspace_id AND t.article_id = a.id AND t.published_at IS NOT NULL)
ORDER BY a.id;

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

-- name: DeleteAiArticlePassages :exec
DELETE FROM ai_passages WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND article_id IS NOT NULL;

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
       (CASE WHEN @with_bodies::boolean THEN k.body ELSE '' END)::text AS body, k.tokens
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
-- last one with a text.
-- name: ListAiTurns :many
WITH asked AS (
    SELECT q.created_at, q.id FROM messages q
    WHERE q.workspace_id = @workspace_id AND q.conversation_id = @conversation_id AND q.kind = 'message' AND q.direction = 'in'
      AND NOT q.draft AND q.redacted_at IS NULL AND q.body ~ '\S'
    ORDER BY q.created_at DESC, q.id DESC LIMIT 1
)
SELECT m.id, (m.direction = 'out')::boolean AS team, left(m.body, @chars::integer)::text AS body
FROM messages m, asked
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.kind = 'message' AND m.author_type <> 'system'
  AND NOT m.draft AND m.redacted_at IS NULL AND m.body ~ '\S' AND (m.created_at, m.id) <= (asked.created_at, asked.id)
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
