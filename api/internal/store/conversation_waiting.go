package store

import (
	"context"

	"github.com/jackc/pgx/v5"
)

type plannedPerCall struct{ DBTX }

func (d plannedPerCall) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	return d.DBTX.Query(ctx, sql, append([]any{pgx.QueryExecModeCacheDescribe}, args...)...)
}

// WaitingConversationsPlanned plans for its own arguments: one generic plan for a page's ids and for the whole backlog reads the backlog for every page.
func (s *Store) WaitingConversationsPlanned(ctx context.Context, arg WaitingConversationsParams) ([]WaitingConversationsRow, error) {
	return New(plannedPerCall{s.Pool}).WaitingConversations(ctx, arg)
}
