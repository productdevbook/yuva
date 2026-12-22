-- name: CreateContact :one
INSERT INTO contacts (id, workspace_id, name, attributes, blocked, created_by, created_at, updated_at)
VALUES (@id, @workspace_id, @name, @attributes, @blocked, sqlc.narg(created_by), @now, @now)
RETURNING id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email;

-- name: GetContact :one
SELECT id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email
FROM contacts WHERE workspace_id = $1 AND id = $2;

-- name: LockContact :one
SELECT id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email
FROM contacts WHERE workspace_id = $1 AND id = $2 FOR UPDATE;

-- An import writes to many contacts in one transaction: it locks the ones its rows find in the order a
-- merge does, not in the order of the file.
-- name: LockImportedContacts :exec
SELECT 1 FROM contacts c
WHERE c.workspace_id = @workspace_id AND c.id IN (
    SELECT e.contact_id FROM contact_emails e WHERE e.workspace_id = @workspace_id AND e.email = ANY(@emails::text[])
    UNION ALL
    SELECT s.contact_id FROM list_subscriptions s WHERE s.workspace_id = @workspace_id AND s.email = ANY(@emails::text[])
    UNION ALL
    SELECT x.contact_id FROM contact_external_ids x
    WHERE x.workspace_id = @workspace_id AND x.inbox_id = sqlc.narg(inbox_id)::uuid AND x.external_id = ANY(@external_ids::text[]))
ORDER BY c.id
FOR UPDATE OF c;

-- Keeps other writers of the contact out, but lets through a message, whose foreign key locks its author.
-- name: HoldContact :one
SELECT id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email
FROM contacts WHERE workspace_id = $1 AND id = $2 FOR NO KEY UPDATE;

-- name: UpdateContact :one
UPDATE contacts SET name = @name, typed_name = CASE WHEN name = @name THEN typed_name END,
    attributes = @attributes, blocked = @blocked, updated_at = @now
WHERE workspace_id = @workspace_id AND id = @id
RETURNING id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email;

-- name: DeleteContact :execrows
DELETE FROM contacts WHERE workspace_id = $1 AND id = $2;

-- name: RefreshContactSearch :exec
UPDATE contacts c SET search = to_tsvector('simple', translate(concat_ws(' ',
    c.name,
    (SELECT string_agg(e.email || ' ' || translate(e.email, '@.', '  '), ' ')
     FROM contact_emails e WHERE e.workspace_id = c.workspace_id AND e.contact_id = c.id),
    (SELECT string_agg(x.external_id, ' ')
     FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id)
), 'İı', 'ii'))
WHERE c.workspace_id = $1 AND c.id = $2;

-- name: ListContacts :many
SELECT id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email
FROM contacts c
WHERE c.workspace_id = @workspace_id
  AND (sqlc.narg(viewer_id)::uuid IS NULL OR (
      EXISTS (SELECT 1 FROM conversations cv JOIN inbox_viewers iv
              ON iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = sqlc.narg(viewer_id)::uuid
              WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id)
   OR EXISTS (SELECT 1 FROM contact_external_ids x JOIN inbox_viewers iv
              ON iv.workspace_id = x.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = sqlc.narg(viewer_id)::uuid
              WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id)
   OR (c.created_by = sqlc.narg(creator_id)::uuid
       AND NOT EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id))))
  AND (NOT EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                   WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND ci.personal)
       OR EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                  WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id
                    AND (NOT ci.personal OR EXISTS (
                        SELECT 1 FROM inbox_viewers iv
                        WHERE iv.workspace_id = ci.workspace_id AND iv.inbox_id = ci.id AND iv.viewer_id = @personal_viewer_id::uuid)))
       OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id))
  AND (sqlc.narg(q)::text IS NULL OR c.search @@ websearch_to_tsquery('simple', translate(sqlc.narg(q)::text, 'İı', 'ii'))
       OR c.search @@ to_tsquery('simple', sqlc.narg(prefix)::text))
  AND (sqlc.narg(kind)::text IS NULL OR (sqlc.narg(kind)::text = 'known') = (
      EXISTS (SELECT 1 FROM contact_emails e WHERE e.workspace_id = c.workspace_id AND e.contact_id = c.id)
      OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id)))
  AND (sqlc.narg(has_open)::bool IS NULL OR sqlc.narg(has_open)::bool = EXISTS (
      SELECT 1 FROM conversations cv
      WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND cv.status = 'open' AND NOT cv.spam AND cv.trashed_at IS NULL
        AND (sqlc.narg(viewer_id)::uuid IS NULL OR EXISTS (
            SELECT 1 FROM inbox_viewers iv
            WHERE iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = sqlc.narg(viewer_id)::uuid))))
  AND (sqlc.narg(inbox_id)::uuid IS NULL
       OR EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND cv.inbox_id = sqlc.narg(inbox_id)::uuid)
       OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id AND x.inbox_id = sqlc.narg(inbox_id)::uuid))
  AND (sqlc.narg(inbox_ids)::uuid[] IS NULL
       OR EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND cv.inbox_id = ANY(sqlc.narg(inbox_ids)::uuid[]))
       OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id AND x.inbox_id = ANY(sqlc.narg(inbox_ids)::uuid[])))
  AND (sqlc.narg(attributes)::jsonb IS NULL
       OR c.attributes @> ANY(ARRAY(SELECT jsonb_array_elements(sqlc.narg(attributes)::jsonb))))
  AND (sqlc.narg(blocked)::bool IS NULL OR c.blocked = sqlc.narg(blocked)::bool)
  AND (sqlc.narg(undeliverable)::bool IS NULL OR sqlc.narg(undeliverable)::bool = EXISTS (
      SELECT 1 FROM contact_emails e JOIN email_suppressions s ON s.workspace_id = e.workspace_id AND s.email = e.email
      WHERE e.workspace_id = c.workspace_id AND e.contact_id = c.id AND s.scope <> 'confirmations'))
  AND (sqlc.narg(tag_ids)::uuid[] IS NULL OR cardinality(sqlc.narg(tag_ids)::uuid[]) = (
      SELECT count(*) FROM contact_tag_assignments ta
      WHERE ta.workspace_id = c.workspace_id AND ta.contact_id = c.id AND ta.tag_id = ANY(sqlc.narg(tag_ids)::uuid[])))
  AND (sqlc.narg(ids)::uuid[] IS NULL OR c.id = ANY(sqlc.narg(ids)::uuid[]))
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (c.created_at, c.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY c.created_at DESC, c.id DESC
LIMIT @lim;

-- name: ListContactsByActivity :many
SELECT id, workspace_id, name, attributes, blocked, created_at, updated_at, locale, typed_email,
       coalesce(c.last_active_at, c.created_at)::timestamptz AS active_at
FROM contacts c
WHERE c.workspace_id = @workspace_id
  AND (sqlc.narg(viewer_id)::uuid IS NULL OR (
      EXISTS (SELECT 1 FROM conversations cv JOIN inbox_viewers iv
              ON iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = sqlc.narg(viewer_id)::uuid
              WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id)
   OR EXISTS (SELECT 1 FROM contact_external_ids x JOIN inbox_viewers iv
              ON iv.workspace_id = x.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = sqlc.narg(viewer_id)::uuid
              WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id)
   OR (c.created_by = sqlc.narg(creator_id)::uuid
       AND NOT EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id))))
  AND (NOT EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                   WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND ci.personal)
       OR EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                  WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id
                    AND (NOT ci.personal OR EXISTS (
                        SELECT 1 FROM inbox_viewers iv
                        WHERE iv.workspace_id = ci.workspace_id AND iv.inbox_id = ci.id AND iv.viewer_id = @personal_viewer_id::uuid)))
       OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id))
  AND (sqlc.narg(q)::text IS NULL OR c.search @@ websearch_to_tsquery('simple', translate(sqlc.narg(q)::text, 'İı', 'ii'))
       OR c.search @@ to_tsquery('simple', sqlc.narg(prefix)::text))
  AND (sqlc.narg(kind)::text IS NULL OR (sqlc.narg(kind)::text = 'known') = (
      EXISTS (SELECT 1 FROM contact_emails e WHERE e.workspace_id = c.workspace_id AND e.contact_id = c.id)
      OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id)))
  AND (sqlc.narg(has_open)::bool IS NULL OR sqlc.narg(has_open)::bool = EXISTS (
      SELECT 1 FROM conversations cv
      WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND cv.status = 'open' AND NOT cv.spam AND cv.trashed_at IS NULL
        AND (sqlc.narg(viewer_id)::uuid IS NULL OR EXISTS (
            SELECT 1 FROM inbox_viewers iv
            WHERE iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = sqlc.narg(viewer_id)::uuid))))
  AND (sqlc.narg(inbox_id)::uuid IS NULL
       OR EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND cv.inbox_id = sqlc.narg(inbox_id)::uuid)
       OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id AND x.inbox_id = sqlc.narg(inbox_id)::uuid))
  AND (sqlc.narg(inbox_ids)::uuid[] IS NULL
       OR EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND cv.inbox_id = ANY(sqlc.narg(inbox_ids)::uuid[]))
       OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id AND x.inbox_id = ANY(sqlc.narg(inbox_ids)::uuid[])))
  AND (sqlc.narg(attributes)::jsonb IS NULL
       OR c.attributes @> ANY(ARRAY(SELECT jsonb_array_elements(sqlc.narg(attributes)::jsonb))))
  AND (sqlc.narg(blocked)::bool IS NULL OR c.blocked = sqlc.narg(blocked)::bool)
  AND (sqlc.narg(undeliverable)::bool IS NULL OR sqlc.narg(undeliverable)::bool = EXISTS (
      SELECT 1 FROM contact_emails e JOIN email_suppressions s ON s.workspace_id = e.workspace_id AND s.email = e.email
      WHERE e.workspace_id = c.workspace_id AND e.contact_id = c.id AND s.scope <> 'confirmations'))
  AND (sqlc.narg(tag_ids)::uuid[] IS NULL OR cardinality(sqlc.narg(tag_ids)::uuid[]) = (
      SELECT count(*) FROM contact_tag_assignments ta
      WHERE ta.workspace_id = c.workspace_id AND ta.contact_id = c.id AND ta.tag_id = ANY(sqlc.narg(tag_ids)::uuid[])))
  AND (sqlc.narg(ids)::uuid[] IS NULL OR c.id = ANY(sqlc.narg(ids)::uuid[]))
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (coalesce(c.last_active_at, c.created_at), c.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY coalesce(c.last_active_at, c.created_at) DESC, c.id DESC
LIMIT @lim;

-- name: ListContactInboxes :many
SELECT t.contact_id, i.id AS inbox_id, i.name
FROM (
    SELECT cv.contact_id, cv.inbox_id FROM conversations cv
    WHERE cv.workspace_id = @workspace_id AND cv.contact_id = ANY(@contact_ids::uuid[])
    UNION
    SELECT x.contact_id, x.inbox_id FROM contact_external_ids x
    WHERE x.workspace_id = @workspace_id AND x.contact_id = ANY(@contact_ids::uuid[])
) t
JOIN inboxes i ON i.workspace_id = @workspace_id AND i.id = t.inbox_id
WHERE ((@all_inboxes::bool AND NOT i.personal) OR EXISTS (
    SELECT 1 FROM inbox_viewers iv
    WHERE iv.workspace_id = i.workspace_id AND iv.inbox_id = i.id AND iv.viewer_id = @viewer_id::uuid))
ORDER BY t.contact_id, i.name, i.id;

-- name: ListContactActivity :many
SELECT c.id, c.last_active_at, count(cv.id) AS conversations,
       count(cv.id) FILTER (WHERE cv.status = 'open') AS open_conversations,
       coalesce(max(coalesce(cv.last_message_at, cv.created_at)), c.created_at)::timestamptz AS last_conversation_at
FROM contacts c
LEFT JOIN conversations cv ON cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND NOT cv.spam AND cv.trashed_at IS NULL
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = cv.workspace_id AND pmb.id = cv.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = @viewer_id::uuid))
  AND conversation_visible_to(cv.draft_of, sqlc.narg(viewer_member_id)::uuid)
WHERE c.workspace_id = @workspace_id AND c.id = ANY(@ids::uuid[])
GROUP BY c.id, c.last_active_at;

-- name: ContactFirstReplies :many
SELECT a.asked_at::timestamptz AS asked_at, min(o.created_at)::timestamptz AS replied_at
FROM (
    SELECT i.conversation_id, min(i.created_at) AS asked_at
    FROM messages i
    JOIN conversations cv ON cv.workspace_id = i.workspace_id AND cv.id = i.conversation_id
    WHERE i.workspace_id = @workspace_id AND cv.contact_id = @contact_id AND NOT cv.spam AND cv.trashed_at IS NULL
      AND i.kind = 'message' AND i.direction = 'in'
      AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = cv.workspace_id AND pmb.id = cv.inbox_id AND pmb.personal)) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv
          WHERE iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = @viewer_id::uuid))
    GROUP BY i.conversation_id
) a
JOIN messages o ON o.workspace_id = @workspace_id AND o.conversation_id = a.conversation_id
    AND o.kind = 'message' AND o.direction = 'out' AND NOT o.draft
    AND (o.author_type = 'member' OR o.sent_by_member_id IS NOT NULL)
    AND o.created_at > a.asked_at
GROUP BY a.conversation_id, a.asked_at;

-- name: ContactRatings :many
SELECT cv.rating::text AS rating, count(*) AS n
FROM conversations cv
WHERE cv.workspace_id = @workspace_id AND cv.contact_id = @contact_id AND NOT cv.spam AND cv.kind <> 'feedback' AND cv.rating IS NOT NULL AND cv.trashed_at IS NULL
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = cv.workspace_id AND pmb.id = cv.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = @viewer_id::uuid))
GROUP BY 1;

-- name: ListContactEmails :many
SELECT contact_id, email FROM contact_emails
WHERE workspace_id = @workspace_id AND contact_id = ANY(@contact_ids::uuid[])
ORDER BY contact_id, position;

-- name: ListContactExternalIDs :many
SELECT contact_id, inbox_id, external_id, created_at, source FROM contact_external_ids
WHERE workspace_id = @workspace_id AND contact_id = ANY(@contact_ids::uuid[])
ORDER BY contact_id, inbox_id, external_id;

-- name: DeleteContactEmails :exec
DELETE FROM contact_emails WHERE workspace_id = $1 AND contact_id = $2;

-- name: AddContactEmail :exec
INSERT INTO contact_emails (workspace_id, contact_id, email, position) VALUES ($1, $2, $3, $4);

-- name: DeleteContactExternalIDs :exec
DELETE FROM contact_external_ids WHERE workspace_id = $1 AND contact_id = $2;

-- name: AddContactExternalID :exec
INSERT INTO contact_external_ids (workspace_id, inbox_id, external_id, contact_id, created_at, source)
VALUES (@workspace_id, @inbox_id, @external_id, @contact_id, sqlc.narg(created_at), @source);

-- name: GetContactIDByExternalID :one
SELECT contact_id FROM contact_external_ids WHERE workspace_id = $1 AND inbox_id = $2 AND external_id = $3;

-- name: ListContactStorageKeys :many
-- Files of the contact's conversations and of messages they wrote in anyone else's: both go when
-- the contact does.
SELECT a.storage_key FROM attachments a
JOIN conversations c ON c.workspace_id = a.workspace_id AND c.id = a.conversation_id
JOIN messages m ON m.workspace_id = a.workspace_id AND m.id = a.message_id
WHERE a.workspace_id = $1 AND (c.contact_id = $2 OR m.author_contact_id = $2);

-- name: ListContactSummaries :many
SELECT c.id, c.name,
       coalesce((SELECT e.email FROM contact_emails e
                 WHERE e.workspace_id = c.workspace_id AND e.contact_id = c.id
                 ORDER BY e.position LIMIT 1), '')::text AS email
FROM contacts c
WHERE c.workspace_id = @workspace_id AND c.id = ANY(@ids::uuid[]);

-- name: ContactExists :one
SELECT EXISTS (SELECT 1 FROM contacts WHERE workspace_id = $1 AND id = $2) AS found;

-- name: ContactPersonalOnly :one
SELECT (EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
               WHERE cv.workspace_id = @workspace_id AND cv.contact_id = @contact_id AND ci.personal)
   AND NOT EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                   WHERE cv.workspace_id = @workspace_id AND cv.contact_id = @contact_id
                     AND (NOT ci.personal OR EXISTS (
                         SELECT 1 FROM inbox_viewers iv
                         WHERE iv.workspace_id = ci.workspace_id AND iv.inbox_id = ci.id AND iv.viewer_id = @viewer_id)))
   AND NOT EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = @workspace_id AND x.contact_id = @contact_id))::bool
    AS hidden;

-- name: ContactVisibleToViewer :one
SELECT coalesce(EXISTS (SELECT 1 FROM conversations cv JOIN inbox_viewers iv
               ON iv.workspace_id = cv.workspace_id AND iv.inbox_id = cv.inbox_id AND iv.viewer_id = @viewer_id
               WHERE cv.workspace_id = @workspace_id AND cv.contact_id = @contact_id)
    OR EXISTS (SELECT 1 FROM contact_external_ids x JOIN inbox_viewers iv
               ON iv.workspace_id = x.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = @viewer_id
               WHERE x.workspace_id = @workspace_id AND x.contact_id = @contact_id)
    OR (EXISTS (SELECT 1 FROM contacts ct WHERE ct.workspace_id = @workspace_id AND ct.id = @contact_id AND ct.created_by = sqlc.narg(creator_id)::uuid)
        AND NOT EXISTS (SELECT 1 FROM conversations cv WHERE cv.workspace_id = @workspace_id AND cv.contact_id = @contact_id)
        AND NOT EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = @workspace_id AND x.contact_id = @contact_id)), false)::bool
    AS visible;

-- name: MoveContactExternalIDs :exec
UPDATE contact_external_ids SET contact_id = @to_contact
WHERE workspace_id = @workspace_id AND contact_id = @from_contact;

-- name: ContactDeletionPreview :one
SELECT (
    SELECT count(*) FROM conversations c
    WHERE c.workspace_id = @workspace_id AND c.contact_id = @contact_id
      AND (c.trashed_at IS NULL OR (@with_trash::bool AND NOT EXISTS (
          SELECT 1 FROM inboxes ti
          WHERE ti.workspace_id = c.workspace_id AND ti.id = c.inbox_id AND ti.personal
            AND ti.owner_member_id IS DISTINCT FROM sqlc.narg(trash_owner)::uuid)))
      AND conversation_visible_to(c.draft_of, sqlc.narg(viewer_member_id)::uuid)
      AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = c.workspace_id AND pmb.id = c.inbox_id AND pmb.personal)) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv
          WHERE iv.workspace_id = c.workspace_id AND iv.inbox_id = c.inbox_id AND iv.viewer_id = @viewer_id::uuid))
)::bigint AS conversation_count, EXISTS (
    SELECT 1 FROM conversations c
    JOIN inboxes i ON i.workspace_id = c.workspace_id AND i.id = c.inbox_id
    WHERE c.workspace_id = @workspace_id AND c.contact_id = @contact_id AND i.personal
      AND (NOT EXISTS (
          SELECT 1 FROM inbox_viewers iv
          WHERE iv.workspace_id = c.workspace_id AND iv.inbox_id = c.inbox_id AND iv.viewer_id = @viewer_id::uuid)
        OR (c.trashed_at IS NOT NULL AND i.owner_member_id IS DISTINCT FROM sqlc.narg(trash_owner)::uuid))
) AS has_hidden_conversations;

-- name: ListContactListIDs :many
SELECT DISTINCT s.contact_id, s.list_id, l.name FROM list_subscriptions s
JOIN mailing_lists l ON l.workspace_id = s.workspace_id AND l.id = s.list_id
WHERE s.workspace_id = @workspace_id AND s.contact_id = ANY(@contact_ids::uuid[]) AND s.state IN ('subscribed', 'pending')
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = l.workspace_id AND pmb.id = l.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = l.workspace_id AND iv.inbox_id = l.inbox_id AND iv.viewer_id = @viewer_id::uuid))
  AND NOT EXISTS (SELECT 1 FROM inboxes own WHERE own.workspace_id = l.workspace_id AND own.id = l.inbox_id AND own.personal AND own.owner_member_id IS DISTINCT FROM sqlc.narg(viewer_member_id)::uuid)
ORDER BY s.contact_id, s.list_id;

-- name: ContactEmailsIn :many
SELECT email FROM contact_emails WHERE workspace_id = @workspace_id AND email = ANY(@emails::text[]);

-- Pairs of contacts that are probably one person: the same name once lower-cased, unaccented and
-- with spaces collapsed (a one-word name also needs an address of the same domain on both), or the
-- same external id in two inboxes. Contacts known only from personal mailboxes the viewer does not
-- read are left out, as on the contact list.
-- name: ListContactDuplicates :many
WITH seen AS (
    SELECT c.id,
           regexp_replace(translate(lower(translate(btrim(c.name), 'İ', 'i')),
               'áàâäãåāăąçćčďéèêëēėęěğíìîïīıįłñńňóòôöõøōőřşśšșţťțúùûüūůűųýÿžźż',
               'aaaaaaaaacccdeeeeeeeegiiiiiiilnnnoooooooorsssstttuuuuuuuuyyzzz'), '\s+', ' ', 'g') AS norm
    FROM contacts c
    WHERE c.workspace_id = @workspace_id
      AND (NOT EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                       WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id AND ci.personal)
           OR EXISTS (SELECT 1 FROM conversations cv JOIN inboxes ci ON ci.workspace_id = cv.workspace_id AND ci.id = cv.inbox_id
                      WHERE cv.workspace_id = c.workspace_id AND cv.contact_id = c.id
                        AND (NOT ci.personal OR EXISTS (
                            SELECT 1 FROM inbox_viewers iv
                            WHERE iv.workspace_id = ci.workspace_id AND iv.inbox_id = ci.id AND iv.viewer_id = @viewer_id::uuid)))
           OR EXISTS (SELECT 1 FROM contact_external_ids x WHERE x.workspace_id = c.workspace_id AND x.contact_id = c.id))
), named AS (
    SELECT id, norm, strpos(norm, ' ') > 0 AS several FROM seen WHERE length(norm) >= 3
), pairs AS (
    SELECT a.id AS a, b.id AS b, 'same_name'::text AS reason
    FROM named a JOIN named b ON b.norm = a.norm AND a.id < b.id
    WHERE a.several OR EXISTS (
        SELECT 1 FROM contact_emails ea JOIN contact_emails eb
            ON eb.workspace_id = ea.workspace_id AND eb.contact_id = b.id AND split_part(eb.email, '@', 2) = split_part(ea.email, '@', 2)
        WHERE ea.workspace_id = @workspace_id AND ea.contact_id = a.id
          AND split_part(ea.email, '@', 2) <> ALL(@free_mail_domains::text[]))
    UNION
    SELECT xa.contact_id, xb.contact_id, 'same_external_id'::text
    FROM contact_external_ids xa
    JOIN contact_external_ids xb ON xb.workspace_id = xa.workspace_id AND xb.external_id = xa.external_id
        AND xb.inbox_id <> xa.inbox_id AND xa.contact_id < xb.contact_id
    JOIN named sa ON sa.id = xa.contact_id
    JOIN named sb ON sb.id = xb.contact_id AND sb.norm = sa.norm
    WHERE xa.workspace_id = @workspace_id
)
SELECT p.a::uuid AS contact_a, p.b::uuid AS contact_b,
       (CASE WHEN bool_or(p.reason = 'same_external_id') THEN 'same_external_id' ELSE 'same_name' END)::text AS reason
FROM pairs p
WHERE NOT EXISTS (SELECT 1 FROM contact_duplicate_dismissals d WHERE d.workspace_id = @workspace_id AND d.contact_a = p.a AND d.contact_b = p.b)
  AND (sqlc.narg(after_a)::uuid IS NULL OR (p.a, p.b) > (sqlc.narg(after_a)::uuid, sqlc.narg(after_b)::uuid))
GROUP BY p.a, p.b
ORDER BY p.a, p.b
LIMIT @lim;

-- name: DismissContactDuplicate :exec
INSERT INTO contact_duplicate_dismissals (workspace_id, contact_a, contact_b, member_id, created_at)
VALUES (@workspace_id, @contact_a, @contact_b, sqlc.narg(member_id), @now)
ON CONFLICT DO NOTHING;

-- name: RestoreContactDuplicate :exec
DELETE FROM contact_duplicate_dismissals WHERE workspace_id = @workspace_id AND contact_a = @contact_a AND contact_b = @contact_b;

-- A contact's timeline: each branch reads what is kept anyway, limited to what the caller sees,
-- and pages by (at, id) as /v1/activity does.
-- name: ListContactTimeline :many
WITH visible AS (
    SELECT i.id FROM inboxes i
    WHERE i.workspace_id = @workspace_id
      AND ((@all_inboxes::bool AND NOT i.personal) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv
          WHERE iv.workspace_id = i.workspace_id AND iv.inbox_id = i.id AND iv.viewer_id = @viewer_id::uuid))
), items AS (
    (SELECT 'merged'::text AS kind, a.id, a.created_at AS at, NULL::uuid AS conversation_id, NULL::uuid AS inbox_id,
        ''::text AS rating, NULL::uuid AS list_id, NULL::uuid AS property_id, 0::int AS pageviews, ''::text AS email, ''::text AS reason
    FROM audit_log a
    WHERE 'merged' = ANY(@kinds::text[]) AND a.workspace_id = @workspace_id AND a.action = 'contact.merged'
      AND a.target_type = 'contact' AND a.target_id = @contact_id
      AND (sqlc.narg(cursor_at)::timestamptz IS NULL
           OR (a.created_at, a.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT @lim)
    UNION ALL
    (SELECT 'conversation_started', c.id, c.created_at, c.id, c.inbox_id,
        '', NULL::uuid, NULL::uuid, 0, '', ''
    FROM conversations c
    WHERE @with_conversations::bool AND 'conversation_started' = ANY(@kinds::text[])
      AND c.workspace_id = @workspace_id AND c.contact_id = @contact_id
      AND c.inbox_id IN (SELECT v.id FROM visible v) AND NOT c.spam AND c.trashed_at IS NULL
      AND conversation_visible_to(c.draft_of, sqlc.narg(viewer_member_id)::uuid)
      AND (sqlc.narg(cursor_at)::timestamptz IS NULL
           OR (c.created_at, c.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT @lim)
    UNION ALL
    (SELECT CASE WHEN m.event->>'type' = 'rated' THEN 'rated' ELSE 'conversation_closed' END::text, m.id, m.created_at, c.id, c.inbox_id,
        coalesce(m.event->>'rating', '')::text, NULL::uuid, NULL::uuid, 0, '', ''
    FROM messages m
    JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
    WHERE @with_conversations::bool AND m.workspace_id = @workspace_id AND c.contact_id = @contact_id AND m.kind = 'event'
      AND ((m.event->>'type' = 'status_changed' AND m.event->>'status' = 'closed' AND 'conversation_closed' = ANY(@kinds::text[]))
           OR (m.event->>'type' = 'rated' AND c.kind <> 'feedback' AND 'rated' = ANY(@kinds::text[])))
      AND c.inbox_id IN (SELECT v.id FROM visible v) AND NOT c.spam AND c.trashed_at IS NULL
      AND conversation_visible_to(c.draft_of, sqlc.narg(viewer_member_id)::uuid)
      AND (sqlc.narg(cursor_at)::timestamptz IS NULL
           OR (m.created_at, m.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT @lim)
    UNION ALL
    (SELECT 'visit', md5(v.property_id::text || '/' || v.day::text || '/' || v.visit::text)::uuid, v.started_at, NULL::uuid, p.inbox_id,
        '', NULL::uuid, v.property_id, v.views, '', ''
    FROM analytics_visits v
    JOIN analytics_properties p ON p.workspace_id = v.workspace_id AND p.id = v.property_id AND p.deleted_at IS NULL
    WHERE @with_visits::bool AND 'visit' = ANY(@kinds::text[])
      AND v.workspace_id = @workspace_id AND v.contact_id = @contact_id AND NOT v.bot
      AND ((@all_inboxes::bool AND p.inbox_id IS NULL) OR p.inbox_id IN (SELECT vi.id FROM visible vi))
      AND (sqlc.narg(cursor_at)::timestamptz IS NULL
           OR (v.started_at, md5(v.property_id::text || '/' || v.day::text || '/' || v.visit::text)::uuid)
              < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
    ORDER BY v.started_at DESC, 2 DESC
    LIMIT @lim)
    UNION ALL
    (SELECT e.kind, e.id, e.created_at, NULL::uuid, l.inbox_id, '', l.id, NULL::uuid, 0, '', ''
    FROM consent_events e
    JOIN list_subscriptions s ON s.workspace_id = e.workspace_id AND s.id = e.subscription_id
    JOIN mailing_lists l ON l.workspace_id = s.workspace_id AND l.id = s.list_id
    WHERE @with_lists::bool AND e.kind IN ('subscribed', 'unsubscribed') AND e.kind = ANY(@kinds::text[])
      AND e.workspace_id = @workspace_id AND s.contact_id = @contact_id
      AND l.inbox_id IN (SELECT v.id FROM visible v)
      AND (sqlc.narg(cursor_at)::timestamptz IS NULL
           OR (e.created_at, e.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT @lim)
    UNION ALL
    (SELECT 'bounced', md5('suppression/' || es.email)::uuid, es.created_at, NULL::uuid, NULL::uuid, '', NULL::uuid, NULL::uuid, 0,
        es.email, es.reason
    FROM email_suppressions es
    JOIN contact_emails ce ON ce.workspace_id = es.workspace_id AND ce.email = es.email
    WHERE 'bounced' = ANY(@kinds::text[]) AND es.workspace_id = @workspace_id AND ce.contact_id = @contact_id
      AND es.reason IN ('bounce', 'complaint')
      AND (sqlc.narg(cursor_at)::timestamptz IS NULL
           OR (es.created_at, md5('suppression/' || es.email)::uuid) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
    ORDER BY es.created_at DESC, 2 DESC
    LIMIT @lim)
)
SELECT it.kind, it.id, it.at::timestamptz AS at, it.conversation_id, it.inbox_id, it.rating, it.list_id, it.property_id,
    it.pageviews, it.email, it.reason
FROM items it
ORDER BY it.at DESC, it.id DESC
LIMIT @lim;

-- name: VerifyContactExternalID :exec
UPDATE contact_external_ids SET source = 'token'
WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND external_id = @external_id AND source <> 'token';
