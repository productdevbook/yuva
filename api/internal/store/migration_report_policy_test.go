package store

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestReportPolicyBackfillMigration(t *testing.T) {
	dsn := os.Getenv("YUVA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	cfg, err := pgx.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	admin, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(ctx)
	name := "yuva_mig_" + uuid.New().String()[:8]
	if _, err := admin.Exec(ctx, `CREATE DATABASE "`+name+`"`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = admin.Exec(ctx, `DROP DATABASE "`+name+`" WITH (FORCE)`) })

	pcfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	pcfg.ConnConfig.Database = name
	pool, err := pgxpool.NewWithConfig(ctx, pcfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	st := &Store{Pool: pool, Queries: New(pool)}
	p, err := st.migrations(slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	var version int64
	for _, s := range p.ListSources() {
		if strings.HasSuffix(filepath.Base(s.Path), "_report_targets.sql") {
			version = s.Version
		}
	}
	if version == 0 {
		t.Fatal("no report_targets migration")
	}
	if _, err := p.UpTo(ctx, version-1); err != nil {
		t.Fatal(err)
	}

	ws, inbox, contact, conv, label, gold, silver := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	old := time.Now().UTC().Add(-60 * 24 * time.Hour).Truncate(15 * time.Minute)
	exec(`INSERT INTO workspaces (id, name) VALUES ($1, 'W')`, ws)
	exec(`INSERT INTO inboxes (id, workspace_id, name, slug, identity_secret, created_at, updated_at) VALUES ($1, $2, 'I', 'i', '\x00', now(), now())`, inbox, ws)
	exec(`INSERT INTO contacts (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())`, contact, ws)
	exec(`INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, last_activity_at, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5, $5)`, conv, ws, inbox, contact, old)
	exec(`INSERT INTO labels (id, workspace_id, name, color, created_at) VALUES ($1, $2, 'L', '#000000', now())`, label, ws)
	exec(`INSERT INTO conversation_labels (workspace_id, conversation_id, label_id) VALUES ($1, $2, $3)`, ws, conv, label)
	for i, pol := range []uuid.UUID{gold, silver} {
		exec(`INSERT INTO sla_policies (id, workspace_id, name, position, first_reply_minutes, created_at, updated_at) VALUES ($1, $2, $3, $4, 30, now(), now())`, pol, ws, "P"+pol.String()[:4], i)
	}
	for i, pol := range []*uuid.UUID{&gold, &gold, &silver, nil} {
		exec(`INSERT INTO sla_outcomes (id, workspace_id, conversation_id, inbox_id, target, started_at, outcome, at, policy_id)
			VALUES ($1, $2, $3, $4, 'first_reply', $5, 'met', $6, $7)`, uuid.New(), ws, conv, inbox, old.Add(time.Duration(-i)*time.Minute), old.Add(time.Minute), pol)
	}
	for _, l := range []*uuid.UUID{nil, &label} {
		exec(`INSERT INTO report_rollups (workspace_id, bucket, inbox_id, label_id, metric, n) VALUES ($1, $2, $3, $4, 'sla_first_reply_met', 4)`, ws, old, inbox, l)
		exec(`INSERT INTO report_rollups (workspace_id, bucket, inbox_id, label_id, metric, n) VALUES ($1, $2, $3, $4, 'opened', 1)`, ws, old, inbox, l)
	}
	exec(`INSERT INTO report_rollup_state (workspace_id, built_until, updated_at) VALUES ($1, now(), now())`, ws)

	if _, err := p.UpTo(ctx, version); err != nil {
		t.Fatal(err)
	}
	rows, err := pool.Query(ctx, `SELECT coalesce(label_id::text, ''), metric, coalesce(policy_id::text, ''), sum(n)
		FROM report_rollups WHERE workspace_id = $1 GROUP BY 1, 2, 3`, ws)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]int64{}
	for rows.Next() {
		var l, m, pol string
		var n int64
		if err := rows.Scan(&l, &m, &pol, &n); err != nil {
			t.Fatal(err)
		}
		got[l+"/"+m+"/"+pol] = n
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	want := map[string]int64{}
	for _, l := range []string{"", label.String()} {
		want[l+"/sla_first_reply_met/"+gold.String()] = 2
		want[l+"/sla_first_reply_met/"+silver.String()] = 1
		want[l+"/sla_first_reply_met/"] = 1
		want[l+"/opened/"] = 1
	}
	if len(got) != len(want) {
		t.Fatalf("rollups after the backfill %v, want %v", got, want)
	}
	for k, n := range want {
		if got[k] != n {
			t.Fatalf("rollups after the backfill %v, want %v", got, want)
		}
	}
}
