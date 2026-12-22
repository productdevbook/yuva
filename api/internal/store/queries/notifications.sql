-- name: SetMemberNotifications :exec
UPDATE members SET notification_events = @events, notification_email_delay = sqlc.narg(email_delay),
    follow_on_reply = @follow_on_reply, follow_on_mention = @follow_on_mention
WHERE workspace_id = @workspace_id AND id = @id;

-- name: ListInboxNotifications :many
SELECT n.* FROM inbox_notifications n
WHERE n.workspace_id = @workspace_id AND n.member_id = @member_id
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = n.workspace_id AND pmb.id = n.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = n.workspace_id AND iv.inbox_id = n.inbox_id AND iv.viewer_id = @viewer_id))
ORDER BY n.updated_at, n.inbox_id;

-- name: UpsertInboxNotifications :one
INSERT INTO inbox_notifications (workspace_id, member_id, inbox_id, events, updated_at)
VALUES (@workspace_id, @member_id, @inbox_id, @events, @now)
ON CONFLICT (workspace_id, member_id, inbox_id) DO UPDATE SET events = excluded.events, updated_at = excluded.updated_at
RETURNING *;

-- name: DeleteInboxNotifications :execrows
DELETE FROM inbox_notifications WHERE workspace_id = $1 AND member_id = $2 AND inbox_id = $3;

-- name: ListInboxNotificationsOfInbox :many
SELECT * FROM inbox_notifications WHERE workspace_id = $1 AND inbox_id = $2;

-- name: ListNotificationCandidates :many
SELECT m.id, m.role, m.person_id, m.notification_events, m.notification_email_delay,
       p.email, p.locale, p.availability, EXISTS (
           SELECT 1 FROM member_inbox_access im
           WHERE im.workspace_id = m.workspace_id AND im.inbox_id = @inbox_id AND im.member_id = m.id)::bool AS granted
FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = @workspace_id
  AND ((m.role IN ('owner', 'admin') AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = m.workspace_id AND pmb.id = @inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM member_inbox_access im
      WHERE im.workspace_id = m.workspace_id AND im.inbox_id = @inbox_id AND im.member_id = m.id))

ORDER BY m.id;

-- name: GetNotificationMember :one
SELECT m.id, m.role, m.person_id, m.notification_events, p.email, p.locale
FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = @workspace_id AND m.id = @id;

-- name: SetConnectionViewing :exec
UPDATE realtime_connections SET viewing_conversation_id = sqlc.narg(conversation_id), seen_at = @now
WHERE workspace_id = @workspace_id AND id = @id;

-- name: ListViewingMembers :many
SELECT DISTINCT member_id::uuid FROM realtime_connections
WHERE workspace_id = @workspace_id AND viewing_conversation_id = @conversation_id
  AND member_id IS NOT NULL AND seen_at > @fresh_after;

-- name: UpsertPushSubscription :one
INSERT INTO push_subscriptions (id, person_id, session_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
VALUES (@id, @person_id, @session_id, @endpoint, @p256dh, @auth, @user_agent, @now, @now)
ON CONFLICT (endpoint) DO UPDATE SET session_id = excluded.session_id,
    p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, updated_at = excluded.updated_at,
    last_failure_at = NULL, last_error = NULL
WHERE push_subscriptions.person_id = excluded.person_id
RETURNING *;

-- name: CountOtherPushSubscriptions :one
SELECT count(*) FROM push_subscriptions WHERE person_id = @person_id AND endpoint <> @endpoint;

-- name: ListPushSubscriptions :many
SELECT * FROM push_subscriptions WHERE person_id = $1 ORDER BY created_at DESC, id DESC;

-- name: GetPushSubscriptionByEndpoint :one
SELECT * FROM push_subscriptions WHERE person_id = @person_id AND endpoint = @endpoint;

-- name: GetPushSubscription :one
SELECT * FROM push_subscriptions WHERE person_id = $1 AND id = $2;

-- name: DeletePushSubscription :execrows
DELETE FROM push_subscriptions WHERE person_id = $1 AND id = $2;

-- name: GetLivePushSubscription :one
SELECT ps.* FROM push_subscriptions ps JOIN sessions s ON s.id = ps.session_id
WHERE ps.id = @id AND s.expires_at > @now;

-- name: ListLivePushSubscriptionIDs :many
SELECT ps.id FROM push_subscriptions ps JOIN sessions s ON s.id = ps.session_id
WHERE ps.person_id = @person_id AND s.expires_at > @now
  AND (s.sso_workspace_id IS NULL OR s.sso_workspace_id = @workspace_id)
ORDER BY ps.created_at, ps.id;

-- name: DropPushSubscription :execrows
DELETE FROM push_subscriptions WHERE id = @id AND endpoint = @endpoint;

-- name: PushSucceeded :exec
UPDATE push_subscriptions SET last_success_at = @now::timestamptz, last_error = NULL WHERE id = @id;

-- name: PushFailed :exec
UPDATE push_subscriptions SET last_failure_at = @now::timestamptz, last_error = @error WHERE id = @id;

-- name: GetNotificationEmail :one
SELECT * FROM notification_emails WHERE workspace_id = $1 AND member_id = $2 AND conversation_id = $3;

-- No row when another check has sent one since the caller read sent_at as @seen.
-- name: RecordNotificationEmail :execrows
INSERT INTO notification_emails (workspace_id, member_id, conversation_id, sent_at, through, failed_through)
VALUES (@workspace_id, @member_id, @conversation_id, @now, @through, @failed_through)
ON CONFLICT (workspace_id, member_id, conversation_id) DO UPDATE SET sent_at = excluded.sent_at, through = excluded.through, failed_through = excluded.failed_through
WHERE notification_emails.sent_at = @seen;

-- What the member's settings leave out is left out here, before the limit, so it never fills the page.
-- name: ListNotifiableMessages :many
SELECT m.id, m.kind, m.body, m.author_type, m.author_member_id, m.author_contact_id, m.sent_by_member_id, m.created_at, coalesce(m.event->>'reason', '')::text AS reason,
       coalesce(m.event->>'type', '')::text AS event_type, (@member_id::uuid = ANY(coalesce(m.mentions, '{}')))::bool AS mentioned, coalesce(ak.bot_name, ak.name, '')::text AS bot_name,
       m.imported_author
FROM messages m
LEFT JOIN api_keys ak ON ak.workspace_id = m.workspace_id AND ak.id = m.author_api_key_id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id AND m.created_at > @after AND m.redacted_at IS NULL
  AND ((@messages::bool AND m.kind = 'message' AND m.author_type = 'contact')
       OR (@answers::bool AND m.kind = 'forward' AND m.direction = 'in' AND (@assigned::bool OR EXISTS (
           SELECT 1 FROM message_emails a
           JOIN message_emails f ON f.workspace_id = a.workspace_id AND f.conversation_id = a.conversation_id AND f.direction = 'out'
             AND (f.header_message_id = ANY(array_append(a.references_ids, a.in_reply_to))
                  OR f.relay_message_id = ANY(array_append(a.references_ids, a.in_reply_to)))
           JOIN messages fm ON fm.workspace_id = f.workspace_id AND fm.id = f.message_id AND fm.kind = 'forward'
           WHERE a.workspace_id = m.workspace_id AND a.message_id = m.id
             AND coalesce(fm.sent_by_member_id, fm.author_member_id) = @member_id::uuid)))
       OR (@messages::bool AND m.kind = 'event' AND m.event->>'type' = 'assigned' AND (m.event->>'assignee_id')::uuid = @member_id::uuid
           AND m.author_member_id IS DISTINCT FROM @member_id::uuid)
       OR (m.kind = 'event' AND m.event->>'reason' = 'snooze_ended' AND m.created_at = sqlc.narg(returned_at)::timestamptz AND EXISTS (
           SELECT 1 FROM member_feed f
           WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id::uuid AND f.message_id = m.id AND f.event = 'snooze_returned'))
       OR (@rated::bool AND m.kind = 'event' AND m.event->>'type' = 'rated' AND EXISTS (
           SELECT 1 FROM member_feed f
           WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id::uuid AND f.message_id = m.id AND f.event = 'rated_bad'))
       OR (@team::bool AND m.kind = 'event' AND m.event->>'type' = 'team_assigned' AND EXISTS (
           SELECT 1 FROM member_feed f
           WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id::uuid AND f.message_id = m.id AND f.event = 'assigned_to_my_team')
           AND EXISTS (
           SELECT 1 FROM conversations c
           WHERE c.workspace_id = @workspace_id AND c.id = @conversation_id AND c.assignee_id IS NULL AND c.team_id = (m.event->>'team_id')::uuid))
       OR (@mentions::bool AND m.kind = 'note' AND @member_id::uuid = ANY(m.mentions) AND m.author_member_id IS DISTINCT FROM @member_id::uuid)
       OR (@activity::bool AND m.kind IN ('message', 'note') AND m.author_type IN ('member', 'bot') AND NOT m.draft
           AND NOT (@member_id::uuid = ANY(coalesce(m.mentions, '{}')))
           AND m.author_member_id IS DISTINCT FROM @member_id::uuid AND m.sent_by_member_id IS DISTINCT FROM @member_id::uuid
           AND EXISTS (
               SELECT 1 FROM conversation_followers cf
               WHERE cf.workspace_id = m.workspace_id AND cf.conversation_id = m.conversation_id AND cf.member_id = @member_id::uuid
                 AND cf.created_at <= m.created_at)))
ORDER BY m.created_at, m.id
LIMIT 50;

-- Dated by the failure, not by the message, which its author has read.
-- name: ListUnreadFailedReplies :many
SELECT f.message_id::uuid AS message_id, f.created_at, coalesce(m.delivery_error, '')::text AS error,
       (coalesce(m.author_member_id, m.sent_by_member_id) IS NOT DISTINCT FROM @member_id::uuid)::bool AS own
FROM member_feed f JOIN messages m ON m.workspace_id = f.workspace_id AND m.id = f.message_id
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id::uuid AND f.conversation_id = @conversation_id::uuid
  AND f.event = 'reply_failed' AND f.read_at IS NULL AND f.done_at IS NULL AND f.created_at > @after
  AND m.delivery_state = 'failed' AND m.redacted_at IS NULL
ORDER BY f.created_at, f.id
LIMIT 50;
