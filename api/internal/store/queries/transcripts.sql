-- The public messages of a conversation up to its transcript event, newest first. Mail of an e-mail
-- conversation counts only when its contact was on it: participants also write to us alone.
-- name: ListTranscriptMessages :many
SELECT m.id, m.author_type, m.body, m.created_at,
       coalesce(m.author_contact_id = c.contact_id, m.author_type = 'contact')::bool AS own,
       coalesce(CASE m.author_type
           WHEN 'member' THEN p.name
           WHEN 'bot' THEN coalesce(ak.bot_name, ak.name)
           WHEN 'contact' THEN coalesce(nullif(ct.name, ''), CASE WHEN m.author_contact_id <> c.contact_id THEN e.from_address END)
       END, '')::text AS author
FROM messages m
JOIN conversations c ON c.workspace_id = m.workspace_id AND c.id = m.conversation_id
LEFT JOIN message_emails e ON e.workspace_id = m.workspace_id AND e.message_id = m.id
LEFT JOIN members mb ON mb.workspace_id = m.workspace_id AND mb.id = m.author_member_id
LEFT JOIN people p ON p.id = mb.person_id
LEFT JOIN api_keys ak ON ak.workspace_id = m.workspace_id AND ak.id = m.author_api_key_id
LEFT JOIN contacts ct ON ct.workspace_id = m.workspace_id AND ct.id = m.author_contact_id
WHERE m.workspace_id = @workspace_id AND m.conversation_id = @conversation_id
  AND m.kind = 'message' AND NOT m.draft AND m.redacted_at IS NULL AND m.created_at <= @until
  AND (e.message_id IS NULL
       OR EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.workspace_id = c.workspace_id AND cc.channel_id = c.channel_id)
       OR EXISTS (
           SELECT 1 FROM contact_emails ce
           WHERE ce.workspace_id = c.workspace_id AND ce.contact_id = c.contact_id
             AND ce.email = ANY(e.to_addresses || e.cc_addresses || e.bcc_addresses || ARRAY[e.from_address])))
ORDER BY m.created_at DESC, m.id DESC
LIMIT @lim;

-- name: ScrubTranscriptAddresses :exec
UPDATE messages m SET event = m.event - 'email'
FROM message_emails e
WHERE e.workspace_id = @workspace_id AND e.to_addresses && @emails::text[]
  AND m.workspace_id = e.workspace_id AND m.id = e.message_id AND m.kind = 'event' AND m.event->>'type' = 'transcript_sent';
