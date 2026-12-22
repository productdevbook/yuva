-- name: CreateEmailChannel :one
INSERT INTO email_channels (workspace_id, channel_id, address, display_name, from_address, smtp_host, smtp_port,
                            smtp_username, smtp_password, smtp_tls, auto_reply_enabled, auto_reply_text,
                            auto_reply_interval_hours, sending_changed_at)
VALUES (@workspace_id, @channel_id, @address, @display_name, @from_address, @smtp_host, @smtp_port,
        @smtp_username, @smtp_password, @smtp_tls, @auto_reply_enabled, @auto_reply_text, @auto_reply_interval_hours,
        @now::timestamptz)
ON CONFLICT (workspace_id, channel_id) DO UPDATE SET
    sending_changed_at = CASE WHEN (email_channels.address, email_channels.from_address, email_channels.smtp_host, email_channels.smtp_port,
            email_channels.smtp_username, email_channels.smtp_password, email_channels.smtp_tls)
        IS NOT DISTINCT FROM (excluded.address, excluded.from_address, excluded.smtp_host, excluded.smtp_port,
            excluded.smtp_username, excluded.smtp_password, excluded.smtp_tls)
        THEN email_channels.sending_changed_at ELSE excluded.sending_changed_at END,
    address = excluded.address, display_name = excluded.display_name, from_address = excluded.from_address,
    smtp_host = excluded.smtp_host, smtp_port = excluded.smtp_port, smtp_username = excluded.smtp_username,
    smtp_password = excluded.smtp_password, smtp_tls = excluded.smtp_tls,
    auto_reply_enabled = excluded.auto_reply_enabled, auto_reply_text = excluded.auto_reply_text,
    auto_reply_interval_hours = excluded.auto_reply_interval_hours,
    verified_at = CASE WHEN email_channels.address = excluded.address THEN email_channels.verified_at END,
    verified_by = CASE WHEN email_channels.address = excluded.address THEN email_channels.verified_by END,
    verify_problem = CASE WHEN email_channels.address = excluded.address THEN email_channels.verify_problem END,
    verify_checked_at = CASE WHEN email_channels.address = excluded.address THEN email_channels.verify_checked_at END,
    verify_code_hash = CASE WHEN email_channels.address = excluded.address THEN email_channels.verify_code_hash END,
    verify_code_expires_at = CASE WHEN email_channels.address = excluded.address THEN email_channels.verify_code_expires_at END,
    verify_message_id = CASE WHEN email_channels.address = excluded.address THEN email_channels.verify_message_id END,
    verify_relay_message_id = CASE WHEN email_channels.address = excluded.address THEN email_channels.verify_relay_message_id END
RETURNING *;

-- name: GetEmailChannel :one
SELECT * FROM email_channels WHERE workspace_id = $1 AND channel_id = $2;

-- name: ListEmailChannels :many
SELECT * FROM email_channels WHERE workspace_id = @workspace_id AND channel_id = ANY(@channel_ids::uuid[]);

-- Inbound mail names only its recipient, so the channel is found before the workspace is known
-- (see "Hosting for others later" in docs/architecture.md); only a proven address routes.
-- name: FindEmailChannelByAddress :one
SELECT e.*, c.inbox_id, c.name AS channel_name FROM email_channels e
JOIN channels c ON c.workspace_id = e.workspace_id AND c.id = e.channel_id
JOIN workspaces w ON w.id = e.workspace_id
WHERE e.address = $1 AND e.verified_at IS NOT NULL AND w.deleted_at IS NULL;

-- A forwarding address names only its token (see "Hosting for others later" in docs/architecture.md).
-- name: FindEmailChannelByForwardToken :one
SELECT e.*, c.inbox_id, c.name AS channel_name FROM email_channels e
JOIN channels c ON c.workspace_id = e.workspace_id AND c.id = e.channel_id
JOIN workspaces w ON w.id = e.workspace_id
WHERE e.forward_token = $1 AND w.deleted_at IS NULL;

-- name: GetIngestChannel :one
SELECT e.*, c.inbox_id, c.name AS channel_name FROM email_channels e
JOIN channels c ON c.workspace_id = e.workspace_id AND c.id = e.channel_id
WHERE e.workspace_id = $1 AND e.channel_id = $2;

-- name: RotateForwardToken :one
UPDATE email_channels SET forward_token = DEFAULT WHERE workspace_id = $1 AND channel_id = $2
RETURNING *;

-- name: CreateMessageEmail :exec
INSERT INTO message_emails (workspace_id, message_id, conversation_id, channel_id, direction, header_message_id,
                            in_reply_to, references_ids, from_address, to_addresses, cc_addresses, subject,
                            full_text, full_html, quoted, headers, raw_key, raw_size, authentication_results,
                            dmarc, auto, created_at, design_id, design_version, design_locale, outreach, reply_to, skipped_attachments)
VALUES (@workspace_id, @message_id, @conversation_id, @channel_id, @direction, @header_message_id,
        @in_reply_to, @references_ids, @from_address, @to_addresses, @cc_addresses, @subject,
        @full_text, @full_html, @quoted, @headers, @raw_key, @raw_size, @authentication_results,
        @dmarc, @auto, @created_at, sqlc.narg(design_id)::uuid, sqlc.narg(design_version)::integer,
        sqlc.narg(design_locale)::text, coalesce(sqlc.narg(outreach)::bool, false),
        sqlc.narg(reply_to)::text, sqlc.narg(skipped_attachments)::jsonb);

-- name: GetMessageEmail :one
SELECT * FROM message_emails WHERE workspace_id = $1 AND message_id = $2;

-- name: ListMessageEmails :many
SELECT e.message_id, e.direction, e.header_message_id, e.from_address, e.to_addresses, e.cc_addresses, e.bcc_addresses, e.subject, e.quoted,
       (e.raw_key IS NOT NULL)::bool AS has_raw, e.auto, e.dmarc, e.design_id, e.design_version, e.design_locale, e.reply_to,
       coalesce(dd.name, '')::text AS design_name, e.skipped_attachments, e.unsubscribed_at,
       (CASE WHEN e.direction = 'in' THEN coalesce(e.headers->>'List-Unsubscribe', '') ELSE '' END)::text AS list_unsubscribe,
       coalesce(e.headers->>'List-Unsubscribe-Post', '')::text AS list_unsubscribe_post,
       (e.direction = 'in' AND NOT EXISTS (
           SELECT 1 FROM contact_emails ce
           WHERE ce.workspace_id = e.workspace_id AND ce.contact_id = coalesce(m.author_contact_id, c.contact_id)
             AND ce.email = e.from_address
       ))::bool AS unverified_sender
FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
JOIN messages m ON m.workspace_id = e.workspace_id AND m.id = e.message_id
LEFT JOIN email_designs dd ON dd.workspace_id = e.workspace_id AND dd.id = e.design_id
WHERE e.workspace_id = @workspace_id AND e.message_id = ANY(@message_ids::uuid[]) AND m.kind <> 'event';

-- name: FindInboundEmailByHeader :one
SELECT message_id, conversation_id FROM message_emails
WHERE workspace_id = $1 AND channel_id = $2 AND direction = 'in' AND header_message_id = $3;

-- name: FindConversationByHeaders :one
SELECT c.* FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
WHERE e.workspace_id = @workspace_id AND c.inbox_id = @inbox_id AND c.trashed_at IS NULL
  AND (e.header_message_id = ANY(@ids::text[]) OR e.relay_message_id = ANY(@ids::text[]))
ORDER BY (c.contact_id = @contact_id) DESC,
  coalesce(e.header_message_id = ANY(@in_reply_to::text[]) OR e.relay_message_id = ANY(@in_reply_to::text[]), false) DESC,
  e.created_at DESC, e.message_id DESC
LIMIT 1;

-- name: FindConversationByEmailToken :one
SELECT * FROM conversations WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND email_token = ANY(@tokens::text[])
  AND trashed_at IS NULL
ORDER BY (contact_id = @contact_id) DESC, created_at DESC
LIMIT 1;

-- name: SetConversationEmailToken :one
UPDATE conversations SET email_token = coalesce(email_token, @token::text)
WHERE workspace_id = @workspace_id AND id = @id
RETURNING email_token::text;

-- Forwards and their answers are a separate thread with someone else; replies never name them, nor the
-- transcript a timeline event stands for.
-- name: LatestThreadEmail :one
SELECT e.header_message_id, e.in_reply_to, e.references_ids, e.from_address, e.direction FROM message_emails e
JOIN messages m ON m.workspace_id = e.workspace_id AND m.id = e.message_id
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @conversation_id AND e.message_id <> @exclude_message_id
  AND m.kind NOT IN ('forward', 'event')
ORDER BY e.created_at DESC, e.message_id DESC
LIMIT 1;

-- Replies go only to an address of the conversation's contact, never to another sender in the thread.
-- name: ContactReplyAddress :one
SELECT e.from_address FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
JOIN contact_emails ce ON ce.workspace_id = e.workspace_id AND ce.contact_id = c.contact_id AND ce.email = e.from_address
WHERE e.workspace_id = $1 AND e.conversation_id = $2 AND e.direction = 'in'
ORDER BY e.created_at DESC, e.message_id DESC
LIMIT 1;

-- name: SetRelayMessageID :exec
UPDATE message_emails SET relay_message_id = @relay_message_id
WHERE workspace_id = @workspace_id AND message_id = @message_id AND direction = 'out';

-- name: RetryMessageEmail :exec
UPDATE message_emails SET channel_id = @channel_id, header_message_id = @header_message_id, relay_message_id = NULL,
  from_address = @from_address, member_address_id = sqlc.narg(member_address_id), to_addresses = @to_addresses::text[],
  cc_addresses = @cc_addresses::text[], bcc_addresses = @bcc_addresses::text[]
WHERE workspace_id = @workspace_id AND message_id = @message_id AND direction = 'out';

-- name: MarkCopiesDelivered :exec
UPDATE message_emails SET copies_delivered = true
WHERE workspace_id = @workspace_id AND message_id = @message_id AND direction = 'out';

-- name: ListRelayMessageIDs :many
SELECT DISTINCT header_message_id, relay_message_id::text AS relay_message_id FROM message_emails
WHERE workspace_id = @workspace_id AND direction = 'out' AND header_message_id = ANY(@ids::text[]) AND relay_message_id IS NOT NULL;

-- name: SetMessageEmailThread :exec
UPDATE message_emails SET in_reply_to = sqlc.narg(in_reply_to), references_ids = @references_ids
WHERE workspace_id = @workspace_id AND message_id = ANY(@message_ids::uuid[]) AND direction = 'out';

-- A person is a contact's id when the address is a contact's, whichever of their addresses it is,
-- and the lower-cased address otherwise. people are those of @people on an earlier mail of the
-- conversation; scrubbed tells that a deleted contact was taken off one, so others may be missing.
-- name: EarlierMailPeople :one
SELECT coalesce(array_agg(DISTINCT p.person) FILTER (WHERE p.person = ANY(@people::text[])), '{}')::text[] AS people,
       coalesce(bool_or(e.shared OR cardinality(e.to_addresses || e.cc_addresses || e.bcc_addresses) = 0), false)::bool AS scrubbed
FROM message_emails e
CROSS JOIN LATERAL (
    SELECT coalesce(ce.contact_id::text, lower(u.addr)) AS person
    FROM unnest(e.to_addresses || e.cc_addresses || e.bcc_addresses || ARRAY[e.from_address]) AS u (addr)
    LEFT JOIN contact_emails ce ON ce.workspace_id = e.workspace_id AND ce.email = lower(u.addr)
) p
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @conversation_id
  AND (e.created_at, e.message_id) < (@before::timestamptz, @before_id::uuid) AND e.message_id <> ALL(@exclude_ids::uuid[]);

-- The earlier mails a reply may quote: genuine, delivered, and already seen by everyone in @people.
-- name: ListQuotableMails :many
SELECT e.message_id, e.direction, e.from_address, e.member_address_id,
       coalesce(nullif(ec.display_name, ''), ch.name, '')::text AS channel_name, coalesce(ct.name, '')::text AS contact_name
FROM message_emails e
JOIN messages m ON m.workspace_id = e.workspace_id AND m.id = e.message_id
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
LEFT JOIN contacts ct ON ct.workspace_id = e.workspace_id AND ct.id = coalesce(m.author_contact_id, c.contact_id)
LEFT JOIN channels ch ON ch.workspace_id = e.workspace_id AND ch.id = e.channel_id
LEFT JOIN email_channels ec ON ec.workspace_id = e.workspace_id AND ec.channel_id = e.channel_id
CROSS JOIN LATERAL (
    SELECT array_agg(coalesce(p.contact_id::text, lower(u.addr))) AS people
    FROM unnest(e.to_addresses || e.cc_addresses || e.bcc_addresses || ARRAY[e.from_address]) AS u (addr)
    LEFT JOIN contact_emails p ON p.workspace_id = e.workspace_id AND p.email = lower(u.addr)
) audience
WHERE e.workspace_id = @workspace_id AND e.conversation_id = @conversation_id
  AND (e.created_at, e.message_id) < (@before::timestamptz, @before_id::uuid) AND e.message_id <> ALL(@exclude_ids::uuid[])
  AND m.kind = 'message' AND NOT m.draft AND m.redacted_at IS NULL AND btrim(m.body, E' \t\r\n') <> ''
  AND NOT e.auto AND e.dmarc <> 'fail'
  AND CASE WHEN e.direction = 'out' THEN m.delivery_state IS NOT DISTINCT FROM 'sent' ELSE EXISTS (
      SELECT 1 FROM contact_emails ce
      WHERE ce.workspace_id = e.workspace_id AND ce.contact_id = coalesce(m.author_contact_id, c.contact_id) AND ce.email = e.from_address
  ) END
  AND audience.people @> @people::text[]
ORDER BY e.created_at DESC, e.message_id DESC
LIMIT @lim;

-- name: ListAddressContacts :many
SELECT email, contact_id FROM contact_emails WHERE workspace_id = @workspace_id AND email = ANY(@emails::text[]);

-- Mail we sent in the contact's other conversations counts when it names one of header_ids, or when
-- only splits after it lie between the two conversations: it may have quoted the message while both
-- were in one. linked follows the splits from the timelines' events, which outlive a merge and the
-- deletion of a conversation in between; at is the earliest split on the way.
-- name: ListLaterOutboundEmailIDs :many
WITH RECURSIVE splits AS (
    SELECT s.conversation_id AS id, coalesce(r.to_id, (s.event->>'conversation_id')::uuid) AS other_id, s.created_at AS at
    FROM messages s
    JOIN conversations sc ON sc.workspace_id = s.workspace_id AND sc.id = s.conversation_id
    LEFT JOIN conversation_redirects r ON r.workspace_id = s.workspace_id AND r.from_id = (s.event->>'conversation_id')::uuid
    WHERE s.workspace_id = @workspace_id AND sc.contact_id = @contact_id AND s.kind = 'event' AND s.event->>'type' IN ('split_from', 'split_to')
), edges AS (
    SELECT id, other_id, at FROM splits
    UNION
    SELECT other_id, id, at FROM splits
), linked AS (
    SELECT @conversation_id::uuid AS id, 'infinity'::timestamptz AS at
    UNION
    SELECT n.other_id, least(l.at, n.at) FROM linked l JOIN edges n ON n.id = l.id
)
SELECT e.header_message_id, e.relay_message_id FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
WHERE e.workspace_id = @workspace_id AND e.direction = 'out'
  AND (c.id = @conversation_id OR (c.contact_id = @contact_id AND (e.in_reply_to = ANY(@header_ids::text[]) OR e.references_ids && @header_ids::text[]
      OR EXISTS (SELECT 1 FROM linked l WHERE l.id = c.id AND l.at >= e.created_at))))
  AND e.message_id <> @message_id AND e.created_at >= @since::timestamptz;

-- name: FindOutboundEmailByHeader :one
SELECT e.message_id, e.conversation_id, e.header_message_id, e.relay_message_id, e.to_addresses, e.cc_addresses, e.bcc_addresses, e.shared FROM message_emails e
WHERE e.workspace_id = @workspace_id AND e.direction = 'out' AND e.imported_at IS NULL
  AND (e.header_message_id = @header_message_id OR e.relay_message_id = @header_message_id)
LIMIT 1;

-- Automatic mail is left out so that a refused, stored report cannot block the genuine one.
-- name: MessageIDSharedBeyond :one
SELECT EXISTS (
  SELECT 1 FROM message_emails e
  WHERE e.workspace_id = @workspace_id
    AND (e.in_reply_to = ANY(@ids::text[]) OR e.references_ids && @ids::text[])
    AND CASE WHEN e.direction = 'out'
      THEN e.shared OR e.to_addresses <> ARRAY[@email::text] OR cardinality(e.cc_addresses) > 0 OR cardinality(e.bcc_addresses) > 0
      ELSE NOT e.auto AND (e.shared OR e.from_address <> @email::text OR cardinality(e.to_addresses) > 1 OR cardinality(e.cc_addresses) > 0)
    END
)::bool AS shared;

-- SES reports name only our Message-ID, so the message is found before the workspace is known
-- (see "Hosting for others later" in docs/architecture.md).
-- name: FindOutboundEmailAnyWorkspace :one
SELECT e.workspace_id, e.message_id, e.conversation_id, e.to_addresses, e.cc_addresses, e.bcc_addresses, e.channel_id FROM message_emails e
JOIN workspaces w ON w.id = e.workspace_id
WHERE e.direction = 'out' AND e.imported_at IS NULL AND e.header_message_id = $1 AND w.deleted_at IS NULL
LIMIT 1;

-- name: CountRecentConversations :one
SELECT count(*) FROM conversations
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND contact_id = @contact_id AND created_at > @since;

-- name: LatestContactConversation :one
SELECT * FROM conversations
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND contact_id = @contact_id AND trashed_at IS NULL
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- name: CountRecentInboundEmails :one
SELECT count(*) FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
JOIN messages m ON m.workspace_id = e.workspace_id AND m.id = e.message_id
WHERE e.workspace_id = @workspace_id AND coalesce(m.author_contact_id, c.contact_id) = @contact_id::uuid
  AND e.direction = 'in' AND (e.dmarc = 'pass') = @authenticated::bool AND e.created_at > @since;

-- A workspace's own channels count whether proven or not: proof decides only routing and other
-- workspaces.
-- name: IsEmailChannelSender :one
SELECT EXISTS (
  SELECT 1 FROM email_channels
  WHERE workspace_id = @workspace_id AND (address = @address::text OR from_address = @address::text)
);

-- name: IsWorkspaceEmailAddress :one
SELECT EXISTS (
  SELECT 1 FROM email_channels
  WHERE workspace_id = @workspace_id AND (address = ANY(@addresses::text[]) OR from_address = @address::text)
);

-- name: LockEmailAddress :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_email_address:' || @address::text, 0));

-- name: LockEmailChannel :one
SELECT * FROM email_channels WHERE workspace_id = $1 AND channel_id = $2 FOR UPDATE;

-- name: SetEmailChannelSendFailure :exec
UPDATE email_channels SET send_failures = @send_failures, failing_since = @failing_since::timestamptz,
    last_send_error = @last_send_error::text, last_send_error_at = @last_send_error_at::timestamptz
WHERE workspace_id = @workspace_id AND channel_id = @channel_id;

-- name: ClearEmailChannelSendFailures :exec
UPDATE email_channels SET send_failures = 0, failing_since = NULL, last_send_error = NULL, last_send_error_at = NULL,
    failing_notified_at = NULL
WHERE workspace_id = @workspace_id AND channel_id = @channel_id;

-- name: ClaimChannelFailingNotice :execrows
UPDATE email_channels SET failing_notified_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND failing_since = @failing_since::timestamptz
  AND failing_notified_at IS NULL;

-- name: StartEmailVerificationCode :one
UPDATE email_channels SET verify_code_hash = @code_hash, verify_code_expires_at = @expires_at, verify_attempts = 0,
    verify_message_id = @message_id, verify_relay_message_id = NULL, verify_sent_at = @now
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND address = @address AND verified_at IS NULL
RETURNING *;

-- name: SetEmailVerificationRelayID :exec
UPDATE email_channels SET verify_relay_message_id = @relay_message_id
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND verify_message_id = @message_id;

-- name: FailEmailVerificationCode :exec
UPDATE email_channels SET verify_attempts = verify_attempts + 1,
    verify_code_hash = CASE WHEN verify_attempts + 1 >= @max_attempts::int THEN NULL ELSE verify_code_hash END
WHERE workspace_id = @workspace_id AND channel_id = @channel_id;

-- name: SetEmailVerifyProblem :one
UPDATE email_channels SET verify_problem = @problem, verify_checked_at = @now
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND verified_at IS NULL
RETURNING *;

-- A proof takes the address from the channel that held it, in whichever workspace: the one write
-- across workspaces, keyed by the address alone like the ingress lookup (see "E-mail" in
-- docs/architecture.md).
-- name: ReleaseEmailAddress :many
UPDATE email_channels SET verified_at = NULL, verified_by = NULL, verify_problem = 'taken', verify_checked_at = @now
WHERE address = @address AND verified_at IS NOT NULL AND NOT (workspace_id = @workspace_id AND channel_id = @channel_id)
RETURNING workspace_id, channel_id;

-- name: MarkEmailChannelVerified :one
UPDATE email_channels SET verified_at = @now, verified_by = @method, verify_problem = NULL, verify_checked_at = @now,
    verify_code_hash = NULL, verify_code_expires_at = NULL, verify_message_id = NULL, verify_relay_message_id = NULL
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND address = @address
RETURNING *;

-- name: ClaimAutoReply :one
INSERT INTO email_auto_replies (workspace_id, channel_id, contact_id, sent_at)
VALUES (@workspace_id, @channel_id, @contact_id, @now)
ON CONFLICT (workspace_id, channel_id, contact_id) DO UPDATE SET sent_at = excluded.sent_at
WHERE email_auto_replies.sent_at <= @not_after
RETURNING sent_at;

-- name: SetMessageUnsubscribed :execrows
UPDATE message_emails SET unsubscribed_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND message_id = @message_id AND direction = 'in' AND unsubscribed_at IS NULL;

-- name: GetOutOfOffice :one
SELECT * FROM mailbox_out_of_office WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: SetOutOfOffice :one
INSERT INTO mailbox_out_of_office (workspace_id, inbox_id, enabled, starts_at, ends_at, subject, body, updated_at)
VALUES (@workspace_id, @inbox_id, @enabled, @starts_at, @ends_at, @subject, @body, @now)
ON CONFLICT (workspace_id, inbox_id) DO UPDATE SET enabled = excluded.enabled, starts_at = excluded.starts_at,
    ends_at = excluded.ends_at, subject = excluded.subject, body = excluded.body, updated_at = excluded.updated_at
RETURNING *;

-- name: DeleteOutOfOffice :exec
DELETE FROM mailbox_out_of_office WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id;

-- name: RunningOutOfOffice :one
SELECT o.* FROM mailbox_out_of_office o
JOIN inboxes i ON i.workspace_id = o.workspace_id AND i.id = o.inbox_id AND i.personal AND i.owner_member_id IS NOT NULL
WHERE o.workspace_id = @workspace_id AND o.inbox_id = @inbox_id AND o.enabled
  AND o.starts_at <= @now::timestamptz AND o.ends_at > @now::timestamptz;

-- name: ClaimOutOfOfficeReply :execrows
INSERT INTO out_of_office_replies (workspace_id, contact_id, inbox_id, sent_at)
VALUES (@workspace_id, @contact_id, @inbox_id, @now)
ON CONFLICT (workspace_id, contact_id, inbox_id) DO UPDATE SET sent_at = excluded.sent_at
WHERE out_of_office_replies.sent_at < @absence_starts_at::timestamptz;

-- name: MoveAutoReplies :exec
-- A merge keeps the later answer of the two contacts, so the one that stays is not answered again.
INSERT INTO email_auto_replies (workspace_id, channel_id, contact_id, sent_at)
SELECT r.workspace_id, r.channel_id, sqlc.arg(to_contact)::uuid, r.sent_at FROM email_auto_replies r
WHERE r.workspace_id = sqlc.arg(workspace_id)::uuid AND r.contact_id = sqlc.arg(from_contact)::uuid
ON CONFLICT (workspace_id, channel_id, contact_id) DO UPDATE SET sent_at = GREATEST(email_auto_replies.sent_at, excluded.sent_at);

-- name: MoveOutOfOfficeReplies :exec
-- A merge keeps the later answer of the two contacts, so the one that stays is not answered again.
INSERT INTO out_of_office_replies (workspace_id, contact_id, inbox_id, sent_at)
SELECT r.workspace_id, sqlc.arg(to_contact)::uuid, r.inbox_id, r.sent_at FROM out_of_office_replies r
WHERE r.workspace_id = sqlc.arg(workspace_id)::uuid AND r.contact_id = sqlc.arg(from_contact)::uuid
ON CONFLICT (workspace_id, contact_id, inbox_id) DO UPDATE SET sent_at = GREATEST(out_of_office_replies.sent_at, excluded.sent_at);

-- name: SuppressEmail :exec
INSERT INTO email_suppressions (workspace_id, email, reason, detail, source_broadcast_id, created_at)
VALUES (@workspace_id, @email, @reason, @detail, sqlc.narg(source_broadcast_id), @now)
ON CONFLICT (workspace_id, email) DO UPDATE SET reason = excluded.reason, detail = excluded.detail, scope = 'all',
    source_broadcast_id = COALESCE(excluded.source_broadcast_id, email_suppressions.source_broadcast_id), created_at = excluded.created_at;

-- name: ListSuppressions :many
SELECT s.email, s.reason, s.scope, s.detail, s.created_at, b.id AS broadcast_id, b.name AS broadcast_name,
    c.id AS contact_id, c.name AS contact_name
FROM email_suppressions s
LEFT JOIN broadcasts b ON b.workspace_id = s.workspace_id AND b.id = s.source_broadcast_id
LEFT JOIN contact_emails ce ON ce.workspace_id = s.workspace_id AND ce.email = s.email
LEFT JOIN contacts c ON c.workspace_id = ce.workspace_id AND c.id = ce.contact_id
WHERE s.workspace_id = @workspace_id AND s.scope <> 'confirmations'
  AND (sqlc.narg(reason)::text IS NULL OR s.reason = sqlc.narg(reason)::text)
  AND (sqlc.narg(broadcast_id)::uuid IS NULL OR s.source_broadcast_id = sqlc.narg(broadcast_id)::uuid)
  AND (sqlc.narg(list_id)::uuid IS NULL OR EXISTS (
      SELECT 1 FROM list_subscriptions l
      WHERE l.workspace_id = s.workspace_id AND l.list_id = sqlc.narg(list_id)::uuid AND l.email = s.email
        AND l.state IN ('pending', 'subscribed')))
  AND (sqlc.narg(q)::text IS NULL OR strpos(s.email, lower(sqlc.narg(q)::text)) > 0)
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (s.created_at, s.email) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_email)::text))
ORDER BY s.created_at DESC, s.email DESC
LIMIT @lim;

-- name: CountSuppressions :one
SELECT count(*) AS total, count(*) FILTER (WHERE s.reason = 'bounce') AS bounce, count(*) FILTER (WHERE s.reason = 'complaint') AS complaint
FROM email_suppressions s
WHERE s.workspace_id = @workspace_id AND s.scope <> 'confirmations'
  AND (sqlc.narg(broadcast_id)::uuid IS NULL OR s.source_broadcast_id = sqlc.narg(broadcast_id)::uuid)
  AND (sqlc.narg(list_id)::uuid IS NULL OR EXISTS (
      SELECT 1 FROM list_subscriptions l
      WHERE l.workspace_id = s.workspace_id AND l.list_id = sqlc.narg(list_id)::uuid AND l.email = s.email
        AND l.state IN ('pending', 'subscribed')))
  AND (sqlc.narg(q)::text IS NULL OR strpos(s.email, lower(sqlc.narg(q)::text)) > 0);

-- name: IsEmailSuppressed :one
SELECT EXISTS (SELECT 1 FROM email_suppressions WHERE workspace_id = $1 AND email = $2 AND scope = 'all') AS suppressed;

-- name: SuppressedEmails :many
SELECT email FROM email_suppressions WHERE workspace_id = @workspace_id AND email = ANY(@emails::text[]) AND scope = 'all';

-- Stops only confirmation mails; any other suppression replaces it, and a complaint is never turned back into a bounce.
-- name: SuppressConfirmations :exec
INSERT INTO email_suppressions (workspace_id, email, reason, detail, scope, created_at)
VALUES (@workspace_id, @email, @reason, @detail, 'confirmations', @now)
ON CONFLICT (workspace_id, email) DO UPDATE SET reason = excluded.reason, detail = excluded.detail, created_at = excluded.created_at
WHERE email_suppressions.scope = 'confirmations' AND email_suppressions.reason = 'bounce';

-- name: EmailSuppressionReason :one
SELECT reason FROM email_suppressions
WHERE workspace_id = @workspace_id AND email = @email
  AND NOT (scope = 'confirmations' AND reason = 'bounce' AND created_at <= @expired);

-- name: DeleteExpiredConfirmationBounces :execrows
DELETE FROM email_suppressions
WHERE workspace_id = @workspace_id AND scope = 'confirmations' AND reason = 'bounce' AND created_at <= @before;

-- name: ListContactSuppressions :many
SELECT e.contact_id, s.email, s.reason, s.detail, s.created_at FROM email_suppressions s
JOIN contact_emails e ON e.workspace_id = s.workspace_id AND e.email = s.email
WHERE s.workspace_id = @workspace_id AND e.contact_id = ANY(@contact_ids::uuid[]) AND s.scope <> 'confirmations'
ORDER BY e.contact_id, e.position;

-- name: ClearSuppression :exec
DELETE FROM email_suppressions WHERE workspace_id = $1 AND email = $2;

-- name: GetContactIDByEmail :one
SELECT contact_id FROM contact_emails WHERE workspace_id = $1 AND email = $2;

-- name: ListContactRawKeys :many
SELECT e.raw_key::text FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
JOIN messages m ON m.workspace_id = e.workspace_id AND m.id = e.message_id
WHERE e.workspace_id = $1 AND (c.contact_id = $2 OR m.author_contact_id = $2) AND e.raw_key IS NOT NULL;

-- name: ListInboxRawKeys :many
SELECT e.raw_key::text FROM message_emails e
JOIN conversations c ON c.workspace_id = e.workspace_id AND c.id = e.conversation_id
WHERE e.workspace_id = $1 AND c.inbox_id = $2 AND e.raw_key IS NOT NULL;

-- name: ListConversationsRawKeys :many
SELECT raw_key::text FROM message_emails
WHERE workspace_id = @workspace_id AND conversation_id = ANY(@ids::uuid[]) AND raw_key IS NOT NULL;

-- name: ListExpiredRawKeys :many
SELECT raw_key::text FROM message_emails
WHERE workspace_id = @workspace_id AND raw_key IS NOT NULL AND coalesce(imported_at, created_at) < @before::timestamptz
ORDER BY coalesce(imported_at, created_at)
LIMIT @max_rows;

-- name: ClearRawKeys :execrows
UPDATE message_emails SET raw_key = NULL, raw_size = NULL
WHERE workspace_id = @workspace_id AND raw_key = ANY(@keys::text[]);

-- name: SetEmailChannelBroadcast :one
UPDATE email_channels SET broadcast_smtp_host = sqlc.narg(host), broadcast_smtp_port = sqlc.narg(port),
    broadcast_smtp_username = sqlc.narg(username), broadcast_smtp_password = sqlc.narg(password),
    broadcast_smtp_tls = sqlc.narg(tls), broadcast_rate = @rate
WHERE workspace_id = @workspace_id AND channel_id = @channel_id
RETURNING *;

-- name: CreateEmailChannelDkimKey :one
UPDATE email_channels SET dkim_selector = @selector, dkim_private_key = @private_key, dkim_public_key = @public_key,
    dkim_enabled = false
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND dkim_private_key IS NULL
RETURNING *;

-- name: DeleteEmailChannelDkimKey :execrows
UPDATE email_channels SET dkim_selector = NULL, dkim_private_key = NULL, dkim_public_key = NULL, dkim_enabled = false
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND dkim_private_key IS NOT NULL;

-- name: SetEmailChannelDkimEnabled :one
UPDATE email_channels SET dkim_enabled = @enabled
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND (dkim_private_key IS NOT NULL OR NOT @enabled)
RETURNING *;

-- The operator's command line names a channel by id or address before it knows the workspace
-- (the written exception in docs/architecture.md, like the ingress lookup).
-- name: OperatorEmailChannels :many
SELECT e.workspace_id, e.channel_id, c.name, e.address, (e.verified_at IS NOT NULL)::bool AS verified FROM email_channels e
JOIN channels c ON c.workspace_id = e.workspace_id AND c.id = e.channel_id
JOIN workspaces w ON w.id = e.workspace_id
WHERE w.deleted_at IS NULL
  AND (sqlc.narg(workspace_id)::uuid IS NULL OR e.workspace_id = sqlc.narg(workspace_id))
  AND (e.channel_id = sqlc.narg(channel_id) OR e.address = sqlc.narg(address) OR (@all_unproven::bool AND e.verified_at IS NULL))
ORDER BY e.address, e.workspace_id;

-- name: EmailAddressProvenElsewhere :one
SELECT EXISTS (
  SELECT 1 FROM email_channels WHERE address = @address AND verified_at IS NOT NULL AND workspace_id <> @workspace_id
)::bool;

-- name: RecordAddressLoss :exec
INSERT INTO email_address_losses (workspace_id, id, channel_id, address, lost_at)
VALUES (@workspace_id, @id, @channel_id, @address, @now);

-- name: LockAddressLosses :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_address_losses:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: ListUnmailedAddressLosses :many
SELECT l.address, l.channel_id, c.name AS channel_name, c.inbox_id FROM email_address_losses l
LEFT JOIN channels c ON c.workspace_id = l.workspace_id AND c.id = l.channel_id
WHERE l.workspace_id = @workspace_id AND l.mailed_at IS NULL
ORDER BY l.lost_at, l.id;

-- name: LastAddressLossMail :one
SELECT coalesce(max(mailed_at), 'epoch'::timestamptz)::timestamptz FROM email_address_losses WHERE workspace_id = @workspace_id;

-- name: MarkAddressLossesMailed :exec
UPDATE email_address_losses SET mailed_at = @now WHERE workspace_id = @workspace_id AND mailed_at IS NULL;

-- name: DeleteMailedAddressLosses :exec
DELETE FROM email_address_losses WHERE workspace_id = @workspace_id AND mailed_at < @before;
