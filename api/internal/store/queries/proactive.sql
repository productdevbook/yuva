-- Every write of a channel's proactive messages takes this lock first, so the limit and the order hold. The locking
-- clauses are in lock order: deleting the inbox or the channel locks those before the conversations a deleted message lets go.
-- name: LockChatChannel :one
SELECT cc.channel_id FROM channels ch
JOIN inboxes i ON i.workspace_id = ch.workspace_id AND i.id = ch.inbox_id
JOIN chat_channels cc ON cc.workspace_id = ch.workspace_id AND cc.channel_id = ch.id
WHERE ch.workspace_id = @workspace_id AND ch.id = @channel_id
FOR KEY SHARE OF i FOR KEY SHARE OF ch FOR NO KEY UPDATE OF cc;

-- name: ListProactiveMessages :many
SELECT sqlc.embed(m), (
    SELECT count(*) FROM conversations c
    WHERE c.workspace_id = m.workspace_id AND c.proactive_message_id = m.id AND c.trashed_at IS NULL) AS conversations
FROM proactive_messages m
WHERE m.workspace_id = @workspace_id AND m.channel_id = @channel_id
ORDER BY m.position, m.created_at, m.id;

-- name: ListEnabledProactiveMessages :many
SELECT * FROM proactive_messages
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND enabled
ORDER BY position, created_at, id;

-- Held until the conversation it starts is stored. The locking clauses are in lock order: the contact and the inbox as
-- conversation_number() locks them, then the channel and the message as deleting the inbox or the channel does.
-- name: HoldEnabledProactiveMessage :one
SELECT sqlc.embed(m) FROM channels ch
JOIN inboxes i ON i.workspace_id = ch.workspace_id AND i.id = ch.inbox_id
JOIN contacts ct ON ct.workspace_id = ch.workspace_id AND ct.id = @contact_id
JOIN proactive_messages m ON m.workspace_id = ch.workspace_id AND m.channel_id = ch.id
WHERE ch.workspace_id = @workspace_id AND ch.id = @channel_id AND m.id = @id AND m.enabled
FOR NO KEY UPDATE OF ct FOR KEY SHARE OF i FOR KEY SHARE OF ch FOR KEY SHARE OF m;

-- name: GetProactiveMessage :one
SELECT sqlc.embed(m), (
    SELECT count(*) FROM conversations c
    WHERE c.workspace_id = m.workspace_id AND c.proactive_message_id = m.id AND c.trashed_at IS NULL) AS conversations
FROM proactive_messages m
WHERE m.workspace_id = @workspace_id AND m.channel_id = @channel_id AND m.id = @id;

-- name: CountProactiveMessages :one
SELECT count(*) FROM proactive_messages WHERE workspace_id = @workspace_id AND channel_id = @channel_id;

-- name: CreateProactiveMessage :one
INSERT INTO proactive_messages (workspace_id, id, channel_id, name, text, translations, url_patterns, delay_seconds,
                                business_hours_only, enabled, position, created_at, updated_at)
VALUES (@workspace_id, @id, @channel_id, @name, @text, @translations, @url_patterns::text[], @delay_seconds,
        @business_hours_only, @enabled,
        (SELECT coalesce(max(position) + 1, 0) FROM proactive_messages WHERE workspace_id = @workspace_id AND channel_id = @channel_id),
        @now, @now)
RETURNING *;

-- name: UpdateProactiveMessage :one
UPDATE proactive_messages SET name = @name, text = @text, translations = @translations, url_patterns = @url_patterns::text[],
    delay_seconds = @delay_seconds, business_hours_only = @business_hours_only, enabled = @enabled, revision = @revision,
    updated_at = @now
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND id = @id
RETURNING *;

-- name: SetProactiveMessagePosition :exec
UPDATE proactive_messages SET position = @position
WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND id = @id;

-- name: DeleteProactiveMessage :one
DELETE FROM proactive_messages WHERE workspace_id = @workspace_id AND channel_id = @channel_id AND id = @id
RETURNING name;
