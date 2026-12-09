-- name: CreatePerson :one
INSERT INTO people (id, email, name, locale, webauthn_handle) VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: GetPerson :one
SELECT * FROM people WHERE id = $1;

-- name: GetPersonByEmail :one
SELECT * FROM people WHERE email = $1;

-- name: GetPersonByWebauthnHandle :one
SELECT * FROM people WHERE webauthn_handle = $1;

-- name: UpdatePerson :one
UPDATE people SET
    name = coalesce(sqlc.narg('name'), name),
    locale = coalesce(sqlc.narg('locale'), locale)
WHERE id = $1
RETURNING *;

-- name: DeletePerson :execrows
DELETE FROM people WHERE id = $1;

-- name: SignInTarget :one
SELECT
    EXISTS (SELECT 1 FROM people p WHERE p.email = @email)
    OR EXISTS (
        SELECT 1 FROM invites i JOIN workspaces w ON w.id = i.workspace_id
        WHERE i.email = @email AND i.expires_at > @now AND w.deleted_at IS NULL
    )
    OR EXISTS (
        SELECT 1 FROM sso_domains d JOIN workspaces w ON w.id = d.workspace_id
        WHERE d.domain = substring(@email from '@([^@]*)$') AND d.verified_at IS NOT NULL AND d."join" AND w.deleted_at IS NULL
          AND NOT EXISTS (
              SELECT 1 FROM sso_settings s WHERE s.workspace_id = d.workspace_id AND s.sso_required AND s.protocol IS NOT NULL
          )
    ) AS known;

-- name: LockPerson :one
SELECT * FROM people WHERE id = $1 FOR UPDATE;

-- name: SetPersonPreferences :exec
UPDATE people SET
    availability = @availability,
    availability_until = sqlc.narg(availability_until),
    time_zone = sqlc.narg(time_zone),
    notifications_paused_until = sqlc.narg(notifications_paused_until),
    quiet_hours = sqlc.narg(quiet_hours)
WHERE id = @id;

-- name: WakeAwayPeople :many
UPDATE people SET availability = 'auto', availability_until = NULL
WHERE id IN (
    SELECT p.id FROM people p WHERE p.availability_until <= @now::timestamptz
    ORDER BY p.availability_until LIMIT @lim FOR UPDATE SKIP LOCKED
)
RETURNING id;

-- name: GetPersonNotifyPrefs :one
SELECT time_zone, notifications_paused_until, quiet_hours FROM people WHERE id = $1;

-- name: SetPersonAvatar :one
UPDATE people SET avatar_key = sqlc.narg(avatar_key), avatar_version = avatar_version + 1
WHERE id = @id
RETURNING avatar_version;

-- name: GetSharedAvatar :one
SELECT p.avatar_key::text AS avatar_key, p.avatar_version FROM people p
WHERE p.id = @person_id AND p.avatar_key IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM members viewer
      JOIN members other ON other.workspace_id = viewer.workspace_id
      JOIN workspaces w ON w.id = viewer.workspace_id
      WHERE viewer.person_id = @viewer_id AND other.person_id = p.id AND w.deleted_at IS NULL
        AND (sqlc.narg(workspace_id)::uuid IS NULL OR viewer.workspace_id = sqlc.narg(workspace_id)::uuid)
  );
