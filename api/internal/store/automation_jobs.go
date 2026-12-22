package store

import (
	"context"
	"uuid"
)

// River's job table is not part of the sqlc schema.
const automationRunWaits = `SELECT EXISTS (SELECT 1 FROM river_job
WHERE kind = 'automation_run' AND state = ANY('{available,pending,running,retryable,scheduled}'::river_job_state[])
  AND args @> jsonb_build_object('workspace_id', $1::text, 'event_id', $2::bigint, 'trigger', $3::text))`

// AutomationRunWaits reports whether the rules of an event's trigger still have to run. A job that failed for good does not count.
func (q *Queries) AutomationRunWaits(ctx context.Context, workspaceID uuid.UUID, eventID int64, trigger string) (bool, error) {
	var waits bool
	err := q.db.QueryRow(ctx, automationRunWaits, workspaceID.String(), eventID, trigger).Scan(&waits)
	return waits, err
}
