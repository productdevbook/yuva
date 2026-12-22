package api_test

import (
	"bufio"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/migrate/helpdesk/helpdesktest"
	"github.com/productdevbook/yuva/api/internal/store"
)

func numberOf(c *client, conv string) int {
	c.h.t.Helper()
	n, _ := c.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["number"].(float64)
	if n < 1 {
		c.h.t.Fatalf("conversation %s has number %v", conv, n)
	}
	return int(n)
}

// memIMAP serves one mailbox, user support, over TLS from memory, with the reading commands a migration sends.
type memIMAP struct {
	pass string
	port int
	mu   sync.Mutex
	mail []memMail
}

type memMail struct {
	at  time.Time
	raw string
}

func newMemIMAP(t *testing.T, pass string) *memIMAP {
	t.Helper()
	certs := httptest.NewTLSServer(http.NotFoundHandler())
	certs.Close()
	ln, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{Certificates: certs.TLS.Certificates})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	m := &memIMAP{pass: pass, port: ln.Addr().(*net.TCPAddr).Port}
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go m.serve(conn)
		}
	}()
	return m
}

func (m *memIMAP) deliver(raw string, at time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.mail = append(m.mail, memMail{at: at, raw: raw})
}

// stored gives the mailbox as it is now; the UID of a message is its place, from 1.
func (m *memIMAP) stored() []memMail {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.Clone(m.mail)
}

func (m *memIMAP) serve(conn net.Conn) {
	defer func() { _ = conn.Close() }()
	_ = conn.SetDeadline(time.Now().Add(2 * time.Minute))
	br := bufio.NewReader(conn)
	say := func(lines ...string) { _, _ = conn.Write([]byte(strings.Join(lines, "\r\n") + "\r\n")) }
	say("* OK [CAPABILITY IMAP4rev1] ready")
	for {
		line, err := br.ReadString('\n')
		if err != nil {
			return
		}
		tag, rest, _ := strings.Cut(strings.TrimSpace(line), " ")
		cmd, args, _ := strings.Cut(rest, " ")
		if cmd = strings.ToUpper(cmd); cmd == "UID" {
			var sub string
			sub, args, _ = strings.Cut(args, " ")
			cmd += " " + strings.ToUpper(sub)
		}
		mail := m.stored()
		switch cmd {
		case "CAPABILITY":
			say("* CAPABILITY IMAP4rev1", tag+" OK done")
		case "LOGIN":
			if args != fmt.Sprintf(`"support" "%s"`, m.pass) {
				say(tag + " NO [AUTHENTICATIONFAILED] Authentication failed.")
				continue
			}
			say(tag + " OK signed in")
		case "LIST":
			say(`* LIST (\HasNoChildren) "/" INBOX`, tag+" OK done")
		case "STATUS":
			say(fmt.Sprintf("* STATUS INBOX (MESSAGES %d UIDNEXT %d UIDVALIDITY 7)", len(mail), len(mail)+1), tag+" OK done")
		case "EXAMINE":
			say(fmt.Sprintf("* %d EXISTS", len(mail)), "* OK [UIDVALIDITY 7] ok", fmt.Sprintf("* OK [UIDNEXT %d] ok", len(mail)+1), tag+" OK [READ-ONLY] done")
		case "UID SEARCH":
			found := "* SEARCH"
			for i := range mail {
				found += " " + strconv.Itoa(i+1)
			}
			say(found, tag+" OK done")
		case "UID FETCH":
			set, items, _ := strings.Cut(args, " ")
			for i, msg := range mail {
				if uidIn(set, i+1) {
					say(msg.fetched(i+1, items))
				}
			}
			say(tag + " OK done")
		case "NOOP", "UNSELECT":
			say(tag + " OK done")
		case "LOGOUT":
			say("* BYE bye", tag+" OK done")
			return
		default:
			say(tag + " BAD unknown")
		}
	}
}

func uidIn(set string, uid int) bool {
	for part := range strings.SplitSeq(set, ",") {
		from, to, isRange := strings.Cut(part, ":")
		if !isRange {
			to = from
		}
		low, _ := strconv.Atoi(from)
		high, _ := strconv.Atoi(to)
		if low <= uid && uid <= high {
			return true
		}
	}
	return false
}

func (m memMail) fetched(uid int, items string) string {
	header, body, _ := strings.Cut(m.raw, "\r\n\r\n")
	section, content := "BODY[]", m.raw
	if _, fields, ok := strings.Cut(items, "BODY.PEEK[HEADER.FIELDS "); ok {
		names, _, _ := strings.Cut(fields, "]")
		section, content = "BODY[HEADER.FIELDS "+names+"]", header+"\r\n\r\n"
	}
	return fmt.Sprintf("* %d FETCH (UID %d FLAGS () INTERNALDATE \"%s\" RFC822.SIZE %d BODYSTRUCTURE (\"TEXT\" \"PLAIN\" (\"CHARSET\" \"UTF-8\") NIL NIL \"7BIT\" %d %d) %s {%d}\r\n%s)",
		uid, uid, m.at.Format("_2-Jan-2006 15:04:05 -0700"), len(m.raw), len(body), strings.Count(body, "\r\n"), section, len(content), content)
}

// runMigration runs the jobs of one migration until none is left or it waits for the next sync. As
// River would, it repeats a slice that lost the race to create a contact.
func (d *dovecotRun) runMigration(id string) error {
	ctx := context.Background()
	for range 500 {
		var job *riverJob
		var args api.MigrationJobArgs
		for _, kind := range []string{"migration_scan", "migration_copy", "migration_sync"} {
			for _, j := range d.h.jobs(kind, d.tm.ws) {
				var a api.MigrationJobArgs
				if err := json.Unmarshal(j.args, &a); err != nil {
					return err
				}
				if a.MigrationID.String() == id {
					job, args = &j, a
				}
			}
		}
		if job == nil {
			return nil
		}
		res, err := d.h.srv.RunMigrationSlice(ctx, args, job.id, 20*time.Second)
		if store.IsUniqueViolation(err) {
			continue
		}
		if err != nil {
			return err
		}
		if res.Done {
			d.h.dropJob(job.id)
			continue
		}
		if wait := res.Until.Sub(d.h.clock.Now()); wait > 0 {
			var state string
			if err := d.h.st.Pool.QueryRow(ctx, "SELECT state FROM migrations WHERE workspace_id = $1 AND id = $2", d.tm.ws, id).Scan(&state); err != nil {
				return err
			}
			if state == "syncing" {
				return nil
			}
			d.h.clock.Advance(wait)
		}
	}
	return fmt.Errorf("migration %s did not finish in 500 slices", id)
}

func TestConversationNumbersUnderConcurrentCreation(t *testing.T) {
	t.Parallel()
	dsn := os.Getenv("YUVA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	const n = 6
	logs := &logBuffer{}
	var desk *helpdesktest.Server
	var hp *harness
	h := newHarnessWith(t, func(d *api.Deps) {
		cfg, err := url.Parse(dsn)
		if err != nil {
			t.Fatal(err)
		}
		q := cfg.Query()
		// Every creator below waits in a transaction of its own; the default pool has four connections on a small machine.
		q.Set("pool_max_conns", "40")
		cfg.RawQuery = q.Encode()
		if d.Store, err = store.Open(ctx, cfg.String()); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(d.Store.Close)
		desk = helpdesktest.New(t, d.Now)
		d.Log = slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelError}))
		d.Ingress.MaxConcurrent = 4 * n
		d.Migrations = api.MigrationSettings{
			AllowPrivate: true, TestTimeout: 10 * time.Second, HelpdeskDial: desk.Dial, RootCAs: desk.Pool,
			HelpdeskSleep: func(_ context.Context, dur time.Duration) error {
				hp.clock.Advance(dur)
				return nil
			},
		}
		d.Attachments = api.AttachmentSettings{MaxBytes: 25 << 20, Types: []string{"text/plain"}}
	})
	hp = h
	ct := newChatTeam(t, h, "live", true)
	other := newTeam(t, h)
	mailbox := newMemIMAP(t, "right-password")
	d := &dovecotRun{h: h, tm: ct.team, host: "127.0.0.1", port: mailbox.port, pass: mailbox.pass}
	address, channel := d.emailChannel(t)
	key := ct.apiKey(h)

	sub := unique("sub")
	same := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": sub})})
	var trashed []contactSession
	var trashedConvs []string
	for range n {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Hello")
		ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
		trashed, trashedConvs = append(trashed, cs), append(trashedConvs, conv)
	}
	imported := 40
	mig := d.fileMigration(t, "file", address, channel, []string{address})
	if r := ct.owner.uploadFile(t, mig, bigMbox(imported, 100, address), "mail.mbox"); r.status != http.StatusOK {
		t.Fatalf("upload: %d %s", r.status, r.raw)
	}
	step := func(id, action string) {
		t.Helper()
		ct.owner.expect(http.StatusOK, "POST", "/v1/migrations/"+id+"/"+action, nil)
	}
	run := func(id string) {
		t.Helper()
		if err := d.runMigration(id); err != nil {
			t.Fatal(err)
		}
	}
	step(mig, "scan")
	run(mig)

	person := func(name string) string { return unique(name) + "@example.org" }
	var authors []string
	var tickets []any
	for i := range n {
		author, at := person("author"), 1760000000-i*1000
		authors = append(authors, author)
		tickets = append(tickets, map[string]any{
			"id": 700 + i, "status": "open", "inbox_id": 1, "labels": []string{}, "created_at": at, "timestamp": at, "last_activity_at": at,
			"meta":                  map[string]any{"sender": map[string]any{"id": 800 + i, "name": "Requester", "email": person("requester")}, "channel": "Channel::Email"},
			"additional_attributes": map[string]any{"mail_subject": fmt.Sprintf("Ticket %d", i)},
		})
		body, _ := json.Marshal(map[string]any{"payload": []any{map[string]any{
			"id": 7000 + i, "content": "I write for a colleague.", "message_type": 0, "created_at": at, "sender_type": "Contact",
			"sender": map[string]any{"id": 900 + i, "name": "Author", "email": author},
		}}})
		desk.Override(fmt.Sprintf("chatwoot/messages_%d.json", 700+i), body)
	}
	listing, _ := json.Marshal(map[string]any{"data": map[string]any{"payload": tickets}})
	desk.Override("chatwoot/conversations_1.json", listing)
	deskAddress, deskChannel := d.emailChannel(t)
	deskMig := ct.owner.expect(http.StatusCreated, "POST", "/v1/migrations", map[string]any{
		"source": "chatwoot", "preset": "chatwoot", "source_address": deskAddress, "channel_id": deskChannel,
	}).str("id")
	ct.owner.expect(http.StatusNoContent, "PUT", "/v1/migrations/"+deskMig+"/credentials", map[string]any{
		"kind": "token", "token": helpdesktest.ChatwootToken, "base_url": chatwootURL, "account": "1",
	})
	step(deskMig, "test")
	step(deskMig, "scan")
	run(deskMig)

	oldAddress, oldChannel := d.emailChannel(t)
	before := h.clock.Now().Add(-time.Hour)
	mailbox.deliver(mailText(unique("old")+"@example.org", person("old"), oldAddress, "Old question", before, "", "Hello"), before)
	mailMig, _ := d.connect(t, "support", []string{oldAddress}, oldChannel)
	step(mailMig, "scan")
	run(mailMig)
	step(mailMig, "start")
	run(mailMig)
	h.clock.Advance(3 * time.Minute)
	for i := range n {
		at := h.clock.Now()
		mailbox.deliver(mailText(unique("sent")+"@example.org", oldAddress, person("recipient"), fmt.Sprintf("Sent %d", i), at, "", "Hello"), at)
	}

	made := n + imported + n + 1 + n
	var wg sync.WaitGroup
	gate := make(chan struct{})
	add := func(what string, want int, do func() (int, string)) {
		made++
		wg.Go(func() {
			<-gate
			if status, raw := do(); status != want {
				t.Errorf("%s: %d %s", what, status, raw)
			}
		})
	}
	// Of two transactions that create the same contact the second fails and is sent again, by the edge or the member.
	again := func(do func() (int, string)) func() (int, string) {
		return func() (status int, raw string) {
			for range 5 {
				if status, raw = do(); status < http.StatusInternalServerError {
					break
				}
			}
			return status, raw
		}
	}
	mailFrom := func(from string) func() (int, string) {
		raw := buildMail(mailOpts{from: from, to: address, subject: "Question", messageID: newMessageID(), body: "Hello"})
		return again(func() (int, string) {
			r := h.ingest(address, raw, nil)
			return r.status, fmt.Sprint(r.body)
		})
	}
	compose := func(to, cc string) func() (int, string) {
		return again(func() (int, string) {
			r := ct.owner.do("POST", "/v1/conversations/mail", map[string]any{
				"inbox_id": ct.inbox, "channel_id": channel, "to": []string{to}, "cc": []string{cc}, "subject": "Plan", "body": "Hello",
			})
			return r.status, string(r.raw)
		})
	}
	post := func(what string, c *client, path string, body map[string]any) {
		add(what, http.StatusCreated, func() (int, string) {
			r := c.do("POST", path, body)
			return r.status, string(r.raw)
		})
	}
	ann, ben, sender := unique("ann")+"@example.org", unique("ben")+"@example.org", unique("sender")+"@example.net"
	for _, a := range []string{ann, ben, sender} {
		ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": a, "emails": []string{a}})
	}
	for i := range n {
		post("member", ct.owner, "/v1/conversations", map[string]any{"inbox_id": ct.inbox, "contact_id": ct.contact, "subject": "Help"})
		post("chat", same.client, "/client/v1/conversations", map[string]any{"body": "Hi", "client_id": unique("c")})
		post("client feedback", same.client, "/client/v1/feedback", map[string]any{"category": "bug", "body": "It breaks"})
		post("server feedback", key, "/v1/feedback", map[string]any{
			"inbox_id": ct.chatInbox, "category": "idea", "body": "Dark mode", "contact": map[string]any{"external_id": sub},
		})
		to, cc := ann, ben
		if i%2 == 1 {
			to, cc = ben, ann
		}
		post("new mail", ct.owner, "/v1/conversations/mail", map[string]any{
			"inbox_id": ct.inbox, "channel_id": channel, "to": []string{to}, "cc": []string{cc}, "subject": "Plan", "body": "Hello",
		})
		post("replacement of a trashed conversation", trashed[i].client, "/client/v1/conversations/"+trashedConvs[i]+"/messages", map[string]any{"body": "Again", "client_id": unique("c")})
		raw := buildMail(mailOpts{from: sender, to: address, subject: fmt.Sprintf("Question %d", i), messageID: newMessageID(), body: "Hello"})
		add("mail", http.StatusAccepted, func() (int, string) {
			r := h.ingest(address, raw, nil)
			return r.status, fmt.Sprint(r.body)
		})
		wg.Go(func() {
			<-gate
			other.conversation(other.owner)
		})
	}

	// The counter is held while creators queue for it, then the senders of mail that they also write to: a creator that
	// makes such a contact only after it has its number waits for a sender that waits for the counter.
	hold, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = hold.Close(ctx) })
	tx, err := hold.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversation_counters WHERE workspace_id = $1 FOR UPDATE", ct.ws); err != nil {
		t.Fatal(err)
	}
	queued := func(want int) {
		t.Helper()
		var got int
		for range 200 {
			if err := h.st.Pool.QueryRow(ctx, `WITH RECURSIVE w AS (
				SELECT pid FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid))
				UNION SELECT l.pid FROM pg_locks l JOIN w ON w.pid = ANY(pg_blocking_pids(l.pid)) WHERE NOT l.granted
			) SELECT count(*) FROM w`, int32(hold.PgConn().PID())).Scan(&got); err != nil {
				t.Error(err)
				return
			}
			if got >= want {
				return
			}
			time.Sleep(50 * time.Millisecond)
		}
		t.Errorf("%d creators wait for the counter, want %d", got, want)
	}
	start := func(what string, want int, do func() (int, string)) {
		made++
		wg.Go(func() {
			if status, raw := do(); status != want {
				t.Errorf("%s: %d %s", what, status, raw)
			}
		})
	}
	var copied []string
	for range n {
		cc := person("cc")
		copied = append(copied, cc)
		start("new mail to unknown people", http.StatusCreated, compose(person("to"), cc))
	}
	step(mig, "start")
	step(deskMig, "start")
	for _, id := range []string{mig, deskMig, mailMig} {
		wg.Go(func() {
			if err := d.runMigration(id); err != nil {
				t.Error(err)
			}
		})
	}
	queued(n + 3)
	for _, from := range slices.Concat(copied, authors) {
		start("mail from a person others write to", http.StatusAccepted, mailFrom(from))
	}
	queued(3*n + 3)
	close(gate)
	if err := tx.Rollback(ctx); err != nil {
		t.Error(err)
	}
	wg.Wait()
	if strings.Contains(logs.String(), "40P01") {
		t.Errorf("creators deadlocked: %s", logs.String())
	}
	if t.Failed() {
		return
	}
	for id, want := range map[string]int{mig: imported, deskMig: n} {
		if got := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND migration_id = $2", ct.ws, id); got != want {
			t.Errorf("migration %s made %d conversations, want %d", id, got, want)
		}
	}
	if got := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND channel_id = $2", ct.ws, oldChannel); got != 1+n {
		t.Errorf("the old mailbox made %d conversations, want %d", got, 1+n)
	}

	for _, w := range []struct {
		ws   string
		want int
	}{{ct.ws, made}, {other.ws, n}} {
		var count, distinct, low, high, last int
		if err := h.st.Pool.QueryRow(ctx, `SELECT count(*), count(DISTINCT c.number), min(c.number), max(c.number), (SELECT last_number FROM conversation_counters WHERE workspace_id = $1)
			FROM conversations c WHERE c.workspace_id = $1`, w.ws).Scan(&count, &distinct, &low, &high, &last); err != nil {
			t.Fatal(err)
		}
		if count != w.want || distinct != count || low != 1 || high != count || last != count {
			t.Fatalf("%d conversations (want %d) with %d numbers from %d to %d, counter at %d", count, w.want, distinct, low, high, last)
		}
	}
}

// waitBehind returns once another transaction waits for a lock that tx holds.
func (h *harness) waitBehind(tx pgx.Tx) {
	h.t.Helper()
	for range 200 {
		var waiting bool
		if err := h.st.Pool.QueryRow(context.Background(), "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			h.t.Fatal(err)
		}
		if waiting {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	h.t.Fatal("nothing waits for the lock")
}

// The first feedback from a server locks its contact and then the inbox, to create the inbox's API channel.
func TestClientFeedbackWaitsForTheContactFirst(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ctx := context.Background()
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM contacts WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ct.ws, cs.contactID); err != nil {
		t.Fatal(err)
	}
	done := make(chan response, 1)
	go func() {
		done <- cs.do("POST", "/client/v1/feedback", map[string]any{"category": "bug", "body": "It breaks"})
	}()
	h.waitBehind(tx)
	if _, err := tx.Exec(ctx, "SELECT 1 FROM inboxes WHERE workspace_id = $1 AND id = $2 FOR UPDATE NOWAIT", ct.ws, ct.chatInbox); err != nil {
		t.Fatalf("the feedback holds the inbox while it waits for the contact: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusCreated {
		t.Fatalf("feedback: %d %s", r.status, r.raw)
	}
}

func TestConversationNumberBackfill(t *testing.T) {
	t.Parallel()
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
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.Database = name
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	p, err := goose.NewProvider(goose.DialectPostgres, stdlib.OpenDBFromPool(pool), os.DirFS("../store/migrations"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = p.Close() })
	var version int64
	for _, s := range p.ListSources() {
		if strings.HasSuffix(s.Path, "_conversation_numbers.sql") {
			version = s.Version
		}
	}
	if version == 0 {
		t.Fatal("no conversation_numbers migration")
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
	type space struct{ ws, inbox, contact uuid.UUID }
	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	insert := `INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, last_activity_at, created_at, updated_at)
		SELECT gen_random_uuid(), $1, $2, $3, $4, $4::timestamptz - (i / 2) * interval '1 minute', $4 FROM generate_series(1, $5::int) i`
	a, b, empty := space{uuid.New(), uuid.New(), uuid.New()}, space{uuid.New(), uuid.New(), uuid.New()}, space{uuid.New(), uuid.New(), uuid.New()}
	for _, s := range []space{a, b, empty} {
		exec(`INSERT INTO workspaces (id, name) VALUES ($1, 'W')`, s.ws)
		exec(`INSERT INTO inboxes (id, workspace_id, name, slug, purpose, identity_secret, created_at, updated_at) VALUES ($1, $2, 'S', 's', 'support', '\x00', now(), now())`, s.inbox, s.ws)
		exec(`INSERT INTO contacts (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())`, s.contact, s.ws)
	}
	exec(insert, a.ws, a.inbox, a.contact, at, 2500)
	exec(insert, b.ws, b.inbox, b.contact, at, 3)

	check := func(s space, want int) {
		t.Helper()
		var count, wrong int
		if err := pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE number <> place) FROM (
			SELECT number, row_number() OVER (ORDER BY created_at, id) AS place FROM conversations WHERE workspace_id = $1) c`, s.ws).Scan(&count, &wrong); err != nil {
			t.Fatal(err)
		}
		if count != want || wrong != 0 {
			t.Fatalf("%d conversations, want %d, and %d out of order", count, want, wrong)
		}
	}
	for range 2 {
		if _, err := p.UpTo(ctx, version); err != nil {
			t.Fatal(err)
		}
		check(a, 2500)
		check(b, 3)
		if _, err := p.DownTo(ctx, version-1); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := p.UpTo(ctx, version); err != nil {
		t.Fatal(err)
	}
	for _, s := range []struct {
		space
		want int
	}{{a, 2501}, {b, 4}, {empty, 1}} {
		var got int
		if err := pool.QueryRow(ctx, `INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, last_activity_at, created_at, updated_at)
			VALUES (gen_random_uuid(), $1, $2, $3, now(), now(), now()) RETURNING number`, s.ws, s.inbox, s.contact).Scan(&got); err != nil || got != s.want {
			t.Fatalf("the next conversation has number %d, want %d (%v)", got, s.want, err)
		}
	}
	var left int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_class WHERE relname = 'conversation_number_backfill'`).Scan(&left); err != nil || left != 0 {
		t.Fatalf("the backfill's plan is left behind: %d %v", left, err)
	}
}

func TestConversationNumberSearch(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	a, b, c := tm.conversation(tm.owner), tm.conversation(tm.owner), tm.conversation(tm.owner)
	na, nb, nc := numberOf(tm.owner, a), numberOf(tm.owner, b), numberOf(tm.owner, c)
	if na != 1 || nb != 2 || nc != 3 {
		t.Fatalf("numbers %d %d %d", na, nb, nc)
	}
	find := func(c *client, n int, want ...string) {
		t.Helper()
		for _, query := range []string{fmt.Sprintf("&number=%d", n), "&q=" + url.QueryEscape(fmt.Sprintf("#%d", n)), fmt.Sprintf("&number=%d&q=%%23%d", n, n)} {
			if got := listedIDs(c, query); fmt.Sprint(got) != fmt.Sprint(want) {
				t.Fatalf("%s: %v, want %v", query, got, want)
			}
		}
	}
	find(tm.owner, nb, b)
	find(tm.owner, 99)
	find(tm.agent, nb)
	find(other.owner, nb)
	if got := listedIDs(tm.owner, "&number=1&q=%232"); len(got) != 0 {
		t.Fatalf("two numbers: %v", got)
	}
	if got := listedIDs(tm.owner, "&status=closed&number=1"); len(got) != 0 {
		t.Fatalf("the status filter was dropped: %v", got)
	}
	for _, q := range []string{"#0", "#99999999999999999999", "# 1", "#1 x", "x #1"} {
		if got := listedIDs(tm.owner, "&q="+url.QueryEscape(q)); len(got) != 0 {
			t.Fatalf("%q: %v", q, got)
		}
	}
	for _, n := range []string{"0", "-1"} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?number="+n, nil)
	}

	theirs := other.conversation(other.owner)
	if n := numberOf(other.owner, theirs); n != 1 {
		t.Fatalf("another workspace counts from %d", n)
	}
	find(other.owner, 1, theirs)
	find(tm.owner, 1, a)

	if r := mergeInto(tm.owner, b, a); r.status != http.StatusOK || r.body["number"] != float64(nb) {
		t.Fatalf("merge: %d %s", r.status, r.raw)
	}
	find(tm.owner, na, b)
	if r := mergeInto(tm.owner, c, b); r.status != http.StatusOK {
		t.Fatalf("merge: %d %s", r.status, r.raw)
	}
	find(tm.owner, na, c)
	find(tm.owner, nb, c)
	find(tm.owner, nc, c)
	find(tm.agent, na)
	find(other.owner, na, theirs)
	if got := listedIDs(tm.owner, "&number=1&q=%232"); fmt.Sprint(got) != fmt.Sprint([]string{c}) {
		t.Fatalf("two numbers of one conversation: %v", got)
	}
	if n := numberOf(tm.owner, tm.conversation(tm.owner)); n != 4 {
		t.Fatalf("after merges the next number is %d", n)
	}

	cs := h.mcpSession(apiKey(tm.owner, "reader", "conversations:read"))
	out, errText := callTool(t, cs, "search_conversations", map[string]any{"number": na})
	if errText != "" {
		t.Fatal(errText)
	}
	if got := out["items"].([]any); len(got) != 1 || got[0].(map[string]any)["id"] != c || got[0].(map[string]any)["number"] != float64(nc) {
		t.Fatalf("MCP: %v", got)
	}
	if out, errText = callTool(t, cs, "search_conversations", map[string]any{"number": 99}); errText != "" || len(out["items"].([]any)) != 0 {
		t.Fatalf("MCP, no such number: %v %s", out, errText)
	}
}

func TestConversationNumberInPayloads(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	ct := newChatTeam(t, h, "live", true)
	rcv := newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"conversation.created", "conversation.updated"}})
	ws := ct.owner.dial("")
	defer ws.close()

	noNumber := func(what string, raw []byte) {
		t.Helper()
		if strings.Contains(string(raw), `"number"`) {
			t.Fatalf("%s shows the number: %s", what, raw)
		}
	}
	cs := ct.session(h, map[string]any{})
	created := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Hi", "client_id": unique("c")})
	conv := created.body["conversation"].(map[string]any)["id"].(string)
	noNumber("a client's new conversation", created.raw)
	noNumber("a client's list", cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil).raw)
	noNumber("a client's conversation", cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv, nil).raw)
	noNumber("a client's feedback", cs.expect(http.StatusCreated, "POST", "/client/v1/feedback", map[string]any{"category": "bug", "body": "It breaks"}).raw)
	visitor, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	defer visitor.close()

	n := float64(numberOf(ct.owner, conv))
	var live struct {
		Number float64 `json:"number"`
	}
	if err := json.Unmarshal(ws.nextOf("conversation.created").Data, &live); err != nil || live.Number != n {
		t.Fatalf("realtime number %v, want %v (%v)", live.Number, n, err)
	}
	if it := listed(ct.owner.expect(http.StatusOK, "GET", "/v1/conversations", nil), conv); it["number"] != n {
		t.Fatalf("list item %v", it)
	}
	if r := ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID, "status": "pending"}); r.body["number"] != n {
		t.Fatalf("change: %s", r.raw)
	}
	noNumber("a client's realtime event", visitor.nextOf("conversation.updated").Data)

	h.runNotifications(ct.ws)
	feed := items(ct.agent.expect(http.StatusOK, "GET", "/v1/me/feed?event=assigned_to_me", nil))
	if len(feed) != 1 || feed[0]["conversation"].(map[string]any)["number"] != n {
		t.Fatalf("feed: %v", feed)
	}
	h.runWebhooks(ct.ws)
	seen := map[string]bool{}
	for _, hook := range rcv.take() {
		var body struct {
			Data map[string]any `json:"data"`
		}
		if err := json.Unmarshal(hook.body, &body); err != nil {
			t.Fatal(err)
		}
		c := body.Data["conversation"].(map[string]any)
		if c["id"] == conv {
			seen[hook.typ] = c["number"] == n
		}
	}
	if !seen["conversation.created"] || !seen["conversation.updated"] {
		t.Fatalf("webhooks with the number: %v", seen)
	}
}

func TestConversationNumberVariable(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	if v := items(et.owner.expect(http.StatusOK, "GET", "/v1/canned-replies/variables", nil)); v[len(v)-1]["key"] != "conversation.number" {
		t.Fatalf("variables %v", v)
	}
	et.conversation(et.owner)
	canned := et.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "ack", "title": "Ack", "body": "Your number is #{{conversation.number}}."}).str("id")
	macro := et.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "Ack", "shortcut": "ack", "body": "About #{{ conversation.number }}"}).str("id")
	et.rule(et.owner, map[string]any{"name": "Ack", "trigger": "message_received", "actions": []map[string]any{{"type": "send_reply", "canned_reply_id": canned}}})
	r := h.ingest(et.address, buildMail(mailOpts{
		from: unique("ada") + "@example.net", to: et.address, subject: "Help", messageID: newMessageID(), body: "Hello",
		headers: map[string]string{"Authentication-Results": dmarcPass("example.net")},
	}), nil)
	conv := r.str("conversation_id")
	h.runAutomations(et.ws)
	if replies := byRule(messages(et.owner, conv), "message"); len(replies) != 1 || !strings.Contains(fmt.Sprint(replies[0]["body"]), "Your number is #2.") {
		t.Fatalf("rule reply: %v", replies)
	}
	if p := et.owner.expect(http.StatusOK, "POST", "/v1/macros/"+macro+"/preview", map[string]any{"conversation_id": conv}); p.str("body") != "About #2" {
		t.Fatalf("macro preview: %s", p.raw)
	}
}
