-- name: InsertFeedItems :exec
INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, discussion_id, broadcast_id, message_id, sla_target, sla_policy_id,
                         sla_target_minutes, actor, body, created_at, sort_at, read_at)
SELECT u.id, @workspace_id, u.member_id, @event, sqlc.narg(conversation_id)::uuid, sqlc.narg(discussion_id)::uuid, sqlc.narg(broadcast_id)::uuid,
    sqlc.narg(message_id), sqlc.narg(sla_target),
    (SELECT cs.policy_id FROM conversation_sla cs
     WHERE sqlc.narg(sla_target)::text IS NOT NULL AND cs.workspace_id = @workspace_id AND cs.conversation_id = sqlc.narg(conversation_id)::uuid),
    (SELECT CASE sqlc.narg(sla_target)::text WHEN 'first_reply' THEN sp.first_reply_minutes WHEN 'next_reply' THEN sp.next_reply_minutes
                WHEN 'resolution' THEN sp.resolution_minutes END
     FROM conversation_sla cs JOIN sla_policies sp ON sp.workspace_id = cs.workspace_id AND sp.id = cs.policy_id
     WHERE sqlc.narg(sla_target)::text IS NOT NULL AND cs.workspace_id = @workspace_id AND cs.conversation_id = sqlc.narg(conversation_id)::uuid),
    @actor, @body, @now, @now,
    CASE WHEN sqlc.narg(message_id)::uuid IS NOT NULL AND r.last_read_at >= @now THEN r.last_read_at END
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@member_ids::uuid[]) AS member_id) u
LEFT JOIN conversation_reads r
    ON r.workspace_id = @workspace_id AND r.member_id = u.member_id AND r.conversation_id = sqlc.narg(conversation_id)::uuid
WHERE sqlc.narg(message_id)::uuid IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM member_feed x
    WHERE x.workspace_id = @workspace_id AND x.member_id = u.member_id
      AND (x.conversation_id = sqlc.narg(conversation_id)::uuid OR x.discussion_id = sqlc.narg(discussion_id)::uuid
           OR x.broadcast_id = sqlc.narg(broadcast_id)::uuid)
      AND x.event = @event AND x.message_id IS NULL AND x.read_at IS NULL
      AND x.sla_target IS NOT DISTINCT FROM sqlc.narg(sla_target)::text
      AND x.done_at IS NULL AND x.snoozed_until IS NULL AND NOT x.snooze_until_reply)
ON CONFLICT (workspace_id, member_id, message_id, event) WHERE message_id IS NOT NULL DO NOTHING;

-- Callers hold LockFollowers, so two messages at once leave one unread item per member and conversation.
-- name: InsertFollowedFeed :many
INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, message_id, actor, created_at, sort_at, read_at)
SELECT u.id, @workspace_id, u.member_id, 'followed_activity', @conversation_id::uuid, @message_id::uuid, @actor, @now, @now,
    CASE WHEN r.last_read_at >= @now THEN r.last_read_at END
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@member_ids::uuid[]) AS member_id) u
LEFT JOIN conversation_reads r
    ON r.workspace_id = @workspace_id AND r.member_id = u.member_id AND r.conversation_id = @conversation_id::uuid
WHERE NOT EXISTS (
    SELECT 1 FROM member_feed x
    WHERE x.workspace_id = @workspace_id AND x.member_id = u.member_id AND x.conversation_id = @conversation_id::uuid
      AND x.event = 'followed_activity' AND x.done_at IS NULL
      AND (x.read_at IS NULL OR x.snoozed_until IS NOT NULL OR x.snooze_until_reply))
ON CONFLICT (workspace_id, member_id, message_id, event) WHERE message_id IS NOT NULL DO NOTHING
RETURNING member_id;

-- A later failure of the same message brings its item back unread; a repeated job changes nothing.
-- name: InsertReplyFailedFeed :many
INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, message_id, actor, created_at, sort_at)
SELECT u.id, @workspace_id, u.member_id, 'reply_failed', @conversation_id::uuid, @message_id::uuid,
    CASE WHEN u.member_id = sqlc.narg(author_id)::uuid THEN '' ELSE @actor::text END, @now, @now
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@member_ids::uuid[]) AS member_id) u
ON CONFLICT (workspace_id, member_id, message_id, event) WHERE message_id IS NOT NULL DO UPDATE
SET created_at = excluded.created_at, sort_at = excluded.sort_at, read_at = NULL, done_at = NULL,
    snoozed_until = NULL, snooze_until_reply = false, returned_at = NULL
WHERE member_feed.created_at < excluded.created_at
RETURNING id, member_id;

-- name: DeleteReplyFailedFeed :many
DELETE FROM member_feed WHERE workspace_id = @workspace_id AND message_id = @message_id::uuid AND event = 'reply_failed'
RETURNING member_id;

-- name: DeleteEarlierRatedFeed :exec
DELETE FROM member_feed
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id::uuid AND member_id = ANY(@member_ids::uuid[])
  AND event = 'rated_bad' AND message_id <> @message_id::uuid AND read_at IS NULL AND done_at IS NULL;

-- name: ListFeed :many
SELECT f.id, f.event, f.conversation_id, f.broadcast_id, f.discussion_id, f.message_id, f.actor, f.created_at,
       (f.read_at IS NOT NULL)::bool AS read, f.done_at, f.snoozed_until, f.snooze_until_reply, f.returned_at, f.sort_at,
       coalesce(left(m.body, 1000), '')::text AS body, coalesce(m.delivery_error, '')::text AS delivery_error, f.body AS feed_text, coalesce(m.kind, '')::text AS message_kind,
       coalesce(b.name, '')::text AS broadcast_name, coalesce(d.title, '')::text AS discussion_title, coalesce(d.kind, '')::text AS discussion_kind,
       f.sla_target, sp.id AS sla_policy_id, coalesce(sp.name, '')::text AS sla_policy_name, f.sla_target_minutes,
       b.inbox_id AS broadcast_inbox_id,
       coalesce(CASE WHEN bs.state = 'requested' THEN bs.send_at WHEN b.state = 'scheduled' THEN b.scheduled_at END, 'epoch'::timestamptz)::timestamptz AS broadcast_send_at
FROM member_feed f
LEFT JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
LEFT JOIN broadcasts b ON b.workspace_id = f.workspace_id AND b.id = f.broadcast_id
LEFT JOIN discussions d ON d.workspace_id = f.workspace_id AND d.id = f.discussion_id
LEFT JOIN broadcast_signoffs bs ON bs.workspace_id = f.workspace_id AND bs.broadcast_id = f.broadcast_id
LEFT JOIN messages m ON m.workspace_id = f.workspace_id AND m.id = f.message_id AND m.redacted_at IS NULL
LEFT JOIN sla_policies sp ON sp.workspace_id = f.workspace_id AND sp.id = f.sla_policy_id
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id
  AND (NOT @only_unread::bool OR f.read_at IS NULL)
  AND (cardinality(@events::text[]) = 0 OR f.event = ANY(@events::text[]))
  AND CASE @state::text
      WHEN 'done' THEN f.done_at IS NOT NULL
      WHEN 'snoozed' THEN f.done_at IS NULL AND (f.snoozed_until IS NOT NULL OR f.snooze_until_reply)
      ELSE f.done_at IS NULL AND f.snoozed_until IS NULL AND NOT f.snooze_until_reply END
  AND (sqlc.narg(inbox_id)::uuid IS NULL OR coalesce(c.inbox_id, b.inbox_id, d.inbox_id) = sqlc.narg(inbox_id)::uuid)
  AND (sqlc.narg(inbox_ids)::uuid[] IS NULL OR coalesce(c.inbox_id, b.inbox_id, d.inbox_id) = ANY(sqlc.narg(inbox_ids)::uuid[]))
  AND coalesce(c.inbox_id, b.inbox_id, d.inbox_id) IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND iv.viewer_id = @viewer_id))
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (f.sort_at, f.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY f.sort_at DESC, f.id DESC
LIMIT @lim;

-- name: CountFeed :one
SELECT count(*) FROM member_feed f
LEFT JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
LEFT JOIN broadcasts b ON b.workspace_id = f.workspace_id AND b.id = f.broadcast_id
LEFT JOIN discussions d ON d.workspace_id = f.workspace_id AND d.id = f.discussion_id
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id
  AND (NOT @only_unread::bool OR f.read_at IS NULL)
  AND (cardinality(@events::text[]) = 0 OR f.event = ANY(@events::text[]))
  AND CASE @state::text
      WHEN 'done' THEN f.done_at IS NOT NULL
      WHEN 'snoozed' THEN f.done_at IS NULL AND (f.snoozed_until IS NOT NULL OR f.snooze_until_reply)
      ELSE f.done_at IS NULL AND f.snoozed_until IS NULL AND NOT f.snooze_until_reply END
  AND (sqlc.narg(inbox_id)::uuid IS NULL OR coalesce(c.inbox_id, b.inbox_id, d.inbox_id) = sqlc.narg(inbox_id)::uuid)
  AND (sqlc.narg(inbox_ids)::uuid[] IS NULL OR coalesce(c.inbox_id, b.inbox_id, d.inbox_id) = ANY(sqlc.narg(inbox_ids)::uuid[]))
  AND coalesce(c.inbox_id, b.inbox_id, d.inbox_id) IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND iv.viewer_id = @viewer_id));

-- name: CountUnreadFeed :one
SELECT count(*) FROM member_feed f
LEFT JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
LEFT JOIN broadcasts b ON b.workspace_id = f.workspace_id AND b.id = f.broadcast_id
LEFT JOIN discussions d ON d.workspace_id = f.workspace_id AND d.id = f.discussion_id
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.read_at IS NULL
  AND f.done_at IS NULL AND f.snoozed_until IS NULL AND NOT f.snooze_until_reply
  AND coalesce(c.inbox_id, b.inbox_id, d.inbox_id) IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND iv.viewer_id = @viewer_id));

-- name: FeedCounts :many
SELECT CASE WHEN f.done_at IS NOT NULL THEN 'done'
            WHEN f.snoozed_until IS NOT NULL OR f.snooze_until_reply THEN 'snoozed'
            ELSE 'inbox' END::text AS state,
       f.event, coalesce(c.inbox_id, b.inbox_id, d.inbox_id)::uuid AS inbox_id, (f.read_at IS NULL)::bool AS unread, count(*) AS n
FROM member_feed f
LEFT JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
LEFT JOIN broadcasts b ON b.workspace_id = f.workspace_id AND b.id = f.broadcast_id
LEFT JOIN discussions d ON d.workspace_id = f.workspace_id AND d.id = f.discussion_id
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id
  AND coalesce(c.inbox_id, b.inbox_id, d.inbox_id) IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND iv.viewer_id = @viewer_id))
GROUP BY 1, 2, 3, 4;

-- name: MarkFeedRead :execrows
UPDATE member_feed f SET read_at = @now
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.read_at IS NULL
  AND (@every::bool OR f.id = ANY(@ids::uuid[]) OR f.conversation_id = sqlc.narg(conversation_id)::uuid)
  AND EXISTS (
      SELECT 1 FROM (SELECT coalesce(
          (SELECT c.inbox_id FROM conversations c WHERE c.workspace_id = f.workspace_id AND c.id = f.conversation_id),
          (SELECT b.inbox_id FROM broadcasts b WHERE b.workspace_id = f.workspace_id AND b.id = f.broadcast_id),
          (SELECT d.inbox_id FROM discussions d WHERE d.workspace_id = f.workspace_id AND d.id = f.discussion_id)) AS inbox_id) x
      WHERE x.inbox_id IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = x.inbox_id AND pmb.personal)) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = @viewer_id)));

-- name: MarkFeedReadUpTo :execrows
UPDATE member_feed SET read_at = @now
WHERE workspace_id = @workspace_id AND member_id = @member_id AND conversation_id = @conversation_id::uuid
  AND read_at IS NULL AND (created_at <= @up_to OR message_id IS NULL OR event IN ('scheduled_send_failed', 'reply_failed'));

-- name: DeleteOldFeed :execrows
DELETE FROM member_feed
WHERE workspace_id = @workspace_id AND sort_at < @before AND snoozed_until IS NULL AND NOT snooze_until_reply;

-- name: SnoozeFeed :execrows
UPDATE member_feed f SET snoozed_until = sqlc.narg(until), snooze_until_reply = @until_reply::bool, done_at = NULL
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.id = ANY(@ids::uuid[])
  AND (NOT @until_reply::bool OR f.conversation_id IS NOT NULL)
  AND EXISTS (
      SELECT 1 FROM (SELECT coalesce(
          (SELECT c.inbox_id FROM conversations c WHERE c.workspace_id = f.workspace_id AND c.id = f.conversation_id),
          (SELECT b.inbox_id FROM broadcasts b WHERE b.workspace_id = f.workspace_id AND b.id = f.broadcast_id),
          (SELECT d.inbox_id FROM discussions d WHERE d.workspace_id = f.workspace_id AND d.id = f.discussion_id)) AS inbox_id) x
      WHERE x.inbox_id IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = x.inbox_id AND pmb.personal)) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = @viewer_id)));

-- name: MarkFeedDone :execrows
UPDATE member_feed f SET done_at = @now, snoozed_until = NULL, snooze_until_reply = false
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.done_at IS NULL
  AND ((@every::bool AND f.snoozed_until IS NULL AND NOT f.snooze_until_reply)
       OR f.id = ANY(@ids::uuid[]) OR f.conversation_id = sqlc.narg(conversation_id)::uuid)
  AND EXISTS (
      SELECT 1 FROM (SELECT coalesce(
          (SELECT c.inbox_id FROM conversations c WHERE c.workspace_id = f.workspace_id AND c.id = f.conversation_id),
          (SELECT b.inbox_id FROM broadcasts b WHERE b.workspace_id = f.workspace_id AND b.id = f.broadcast_id),
          (SELECT d.inbox_id FROM discussions d WHERE d.workspace_id = f.workspace_id AND d.id = f.discussion_id)) AS inbox_id) x
      WHERE x.inbox_id IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = x.inbox_id AND pmb.personal)) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = @viewer_id)));

-- name: UndoFeedDone :execrows
UPDATE member_feed f SET done_at = NULL
WHERE f.workspace_id = @workspace_id AND f.member_id = @member_id AND f.done_at IS NOT NULL
  AND (@every::bool OR f.id = ANY(@ids::uuid[]) OR f.conversation_id = sqlc.narg(conversation_id)::uuid)
  AND EXISTS (
      SELECT 1 FROM (SELECT coalesce(
          (SELECT c.inbox_id FROM conversations c WHERE c.workspace_id = f.workspace_id AND c.id = f.conversation_id),
          (SELECT b.inbox_id FROM broadcasts b WHERE b.workspace_id = f.workspace_id AND b.id = f.broadcast_id),
          (SELECT d.inbox_id FROM discussions d WHERE d.workspace_id = f.workspace_id AND d.id = f.discussion_id)) AS inbox_id) x
      WHERE x.inbox_id IS NOT NULL AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = x.inbox_id AND pmb.personal)) OR EXISTS (
          SELECT 1 FROM inbox_viewers iv WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = x.inbox_id AND iv.viewer_id = @viewer_id)));

-- name: WakeDueFeed :many
UPDATE member_feed f SET snoozed_until = NULL, returned_at = @now, sort_at = @now, read_at = NULL
WHERE f.workspace_id = @workspace_id AND f.id IN (
    SELECT x.id FROM member_feed x
    WHERE x.workspace_id = @workspace_id AND x.snoozed_until <= @now AND x.done_at IS NULL
    ORDER BY x.snoozed_until
    LIMIT @lim
    FOR UPDATE SKIP LOCKED)
RETURNING f.member_id, f.conversation_id, f.event;

-- name: WakeFeedOnReply :many
UPDATE member_feed SET snooze_until_reply = false, returned_at = @now, sort_at = @now, read_at = NULL
WHERE workspace_id = @workspace_id AND conversation_id = @conversation_id::uuid AND snooze_until_reply AND done_at IS NULL
RETURNING member_id;

-- name: MarkBroadcastFeedRead :many
UPDATE member_feed SET read_at = @now
WHERE workspace_id = @workspace_id AND broadcast_id = @broadcast_id::uuid AND event = @event AND read_at IS NULL
RETURNING member_id;

-- name: DeleteUnreadBroadcastFeed :many
DELETE FROM member_feed
WHERE workspace_id = @workspace_id AND broadcast_id = @broadcast_id::uuid AND event = @event AND read_at IS NULL
RETURNING member_id;

-- name: ListFeedMembersOfMessage :many
SELECT member_id FROM member_feed WHERE workspace_id = @workspace_id AND message_id = @message_id::uuid AND event = @event;
