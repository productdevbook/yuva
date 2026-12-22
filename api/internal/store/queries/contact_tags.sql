-- name: LockContactTagDefinitions :exec
SELECT pg_advisory_xact_lock(hashtextextended('yuva_contact_tags:' || sqlc.arg(workspace_id)::uuid::text, 0));

-- name: CountContactTags :one
SELECT count(*) FROM contact_tags WHERE workspace_id = @workspace_id;

-- name: ListContactTags :many
SELECT * FROM contact_tags WHERE workspace_id = @workspace_id ORDER BY lower(name), id;

-- name: ListContactTagNames :many
SELECT id, name FROM contact_tags WHERE workspace_id = @workspace_id AND id = ANY(@ids::uuid[]);

-- name: CreateContactTag :one
INSERT INTO contact_tags (id, workspace_id, name, color, created_at) VALUES (@id, @workspace_id, @name, @color, @now)
RETURNING *;

-- name: UpdateContactTag :one
UPDATE contact_tags SET name = COALESCE(sqlc.narg(name)::text, name), color = COALESCE(sqlc.narg(color)::text, color)
WHERE workspace_id = @workspace_id AND id = @id
RETURNING *;

-- name: DeleteContactTag :one
DELETE FROM contact_tags WHERE workspace_id = @workspace_id AND id = @id
RETURNING name;

-- name: LockContactTags :many
SELECT id FROM contact_tags WHERE workspace_id = @workspace_id AND id = ANY(@ids::uuid[]) ORDER BY id FOR KEY SHARE;

-- name: LockContactTagsByName :many
SELECT n.name::text AS name, t.id
FROM unnest(@names::text[]) AS n(name)
JOIN contact_tags t ON t.workspace_id = @workspace_id AND lower(t.name) = lower(n.name)
ORDER BY t.id
FOR KEY SHARE OF t;

-- name: CountUnknownContactTags :one
SELECT count(DISTINCT lower(n.name))
FROM unnest(@names::text[]) AS n(name)
WHERE NOT EXISTS (SELECT 1 FROM contact_tags t WHERE t.workspace_id = @workspace_id AND lower(t.name) = lower(n.name));

-- name: ListTagsOfContacts :many
SELECT a.contact_id, a.tag_id, t.name
FROM contact_tag_assignments a
JOIN contact_tags t ON t.workspace_id = a.workspace_id AND t.id = a.tag_id
WHERE a.workspace_id = @workspace_id AND a.contact_id = ANY(@contact_ids::uuid[])
ORDER BY a.contact_id, lower(t.name), t.id;

-- name: AddTagsToContact :exec
INSERT INTO contact_tag_assignments (workspace_id, contact_id, tag_id)
SELECT @workspace_id, @contact_id, unnest(@tag_ids::uuid[])
ON CONFLICT DO NOTHING;

-- name: RemoveTagsFromContact :exec
DELETE FROM contact_tag_assignments
WHERE workspace_id = @workspace_id AND contact_id = @contact_id AND tag_id = ANY(@tag_ids::uuid[]);

-- name: ClearContactTags :exec
DELETE FROM contact_tag_assignments WHERE workspace_id = @workspace_id AND contact_id = @contact_id;

-- Holding the tags leaves out one that is being deleted, instead of failing the merge on its foreign key.
-- name: CopyContactTags :execrows
INSERT INTO contact_tag_assignments (workspace_id, contact_id, tag_id)
SELECT a.workspace_id, @to_contact, a.tag_id
FROM contact_tag_assignments a
JOIN contact_tags t ON t.workspace_id = a.workspace_id AND t.id = a.tag_id
WHERE a.workspace_id = @workspace_id AND a.contact_id = @from_contact
FOR KEY SHARE OF t
ON CONFLICT DO NOTHING;
