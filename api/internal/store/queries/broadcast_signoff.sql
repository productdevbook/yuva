-- name: GetBroadcastSignoff :one
SELECT s.workspace_id, s.broadcast_id, s.state, s.requested_by, s.requested_by_key, s.requested_at, s.reviewer_id, s.note, s.send_at,
       s.requested_revision, s.snapshot, s.decided_by, s.decided_at, s.decided_comment, s.decided_snapshot,
       coalesce(rp.name, ak.bot_name, ak.name, '')::text AS requester_name,
       coalesce(vp.name, '')::text AS reviewer_name,
       coalesce(dp.name, '')::text AS decider_name, ak.created_by AS key_creator
FROM broadcast_signoffs s
LEFT JOIN members rm ON rm.workspace_id = s.workspace_id AND rm.id = s.requested_by
LEFT JOIN people rp ON rp.id = rm.person_id
LEFT JOIN api_keys ak ON ak.workspace_id = s.workspace_id AND ak.id = s.requested_by_key
LEFT JOIN members vm ON vm.workspace_id = s.workspace_id AND vm.id = s.reviewer_id
LEFT JOIN people vp ON vp.id = vm.person_id
LEFT JOIN members dm ON dm.workspace_id = s.workspace_id AND dm.id = s.decided_by
LEFT JOIN people dp ON dp.id = dm.person_id
WHERE s.workspace_id = @workspace_id AND s.broadcast_id = @broadcast_id;

-- name: ListBroadcastSignoffs :many
SELECT s.broadcast_id, s.state, s.requested_by, s.requested_by_key, s.requested_at, s.reviewer_id, s.send_at, s.requested_revision,
       coalesce(rp.name, ak.bot_name, ak.name, '')::text AS requester_name, d.version AS design_version
FROM broadcast_signoffs s
JOIN broadcasts b ON b.workspace_id = s.workspace_id AND b.id = s.broadcast_id
LEFT JOIN email_designs d ON d.workspace_id = b.workspace_id AND d.id = b.design_id
LEFT JOIN members rm ON rm.workspace_id = s.workspace_id AND rm.id = s.requested_by
LEFT JOIN people rp ON rp.id = rm.person_id
LEFT JOIN api_keys ak ON ak.workspace_id = s.workspace_id AND ak.id = s.requested_by_key
WHERE s.workspace_id = @workspace_id AND s.broadcast_id = ANY(@broadcast_ids::uuid[]);

-- name: PutBroadcastSignoff :exec
INSERT INTO broadcast_signoffs (workspace_id, broadcast_id, state, requested_by, requested_by_key, requested_at, reviewer_id, note, send_at,
                                requested_revision, snapshot)
VALUES (@workspace_id, @broadcast_id, 'requested', sqlc.narg(requested_by), sqlc.narg(requested_by_key), @now, sqlc.narg(reviewer_id), @note,
        sqlc.narg(send_at), @revision, @snapshot)
ON CONFLICT (workspace_id, broadcast_id) DO UPDATE SET
    state = 'requested', requested_by = excluded.requested_by, requested_by_key = excluded.requested_by_key,
    requested_at = excluded.requested_at, reviewer_id = excluded.reviewer_id, note = excluded.note, send_at = excluded.send_at,
    requested_revision = excluded.requested_revision, snapshot = excluded.snapshot;

-- name: RequestBroadcastSignoffChanges :exec
UPDATE broadcast_signoffs
SET state = 'changes_requested', decided_by = @decided_by, decided_at = @now, decided_comment = @comment, decided_snapshot = @snapshot
WHERE workspace_id = @workspace_id AND broadcast_id = @broadcast_id;

-- name: DeleteBroadcastSignoff :execrows
DELETE FROM broadcast_signoffs WHERE workspace_id = @workspace_id AND broadcast_id = @broadcast_id;

-- name: ListSignoffReviewers :many
SELECT m.id, p.name
FROM members m JOIN people p ON p.id = m.person_id
WHERE m.workspace_id = @workspace_id AND m.role IN ('owner', 'admin')
  AND NOT EXISTS (SELECT 1 FROM inboxes i WHERE i.workspace_id = m.workspace_id AND i.id = @inbox_id AND i.personal)
ORDER BY p.name, m.id;

-- name: CountWorkspaceManagers :one
SELECT count(*) FROM members WHERE workspace_id = @workspace_id AND role IN ('owner', 'admin');

-- name: SetWorkspaceRequireSignoff :one
UPDATE workspaces SET broadcasts_require_signoff = @require_signoff WHERE id = @id RETURNING *;

-- name: CountSignoffRequested :one
SELECT count(*) FROM broadcast_signoffs s
JOIN broadcasts b ON b.workspace_id = s.workspace_id AND b.id = s.broadcast_id
WHERE s.workspace_id = @workspace_id AND s.state = 'requested'
  AND ((@all_inboxes::bool AND NOT EXISTS (SELECT 1 FROM inboxes pmb WHERE pmb.workspace_id = b.workspace_id AND pmb.id = b.inbox_id AND pmb.personal)) OR EXISTS (
      SELECT 1 FROM inbox_viewers iv
      WHERE iv.workspace_id = b.workspace_id AND iv.inbox_id = b.inbox_id AND iv.viewer_id = @viewer_id))
  AND NOT EXISTS (SELECT 1 FROM inboxes own WHERE own.workspace_id = b.workspace_id AND own.id = b.inbox_id AND own.personal AND own.owner_member_id IS DISTINCT FROM @viewer_id::uuid);
