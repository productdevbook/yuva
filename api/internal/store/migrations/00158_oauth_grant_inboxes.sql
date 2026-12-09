-- +goose Up
ALTER TABLE oauth_grants ADD COLUMN inbox_limited boolean NOT NULL DEFAULT false;

CREATE TABLE oauth_grant_inboxes (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    grant_id     uuid NOT NULL,
    inbox_id     uuid NOT NULL,
    PRIMARY KEY (workspace_id, grant_id, inbox_id),
    FOREIGN KEY (workspace_id, grant_id) REFERENCES oauth_grants (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX oauth_grant_inboxes_inbox_idx ON oauth_grant_inboxes (workspace_id, inbox_id);

-- A limited grant sees a listed inbox only while its member does: owners and admins every shared
-- inbox, others through member_inbox_access, a personal mailbox only its owner (never a delegate).
CREATE OR REPLACE VIEW inbox_viewers AS
SELECT workspace_id, inbox_id, member_id AS viewer_id FROM member_inbox_access
UNION ALL
SELECT workspace_id, inbox_id, api_key_id AS viewer_id FROM api_key_inboxes
UNION ALL
SELECT gi.workspace_id, gi.inbox_id, gi.grant_id AS viewer_id
FROM oauth_grant_inboxes gi
JOIN oauth_grants g ON g.workspace_id = gi.workspace_id AND g.id = gi.grant_id AND g.revoked_at IS NULL
JOIN members m ON m.workspace_id = g.workspace_id AND m.id = g.member_id
JOIN inboxes i ON i.workspace_id = gi.workspace_id AND i.id = gi.inbox_id
WHERE CASE WHEN i.personal THEN i.owner_member_id = g.member_id
           ELSE m.role IN ('owner', 'admin') OR EXISTS (
               SELECT 1 FROM member_inbox_access a
               WHERE a.workspace_id = gi.workspace_id AND a.inbox_id = gi.inbox_id AND a.member_id = g.member_id)
      END;

-- +goose Down
CREATE OR REPLACE VIEW inbox_viewers AS
SELECT workspace_id, inbox_id, member_id AS viewer_id FROM member_inbox_access
UNION ALL
SELECT workspace_id, inbox_id, api_key_id AS viewer_id FROM api_key_inboxes;
DROP TABLE oauth_grant_inboxes;
ALTER TABLE oauth_grants DROP COLUMN inbox_limited;
