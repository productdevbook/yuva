-- name: UpsertInvite :one
INSERT INTO invites (id, workspace_id, email, role, locale, invited_by, created_at, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (workspace_id, email) DO UPDATE SET
    role = excluded.role,
    locale = excluded.locale,
    invited_by = excluded.invited_by,
    created_at = excluded.created_at,
    expires_at = excluded.expires_at
RETURNING *;

-- name: ListInvites :many
SELECT * FROM invites WHERE workspace_id = $1 AND expires_at > $2 ORDER BY created_at, id;

-- name: DeleteInvite :execrows
DELETE FROM invites WHERE workspace_id = $1 AND id = $2;

-- name: TakePendingInvites :many
DELETE FROM invites WHERE email = @email AND expires_at > @now
  AND workspace_id IN (SELECT id FROM workspaces WHERE deleted_at IS NULL)
RETURNING *;

-- name: TakePendingInvitesIn :many
DELETE FROM invites WHERE workspace_id = @workspace_id AND email = @email AND expires_at > @now
RETURNING *;

-- name: LatestPendingInvite :one
SELECT i.* FROM invites i JOIN workspaces w ON w.id = i.workspace_id
WHERE i.email = @email AND i.expires_at > @now AND w.deleted_at IS NULL
ORDER BY i.created_at DESC LIMIT 1;

-- An invite is looked up by the invitee's address before they are a member of its workspace.
-- name: ListInvitesForEmail :many
SELECT i.id, i.workspace_id, i.role, i.expires_at, w.name AS workspace_name,
       coalesce(nullif(p.name, ''), p.email, '')::text AS invited_by_name
FROM invites i
JOIN workspaces w ON w.id = i.workspace_id AND w.deleted_at IS NULL
LEFT JOIN members m ON m.workspace_id = i.workspace_id AND m.id = i.invited_by
LEFT JOIN people p ON p.id = m.person_id
WHERE i.email = @email AND i.expires_at > @now::timestamptz
ORDER BY i.created_at DESC, i.id;

-- name: LockInviteForEmail :one
SELECT i.* FROM invites i JOIN workspaces w ON w.id = i.workspace_id AND w.deleted_at IS NULL
WHERE i.id = @id AND i.email = @email AND i.expires_at > @now::timestamptz
FOR UPDATE OF i;
