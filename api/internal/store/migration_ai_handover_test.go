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

func TestAIHandedOverTriggerMigration(t *testing.T) {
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
	if _, err := p.UpTo(ctx, 236); err != nil {
		t.Fatal(err)
	}
	ws := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO workspaces (id, name) VALUES ($1, 'W')`, ws); err != nil {
		t.Fatal(err)
	}
	add := func(trigger string) error {
		_, err := pool.Exec(ctx, `INSERT INTO automation_rules (id, workspace_id, name, position, trigger, actions, saved_by_kind, created_at, updated_at)
			VALUES ($1, $2, 'R', 0, $3, '[]', 'member', now(), now())`, uuid.New(), ws, trigger)
		return err
	}
	for _, trigger := range []string{"ai_handed_over", "mail_received"} {
		if err := add(trigger); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := p.DownTo(ctx, 234); err != nil {
		t.Fatal(err)
	}
	var left string
	if err := pool.QueryRow(ctx, `SELECT string_agg(trigger, ',') FROM automation_rules WHERE workspace_id = $1`, ws).Scan(&left); err != nil {
		t.Fatal(err)
	}
	if left != "mail_received" {
		t.Errorf("rules left: %s", left)
	}
	if add("ai_handed_over") == nil {
		t.Error("the old check takes the new trigger")
	}
	if _, err := p.UpTo(ctx, 236); err != nil {
		t.Fatal(err)
	}
	if err := add("ai_handed_over"); err != nil {
		t.Error(err)
	}
}
