package api_test

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/storage"
)

func exportsPath(contact string) string { return "/v1/contacts/" + contact + "/data-exports" }

func requestExport(c *client, contact string, body any) string {
	c.h.t.Helper()
	return c.expect(http.StatusAccepted, "POST", exportsPath(contact), body).str("id")
}

func runContactExport(h *harness, ws, id string) {
	h.t.Helper()
	if err := h.srv.RunContactDataExport(context.Background(), uuid.MustParse(ws), uuid.MustParse(id)); err != nil {
		h.t.Fatal(err)
	}
}

func finishedExport(h *harness, c *client, ws, contact string, body any) (string, string) {
	h.t.Helper()
	id := requestExport(c, contact, body)
	runContactExport(h, ws, id)
	return id, exportKeyOf(h, id)
}

func exportKeyOf(h *harness, id string) string {
	h.t.Helper()
	var key string
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT storage_key FROM contact_data_exports WHERE id = $1", id).Scan(&key); err != nil {
		h.t.Fatal(err)
	}
	return key
}

type archive struct {
	t     *testing.T
	files map[string][]byte
}

func (a archive) json(name string) map[string]any {
	a.t.Helper()
	raw, ok := a.files[name]
	if !ok {
		a.t.Fatalf("no %s in the archive", name)
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		a.t.Fatalf("%s: %v\n%s", name, err, raw)
	}
	return out
}

func (a archive) list(name, member string) []map[string]any {
	a.t.Helper()
	var out []map[string]any
	for _, v := range a.json(name)[member].([]any) {
		out = append(out, v.(map[string]any))
	}
	return out
}

func (a archive) has(text string) []string {
	var out []string
	for name, raw := range a.files {
		if bytes.Contains(raw, []byte(text)) || strings.Contains(name, text) {
			out = append(out, name)
		}
	}
	return out
}

func openExport(t *testing.T, c *client, contact, id string) archive {
	t.Helper()
	done := c.expect(http.StatusOK, "GET", exportsPath(contact)+"/"+id, nil)
	url, _ := done.body["download_url"].(string)
	if done.str("status") != "done" || url == "" {
		t.Fatalf("export %s", done.raw)
	}
	status, ctype, body := download(c, url)
	if status != http.StatusOK || ctype != "application/zip" || done.body["size_bytes"] != float64(len(body)) {
		t.Fatalf("download %d %s of %d bytes, %s", status, ctype, len(body), done.raw)
	}
	z, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	out := archive{t: t, files: map[string][]byte{}}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		if out.files[f.Name], err = io.ReadAll(r); err != nil {
			t.Fatal(err)
		}
		r.Close()
	}
	return out
}

func omissions(a archive) map[string]any {
	out := map[string]any{}
	for _, o := range a.list("manifest.json", "left_out") {
		out[o["what"].(string)] = o["count"]
	}
	return out
}

func TestContactDataExportContents(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	key := bt.apiKey(h)
	address := bt.owner.expect(http.StatusOK, "GET", "/v1/channels/"+bt.emailChannel, nil).body["email"].(map[string]any)["address"].(string)

	mail := h.ingest(address, mailWithFile("ayse@example.com", address, "Broken invoice", newMessageID(), "The total is <wrong> & late.", "../../invoice.txt", "INVOICE-CONTENT",
		map[string]string{"Cc": "stranger@example.org", "Authentication-Results": dmarcPass("example.com")}), nil)
	if mail.status != http.StatusAccepted {
		t.Fatalf("ingest %d %v", mail.status, mail.body)
	}
	conv := mail.str("conversation_id")
	bt.exec(t, "UPDATE conversations SET rating = 'good', rating_comment = 'Quick help', rated_at = now(), spam = true, latest_page_url = 'https://example.com/pricing', latest_page_title = 'Pricing', latest_page_at = now() WHERE id = $1", conv)
	bt.exec(t, "UPDATE contacts SET typed_name = 'Ayse Y.' WHERE id = $1", bt.contact)
	reply := bt.owner.upload("/v1/conversations/"+conv+"/messages", map[string]string{"kind": "message", "body": "We fixed it."},
		[]file{{"a:b.txt", "text/plain", []byte("one")}, {"A:B.txt", "text/plain", []byte("two")}})
	if reply.status != http.StatusCreated {
		t.Fatalf("reply %d %s", reply.status, reply.raw)
	}
	note := bt.owner.upload("/v1/conversations/"+conv+"/messages", map[string]string{"kind": "note", "body": "INTERNAL-NOTE"}, []file{{"internal.txt", "text/plain", []byte("NOTE-FILE")}})
	if note.status != http.StatusCreated {
		t.Fatalf("note %d %s", note.status, note.raw)
	}
	key.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "draft": true, "body": "DRAFT-TEXT"})
	bt.owner.expect(http.StatusCreated, "POST", "/v1/contacts/"+bt.contact+"/notes", map[string]any{"body": "CONTACT-NOTE"})
	trashed := bt.conversation(bt.owner)
	post(key, trashed, map[string]any{"kind": "message", "direction": "in", "body": "from the trash"})
	h.trashBySQL(bt.ws, trashed)

	friend := bt.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Friend", "emails": []string{"friend@example.org"}}).str("id")
	theirs := bt.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": bt.inbox, "contact_id": friend, "subject": "FRIEND-SUBJECT"}).str("id")
	post(key, theirs, map[string]any{"kind": "message", "direction": "in", "body": "FRIEND-TEXT"})
	joined := post(key, theirs, map[string]any{"kind": "message", "direction": "in", "body": "I was copied"})
	bt.exec(t, "UPDATE messages SET author_contact_id = $2 WHERE id = $1", joined, bt.contact)

	memberID := bt.agentID
	mine := bt.agent.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Mine", "slug": unique("mine"), "owner_member_id": memberID}).body["inbox"].(map[string]any)["id"].(string)
	private := unique("me") + "@example.com"
	bt.agent.expect(http.StatusCreated, "POST", "/v1/inboxes/"+mine+"/channels", map[string]any{"kind": "email", "name": "My mail", "email": map[string]any{"address": private}})
	if r := h.ingest(private, mailWithFile("ayse@example.com", private, "PRIVATE-SUBJECT", newMessageID(), "PRIVATE-TEXT", "private.txt", "PRIVATE-FILE",
		map[string]string{"Authentication-Results": dmarcPass("example.com")}), nil); r.status != http.StatusAccepted {
		t.Fatalf("ingest %d %v", r.status, r.body)
	}

	bt.subscribe(t, "ayse@example.com", "friend@example.org")
	bt.exec(t, "INSERT INTO email_suppressions (workspace_id, email, reason, created_at) VALUES ($1, 'ayse@example.com', 'bounce', now()), ($1, 'friend@example.org', 'bounce', now())", bt.ws)
	broadcast := bt.draft(t, nil)
	bt.exec(t, `INSERT INTO broadcast_deliveries (id, workspace_id, broadcast_id, contact_id, list_id, email, email_token, header_message_id, state, sent_at, clicked_at, created_at)
		VALUES (gen_random_uuid(), $1, $2, $3, $4, 'ayse@example.com', translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 24), '0189', 'ghij'), '<' || gen_random_uuid() || '@x>', 'sent', now(), now(), now())`, bt.ws, broadcast, bt.contact, bt.list)
	bt.exec(t, "INSERT INTO triggered_enrollments (workspace_id, broadcast_id, contact_id, triggered_at, source, created_at, updated_at) VALUES ($1, $2, $3, now(), 'trigger', now(), now())", bt.ws, broadcast, bt.contact)
	bt.exec(t, `INSERT INTO push_devices (id, workspace_id, channel_id, contact_id, platform, token, app_id, created_at, updated_at)
		VALUES (gen_random_uuid(), $1, $2, $3, 'ios', 'PUSH-TOKEN', 'com.example.app', now(), now())`, bt.ws, bt.emailChannel, bt.contact)
	bt.exec(t, `INSERT INTO contact_sessions (id, workspace_id, channel_id, inbox_id, contact_id, token_hash, identified, created_at, expires_at, last_seen_at, client_info)
		VALUES (gen_random_uuid(), $1, $2, $3, $4, decode(md5(gen_random_uuid()::text), 'hex'), true, now(), now(), now(), '{"os": "iOS"}')`, bt.ws, bt.emailChannel, bt.inbox, bt.contact)

	id, _ := finishedExport(h, bt.owner, bt.ws, bt.contact, nil)
	a := openExport(t, bt.owner, bt.contact, id)

	contact := a.json("contact.json")
	if contact["name"] != "Ayşe Yılmaz" || contact["emails"].([]any)[0] != "ayse@example.com" || contact["blocked"] != false || contact["typed_name"] != "Ayse Y." {
		t.Fatalf("contact %s", a.files["contact.json"])
	}
	c := a.json("conversations/" + conv + ".json")
	if c["subject"] != "Broken invoice" || c["rating"] != "good" || c["rating_comment"] != "Quick help" || c["spam"] != true || c["channel"] != "email" ||
		c["latest_page_url"] != "https://example.com/pricing" || c["latest_page_title"] != "Pricing" || c["latest_page_at"] == nil {
		t.Fatalf("conversation %s", a.files["conversations/"+conv+".json"])
	}
	ms := a.list("conversations/"+conv+".json", "messages")
	if len(ms) != 2 || ms[0]["author"] != "contact" || ms[1]["author"] != "member" || ms[1]["text"] != "We fixed it." || !strings.Contains(ms[0]["text"].(string), "<wrong> & late") {
		t.Fatalf("messages %v", ms)
	}
	if e := ms[0]["email"].(map[string]any); e["from"] != "ayse@example.com" || e["to"] != nil || e["cc"] != nil {
		t.Fatalf("e-mail %v", e)
	}
	invoice := ms[0]["attachments"].([]any)[0].(map[string]any)["file"].(string)
	if !strings.HasPrefix(invoice, "attachments/"+mail.str("message_id")+"/") || strings.Contains(invoice, "..") || !strings.Contains(string(a.files[invoice]), "INVOICE-CONTENT") {
		t.Fatalf("attachment %q in %v", invoice, a.files)
	}
	var contents []string
	for _, f := range ms[1]["attachments"].([]any) {
		contents = append(contents, string(a.files[f.(map[string]any)["file"].(string)]))
	}
	slices.Sort(contents)
	if !slices.Equal(contents, []string{"one", "two"}) {
		t.Fatalf("files whose names clash %v", contents)
	}
	if tr := a.json("conversations/" + trashed + ".json"); tr["trashed_at"] == nil {
		t.Fatalf("trashed conversation %v", tr)
	}
	if p := a.list("participations.json", "items"); len(p) != 1 || p[0]["text"] != "I was copied" || p[0]["conversation_id"] != theirs || p[0]["author"] != "contact" {
		t.Fatalf("participations %v", p)
	}
	for name, member := range map[string]string{"subscriptions.json": "items", "consent.json": "items", "suppressions.json": "addresses", "mailings.json": "items"} {
		if rows := a.list(name, member); len(rows) != 1 || rows[0]["email"] != "ayse@example.com" {
			t.Errorf("%s %v", name, rows)
		}
	}
	if m := a.list("mailings.json", "items")[0]; m["state"] != "sent" || m["clicked_at"] == nil || m["broadcast"] == "" {
		t.Errorf("mailing %v", m)
	}
	if n := len(a.list("mailings.json", "triggered")); n != 1 {
		t.Errorf("%d enrollments", n)
	}
	if len(a.list("devices.json", "push_devices")) != 1 || len(a.list("devices.json", "sessions")) != 1 {
		t.Errorf("devices %s", a.files["devices.json"])
	}
	a.json("discussions.json")
	a.json("visits.json")

	ownerEmail := personEmail(bt.owner)
	for _, secret := range []string{"stranger@example.org", "friend@example.org", "FRIEND-", "PRIVATE-", "private.txt", "INTERNAL-NOTE", "NOTE-FILE", "internal.txt", "CONTACT-NOTE",
		"DRAFT-TEXT", "PUSH-TOKEN", "token_hash", ownerEmail, personEmail(bt.agent), address, "Authentication-Results"} {
		if in := a.has(secret); len(in) > 0 {
			t.Errorf("%q is in %v", secret, in)
		}
	}
	manifest := a.json("manifest.json")
	counts := manifest["counts"].(map[string]any)
	left := omissions(a)
	if manifest["format_version"] != float64(1) || counts["conversations"] != float64(2) || counts["messages"] != float64(3) || counts["attachments"] != float64(3) ||
		counts["participations"] != float64(1) || left["personal_mailbox_conversations"] != float64(1) {
		t.Fatalf("manifest %s", a.files["manifest.json"])
	}
	if _, ok := left["internal_notes"]; !ok || a.files["notes.json"] != nil {
		t.Fatalf("notes: %v", left)
	}

	id, _ = finishedExport(h, bt.owner, bt.ws, bt.contact, map[string]any{"include_internal_notes": true, "include_attachments": false})
	a = openExport(t, bt.owner, bt.contact, id)
	if n := a.list("notes.json", "contact_notes"); len(n) != 1 || n[0]["text"] != "CONTACT-NOTE" {
		t.Fatalf("contact notes %v", n)
	}
	if n := a.list("notes.json", "conversation_notes"); len(n) != 1 || n[0]["text"] != "INTERNAL-NOTE" || n[0]["conversation_id"] != conv {
		t.Fatalf("conversation notes %v", n)
	}
	for name := range a.files {
		if strings.HasPrefix(name, "attachments/") {
			t.Fatalf("%s without attachments", name)
		}
	}
	if len(a.has("internal.txt")) != 1 || len(a.has("PRIVATE-")) != 0 {
		t.Fatal("notes name their files, and private mail stays out")
	}
}

func TestContactDataExportVisitsAndDiscussions(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	site := consentProperty(t, tm)
	h.clock.Set(time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	send(h, site.key, "203.0.113.10", uaMac, consented("/pricing", pidAyse))
	identify(h, site.key, pidAyse, identity(h, site.secret, "u-1"))
	h.flushAnalytics()
	contact := contactBySub(h, tm.ws, site.inbox, "u-1")
	ctx := context.Background()
	var channel, discussion, opening string
	if err := h.st.Pool.QueryRow(ctx, `INSERT INTO channels (id, workspace_id, inbox_id, kind, name, created_at, updated_at)
		VALUES (gen_random_uuid(), $1, $2, 'chat', 'Docs', now(), now()) RETURNING id::text`, tm.ws, site.inbox).Scan(&channel); err != nil {
		t.Fatal(err)
	}
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO discussions (id, workspace_id, inbox_id, channel_id, page, title, opening_post_id, state, created_at, last_activity_at)
		VALUES (gen_random_uuid(), $1, $2, $3, '/guide', 'How to pay', gen_random_uuid(), 'published', now(), now()) RETURNING id::text, opening_post_id::text`,
		tm.ws, site.inbox, channel).Scan(&discussion, &opening); err != nil {
		t.Fatal(err)
	}
	for _, p := range []struct {
		id, body string
		contact  *string
		opening  bool
	}{{opening, "SOMEONE-ELSE", nil, true}, {uuid.New().String(), "My own answer", &contact, false}} {
		author := "anonymous"
		if p.contact != nil {
			author = "contact"
		}
		if _, err := tx.Exec(ctx, `INSERT INTO discussion_posts (id, workspace_id, discussion_id, opening, author_type, author_contact_id, body, state, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, 'published', now())`, p.id, tm.ws, discussion, p.opening, author, p.contact, p.body); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, "INSERT INTO discussion_votes (workspace_id, post_id, contact_id, created_at) VALUES ($1, $2, $3, now())", tm.ws, opening, contact); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	id, _ := finishedExport(h, tm.owner, tm.ws, contact, nil)
	a := openExport(t, tm.owner, contact, id)
	if v := a.list("visits.json", "items"); len(v) != 1 || v[0]["entry_page"] != "/pricing" {
		t.Fatalf("visits %v", v)
	}
	if p := a.list("discussions.json", "posts"); len(p) != 1 || p[0]["text"] != "My own answer" || p[0]["title"] != "How to pay" {
		t.Fatalf("posts %v", p)
	}
	if v := a.list("discussions.json", "votes"); len(v) != 1 || v[0]["post_id"] != opening {
		t.Fatalf("votes %v", v)
	}
	if in := a.has("SOMEONE-ELSE"); len(in) != 0 {
		t.Fatalf("someone else's post in %v", in)
	}
	if x := a.json("contact.json")["external_ids"].([]any); len(x) != 1 || x[0].(map[string]any)["external_id"] != "u-1" {
		t.Fatalf("external ids %v", x)
	}
}

func TestContactDataExportPermissionsLimitAndAudit(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.conversation(tm.owner)
	path := exportsPath(tm.contact)

	refused := func(status int, code, detail string, r response) {
		t.Helper()
		if r.status != status || r.str("code") != code || r.str("detail") != detail {
			t.Fatalf("got %d %s, want %d %s %q", r.status, r.raw, status, code, detail)
		}
	}
	id := requestExport(tm.owner, tm.contact, map[string]any{"include_internal_notes": true})
	limited := h.client()
	limited.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{
		"name": "limited", "scopes": []string{"contacts:read", "conversations:read"}, "inbox_ids": []string{tm.inbox}}).str("secret")
	for _, op := range [][2]string{{"POST", path}, {"GET", path}, {"GET", path + "/" + id}, {"DELETE", path + "/" + id}, {"GET", path + "/" + id + "/download"}} {
		refused(http.StatusForbidden, "forbidden", "your role does not allow this", tm.agent.do(op[0], op[1], nil))
		refused(http.StatusForbidden, "forbidden", "your role does not allow this", limited.do(op[0], op[1], nil))
		refused(http.StatusForbidden, "insufficient_scope", "the API key or token lacks the scope conversations:read", keyClient(h, tm.owner, "contacts:read").do(op[0], op[1], nil))
		refused(http.StatusNotFound, "not_found", "no such contact", other.owner.do(op[0], op[1], nil))
		h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", op[0], op[1], nil)
	}
	otherExport := exportsPath(other.contact) + "/" + id
	for _, op := range [][2]string{{"GET", otherExport}, {"DELETE", otherExport}, {"GET", otherExport + "/download"}} {
		refused(http.StatusNotFound, "not_found", "no such export", other.owner.do(op[0], op[1], nil))
	}
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Second"}).str("id")
	refused(http.StatusNotFound, "not_found", "no such export", tm.owner.do("GET", exportsPath(second)+"/"+id, nil))
	refused(http.StatusConflict, "export_not_ready", "the export has not finished", tm.owner.do("GET", path+"/"+id+"/download", nil))

	full := keyClient(h, tm.owner, "contacts:read", "conversations:read")
	h.clock.Advance(time.Second)
	byKey := requestExport(full, tm.contact, map[string]any{})
	h.clock.Advance(time.Second)
	third := requestExport(tm.owner, second, nil)
	busy := tm.owner.do("POST", path, nil)
	refused(http.StatusTooManyRequests, "rate_limited", "this workspace already runs three exports; wait for one to finish", busy)
	if busy.header.Get("Retry-After") != "30" {
		t.Fatalf("Retry-After %q", busy.header.Get("Retry-After"))
	}
	requestExport(other.owner, other.contact, nil)
	if n := len(h.jobs("contact_data_export", tm.ws)); n != 3 {
		t.Fatalf("%d jobs", n)
	}

	listed := tm.owner.expect(http.StatusOK, "GET", path, nil).body["items"].([]any)
	if len(listed) != 2 || listed[0].(map[string]any)["id"] != byKey || listed[0].(map[string]any)["created_by"] != nil ||
		listed[1].(map[string]any)["created_by"] != tm.ownerMemberID(t) || listed[1].(map[string]any)["include_internal_notes"] != true ||
		listed[0].(map[string]any)["include_attachments"] != true || listed[1].(map[string]any)["status"] != "queued" || listed[1].(map[string]any)["download_url"] != nil {
		t.Fatalf("list %v", listed)
	}

	runContactExport(h, tm.ws, id)
	openExport(t, full, tm.contact, id)
	openExport(t, tm.owner, tm.contact, id)
	if status, _, _ := download(other.owner, path+"/"+id+"/download?workspace_id="+other.ws); status != http.StatusNotFound {
		t.Fatalf("another workspace downloads with %d", status)
	}
	created, downloaded := actionEntries(t, tm.owner, "contact.data_export_created"), actionEntries(t, tm.owner, "contact.data_downloaded")
	if len(created) != 3 || len(downloaded) != 2 || targetOf(downloaded[0])["id"] != tm.contact || targetOf(downloaded[0])["type"] != "contact" ||
		detailsOf(created[2])["include_internal_notes"] != true || targetOf(created[0])["id"] != second {
		t.Fatalf("audit %v %v", created, downloaded)
	}

	key := exportKeyOf(h, id)
	tm.owner.expect(http.StatusNoContent, "DELETE", path+"/"+id, nil)
	h.runStorageDeletes(tm.ws)
	refused(http.StatusNotFound, "not_found", "no such export", tm.owner.do("DELETE", path+"/"+id, nil))
	if h.stored(key) {
		t.Fatal("the deleted export's file is left")
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", exportsPath(second)+"/"+third, nil)
	runContactExport(h, tm.ws, third)

	_, hidden := personalMailboxWithMail(t, h, tm.agent, tm.agentID)
	var private string
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT contact_id::text FROM conversations WHERE id = $1", hidden).Scan(&private); err != nil {
		t.Fatal(err)
	}
	refused(http.StatusNotFound, "not_found", "no such contact", tm.owner.do("POST", exportsPath(private), nil))
}

func TestContactDataExportTooLargeAndExpiry(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	path := exportsPath(tm.contact)
	restore := api.SetMaxContactDataExportBytes(300)
	big, bigKey := finishedExport(h, tm.owner, tm.ws, tm.contact, nil)
	restore()
	if r := tm.owner.expect(http.StatusOK, "GET", path+"/"+big, nil); r.str("status") != "failed" || r.str("error") != "too_large" || r.body["finished_at"] == nil || r.body["download_url"] != nil {
		t.Fatalf("too large %s", r.raw)
	}
	if h.stored(bigKey) {
		t.Fatal("a failed export left a file")
	}
	tm.owner.expectProblem(http.StatusConflict, "export_not_ready", "GET", path+"/"+big+"/download", nil)

	id, key := finishedExport(h, tm.owner, tm.ws, tm.contact, nil)
	h.clock.Advance(6 * 24 * time.Hour)
	if err := h.srv.CleanWorkspaceContactDataExports(context.Background(), uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	h.runStorageDeletes(tm.ws)
	openExport(t, tm.owner, tm.contact, id)

	h.clock.Advance(24*time.Hour + time.Minute)
	for _, op := range []string{"", "/download"} {
		if r := tm.owner.do("GET", path+"/"+id+op, nil); r.status != http.StatusNotFound || r.str("detail") != "no such export" {
			t.Fatalf("expired %s: %d %s", op, r.status, r.raw)
		}
	}
	if n := len(tm.owner.expect(http.StatusOK, "GET", path, nil).body["items"].([]any)); n != 0 {
		t.Fatalf("%d expired exports listed", n)
	}
	if err := h.srv.CleanWorkspaceContactDataExports(context.Background(), uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	h.runStorageDeletes(tm.ws)
	if n := h.count("SELECT count(*) FROM contact_data_exports WHERE workspace_id = $1", tm.ws); n != 0 || h.stored(key) {
		t.Fatalf("%d rows left after expiry, file %v", n, h.stored(key))
	}
}

func TestContactDataExportWithoutItsJobIsFailed(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	path := exportsPath(tm.contact)
	done, _ := finishedExport(h, tm.owner, tm.ws, tm.contact, nil)
	lost := map[string]string{}
	for _, status := range []string{"queued", "running", "running"} {
		id := requestExport(tm.owner, tm.contact, nil)
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE contact_data_exports SET status = $2 WHERE id = $1", id, status); err != nil {
			t.Fatal(err)
		}
		lost[id] = status
	}
	for _, j := range h.jobs("contact_data_export", tm.ws) {
		h.dropJob(j.id)
	}
	clean := func() {
		t.Helper()
		if err := h.srv.CleanWorkspaceContactDataExports(context.Background(), uuid.MustParse(tm.ws)); err != nil {
			t.Fatal(err)
		}
	}
	h.clock.Advance(11 * time.Hour)
	clean()
	for id, status := range lost {
		if r := tm.owner.expect(http.StatusOK, "GET", path+"/"+id, nil); r.str("status") != status {
			t.Fatalf("a job may still run: %s", r.raw)
		}
	}
	tm.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", path, nil)
	h.clock.Advance(time.Hour + time.Minute)
	clean()
	for id := range lost {
		if r := tm.owner.expect(http.StatusOK, "GET", path+"/"+id, nil); r.str("status") != "failed" || r.str("error") != "internal" || r.body["finished_at"] == nil {
			t.Fatalf("after 12 hours: %s", r.raw)
		}
	}
	openExport(t, tm.owner, tm.contact, done)
	requestExport(tm.owner, tm.contact, nil)
}

func TestContactDataExportGoesWithItsContent(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	key := ct.apiKey(h)
	untouched := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Untouched"}).str("id")
	_, untouchedKey := finishedExport(h, ct.owner, ct.ws, untouched, nil)
	gone := func(what, id, file string) {
		t.Helper()
		h.runStorageDeletes(ct.ws)
		if n := h.count("SELECT count(*) FROM contact_data_exports WHERE id = $1", id); n != 0 || h.stored(file) {
			t.Fatalf("%s: %d rows, file %v", what, n, h.stored(file))
		}
		if !h.stored(untouchedKey) {
			t.Fatalf("%s took another contact's export", what)
		}
	}

	conv := ct.conversation(ct.owner)
	msg := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "My card is 1234"})
	joiner := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Joiner"}).str("id")
	joined := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "I joined"})
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE messages SET author_contact_id = $2 WHERE id = $1", joined, joiner); err != nil {
		t.Fatal(err)
	}
	id, file := finishedExport(h, ct.owner, ct.ws, ct.contact, nil)
	joinerID, joinerFile := finishedExport(h, ct.owner, ct.ws, joiner, nil)
	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+msg+"/redact", nil)
	gone("redaction", id, file)
	gone("redaction, for someone who wrote there", joinerID, joinerFile)
	id, file = finishedExport(h, ct.owner, ct.ws, ct.contact, nil)
	a := openExport(t, ct.owner, ct.contact, id)
	if m := a.list("conversations/"+conv+".json", "messages")[0]; m["text"] != "" || m["redacted_at"] == nil || len(a.has("card is 1234")) != 0 {
		t.Fatalf("redacted message %v", m)
	}

	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
	if !h.stored(file) {
		t.Fatal("moving a conversation to the trash took the export")
	}
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/delete", map[string]any{"ids": []string{conv}})
	gone("deleting a conversation for good", id, file)

	source := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Source"}).str("id")
	id, file = finishedExport(h, ct.owner, ct.ws, source, nil)
	target, targetFile := finishedExport(h, ct.owner, ct.ws, ct.contact, nil)
	ct.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+ct.contact+"/merge", map[string]any{"source_id": source})
	gone("merge", id, file)
	openExport(t, ct.owner, ct.contact, target)

	visitor := ct.session(h, map[string]any{})
	id, file = finishedExport(h, ct.owner, ct.ws, visitor.contactID, nil)
	ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": visitor.visitor})
	if n := h.count("SELECT count(*) FROM contacts WHERE id = $1", visitor.contactID); n == 0 {
		gone("the widget's merge", id, file)
	} else {
		second := ct.session(h, map[string]any{})
		id, file = finishedExport(h, ct.owner, ct.ws, second.contactID, nil)
		ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": second.visitor})
		gone("the widget's merge", id, file)
	}

	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+ct.contact, nil)
	gone("contact deletion", target, targetFile)

	lost := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Lost"}).str("id")
	id, file = finishedExport(h, ct.owner, ct.ws, lost, nil)
	if _, err := h.st.Pool.Exec(context.Background(), "DELETE FROM contacts WHERE id = $1", lost); err != nil {
		t.Fatal(err)
	}
	if err := h.srv.CleanWorkspaceContactDataExports(context.Background(), uuid.MustParse(ct.ws)); err != nil {
		t.Fatal(err)
	}
	gone("a contact deleted elsewhere", id, file)

	ws := uuid.MustParse(ct.ws)
	name := ct.owner.expect(http.StatusOK, "GET", "/v1/workspace", nil).str("name")
	ct.owner.expect(http.StatusAccepted, "DELETE", "/v1/workspace", map[string]any{"name": name})
	if p, err := h.srv.PurgeWorkspace(context.Background(), ws, time.Minute); err != nil || !p.Done {
		t.Fatalf("purge %+v %v", p, err)
	}
	h.runStorageDeletes(ct.ws)
	if h.stored(untouchedKey) {
		t.Fatal("the workspace's export outlives it")
	}
}

func TestContactDataExportGoesWithAnotherWriter(t *testing.T) {
	t.Parallel()
	hook := &putHook{}
	h := newHarnessWith(t, func(d *api.Deps) {
		hook.Storage = d.Storage
		d.Storage = hook
	})
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	untouched := tm.newContact(map[string]any{"name": "Untouched"})
	_, untouchedFile := finishedExport(h, tm.owner, tm.ws, untouched, nil)
	conv := tm.conversation(tm.owner)
	writer := func(text string) string {
		t.Helper()
		id := tm.newContact(map[string]any{"name": "Writer"})
		msg := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": text})
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE messages SET author_contact_id = $2 WHERE id = $1", msg, id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	gone := func(what, id, file string) {
		t.Helper()
		h.runStorageDeletes(tm.ws)
		if n := h.count("SELECT count(*) FROM contact_data_exports WHERE id = $1", id); n != 0 || file == "" || h.stored(file) {
			t.Fatalf("%s: %d rows, file %q", what, n, file)
		}
		if !h.stored(untouchedFile) {
			t.Fatalf("%s took another contact's export", what)
		}
	}

	first, second := writer("My card is 1234"), writer("My card is 5678")
	id, file := finishedExport(h, tm.owner, tm.ws, tm.contact, nil)
	if a := openExport(t, tm.owner, tm.contact, id); len(a.has("1234")) == 0 {
		t.Fatal("the export does not hold the other writer's message")
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+first, nil)
	gone("deleting someone who wrote there", id, file)

	id, file = requestExport(tm.owner, tm.contact, nil), ""
	hook.before = func(key string) {
		file = key
		tm.owner.expect(http.StatusOK, "POST", "/v1/contacts/delete", map[string]any{"ids": []string{second}, "confirm_count": 1})
	}
	runContactExport(h, tm.ws, id)
	hook.before = nil
	gone("deleting someone who wrote there while the export runs", id, file)

	id, _ = finishedExport(h, tm.owner, tm.ws, tm.contact, nil)
	if a := openExport(t, tm.owner, tm.contact, id); len(a.has("My card is 1234")) != 0 || len(a.has("My card is 5678")) != 0 {
		t.Fatal("a new export holds a deleted contact's message")
	}
}

type putHook struct {
	storage.Storage
	before func(key string)
	after  func() error
	open   func()
}

func (p *putHook) Open(ctx context.Context, key string) (io.ReadCloser, error) {
	if p.open != nil {
		p.open()
	}
	return p.Storage.Open(ctx, key)
}

func (p *putHook) Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error {
	if p.before != nil && strings.HasPrefix(key, "contact-exports/") {
		p.before(key)
	}
	if err := p.Storage.Put(ctx, key, r, size, contentType); err != nil || p.after == nil || !strings.HasPrefix(key, "contact-exports/") {
		return err
	}
	return p.after()
}

func hookedHarness(t *testing.T) (*harness, *putHook) {
	t.Helper()
	hook := &putHook{}
	return newHarnessWith(t, func(d *api.Deps) {
		hook.Storage = d.Storage
		d.Storage = hook
	}), hook
}

func TestContactDataExportFileNeverOutlivesItsRow(t *testing.T) {
	t.Parallel()
	h, hook := hookedHarness(t)
	tm := newTeam(t, h)
	ws := uuid.MustParse(tm.ws)
	var file string
	run := func(ctx context.Context, name string, after func() error) error {
		t.Helper()
		contact := tm.newContact(map[string]any{"name": name})
		id := requestExport(tm.owner, contact, nil)
		hook.before = func(key string) {
			file = key
			tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+contact, nil)
			h.runStorageDeletes(tm.ws)
		}
		hook.after = after
		defer func() { hook.before, hook.after = nil, nil }()
		return h.srv.RunContactDataExport(ctx, ws, uuid.MustParse(id))
	}
	sweep := func() {
		t.Helper()
		for _, j := range h.jobs("contact_data_export_sweep", tm.ws) {
			var a api.ContactDataExportSweepArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				t.Fatal(err)
			}
			if err := h.srv.SweepContactDataExport(context.Background(), a.WorkspaceID, a.ExportID); err != nil {
				t.Fatal(err)
			}
			h.dropJob(j.id)
		}
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := run(ctx, "Finish fails", func() error { cancel(); return nil }); err == nil {
		t.Fatal("a run that could not finish reports success")
	}
	if file == "" || h.stored(file) {
		t.Fatalf("the file of a run that could not finish stays: %q", file)
	}

	if err := run(context.Background(), "Stops", func() error { return errors.New("stopped") }); err == nil {
		t.Fatal("a run that stopped reports success")
	}
	if !h.stored(file) {
		t.Fatal("the file was not stored")
	}
	_, kept := finishedExport(h, tm.owner, tm.ws, tm.contact, nil)
	sweep()
	if h.stored(file) || !h.stored(kept) {
		t.Fatalf("after the sweep: the file without a row %v, the one with a row %v", h.stored(file), h.stored(kept))
	}
}

func TestContactDataExportTooLargeIsRecordedOrRetried(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	id := requestExport(tm.owner, tm.contact, nil)
	t.Cleanup(api.SetMaxContactDataExportBytes(300))
	ctx := context.Background()
	exec := func(sql string) {
		t.Helper()
		if _, err := h.st.Pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	name := "refuse_" + strings.ReplaceAll(id, "-", "")
	exec("CREATE FUNCTION " + name + "() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$")
	t.Cleanup(func() { _, _ = h.st.Pool.Exec(ctx, "DROP FUNCTION IF EXISTS "+name+" CASCADE") })
	exec("CREATE TRIGGER " + name + " BEFORE UPDATE ON contact_data_exports FOR EACH ROW WHEN (NEW.status = 'failed' AND NEW.id = '" + id + "') EXECUTE FUNCTION " + name + "()")
	if err := h.srv.RunContactDataExport(ctx, uuid.MustParse(tm.ws), uuid.MustParse(id)); err == nil {
		t.Fatal("the job ends while its export still runs")
	}
	exec("DROP FUNCTION " + name + " CASCADE")
	runContactExport(h, tm.ws, id)
	if r := tm.owner.expect(http.StatusOK, "GET", exportsPath(tm.contact)+"/"+id, nil); r.str("status") != "failed" || r.str("error") != "too_large" {
		t.Fatalf("export %s", r.raw)
	}
}

func TestContactDataExportFileNamesFitOnDisk(t *testing.T) {
	used, seen := map[string]bool{}, map[string]bool{}
	id := uuid.New()
	for _, name := range []string{strings.Repeat("界", 84) + ".a", strings.Repeat("界", 84) + ".a", strings.Repeat("𝕏", 63) + "." + strings.Repeat("界", 19), "a.txt", "a.txt"} {
		p := api.ExportedFilePath(used, id, name)
		base := p[strings.LastIndex(p, "/")+1:]
		if len(base) > 255 || !utf8.ValidString(base) || seen[p] {
			t.Fatalf("%q becomes %d bytes: %q", name, len(base), base)
		}
		seen[p] = true
	}
	if !seen["attachments/"+id.String()+"/a.txt"] || !seen["attachments/"+id.String()+"/a-2.txt"] {
		t.Fatalf("names %v", seen)
	}
}

func TestContactDataExportLeavesOutWhatMovesToAPersonalMailbox(t *testing.T) {
	t.Parallel()
	h, hook := hookedHarness(t)
	et := newEmailTeam(t, h, false)
	pm := et.personalMailbox(h)
	var convs []string
	var contact string
	for _, text := range []string{"FIRST-TEXT", "SECOND-TEXT"} {
		from := "mover@example.org"
		r := h.ingest(et.address, mailWithFile(from, et.address, text, newMessageID(), text, "a.txt", text, nil), nil)
		if r.status != http.StatusAccepted {
			t.Fatalf("ingest %d %v", r.status, r.body)
		}
		convs = append(convs, r.str("conversation_id"))
		contact = et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+r.str("conversation_id"), nil).str("contact_id")
		h.clock.Advance(time.Second)
	}
	hook.open = func() {
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE conversations SET inbox_id = $2, channel_id = NULL WHERE id = $1", convs[1], pm.inbox); err != nil {
			t.Error(err)
		}
	}
	id, _ := finishedExport(h, et.owner, et.ws, contact, nil)
	hook.open = nil
	a := openExport(t, et.owner, contact, id)
	if len(a.has("FIRST-TEXT")) == 0 {
		t.Fatal("the export does not hold the conversation that stayed")
	}
	if ms := a.list("conversations/"+convs[1]+".json", "messages"); len(ms) != 0 {
		t.Fatalf("messages read from a personal mailbox: %v", ms)
	}
}

func TestContactDataExportRacingARedaction(t *testing.T) {
	t.Parallel()
	hook := &putHook{}
	h := newHarnessWith(t, func(d *api.Deps) {
		hook.Storage = d.Storage
		d.Storage = hook
	})
	tm := newTeam(t, h)
	conv := tm.conversation(tm.owner)
	msg := post(tm.apiKey(h), conv, map[string]any{"kind": "message", "direction": "in", "body": "My card is 1234"})
	id := requestExport(tm.owner, tm.contact, nil)
	var file string
	hook.before = func(key string) {
		file = key
		tm.owner.expect(http.StatusOK, "POST", "/v1/messages/"+msg+"/redact", nil)
		h.runStorageDeletes(tm.ws)
	}
	runContactExport(h, tm.ws, id)
	if file == "" || h.stored(file) {
		t.Fatalf("a file written after its export was deleted stays: %q", file)
	}

	ctx := context.Background()
	hook.before = nil
	id = requestExport(tm.owner, tm.contact, nil)
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if err := h.st.Queries.WithTx(tx).ShareLockContactDataExportReads(ctx, uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- h.srv.RunContactDataExport(ctx, uuid.MustParse(tm.ws), uuid.MustParse(id)) }()
	select {
	case err := <-done:
		t.Fatalf("the job did not wait for a redaction in progress: %v", err)
	case <-time.After(300 * time.Millisecond):
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	openExport(t, tm.owner, tm.contact, id)
}
