-- name: CreateWorkspace :one
INSERT INTO workspaces (id, name, created_by, created_ip)
VALUES (@id, @name, sqlc.narg(created_by), sqlc.narg(created_ip))
RETURNING *;

-- name: CountWorkspacesCreatedBy :one
SELECT count(*) FROM workspaces WHERE created_by = @person_id AND deleted_at IS NULL;

-- name: CountWorkspacesCreatedFromIP :one
SELECT count(*) FROM workspaces WHERE created_ip = @ip AND created_at > @since;

-- name: GetWorkspace :one
SELECT * FROM workspaces WHERE id = $1;

-- name: LockWorkspace :one
SELECT id FROM workspaces WHERE id = $1 FOR UPDATE;

-- Strong enough to order against LockPersonWorkspaces, weak enough to let writes into the workspace through.
-- name: LockWorkspaceRows :one
SELECT id FROM workspaces WHERE id = $1 FOR NO KEY UPDATE;

-- In id order, deleted ones too: every batch delete of a workspace's rows locks its row first.
-- name: LockPersonWorkspaces :many
SELECT w.id FROM workspaces w
WHERE w.id IN (SELECT m.workspace_id FROM members m WHERE m.person_id = @person_id)
   OR w.id IN (SELECT c.workspace_id FROM contacts c WHERE c.person_id = @person_id)
   OR w.created_by = @person_id
ORDER BY w.id
FOR NO KEY UPDATE;

-- name: CountWorkspaces :one
SELECT count(*) FROM workspaces;

-- name: LockBootstrap :exec
SELECT pg_advisory_xact_lock(hashtext('yuva.bootstrap'));

-- name: ListWorkspaceIDs :many
SELECT id FROM workspaces ORDER BY id;

-- name: ListWorkspacesByName :many
SELECT * FROM workspaces WHERE name = $1 AND deleted_at IS NULL ORDER BY created_at, id;

-- name: SetWorkspaceRetention :one
UPDATE workspaces SET retention_days = sqlc.narg(retention_days)
WHERE id = @id
RETURNING *;

-- name: SetWorkspaceBotsMaySend :one
UPDATE workspaces SET bots_may_send = @bots_may_send
WHERE id = @id
RETURNING *;

-- name: RenameWorkspace :one
UPDATE workspaces SET name = @name WHERE id = @id
RETURNING *;

-- name: SetWorkspaceTimezone :one
UPDATE workspaces SET timezone = @timezone::text WHERE id = @id
RETURNING *;

-- name: SetWorkspaceWeekStart :one
UPDATE workspaces SET week_start = @week_start WHERE id = @id
RETURNING *;

-- name: SetWorkspaceJoinRole :one
UPDATE workspaces SET join_role = @join_role WHERE id = @id
RETURNING *;

-- name: SetWorkspaceLogo :one
UPDATE workspaces SET logo_key = sqlc.narg(logo_key), logo_version = logo_version + 1
WHERE id = @id
RETURNING *;

-- name: GetMemberWorkspaceLogo :one
SELECT w.logo_key::text AS logo_key, w.logo_version FROM workspaces w
WHERE w.id = @workspace_id AND w.logo_key IS NOT NULL AND w.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM members m WHERE m.workspace_id = w.id AND m.person_id = @person_id);

-- name: SetWorkspaceFocus :one
UPDATE workspaces SET focus = @focus::text
WHERE id = @id
RETURNING *;

-- name: ListWorkspaceRetention :many
SELECT id, retention_days::integer AS retention_days FROM workspaces WHERE retention_days IS NOT NULL ORDER BY id;

-- name: MarkWorkspaceDeleted :execrows
UPDATE workspaces SET deleted_at = @now WHERE id = @id AND deleted_at IS NULL;

-- name: IsWorkspaceLive :one
SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = $1 AND deleted_at IS NULL) AS live;

-- name: GetDeletedWorkspace :one
SELECT * FROM workspaces WHERE id = $1 AND deleted_at IS NOT NULL;

-- name: ListDeletedWorkspaceIDs :many
SELECT id FROM workspaces WHERE deleted_at IS NOT NULL ORDER BY deleted_at, id;

-- name: PurgeWorkspace :execrows
DELETE FROM workspaces WHERE id = $1 AND deleted_at IS NOT NULL;

-- name: ListWorkspaceConversationIDs :many
SELECT id FROM conversations WHERE workspace_id = @workspace_id ORDER BY id LIMIT @max_rows;

-- name: CountWorkspaceConversations :one
SELECT count(*) FROM conversations WHERE workspace_id = $1;

-- name: DeleteWorkspaceContacts :execrows
DELETE FROM contacts c WHERE c.workspace_id = @workspace_id
  AND c.id IN (SELECT x.id FROM contacts x WHERE x.workspace_id = @workspace_id LIMIT @max_rows);

-- name: DeleteWorkspaceWebhookEndpoints :execrows
DELETE FROM webhook_endpoints WHERE workspace_id = $1;

-- Push subscriptions belong to a person (see "Hosting for others later"): those of members who
-- are left with no other workspace go with the workspace.
-- name: DeleteLonelyMembersPushSubscriptions :execrows
DELETE FROM push_subscriptions ps
WHERE ps.person_id IN (SELECT m.person_id FROM members m WHERE m.workspace_id = @workspace_id)
  AND NOT EXISTS (
      SELECT 1 FROM members o JOIN workspaces w ON w.id = o.workspace_id
      WHERE o.person_id = ps.person_id AND o.workspace_id <> @workspace_id AND w.deleted_at IS NULL
  );

-- name: ListOwnedWorkspaces :many
SELECT w.id, w.name FROM members m JOIN workspaces w ON w.id = m.workspace_id
WHERE m.person_id = $1 AND m.role = 'owner' AND w.deleted_at IS NULL
ORDER BY w.id;

-- Every workspace, deleted ones too, in id order: the master key rotation re-seals workspace by
-- workspace.
-- name: ListWorkspaceIDsAfter :many
SELECT id FROM workspaces WHERE id > @after ORDER BY id LIMIT @lim;
