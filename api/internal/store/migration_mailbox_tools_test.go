package store

import (
	"context"
	"log/slog"
	"os"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// A mail being stored reads message_emails before it writes contacts; the migration must wait for it
// without keeping it from its contacts.
func TestMailboxToolsMigrationBesideIngest(t *testing.T) {
	dsn := os.Getenv("YUVA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = admin.Close(context.Background()) })
	name := "yuva_mig_" + uuid.New().String()[:8]
	if _, err := admin.Exec(ctx, `CREATE DATABASE "`+name+`"`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = admin.Exec(context.Background(), `DROP DATABASE "`+name+`" WITH (FORCE)`) })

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
	p, err := (&Store{Pool: pool, Queries: New(pool)}).migrations(slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	if _, err := p.UpTo(ctx, 173); err != nil {
		t.Fatal(err)
	}
	ws := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO workspaces (id, name) VALUES ($1, 'W')`, ws); err != nil {
		t.Fatal(err)
	}

	ingest, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = ingest.Rollback(context.Background()) }()
	if _, err := ingest.Exec(ctx, `SELECT 1 FROM message_emails WHERE workspace_id = $1`, ws); err != nil {
		t.Fatal(err)
	}
	migrated := make(chan error, 1)
	go func() {
		_, err := p.UpTo(ctx, 174)
		migrated <- err
	}()
	for waiting := false; !waiting; time.Sleep(10 * time.Millisecond) {
		if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND relation = 'message_emails'::regclass)`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := ingest.Exec(ctx, `SET LOCAL lock_timeout = '5s'`); err != nil {
		t.Fatal(err)
	}
	if _, err := ingest.Exec(ctx, `INSERT INTO contacts (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())`, uuid.New(), ws); err != nil {
		t.Fatalf("a mail could not store its contact while the migration waited: %v", err)
	}
	if err := ingest.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-migrated; err != nil {
		t.Fatal(err)
	}
	if _, err := p.DownTo(ctx, 173); err != nil {
		t.Fatal(err)
	}
	if _, err := p.UpTo(ctx, 174); err != nil {
		t.Fatal(err)
	}
}
