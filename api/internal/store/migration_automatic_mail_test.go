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

func TestAutomaticMailBackfillMigration(t *testing.T) {
	dsn := os.Getenv("YUVA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = admin.Close(ctx) })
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
		if strings.HasSuffix(filepath.Base(s.Path), "_automatic_mail.sql") {
			version = s.Version
		}
	}
	_, backfill, _ := strings.Cut(migrationSQL(t), "-- +goose StatementBegin")
	backfill, _, _ = strings.Cut(backfill, "-- +goose StatementEnd")
	if version == 0 {
		t.Fatal("no automatic_mail migration")
	}
	if _, err := p.UpTo(ctx, version-1); err != nil {
		t.Fatal(err)
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	ws, mail, support, contact := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	exec(`INSERT INTO workspaces (id, name) VALUES ($1, 'W')`, ws)
	exec(`INSERT INTO inboxes (id, workspace_id, name, slug, purpose, identity_secret, created_at, updated_at) VALUES ($1, $2, 'M', 'm', 'mail', '\x00', now(), now()), ($3, $2, 'S', 's', 'support', '\x00', now(), now())`, mail, ws, support)
	exec(`INSERT INTO contacts (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())`, contact, ws)

	type row struct {
		kind, direction, author, from string
		auto, draft                   bool
		headers                       string
	}
	in := func(from string, auto bool) row { return row{"message", "in", "contact", from, auto, false, "{}"} }
	with := func(from string, auto bool, headers string) row {
		return row{"message", "in", "contact", from, auto, false, headers}
	}
	conversation := func(inbox uuid.UUID, status string, rows ...row) uuid.UUID {
		t.Helper()
		id := uuid.New()
		exec(`INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, status, last_activity_at, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, now(), now(), now())`, id, ws, inbox, contact, status)
		for _, r := range rows {
			msg := uuid.New()
			var direction *string
			if r.direction != "" {
				direction = &r.direction
			}
			exec(`INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, body, draft, created_at) VALUES ($1, $2, $3, $4, $5, $6, 'x', $7, now())`, msg, ws, id, r.kind, direction, r.author, r.draft)
			if r.from != "" {
				exec(`INSERT INTO message_emails (workspace_id, message_id, conversation_id, direction, header_message_id, from_address, subject, full_text, dmarc, auto, headers, created_at)
					VALUES ($1, $2, $3, $4, $5, $6, 's', 'x', 'unknown', $7, $8::jsonb, now())`, ws, msg, id, r.direction, msg.String(), r.from, r.auto, r.headers)
			}
		}
		return id
	}
	want := map[uuid.UUID]bool{
		conversation(mail, "open", in("ada@example.net", true)):                                                               true,
		conversation(mail, "open", in("ada@example.net", true), in("No-Reply@example.net", false)):                            true,
		conversation(mail, "open", in("bounces+1@example.net", false)):                                                        true,
		conversation(mail, "open", in("noreply@example.net", false), row{"note", "", "system", "", false, false, "{}"}):       true,
		conversation(mail, "open", in("noreply@example.net", false), row{"message", "out", "system", "", false, true, "{}"}):  true,
		conversation(mail, "open", in("alerta@example.net", false)):                                                           false,
		conversation(mail, "open", in("ada@noreply.example", false)):                                                          false,
		conversation(mail, "open", in("ada@example.net", true), in("ada@example.net", false)):                                 false,
		conversation(mail, "open", in("ada@example.net", true), row{"message", "out", "system", "us@x.y", true, false, "{}"}): false,
		conversation(mail, "open", in("ada@example.net", true), row{"message", "out", "system", "", false, false, "{}"}):      false,
		conversation(mail, "open"):                                 false,
		conversation(mail, "closed", in("ada@example.net", true)):  false,
		conversation(support, "open", in("ada@example.net", true)): false,
	}
	for _, tc := range []struct {
		from    string
		auto    bool
		headers string
		want    bool
	}{
		{"noreply@site.example", false, `{"Reply-To": "Ada <ada@example.net>"}`, false},
		{"noreply@site.example", true, `{"Reply-To": "ada@example.net", "X-Auto-Response-Suppress": "All"}`, false},
		{"noreply@site.example", false, `{"Reply-To": "NoReply@site.example"}`, true},
		{"noreply@site.example", false, `{"Reply-To": "Bounces <bounces+1@site.example>"}`, true},
		{"noreply@site.example", true, `{"Reply-To": "ada@example.net", "Auto-Submitted": "auto-generated; x=y"}`, true},
		{"noreply@site.example", true, `{"Reply-To": "ada@example.net", "Precedence": "Bulk"}`, true},
		{"ada@example.net", true, `{"List-Id": "<team.example.net>"}`, false},
		{"ada@example.net", true, `{"Precedence": "list"}`, false},
		{"ada@example.net", true, `{"Precedence": "list", "List-Id": "<team.example.net>", "Auto-Submitted": "no"}`, false},
		{"ada@example.net", true, `{"Precedence": "list", "List-Id": "<team.example.net>", "Auto-Submitted": "auto-replied"}`, true},
		{"ada@example.net", true, `{"Precedence": "bulk", "List-Id": "<team.example.net>"}`, true},
		{"alerts@example.net", true, `{"List-Id": "<team.example.net>"}`, true},
	} {
		want[conversation(mail, "open", with(tc.from, tc.auto, tc.headers))] = tc.want
	}
	exec(`INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, last_activity_at, created_at, updated_at)
		SELECT gen_random_uuid(), $1, $2, $3, now(), now(), now() FROM generate_series(1, 2500)`, ws, mail, contact)
	exec(`INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, body, created_at)
		SELECT c.id, $1, c.id, 'message', 'in', 'contact', 'bulk', now() FROM conversations c WHERE NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id) AND c.id <> ALL($2::uuid[])`, ws, keysOf(want))
	exec(`INSERT INTO message_emails (workspace_id, message_id, conversation_id, direction, header_message_id, from_address, subject, full_text, dmarc, auto, created_at)
		SELECT $1, m.id, m.conversation_id, 'in', m.id::text, 'a@example.net', 's', 'x', 'unknown', true, now() FROM messages m WHERE m.body = 'bulk'`, ws)

	if _, err := p.UpTo(ctx, version); err != nil {
		t.Fatal(err)
	}
	for id, w := range want {
		var got bool
		if err := pool.QueryRow(ctx, `SELECT automatic FROM conversations WHERE id = $1`, id).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != w {
			var about string
			_ = pool.QueryRow(ctx, `SELECT c.status || ' ' || string_agg(coalesce(e.from_address, '-') || ':' || coalesce(e.auto::text, '-') || ':' || m.author_type || ':' || coalesce(e.headers::text, '-'), ' ') FROM conversations c LEFT JOIN messages m ON m.conversation_id = c.id LEFT JOIN message_emails e ON e.message_id = m.id WHERE c.id = $1 GROUP BY c.status`, id).Scan(&about)
			t.Errorf("%s: automatic %v, want %v", about, got, w)
		}
	}
	var bulk int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM conversations c JOIN messages m ON m.conversation_id = c.id WHERE m.body = 'bulk' AND c.automatic`).Scan(&bulk); err != nil || bulk != 2500 {
		t.Fatalf("later batches: %d of 2500, %v", bulk, err)
	}
	late := conversation(mail, "open", in("ada@example.net", true))
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, body, created_at) VALUES ($1, $2, $3, 'message', 'out', 'system', 'x', now())`, uuid.New(), ws, late); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		_, err := pool.Exec(ctx, backfill)
		done <- err
	}()
	for waiting := 0; waiting == 0; time.Sleep(20 * time.Millisecond) {
		select {
		case err := <-done:
			t.Fatalf("the backfill did not wait for a message being stored: %v", err)
		default:
		}
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_stat_activity WHERE datname = $1 AND wait_event_type = 'Lock'`, name).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	var flagged bool
	if err := pool.QueryRow(ctx, `SELECT automatic FROM conversations WHERE id = $1`, late).Scan(&flagged); err != nil || flagged {
		t.Fatalf("the backfill missed a message stored while it ran: %v, %v", flagged, err)
	}
	if _, err := p.DownTo(ctx, version-1); err != nil {
		t.Fatal(err)
	}
	if _, err := p.UpTo(ctx, version); err != nil {
		t.Fatal(err)
	}
}

func keysOf(m map[uuid.UUID]bool) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(m))
	for id := range m {
		out = append(out, id)
	}
	return out
}

func migrationSQL(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("migrations/00172_automatic_mail.sql")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
