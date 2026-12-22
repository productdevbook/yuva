package api_test

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

type contactExport struct {
	raw    response
	header []string
	rows   []map[string]string
}

func (e contactExport) ids() []string {
	var out []string
	for _, r := range e.rows {
		out = append(out, r["id"])
	}
	return out
}

func (e contactExport) row(t *testing.T, id string) map[string]string {
	t.Helper()
	for _, r := range e.rows {
		if r["id"] == id {
			return r
		}
	}
	t.Fatalf("no row for %s in %s", id, e.raw.raw)
	return nil
}

func exportContacts(t *testing.T, c *client, query string) contactExport {
	t.Helper()
	out := contactExport{raw: c.expect(http.StatusOK, "GET", "/v1/contacts/export"+query, nil)}
	all, err := csv.NewReader(bytes.NewReader(out.raw.raw)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	out.header = all[0]
	for _, r := range all[1:] {
		m := map[string]string{}
		for i, v := range r {
			m[out.header[i]] = v
		}
		out.rows = append(out.rows, m)
	}
	return out
}

type brokenWriter struct {
	*httptest.ResponseRecorder
	writes, failAt int
}

func (w *brokenWriter) Write(p []byte) (int, error) {
	w.writes++
	if w.writes >= w.failAt {
		return 0, errors.New("connection reset")
	}
	return w.ResponseRecorder.Write(p)
}

func expectBrokenExport(t *testing.T, c *client, path string, failAt int) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Header.Set("Authorization", "Bearer "+c.bearer)
	w := &brokenWriter{ResponseRecorder: httptest.NewRecorder(), failAt: failAt}
	defer func() {
		if v := recover(); v != http.ErrAbortHandler || w.writes != failAt {
			t.Fatalf("write %d failed: panic %v after %d writes, status %d", failAt, v, w.writes, w.Code)
		}
	}()
	c.h.srv.Handler().ServeHTTP(w, req)
}

func TestContactExportFailedWrite(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Second"})
	key := keyClient(h, tm.owner, "contacts:read")
	for _, failAt := range []int{1, 2} {
		expectBrokenExport(t, key, "/v1/contacts/export", failAt)
	}
	if n := len(actionEntries(t, tm.owner, "contacts.exported")); n != 0 {
		t.Fatalf("%d entries for failed exports", n)
	}
}

func TestContactExportFilterParity(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	ctx := context.Background()
	create := func(body map[string]any) string {
		h.clock.Advance(time.Second)
		return tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", body).str("id")
	}
	sales := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Sales", "slug": "sales"}).body["inbox"].(map[string]any)["id"].(string)
	pro := create(map[string]any{"name": "Pro", "emails": []string{"pro@example.com"}, "attributes": map[string]any{"plan": "pro", "seats": 5}})
	blocked := create(map[string]any{"name": "Blocked", "emails": []string{"blocked@example.com"}, "attributes": map[string]any{"plan": "pro"}, "blocked": true})
	bounced := create(map[string]any{"name": "Bounced", "emails": []string{"fine@example.com", "bounced@example.com"}})
	unconfirmed := create(map[string]any{"name": "Unconfirmed", "emails": []string{"typo@example.com"}})
	visitor := create(map[string]any{"name": "Visitor"})
	app := create(map[string]any{"name": "App user", "external_ids": []map[string]any{{"inbox_id": sales, "external_id": "u1"}}})
	for addr, scope := range map[string]string{"bounced@example.com": "broadcasts", "typo@example.com": "confirmations"} {
		if _, err := h.st.Pool.Exec(ctx, "INSERT INTO email_suppressions (workspace_id, email, reason, scope, created_at) VALUES ($1, $2, 'bounce', $3, now())", tm.ws, addr, scope); err != nil {
			t.Fatal(err)
		}
	}
	key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": pro})

	for query, want := range map[string][]string{
		"":                                      {app, visitor, unconfirmed, bounced, blocked, pro, tm.contact},
		"q=blocked":                             {blocked},
		"kind=visitor":                          {visitor},
		"has_open=true":                         {pro},
		"inbox_id=" + sales:                     {app},
		"product_inbox_id=" + tm.inbox:          {pro},
		"attribute.plan=pro":                    {blocked, pro},
		"attribute.seats=5":                     {pro},
		"blocked=true":                          {blocked},
		"blocked=false":                         {app, visitor, unconfirmed, bounced, pro, tm.contact},
		"undeliverable=true":                    {bounced},
		"undeliverable=false":                   {app, visitor, unconfirmed, blocked, pro, tm.contact},
		"attribute.plan=pro&blocked=false":      {pro},
		"undeliverable=true&blocked=true":       nil,
		"undeliverable=false&kind=known&q=user": {app},
	} {
		listed := tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?limit=100&"+query, nil)
		if got := contactIDs(listed); !slices.Equal(got, want) {
			t.Errorf("list %q gave %v, want %v", query, got, want)
		}
		if got := exportContacts(t, tm.owner, "?"+query).ids(); !slices.Equal(got, want) {
			t.Errorf("export %q gave %v, want %v", query, got, want)
		}
		if strings.Contains(query, "kind=") || strings.Contains(query, "has_open=") {
			continue
		}
		if c := contactCounts(tm.owner, "?"+query); c["total"] != float64(len(want)) {
			t.Errorf("counts %q gave %v, want %d", query, c, len(want))
		}
	}
	byActivity := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?sort=last_seen&undeliverable=true", nil))
	if !slices.Equal(byActivity, []string{bounced}) {
		t.Fatalf("undeliverable by last activity %v", byActivity)
	}

	if got := exportContacts(t, tm.owner, "?id="+pro+"&id="+blocked+"&id="+app).ids(); !slices.Equal(got, []string{app, blocked, pro}) {
		t.Fatalf("named contacts %v", got)
	}
	if got := exportContacts(t, tm.owner, "?blocked=true&id="+pro+"&id="+blocked).ids(); !slices.Equal(got, []string{blocked}) {
		t.Fatalf("named and blocked %v", got)
	}

	for query, count := range map[string]float64{"blocked": 1, "undeliverable": 1} {
		v := tm.newView(tm.owner, map[string]any{"object": "contact", "visibility": "workspace", "name": query, "filters": map[string]any{query: "true"}})
		if v.body["count"] != count || v.body["filters"].(map[string]any)[query] != "true" {
			t.Fatalf("%s view %s", query, v.raw)
		}
	}
	expectField(t, tm.owner.do("POST", "/v1/views", map[string]any{"object": "contact", "visibility": "workspace", "name": "Bad",
		"filters": map[string]any{"blocked": "maybe"}}), http.StatusBadRequest, "validation_failed", "blocked")
	expectField(t, tm.owner.do("POST", "/v1/views", map[string]any{"object": "contact", "visibility": "workspace", "name": "Bad",
		"filters": map[string]any{"id": pro}}), http.StatusBadRequest, "validation_failed", "id")

	cs := h.mcpSession(apiKey(tm.owner, unique("reader"), "contacts:read"))
	for arg, want := range map[string]string{"blocked": blocked, "undeliverable": bounced} {
		out, errText := callTool(t, cs, "search_contacts", map[string]any{arg: true})
		items, _ := out["items"].([]any)
		if errText != "" || len(items) != 1 || items[0].(map[string]any)["id"] != want {
			t.Fatalf("search_contacts %s: %v %s", arg, out, errText)
		}
	}

	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/contacts/export?kind=robot", nil)
	expectField(t, tm.owner.do("GET", "/v1/contacts/export?attribute.bad%21=x", nil), http.StatusBadRequest, "validation_failed", "attribute.bad!")
	expectField(t, tm.owner.do("GET", "/v1/contacts/export?"+strings.Repeat("id="+pro+"&", 101), nil), http.StatusBadRequest, "validation_failed", "id")
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/contacts/export?inbox_id="+pro, nil)
	if r := tm.owner.do("GET", "/v1/contacts/export?id=", nil); r.status != http.StatusBadRequest {
		t.Fatalf("an empty id: %d %s", r.status, r.raw)
	}
}

func TestContactExportColumnsAndCells(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	tm.newField(map[string]any{"object": "contact", "key": "tier", "name": "Tier", "type": "select", "options": []string{"gold", "silver"}, "position": 2})
	tm.newField(map[string]any{"object": "contact", "key": "vip", "name": "VIP", "type": "checkbox", "position": 1})
	list := func(name string) string {
		return tm.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": tm.inbox, "name": name}).str("id")
	}
	news, beta := list("News"), list("Beta")

	h.clock.Advance(time.Second)
	id := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "=HYPERLINK(\"http://x\")", "emails": []string{"b@example.com", "a@example.com"},
		"external_ids": []map[string]any{{"inbox_id": tm.inbox, "external_id": "u1"}, {"inbox_id": tm.inbox, "external_id": "u2"}},
		"attributes":   map[string]any{"vip": true, "tier": "gold", "note": "@SUM(1)", "seats": 1234567, "tags": []string{"x", "y"}, "Zone": "+90", "none": nil},
	}).str("id")
	for _, l := range []string{news, beta} {
		tm.owner.expect(http.StatusCreated, "POST", "/v1/lists/"+l+"/subscriptions", map[string]any{"email": "a@example.com", "consent": map[string]any{"confirmed": true}})
	}
	conv := key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": id}).str("id")
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "hello"})

	e := exportContacts(t, tm.owner, "")
	want := []string{"id", "name", "emails", "external_ids", "inboxes", "locale", "blocked", "created_at", "last_seen_at", "conversations", "open_conversations",
		"lists", "tags", "field_vip", "field_tier", "attr_Zone", "attr_none", "attr_note", "attr_seats", "attr_tags", "other_attributes"}
	if !slices.Equal(e.header, want) {
		t.Fatalf("header %v, want %v", e.header, want)
	}
	if ct, cc := e.raw.header.Get("Content-Type"), e.raw.header.Get("Cache-Control"); ct != "text/csv; charset=utf-8" || cc != "no-store" {
		t.Fatalf("content type %q, cache %q", ct, cc)
	}
	if cd := e.raw.header.Get("Content-Disposition"); cd != `attachment; filename="contacts-`+h.clock.Now().UTC().Format(time.DateOnly)+`.csv"` {
		t.Fatalf("disposition %q", cd)
	}
	r := e.row(t, id)
	stored := tm.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+id, nil).body
	at := func(v any) string {
		p, err := time.Parse(time.RFC3339Nano, v.(string))
		if err != nil {
			t.Fatal(err)
		}
		return p.UTC().Format(time.RFC3339)
	}
	for col, v := range map[string]string{
		"name": `'=HYPERLINK("http://x")`, "emails": "b@example.com a@example.com", "external_ids": "Support:u1; Support:u2", "inboxes": "Support",
		"blocked": "false", "created_at": at(stored["created_at"]), "last_seen_at": at(stored["activity"].(map[string]any)["last_seen_at"]),
		"conversations": "1", "open_conversations": "1", "lists": "Beta; News", "field_vip": "true", "field_tier": "gold",
		"attr_note": "'@SUM(1)", "attr_seats": "1234567", "attr_Zone": "'+90", "attr_none": "", "other_attributes": "",
	} {
		if r[col] != v {
			t.Errorf("%s is %q, want %q", col, r[col], v)
		}
	}
	if tags := strings.ReplaceAll(r["attr_tags"], " ", ""); tags != `["x","y"]` {
		t.Errorf("attr_tags %q", tags)
	}
	if e := exportContacts(t, tm.owner, "?id="+tm.contact); slices.Contains(e.header, "attr_note") || !slices.Contains(e.header, "field_vip") {
		t.Fatalf("columns of contacts that are not in the file: %v", e.header)
	}
	if e := exportContacts(t, tm.owner, "?q=nobody-has-this"); len(e.rows) != 0 || e.header[0] != "id" {
		t.Fatalf("empty export %s", e.raw.raw)
	}

	many := map[string]any{}
	for i := range 203 {
		many["k"+strconv.Itoa(1000+i)] = "v"
	}
	wide := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Wide", "attributes": many}).str("id")
	e = exportContacts(t, tm.owner, "?id="+wide)
	attrs := 0
	for _, c := range e.header {
		if strings.HasPrefix(c, "attr_") {
			attrs++
		}
	}
	if attrs != 200 || !slices.Contains(e.header, "attr_k1199") || e.rows[0]["other_attributes"] != `{"k1200":"v","k1201":"v","k1202":"v"}` {
		t.Fatalf("%d attribute columns, the rest %q", attrs, e.rows[0]["other_attributes"])
	}
}

func TestContactExportSeveralPages(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	const bulk = 1105
	if _, err := h.st.Pool.Exec(context.Background(), `INSERT INTO contacts (id, workspace_id, name, attributes, blocked, created_at, updated_at)
		SELECT gen_random_uuid(), $1, 'Bulk ' || g, jsonb_build_object('n', g), true, $2::timestamptz - make_interval(secs => g / 3), $2
		FROM generate_series(1, $3::int) g`, tm.ws, h.clock.Now().Add(-time.Hour), bulk); err != nil {
		t.Fatal(err)
	}
	e := exportContacts(t, tm.owner, "?blocked=true")
	seen := map[string]bool{}
	last := ""
	for _, r := range e.rows {
		seen[r["attr_n"]] = true
		if last != "" && r["created_at"] > last {
			t.Fatalf("%s after %s", r["created_at"], last)
		}
		last = r["created_at"]
	}
	if len(e.rows) != bulk || len(seen) != bulk {
		t.Fatalf("%d rows, %d different, want %d", len(e.rows), len(seen), bulk)
	}
	entry := actionEntries(t, tm.owner, "contacts.exported")
	if len(entry) != 1 || detailsOf(entry[0])["count"] != float64(bulk) {
		t.Fatalf("audit %v", entry)
	}
}

func TestContactExportPermissionsWorkspacesAndAudit(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	const path = "/v1/contacts/export"

	refused := func(c *client) {
		t.Helper()
		r := c.expect(http.StatusForbidden, "GET", path, nil)
		if r.str("code") != "forbidden" || r.str("detail") != "your role does not allow this" {
			t.Fatalf("refusal %s", r.raw)
		}
	}
	refused(tm.agent)
	limited := h.client()
	limited.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{
		"name": "limited", "scopes": []string{"contacts:read"}, "inbox_ids": []string{tm.inbox}}).str("secret")
	refused(limited)
	keyClient(h, tm.owner, "conversations:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", path, nil)
	h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", path, nil)
	if n := len(actionEntries(t, tm.owner, "contacts.exported")); n != 0 {
		t.Fatalf("%d entries for refused exports", n)
	}

	if e := exportContacts(t, keyClient(h, tm.owner, "contacts:read"), ""); slices.Contains(e.header, "lists") || len(e.rows) != 1 {
		t.Fatalf("without lists:read %s", e.raw.raw)
	}
	if e := exportContacts(t, keyClient(h, tm.owner, "contacts:read", "lists:read"), ""); !slices.Contains(e.header, "lists") {
		t.Fatalf("with lists:read %v", e.header)
	}
	grant := h.client()
	redirect := "http://127.0.0.1:33418/callback"
	grant.bearer = h.oauthTokenApproving(tm.owner, tm.ws, "Exporter", testOrigin, []string{"contacts:read"}, redirect, redirect, nil)
	exportContacts(t, grant, "")

	other.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Elsewhere", "attributes": map[string]any{"foreign_key": "x"}})
	if e := exportContacts(t, tm.owner, ""); bytes.Contains(e.raw.raw, []byte("Elsewhere")) || bytes.Contains(e.raw.raw, []byte("foreign_key")) {
		t.Fatalf("another workspace's contact in %s", e.raw.raw)
	}
	if e := exportContacts(t, other.owner, "?id="+tm.contact); len(e.rows) != 0 {
		t.Fatalf("another workspace's contact by id %s", e.raw.raw)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path+"?inbox_id="+tm.inbox, nil)

	_, _ = personalMailboxWithMail(t, h, tm.agent, tm.agentID)
	listed := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?limit=100", nil))
	if got := exportContacts(t, tm.owner, "").ids(); !slices.Equal(got, listed) {
		t.Fatalf("beside a personal mailbox: export %v, list %v", got, listed)
	}

	h.clock.Advance(time.Second)
	secret := "very-secret-value"
	exportContacts(t, tm.owner, "?"+url.Values{"q": {secret}, "attribute.plan": {secret}, "blocked": {"false"}}.Encode())
	entry := actionEntries(t, tm.owner, "contacts.exported")[0]
	target := targetOf(entry)
	if target["type"] != "contacts" || target["id"] != tm.ws || detailsOf(entry)["count"] != float64(0) {
		t.Fatalf("audit %v", entry)
	}
	var names []string
	for _, f := range detailsOf(entry)["filters"].([]any) {
		names = append(names, f.(string))
	}
	if !slices.Equal(names, []string{"attribute.plan", "blocked", "q"}) || strings.Contains(h.auditRows(tm.ws), secret) {
		t.Fatalf("audit filters %v", names)
	}
}
