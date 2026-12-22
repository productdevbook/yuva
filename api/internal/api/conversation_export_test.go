package api_test

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

const bulkExports = "/v1/conversation-exports"

func runConversationExport(h *harness, ws, id string) {
	h.t.Helper()
	if err := h.srv.RunConversationExport(context.Background(), uuid.MustParse(ws), uuid.MustParse(id)); err != nil {
		h.t.Fatal(err)
	}
}

func conversationExport(h *harness, c *client, ws string, body map[string]any) string {
	h.t.Helper()
	h.clock.Advance(5 * time.Hour)
	id := c.expect(http.StatusAccepted, "POST", bulkExports, body).str("id")
	runConversationExport(h, ws, id)
	return id
}

func conversationExportFile(h *harness, id string) string {
	h.t.Helper()
	var key string
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT storage_key FROM conversation_exports WHERE id = $1", id).Scan(&key); err != nil {
		h.t.Fatal(err)
	}
	return key
}

func openConversationExport(t *testing.T, c *client, ws, id string) map[string][]byte {
	t.Helper()
	done := c.expect(http.StatusOK, "GET", bulkExports+"/"+id, nil)
	status, ctype, body := download(c, bulkExports+"/"+id+"/download?workspace_id="+ws)
	if done.str("state") != "done" || status != http.StatusOK || ctype != "application/zip" || done.body["size_bytes"] != float64(len(body)) {
		t.Fatalf("export %s, download %d %s of %d bytes", done.raw, status, ctype, len(body))
	}
	z, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	out := map[string][]byte{}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		if out[f.Name], err = io.ReadAll(r); err != nil {
			t.Fatal(err)
		}
		r.Close()
	}
	return out
}

func exportedLines(t *testing.T, files map[string][]byte) map[string]map[string]any {
	t.Helper()
	raw, ok := files["conversations.ndjson"]
	if !ok || len(files) != 1 {
		t.Fatalf("files %v", files)
	}
	out := map[string]map[string]any{}
	for line := range strings.Lines(string(raw)) {
		var c map[string]any
		if err := json.Unmarshal([]byte(line), &c); err != nil {
			t.Fatalf("%v in %s", err, line)
		}
		out[c["id"].(string)] = c
	}
	return out
}

func exportedMessages(c map[string]any) []map[string]any {
	var out []map[string]any
	for _, m := range c["messages"].([]any) {
		out = append(out, m.(map[string]any))
	}
	return out
}

func exportedRows(t *testing.T, raw []byte) []map[string]string {
	t.Helper()
	rows, err := csv.NewReader(bytes.NewReader(raw)).ReadAll()
	if err != nil || len(rows) == 0 {
		t.Fatalf("csv %v %s", err, raw)
	}
	var out []map[string]string
	for _, r := range rows[1:] {
		m := map[string]string{}
		for i, name := range rows[0] {
			m[name] = r[i]
		}
		out = append(out, m)
	}
	return out
}

func TestConversationExportContents(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	start := func(subject string) string {
		return tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": tm.contact, "subject": subject}).str("id")
	}

	conv := start("=1+1")
	label := tm.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "billing", "color": "#FF0000"}).str("id")
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"labels": []string{label}, "priority": "high", "assignee_id": tm.agentID})
	asked := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "Where <is> \"it\"?\nThanks"})
	h.clock.Advance(time.Second)
	sent := tm.owner.upload("/v1/conversations/"+conv+"/messages", map[string]string{"kind": "message", "body": "-SUM(A1)"}, []file{{"price list.txt", "text/plain", []byte("ATTACHED BYTES")}})
	if sent.status != http.StatusCreated {
		t.Fatalf("reply %d %s", sent.status, sent.raw)
	}
	attachment := sent.body["attachments"].([]any)[0].(map[string]any)["id"].(string)
	post(tm.owner, conv, map[string]any{"kind": "note", "body": "SECRET NOTE"})
	post(tm.owner, conv, map[string]any{"kind": "message", "body": "SECRET DRAFT", "draft": true})
	redacted := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "SECRET CARD"})
	tm.owner.expect(http.StatusOK, "POST", "/v1/messages/"+redacted+"/redact", nil)

	trashed, empty := start("SECRET TRASH"), start("Empty")
	spam := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": tm.newContact(map[string]any{"name": "Spammer"}), "subject": "SECRET SPAM"}).str("id")
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+spam, map[string]any{"spam": true})
	tm.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+trashed, nil)
	mailbox, private := personalMailboxWithMail(t, h, tm.owner, tm.ownerMemberID(t))
	tm.owner.expectProblem(http.StatusConflict, "personal_mailbox", "POST", bulkExports, map[string]any{"format": "json", "inbox_id": mailbox})

	id := conversationExport(h, tm.owner, tm.ws, map[string]any{"format": "json"})
	files := openConversationExport(t, tm.owner, tm.ws, id)
	if bytes.Contains(files["conversations.ndjson"], []byte("SECRET")) || bytes.Contains(files["conversations.ndjson"], []byte("ATTACHED BYTES")) {
		t.Fatalf("left out content is in %s", files["conversations.ndjson"])
	}
	got := exportedLines(t, files)
	if len(got) != 2 || got[conv] == nil || got[empty] == nil || got[private] != nil {
		t.Fatalf("exported %v", got)
	}
	c := got[conv]
	if c["subject"] != "=1+1" || c["number"] == nil || c["inbox_id"] != tm.inbox || c["inbox"] != "Support" || c["priority"] != "high" ||
		c["contact"].(map[string]any)["name"] != "Ayşe Yılmaz" || c["contact"].(map[string]any)["emails"].([]any)[0] != "ayse@example.com" ||
		c["assignee"].(map[string]any)["id"] != tm.agentID || c["labels"].([]any)[0] != "billing" {
		t.Fatalf("conversation %v", c)
	}
	msgs := exportedMessages(c)
	if len(msgs) != 3 || msgs[0]["id"] != asked || msgs[0]["text"] != "Where <is> \"it\"?\nThanks" || msgs[0]["direction"] != "in" ||
		msgs[1]["author"].(map[string]any)["type"] != "member" || msgs[2]["id"] != redacted || msgs[2]["text"] != "" || msgs[2]["redacted_at"] == nil {
		t.Fatalf("messages %v", msgs)
	}
	ref := msgs[1]["attachments"].([]any)[0].(map[string]any)
	if ref["id"] != attachment || ref["filename"] != "price list.txt" || ref["size_bytes"] != 14.0 || ref["path"] != "/v1/attachments/"+attachment {
		t.Fatalf("attachment %v", ref)
	}
	if status, _, body := download(tm.owner, ref["path"].(string)); status != http.StatusOK || string(body) != "ATTACHED BYTES" {
		t.Fatalf("the path answers %d %s", status, body)
	}
	if m := exportedMessages(got[empty]); len(m) != 0 {
		t.Fatalf("empty conversation %v", m)
	}
	if r := tm.owner.expect(http.StatusOK, "GET", bulkExports+"/"+id, nil); r.body["conversations"] != 2.0 || r.body["messages"] != 3.0 || r.body["include_notes"] != false || r.str("format") != "json" {
		t.Fatalf("counts %s", r.raw)
	}

	id = conversationExport(h, tm.owner, tm.ws, map[string]any{"format": "csv", "include_notes": true})
	files = openConversationExport(t, tm.owner, tm.ws, id)
	if len(files) != 2 || !bytes.Contains(files["conversations.csv"], []byte(`"'=1+1"`)) || !bytes.Contains(files["messages.csv"], []byte(`"'-SUM(A1)"`)) {
		t.Fatalf("formulas are not defused: %s %s", files["conversations.csv"], files["messages.csv"])
	}
	convs, rows := exportedRows(t, files["conversations.csv"]), exportedRows(t, files["messages.csv"])
	if len(convs) != 2 || convs[0]["id"] != conv || convs[0]["labels"] != "billing" || convs[0]["contact_emails"] != "ayse@example.com" || convs[0]["assignee_id"] != tm.agentID {
		t.Fatalf("conversations.csv %v", convs)
	}
	if len(rows) != 4 || rows[0]["conversation_id"] != conv || rows[0]["conversation_number"] != convs[0]["number"] || rows[2]["kind"] != "note" ||
		rows[2]["text"] != "SECRET NOTE" || !strings.Contains(rows[1]["attachments"], attachment) || rows[3]["text"] != "" || rows[3]["redacted_at"] == "" {
		t.Fatalf("messages.csv %v", rows)
	}
}

func TestConversationExportFilters(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	other := tm.newContact(map[string]any{"name": "Other"})
	start := func(inbox, contact string) string {
		return tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": inbox, "contact_id": contact}).str("id")
	}
	export := func(body map[string]any) []string {
		t.Helper()
		body["format"] = "json"
		id := conversationExport(h, tm.owner, tm.ws, body)
		got := exportedLines(t, openConversationExport(t, tm.owner, tm.ws, id))
		var ids []string
		for k := range got {
			ids = append(ids, k)
		}
		slices.Sort(ids)
		return ids
	}
	want := func(what string, got []string, ids ...string) {
		t.Helper()
		slices.Sort(ids)
		if !slices.Equal(got, ids) {
			t.Fatalf("%s: %v, want %v", what, got, ids)
		}
	}

	old := start(tm.inbox, tm.contact)
	post(key, old, map[string]any{"kind": "message", "direction": "in", "body": "first"})
	quiet := start(tm.inbox, other)
	h.clock.Advance(time.Hour)
	since := h.clock.Now()
	h.clock.Advance(time.Hour)
	post(key, old, map[string]any{"kind": "message", "direction": "in", "body": "again"})
	noted := start(second, other)
	post(key, noted, map[string]any{"kind": "message", "direction": "in", "body": "inside"})
	h.clock.Advance(time.Hour)
	until := h.clock.Now()
	h.clock.Advance(time.Hour)
	late := start(second, tm.contact)
	post(tm.owner, quiet, map[string]any{"kind": "note", "body": "late note"})

	want("inbox", export(map[string]any{"inbox_id": second}), noted, late)
	want("contact", export(map[string]any{"contact_id": other}), quiet, noted)
	want("period", export(map[string]any{"since": since, "until": until}), old, noted)
	want("since", export(map[string]any{"since": until}), late)
	want("since with notes", export(map[string]any{"since": until, "include_notes": true}), quiet, late)
	want("until", export(map[string]any{"until": since}), old, quiet)

	ctx := context.Background()
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, author_contact_id, body, created_at)
		SELECT gen_random_uuid(), workspace_id, id, 'message', 'in', 'contact', contact_id, 'bulk ' || n, created_at + interval '1 minute'
		FROM conversations, generate_series(1, 405) n WHERE id = $1`, late); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, last_activity_at, created_at, updated_at)
		SELECT gen_random_uuid(), workspace_id, inbox_id, contact_id, created_at, created_at, created_at FROM conversations, generate_series(1, 405) n WHERE id = $1`, late); err != nil {
		t.Fatal(err)
	}
	id := conversationExport(h, tm.owner, tm.ws, map[string]any{"format": "json", "inbox_id": second, "contact_id": tm.contact})
	got := exportedLines(t, openConversationExport(t, tm.owner, tm.ws, id))
	seen := map[string]bool{}
	for _, m := range exportedMessages(got[late]) {
		seen[m["text"].(string)] = true
	}
	if len(got) != 406 || len(seen) != 405 {
		t.Fatalf("%d conversations and %d messages over several pages", len(got), len(seen))
	}
}

func TestConversationExportPermissionsLimitsAndAudit(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	conv := tm.conversation(tm.owner)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": second, "contact_id": tm.newContact(map[string]any{"name": "Hidden"})})

	refused := func(status int, code, detail string, r response) {
		t.Helper()
		if r.status != status || r.str("code") != code || r.str("detail") != detail {
			t.Fatalf("got %d %s, want %d %s %q", r.status, r.raw, status, code, detail)
		}
	}
	body := map[string]any{"format": "json"}
	refused(http.StatusBadRequest, "validation_failed", "format must be json or csv", tm.owner.do("POST", bulkExports, map[string]any{"format": "xml"}))
	refused(http.StatusBadRequest, "validation_failed", "since must be before until", tm.owner.do("POST", bulkExports, map[string]any{"format": "csv", "since": h.clock.Now(), "until": h.clock.Now()}))
	refused(http.StatusNotFound, "not_found", "no such inbox", tm.owner.do("POST", bulkExports, map[string]any{"format": "csv", "inbox_id": other.inbox}))
	refused(http.StatusNotFound, "not_found", "no such contact", tm.owner.do("POST", bulkExports, map[string]any{"format": "csv", "contact_id": other.contact}))

	id := tm.owner.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "json", "include_notes": true}).str("id")
	refused(http.StatusConflict, "export_not_ready", "the export has not finished", tm.owner.do("GET", bulkExports+"/"+id+"/download", nil))
	busy := tm.owner.do("POST", bulkExports, body)
	refused(http.StatusTooManyRequests, "rate_limited", "this workspace already runs an export; wait for it to finish", busy)
	if busy.header.Get("Retry-After") == "" {
		t.Fatal("no Retry-After")
	}
	other.owner.expect(http.StatusAccepted, "POST", bulkExports, body)
	if n := len(h.jobs("conversation_export", tm.ws)); n != 1 {
		t.Fatalf("%d jobs", n)
	}

	unnamed, reader := tm.apiKey(h), keyClient(h, tm.owner, "conversations:read", "conversations:write")
	one := bulkExports + "/" + id
	for _, op := range [][2]string{{"POST", bulkExports}, {"GET", bulkExports}, {"GET", one}, {"DELETE", one}, {"GET", one + "/download"}} {
		send := any(nil)
		if op[0] == "POST" {
			send = body
		}
		refused(http.StatusForbidden, "forbidden", "your role does not allow this", tm.agent.do(op[0], op[1], send))
		refused(http.StatusForbidden, "insufficient_scope", "the API key or token lacks the scope conversations:export", unnamed.do(op[0], op[1], send))
		refused(http.StatusForbidden, "insufficient_scope", "the API key or token lacks the scope conversations:export", reader.do(op[0], op[1], send))
		h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", op[0], op[1], send)
		if op[1] != bulkExports {
			refused(http.StatusNotFound, "not_found", "no such export", other.owner.do(op[0], op[1], send))
		}
	}
	if n := len(items(other.owner.expect(http.StatusOK, "GET", bulkExports, nil))); n != 1 {
		t.Fatalf("another workspace lists %d", n)
	}
	runConversationExport(h, tm.ws, id)

	limited := h.client()
	limited.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{
		"name": "limited", "scopes": []string{"conversations:export"}, "inbox_ids": []string{tm.inbox}}).str("secret")
	if n := len(items(limited.expect(http.StatusOK, "GET", bulkExports, nil))); n != 0 {
		t.Fatalf("a limited key lists %d exports of every inbox", n)
	}
	for _, op := range [][2]string{{"GET", one}, {"DELETE", one}, {"GET", one + "/download"}} {
		refused(http.StatusNotFound, "not_found", "no such export", limited.do(op[0], op[1], nil))
	}
	refused(http.StatusNotFound, "not_found", "no such inbox", limited.do("POST", bulkExports, map[string]any{"format": "json", "inbox_id": second}))
	refused(http.StatusNotFound, "not_found", "no such contact", limited.do("POST", bulkExports, map[string]any{"format": "json", "contact_id": hidden.str("contact_id")}))
	h.clock.Advance(time.Second)
	own := limited.expect(http.StatusAccepted, "POST", bulkExports, body).str("id")
	runConversationExport(h, tm.ws, own)
	if got := exportedLines(t, openConversationExport(t, limited, tm.ws, own)); len(got) != 1 || got[conv] == nil {
		t.Fatalf("a limited key exports %v", got)
	}
	h.clock.Advance(time.Second)
	byInbox := tm.owner.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "csv", "inbox_id": tm.inbox, "contact_id": tm.contact}).str("id")
	var listed []string
	for _, it := range items(limited.expect(http.StatusOK, "GET", bulkExports, nil)) {
		listed = append(listed, it["id"].(string))
	}
	if !slices.Equal(listed, []string{byInbox, own}) {
		t.Fatalf("a limited key lists %v", listed)
	}
	if all := items(tm.owner.expect(http.StatusOK, "GET", bulkExports, nil)); len(all) != 3 || all[0]["created_by"] != tm.ownerMemberID(t) ||
		all[0]["state"] != "pending" || all[0]["filters"].(map[string]any)["inbox_id"] != tm.inbox || all[1]["created_by"] != nil {
		t.Fatalf("list %v", all)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", bulkExports+"/"+byInbox, nil)
	runConversationExport(h, tm.ws, byInbox)

	for range 2 {
		again := tm.owner.expect(http.StatusAccepted, "POST", bulkExports, body).str("id")
		tm.owner.expect(http.StatusNoContent, "DELETE", bulkExports+"/"+again, nil)
	}
	if r := tm.owner.do("POST", bulkExports, body); r.status != http.StatusTooManyRequests || r.header.Get("Retry-After") == "" {
		t.Fatalf("a sixth export in a day: %d %s", r.status, r.raw)
	}

	key := conversationExportFile(h, id)
	openConversationExport(t, tm.owner, tm.ws, id)
	tm.owner.expect(http.StatusNoContent, "DELETE", one, nil)
	h.runStorageDeletes(tm.ws)
	if h.stored(key) {
		t.Fatal("the deleted export's file is left")
	}
	created, downloaded, deleted := actionEntries(t, tm.owner, "conversation_export.created"), actionEntries(t, tm.owner, "conversation_export.downloaded"), actionEntries(t, tm.owner, "conversation_export.deleted")
	if len(created) != 5 || len(downloaded) != 2 || len(deleted) != 4 || targetOf(deleted[0])["id"] != id || targetOf(deleted[0])["type"] != "conversation_export" {
		t.Fatalf("audit %v %v %v", created, downloaded, deleted)
	}
	if d := detailsOf(deleted[0]); len(d) != 2 || d["format"] != "json" || d["include_notes"] != true {
		t.Fatalf("details %v", d)
	}
	if d := detailsOf(created[2]); len(d) != 4 || d["format"] != "csv" || d["inbox_id"] != tm.inbox || d["contact_id"] != tm.contact {
		t.Fatalf("details with filters %v", d)
	}
}

func TestConversationExportScopeIsOfferedOnlyWhenNamed(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	offered := func(c *client, scopes ...string) []string {
		t.Helper()
		request, _ := h.oauthRequest("", testOrigin+"/mcp", scopes)
		var out []string
		for _, w := range c.expect(http.StatusOK, "GET", "/v1/oauth/requests/"+request, nil).body["workspaces"].([]any) {
			out = append(out, scopeIDs(w.(map[string]any)["scopes"])...)
		}
		return out
	}
	if got := offered(tm.owner); slices.Contains(got, "conversations:export") || !slices.Contains(got, "conversations:delete") {
		t.Fatalf("offered without naming scopes: %v", got)
	}
	if got := offered(tm.owner, "conversations:read", "conversations:export"); !slices.Contains(got, "conversations:export") {
		t.Fatalf("offered to an owner: %v", got)
	}
	if got := offered(tm.agent, "conversations:read", "conversations:export"); slices.Contains(got, "conversations:export") {
		t.Fatalf("offered to an agent: %v", got)
	}
	grant := h.client()
	grant.bearer = h.oauthToken(tm.owner, tm.ws, "Exporter", testOrigin, []string{"conversations:export"})
	id := grant.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "json"}).str("id")
	runConversationExport(h, tm.ws, id)
	openConversationExport(t, grant, tm.ws, id)
}

func TestConversationExportGoesWithRemovedContent(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	conv := tm.conversation(tm.owner)
	msg := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "My card is 1234"})
	var id, file string
	export := func() {
		t.Helper()
		id = conversationExport(h, tm.owner, tm.ws, map[string]any{"format": "json"})
		file = conversationExportFile(h, id)
	}
	rows := func() int { return h.count("SELECT count(*) FROM conversation_exports WHERE workspace_id = $1", tm.ws) }
	gone := func(what string) {
		t.Helper()
		h.runStorageDeletes(tm.ws)
		if rows() != 0 || h.stored(file) {
			t.Fatalf("%s: %d rows, file %v", what, rows(), h.stored(file))
		}
		tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", bulkExports+"/"+id+"/download", nil)
	}

	export()
	elsewhere := newTeam(t, h)
	kept := conversationExport(h, elsewhere.owner, elsewhere.ws, map[string]any{"format": "json"})
	tm.owner.expect(http.StatusOK, "POST", "/v1/messages/"+msg+"/redact", nil)
	gone("redaction")
	openConversationExport(t, elsewhere.owner, elsewhere.ws, kept)

	export()
	tm.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
	if rows() != 1 || !h.stored(file) {
		t.Fatal("moving a conversation to the trash took the export")
	}
	tm.owner.expect(http.StatusOK, "POST", "/v1/conversations/delete", map[string]any{"ids": []string{conv}})
	gone("deleting a conversation for good")

	alone := tm.newContact(map[string]any{"name": "Alone"})
	export()
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+alone, nil)
	gone("contact deletion")

	pending := tm.owner.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "csv", "contact_id": tm.contact}).str("id")
	other := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": tm.newContact(map[string]any{"name": "Stays"})}).str("id")
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+tm.contact, nil)
	runConversationExport(h, tm.ws, pending)
	if r := exportedRows(t, openConversationExport(t, tm.owner, tm.ws, pending)["conversations.csv"]); len(r) != 0 {
		t.Fatalf("an export of a deleted contact holds %v and not only nothing (%s)", r, other)
	}

	h.clock.Advance(24 * time.Hour)
	export()
	name := tm.owner.expect(http.StatusOK, "GET", "/v1/workspace", nil).str("name")
	tm.owner.expect(http.StatusAccepted, "DELETE", "/v1/workspace", map[string]any{"name": name})
	if p, err := h.srv.PurgeWorkspace(context.Background(), uuid.MustParse(tm.ws), time.Minute); err != nil || !p.Done {
		t.Fatalf("purge %+v %v", p, err)
	}
	h.runStorageDeletes(tm.ws)
	if h.stored(file) {
		t.Fatal("the workspace's export outlives it")
	}
}

type conversationExportHook struct {
	storage.Storage
	after func(key string)
	puts  int
}

func (p *conversationExportHook) Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error {
	err := p.Storage.Put(ctx, key, r, size, contentType)
	if strings.HasPrefix(key, "conversation-exports/") {
		p.puts++
		if p.after != nil {
			p.after(key)
		}
	}
	return err
}

func TestConversationExportReadsAgainAfterARemoval(t *testing.T) {
	t.Parallel()
	hook := &conversationExportHook{}
	h := newHarnessWith(t, func(d *api.Deps) {
		hook.Storage = d.Storage
		d.Storage = hook
	})
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	conv := tm.conversation(tm.owner)
	msg := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "My card is 1234"})
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "Hello"})

	id := tm.owner.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "json"}).str("id")
	hook.after = func(string) {
		hook.after = nil
		tm.owner.expect(http.StatusOK, "POST", "/v1/messages/"+msg+"/redact", nil)
	}
	runConversationExport(h, tm.ws, id)
	if hook.puts != 2 {
		t.Fatalf("the export was written %d times", hook.puts)
	}
	raw := openConversationExport(t, tm.owner, tm.ws, id)["conversations.ndjson"]
	if bytes.Contains(raw, []byte("1234")) || !bytes.Contains(raw, []byte("Hello")) {
		t.Fatalf("read again: %s", raw)
	}

	n := 0
	hook.after = func(string) {
		n++
		extra := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": fmt.Sprint("extra ", n)})
		tm.owner.expect(http.StatusOK, "POST", "/v1/messages/"+extra+"/redact", nil)
	}
	id = tm.owner.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "json"}).str("id")
	if err := h.srv.RunConversationExport(context.Background(), uuid.MustParse(tm.ws), uuid.MustParse(id)); err == nil {
		t.Fatal("an export whose content keeps changing never ends")
	}
	if tm.owner.expect(http.StatusOK, "GET", bulkExports+"/"+id, nil).str("state") != "running" || h.stored(conversationExportFile(h, id)) {
		t.Fatal("an outdated file is left")
	}
	hook.after = func(string) { tm.owner.expect(http.StatusNoContent, "DELETE", bulkExports+"/"+id, nil) }
	file := conversationExportFile(h, id)
	runConversationExport(h, tm.ws, id)
	if h.stored(file) {
		t.Fatal("a file written after its export was deleted stays")
	}

	ctx := context.Background()
	hook.after = nil
	id = tm.owner.expect(http.StatusAccepted, "POST", bulkExports, map[string]any{"format": "json"}).str("id")
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if err := h.st.Queries.WithTx(tx).ShareLockContactDataExportReads(ctx, uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- h.srv.RunConversationExport(ctx, uuid.MustParse(tm.ws), uuid.MustParse(id)) }()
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
}

func TestConversationExportTooLargeAndExpiry(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.conversation(tm.owner)
	restore := api.SetMaxConversationExportBytes(200)
	for _, format := range []string{"json", "csv"} {
		id := conversationExport(h, tm.owner, tm.ws, map[string]any{"format": format})
		if r := tm.owner.expect(http.StatusOK, "GET", bulkExports+"/"+id, nil); r.str("state") != "failed" || r.str("error") != "too_large" || r.body["finished_at"] == nil || r.body["size_bytes"] != nil {
			t.Fatalf("too large %s", r.raw)
		}
		tm.owner.expectProblem(http.StatusConflict, "export_not_ready", "GET", bulkExports+"/"+id+"/download", nil)
	}
	restore()

	id := conversationExport(h, tm.owner, tm.ws, map[string]any{"format": "json"})
	file := conversationExportFile(h, id)
	clean := func() {
		t.Helper()
		if err := h.srv.CleanWorkspaceConversationExports(context.Background(), uuid.MustParse(tm.ws)); err != nil {
			t.Fatal(err)
		}
		h.runStorageDeletes(tm.ws)
	}
	h.clock.Advance(6 * 24 * time.Hour)
	clean()
	openConversationExport(t, tm.owner, tm.ws, id)
	h.clock.Advance(24*time.Hour + time.Minute)
	for _, op := range []string{"", "/download"} {
		tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", bulkExports+"/"+id+op, nil)
	}
	if n := len(items(tm.owner.expect(http.StatusOK, "GET", bulkExports, nil))); n != 0 {
		t.Fatalf("%d expired exports listed", n)
	}
	clean()
	if n := h.count("SELECT count(*) FROM conversation_exports WHERE workspace_id = $1", tm.ws); n != 0 || h.stored(file) {
		t.Fatalf("%d rows left after expiry, file %v", n, h.stored(file))
	}
}

func TestConversationExportWithoutItsJobIsFailed(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	body := map[string]any{"format": "json"}
	lose := func(c *client, ws, state string) string {
		t.Helper()
		id := c.expect(http.StatusAccepted, "POST", bulkExports, body).str("id")
		for _, j := range h.jobs("conversation_export", ws) {
			h.dropJob(j.id)
		}
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE conversation_exports SET state = $2 WHERE id = $1", id, state); err != nil {
			t.Fatal(err)
		}
		return id
	}
	clean := func() {
		t.Helper()
		if err := h.srv.CleanWorkspaceConversationExports(context.Background(), uuid.MustParse(tm.ws)); err != nil {
			t.Fatal(err)
		}
		h.runStorageDeletes(tm.ws)
	}
	theirs := lose(other.owner, other.ws, "pending")
	for _, state := range []string{"pending", "running"} {
		id := lose(tm.owner, tm.ws, state)
		file := conversationExportFile(h, id)
		if err := h.storage.Put(context.Background(), file, strings.NewReader("zip"), 3, "application/zip"); err != nil {
			t.Fatal(err)
		}
		h.clock.Advance(11 * time.Hour)
		clean()
		if r := tm.owner.expect(http.StatusOK, "GET", bulkExports+"/"+id, nil); r.str("state") != state || !h.stored(file) {
			t.Fatalf("a job may still run: %s", r.raw)
		}
		tm.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", bulkExports, body)
		h.clock.Advance(time.Hour + time.Minute)
		clean()
		if r := tm.owner.expect(http.StatusOK, "GET", bulkExports+"/"+id, nil); r.str("state") != "failed" || r.str("error") != "internal" || r.body["finished_at"] == nil || h.stored(file) {
			t.Fatalf("after 12 hours: %s", r.raw)
		}
	}
	if r := other.owner.expect(http.StatusOK, "GET", bulkExports+"/"+theirs, nil); r.str("state") != "pending" {
		t.Fatalf("another workspace's export: %s", r.raw)
	}

	id := conversationExport(h, tm.owner, tm.ws, body)
	h.clock.Advance(13 * time.Hour)
	clean()
	openConversationExport(t, tm.owner, tm.ws, id)
}

func TestConversationExportStopsReadingAMovedConversation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	conv := tm.conversation(tm.owner)
	post(tm.apiKey(h), conv, map[string]any{"kind": "message", "direction": "in", "body": "Hello"})
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	arg := store.ListMessagesToExportParams{
		WorkspaceID: uuid.MustParse(tm.ws), InboxIds: []uuid.UUID{uuid.MustParse(tm.inbox)}, ConversationID: uuid.MustParse(conv), Kinds: []string{"message"}, Lim: 10,
	}
	read := func(what string, want bool) {
		t.Helper()
		if rows, err := h.st.ListMessagesToExport(t.Context(), arg); err != nil || (len(rows) > 0) != want {
			t.Fatalf("%s: %d messages, %v", what, len(rows), err)
		}
	}
	set := func(sql string, args ...any) {
		t.Helper()
		if _, err := h.st.Pool.Exec(t.Context(), "UPDATE conversations SET "+sql+" WHERE id = $1", append([]any{conv}, args...)...); err != nil {
			t.Fatal(err)
		}
	}
	read("in its inbox", true)
	set("spam = true")
	read("spam", false)
	set("spam = false, trashed_at = now()")
	read("in the trash", false)
	set("trashed_at = NULL, channel_id = NULL, inbox_id = $2", second)
	read("moved away", false)
	arg.InboxIds = nil
	read("an export of every inbox", true)
}

func TestConversationExportReadsNoPersonalMail(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	pm := et.personalMailbox(h)
	conv := et.open(h, unique("mover")+"@example.org", "Hello", nil)
	arg := store.ListMessagesToExportParams{WorkspaceID: uuid.MustParse(et.ws), ConversationID: uuid.MustParse(conv), Kinds: []string{"message"}, Lim: 10}
	if rows, err := h.st.ListMessagesToExport(t.Context(), arg); err != nil || len(rows) != 1 {
		t.Fatalf("%d messages, %v", len(rows), err)
	}
	if _, err := h.st.Pool.Exec(t.Context(), "UPDATE conversations SET inbox_id = $2, channel_id = NULL WHERE id = $1", conv, pm.inbox); err != nil {
		t.Fatal(err)
	}
	if rows, err := h.st.ListMessagesToExport(t.Context(), arg); err != nil || len(rows) != 0 {
		t.Fatalf("%d messages read from a personal mailbox, %v", len(rows), err)
	}
}
