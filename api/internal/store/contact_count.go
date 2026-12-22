package store

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ReadWithin runs fn in a read-only transaction whose statements stop after timeout; timedOut
// reports that the database gave up.
func (s *Store) ReadWithin(ctx context.Context, timeout time.Duration, fn func(*Queries) error) (timedOut bool, err error) {
	err = pgx.BeginTxFunc(ctx, s.Pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT set_config('statement_timeout', $1, true)", strconv.FormatInt(timeout.Milliseconds(), 10)); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "SELECT set_config('jit', 'off', true)"); err != nil {
			return err
		}
		return fn(New(tx))
	})
	var pe *pgconn.PgError
	if errors.As(err, &pe) && pe.Code == "57014" {
		return true, nil
	}
	return false, err
}

// CountListContacts counts the rows ListContacts returns for arg (so at most arg.Lim), wrapping
// that query's own statement so the count can never filter differently from the list.
func (q *Queries) CountListContacts(ctx context.Context, arg ListContactsParams) (int64, error) {
	c := &statementCapture{}
	if _, err := New(c).ListContacts(ctx, arg); !errors.Is(err, errStatementCaptured) {
		return 0, errors.New("ListContacts did not run its statement")
	}
	var n int64
	err := q.db.QueryRow(ctx, "SELECT count(*) FROM (\n"+c.sql+"\n) listed", c.args...).Scan(&n)
	return n, err
}

// CountListContactsWithin is CountListContacts stopped after timeout.
func (s *Store) CountListContactsWithin(ctx context.Context, arg ListContactsParams, timeout time.Duration) (n int64, timedOut bool, err error) {
	timedOut, err = s.ReadWithin(ctx, timeout, func(q *Queries) error {
		var err error
		n, err = q.CountListContacts(ctx, arg)
		return err
	})
	return n, timedOut, err
}

// ContactAttributeKeys lists the attribute keys the rows ListContacts returns for arg hold, in byte
// order and at most lim of them, leaving out those in except. It wraps that query's own statement, as
// CountListContacts does.
func (q *Queries) ContactAttributeKeys(ctx context.Context, arg ListContactsParams, except []string, lim int) ([]string, error) {
	c := &statementCapture{}
	if _, err := New(c).ListContacts(ctx, arg); !errors.Is(err, errStatementCaptured) {
		return nil, errors.New("ListContacts did not run its statement")
	}
	n := len(c.args)
	rows, err := q.db.Query(ctx, "SELECT DISTINCT k.key COLLATE \"C\" AS key FROM (\n"+c.sql+"\n) listed CROSS JOIN LATERAL jsonb_object_keys(listed.attributes) AS k(key)"+
		" WHERE k.key <> ALL($"+strconv.Itoa(n+1)+"::text[]) ORDER BY key LIMIT $"+strconv.Itoa(n+2), append(slices.Clone(c.args), except, lim)...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}
