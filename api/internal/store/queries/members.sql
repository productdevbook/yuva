-- name: CreateMember :one
INSERT INTO members (id, workspace_id, person_id, role) VALUES ($1, $2, $3, $4)
ON CONFLICT (workspace_id, person_id) DO NOTHING
RETURNING *;

-- name: GetMember :one
SELECT m.id, m.workspace_id, m.person_id, m.role, m.created_at, p.email, p.name, m.title
FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = $1 AND m.id = $2;

-- name: GetMemberByPerson :one
SELECT m.* FROM members m JOIN workspaces w ON w.id = m.workspace_id
WHERE m.workspace_id = $1 AND m.person_id = $2 AND w.deleted_at IS NULL;

-- name: MemberExistsByEmail :one
SELECT EXISTS (
    SELECT 1 FROM members m JOIN people p ON p.id = m.person_id
    WHERE m.workspace_id = $1 AND p.email = $2
) AS member;

-- name: ListMembers :many
SELECT m.id, m.workspace_id, m.person_id, m.role, m.created_at, p.email, p.name, m.title
FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = $1
ORDER BY m.created_at, m.id;

-- name: ListMemberships :many
SELECT m.id AS member_id, m.role, w.id AS workspace_id, w.name AS workspace_name, w.created_at AS workspace_created_at,
       w.retention_days AS workspace_retention_days, w.bots_may_send AS workspace_bots_may_send
FROM members m JOIN workspaces w ON w.id = m.workspace_id
WHERE m.person_id = $1 AND w.deleted_at IS NULL
ORDER BY m.created_at, m.id;

-- name: ListManagerAddresses :many
SELECT p.email, p.locale FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = @workspace_id AND m.role IN ('owner', 'admin')
ORDER BY m.created_at, m.id;

-- name: ListInboxManagerAddresses :many
-- A personal mailbox has one manager, its owner, whatever their role.
SELECT p.email, p.locale FROM inboxes i
JOIN members m ON m.workspace_id = i.workspace_id
    AND CASE WHEN i.personal THEN m.id = i.owner_member_id ELSE m.role IN ('owner', 'admin') END
JOIN people p ON p.id = m.person_id
WHERE i.workspace_id = @workspace_id AND i.id = @inbox_id
ORDER BY m.created_at, m.id;

-- name: CountOwners :one
SELECT count(*) FROM members WHERE workspace_id = $1 AND role = 'owner';

-- name: CountMembersAmong :one
SELECT count(*) FROM members WHERE workspace_id = @workspace_id AND id = ANY(@ids::uuid[]);

-- name: UpdateMemberRole :exec
UPDATE members SET role = $3 WHERE workspace_id = $1 AND id = $2;

-- name: UpdateMemberTitle :exec
UPDATE members SET title = @title WHERE workspace_id = @workspace_id AND id = @id;

-- name: TouchMemberActivity :exec
UPDATE members SET last_active_at = @now::timestamptz
WHERE workspace_id = @workspace_id AND id = @id AND (last_active_at IS NULL OR last_active_at < @stale_before::timestamptz);

-- name: RecordMemberRemoval :exec
INSERT INTO member_removals (workspace_id, person_id, removed_at) VALUES (@workspace_id, @person_id, @now)
ON CONFLICT (workspace_id, person_id) DO UPDATE SET removed_at = excluded.removed_at;

-- name: ClearMemberRemoval :exec
DELETE FROM member_removals WHERE workspace_id = @workspace_id AND person_id = @person_id;

-- name: DeleteMember :exec
DELETE FROM members WHERE workspace_id = $1 AND id = $2;

-- name: ListMemberPresence :many
SELECT m.id, m.last_active_at, p.availability, p.avatar_key, p.avatar_version, EXISTS (
    SELECT 1 FROM realtime_connections rc
    WHERE rc.workspace_id = m.workspace_id AND rc.member_id = m.id AND rc.seen_at > @fresh_after
)::bool AS online
FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = @workspace_id AND m.id = ANY(@ids::uuid[]);

-- name: ListPersonMembers :many
SELECT m.workspace_id, m.id FROM members m JOIN workspaces w ON w.id = m.workspace_id
WHERE m.person_id = $1 AND w.deleted_at IS NULL
ORDER BY m.workspace_id;

-- The figures of GET /v1/me's memberships, read across the person's own members rows.
-- name: MembershipMemberCounts :many
SELECT m.workspace_id, count(o.id)::int AS members, (count(o.id) FILTER (WHERE o.role = 'owner'))::int AS owners
FROM members m JOIN members o ON o.workspace_id = m.workspace_id
WHERE m.person_id = @person_id
GROUP BY m.workspace_id;

-- name: MembershipInboxCounts :many
SELECT m.workspace_id, count(i.id)::int AS inboxes
FROM members m JOIN inboxes i ON i.workspace_id = m.workspace_id AND i.purpose = 'support'
WHERE m.person_id = @person_id
  AND ((m.role IN ('owner', 'admin') AND NOT i.personal) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = i.workspace_id AND iv.inbox_id = i.id AND iv.viewer_id = m.id))
GROUP BY m.workspace_id;

-- name: MembershipUnreadFeed :many
SELECT m.workspace_id, count(f.id)::int AS unread
FROM members m
JOIN member_feed f ON f.workspace_id = m.workspace_id AND f.member_id = m.id AND f.read_at IS NULL
LEFT JOIN conversations c ON c.workspace_id = f.workspace_id AND c.id = f.conversation_id
LEFT JOIN broadcasts b ON b.workspace_id = f.workspace_id AND b.id = f.broadcast_id
LEFT JOIN discussions d ON d.workspace_id = f.workspace_id AND d.id = f.discussion_id
WHERE m.person_id = @person_id
  AND coalesce(c.inbox_id, b.inbox_id, d.inbox_id) IS NOT NULL
  AND ((m.role IN ('owner', 'admin') AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = f.workspace_id AND pmb.id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = f.workspace_id AND iv.inbox_id = coalesce(c.inbox_id, b.inbox_id, d.inbox_id) AND iv.viewer_id = m.id))
GROUP BY m.workspace_id;
