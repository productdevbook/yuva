package api_test

import (
	"bytes"
	"context"
	"encoding/csv"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
)

var recipientColumns = []string{
	"email", "name", "list", "language", "state", "skip_reason", "error", "sent_at", "bounced_at", "complained_at", "unsubscribed_at", "replied_at",
}

type recipientExport struct {
	raw    response
	header []string
	rows   []map[string]string
}

func (e recipientExport) emails() []string {
	out := []string{}
	for _, r := range e.rows {
		out = append(out, r["email"])
	}
	return out
}

func (e recipientExport) row(t *testing.T, email string) map[string]string {
	t.Helper()
	for _, r := range e.rows {
		if r["email"] == email {
			return r
		}
	}
	t.Fatalf("no row for %s in %s", email, e.raw.raw)
	return nil
}

func exportRecipients(t *testing.T, c *client, id, query string) recipientExport {
	t.Helper()
	out := recipientExport{raw: c.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/deliveries/export"+query, nil)}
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

func (bt broadcastTeam) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := bt.h.st.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func TestBroadcastRecipientsExport(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org", "cem@example.org", "dan@example.org")
	id := bt.draft(t, nil)
	if e := exportRecipients(t, bt.owner, id, ""); !slices.Equal(e.header, recipientColumns) || len(e.rows) != 0 {
		t.Fatalf("a draft: %s", e.raw.raw)
	}
	bt.schedule(t, id)
	bt.run(t)

	at := time.Date(2026, 10, 2, 9, 30, 0, 0, time.FixedZone("", 3*3600))
	set := "UPDATE broadcast_deliveries SET "
	where := " WHERE broadcast_id = $1 AND email = $2"
	bt.exec(t, set+"locale = 'tr', replied_at = $3, unsubscribed_at = $3"+where, id, "ada@example.org", at)
	bt.exec(t, set+"state = 'bounced', bounced_at = $3, error = '-550 \"no\" such user', locale = 'en'"+where, id, "bob@example.org", at)
	bt.exec(t, set+"state = 'skipped', skip_reason = 'unsubscribed', sent_at = NULL"+where, id, "cem@example.org")
	bt.exec(t, set+"state = 'complained', complained_at = $3"+where, id, "dan@example.org", at)
	bt.exec(t, "UPDATE contacts SET name = '=HYPERLINK(\"http://x\")' WHERE id = (SELECT contact_id FROM broadcast_deliveries"+where+")", id, "ada@example.org")

	e := exportRecipients(t, bt.owner, id, "")
	if !slices.Equal(e.header, recipientColumns) {
		t.Fatalf("header %v", e.header)
	}
	if ct, cc := e.raw.header.Get("Content-Type"), e.raw.header.Get("Cache-Control"); ct != "text/csv; charset=utf-8" || cc != "no-store" {
		t.Fatalf("content type %q, cache %q", ct, cc)
	}
	if cd := e.raw.header.Get("Content-Disposition"); cd != `attachment; filename="broadcast-recipients-`+h.clock.Now().UTC().Format(time.DateOnly)+`.csv"` {
		t.Fatalf("disposition %q", cd)
	}
	const moment = "2026-10-02T06:30:00Z"
	for email, want := range map[string]map[string]string{
		"ada@example.org": {"name": `'=HYPERLINK("http://x")`, "list": "Product news", "language": "tr", "state": "sent", "skip_reason": "", "error": "",
			"bounced_at": "", "unsubscribed_at": moment, "replied_at": moment},
		"bob@example.org": {"name": "Reader bob", "language": "en", "state": "bounced", "error": `'-550 "no" such user`, "bounced_at": moment},
		"cem@example.org": {"language": "", "state": "skipped", "skip_reason": "unsubscribed", "sent_at": ""},
		"dan@example.org": {"state": "complained", "complained_at": moment, "replied_at": ""},
	} {
		r := e.row(t, email)
		for col, v := range want {
			if r[col] != v {
				t.Errorf("%s %s is %q, want %q", email, col, r[col], v)
			}
		}
	}
	sent := timeOf(t, deliveryOf(t, bt.owner, id, "ada@example.org")["sent_at"]).UTC().Format(time.RFC3339)
	if got := e.row(t, "ada@example.org")["sent_at"]; got != sent {
		t.Errorf("sent_at %q, want %q", got, sent)
	}

	for query, n := range map[string]int{
		"": 4, "state=skipped": 1, "state=queued": 0, "q=BOB": 1, "q=reader": 3, "q=+": 4, "replied=true": 1, "replied=false": 3,
		"locale=tr": 1, "locale=TR&replied=true": 1, "locale=en&state=sent": 0,
	} {
		listed := []string{}
		for _, d := range deliveriesOf(t, bt.owner, id, "&"+query) {
			listed = append(listed, d["email"].(string))
		}
		if got := exportRecipients(t, bt.owner, id, "?"+query).emails(); len(got) != n || !slices.Equal(got, listed) {
			t.Errorf("%q: export %v, list %v, want %d", query, got, listed, n)
		}
	}
	path := "/v1/broadcasts/" + id + "/deliveries/export"
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", path+"?state=opened", nil)
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", path+"?locale=e%20s", nil)

	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/lists/"+bt.list, nil)
	if got := exportRecipients(t, bt.owner, id, "").row(t, "bob@example.org")["list"]; got != "" {
		t.Fatalf("a deleted list: %q", got)
	}
}

func TestBroadcastRecipientsExportFailedWrite(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	id := bt.draft(t, nil)
	bt.schedule(t, id)
	bt.run(t)
	key := keyClient(h, bt.owner, "broadcasts:read", "contacts:read")
	for _, failAt := range []int{1, 2} {
		expectBrokenExport(t, key, "/v1/broadcasts/"+id+"/deliveries/export", failAt)
	}
	if n := len(actionEntries(t, bt.owner, "broadcast.recipients_exported")); n != 0 {
		t.Fatalf("%d entries for failed exports", n)
	}
}

func TestBroadcastRecipientsExportClicks(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	withClicks := append(slices.Clone(recipientColumns), "clicked_at")
	bt.subscribe(t, "ada@example.org")
	id := bt.draft(t, map[string]any{"click_tracking": true})
	bt.schedule(t, id)
	bt.run(t)
	bt.exec(t, "UPDATE broadcast_deliveries SET clicked_at = '2026-10-02T06:30:00Z' WHERE broadcast_id = $1", id)
	if e := exportRecipients(t, bt.owner, id, ""); !slices.Equal(e.header, withClicks) || e.rows[0]["clicked_at"] != "2026-10-02T06:30:00Z" {
		t.Fatalf("with click tracking: %s", e.raw.raw)
	}

	trig := bt.triggered(t, "marketing", 0, nil)
	seedDelivery(t, bt, trig, bt.list, "sent", nil, time.Now(), nil)
	if e := exportRecipients(t, bt.owner, trig, ""); !slices.Equal(e.header, recipientColumns) || len(e.rows) != 1 || e.rows[0]["list"] != "Product news" {
		t.Fatalf("a triggered e-mail: %s", e.raw.raw)
	}
	bt.exec(t, `UPDATE broadcasts SET counts = counts || '{"clicked": 1}'::jsonb WHERE id = $1`, trig)
	if e := exportRecipients(t, bt.owner, trig, ""); !slices.Equal(e.header, withClicks) {
		t.Fatalf("clicks recorded before tracking was turned off: %v", e.header)
	}
}

func TestBroadcastRecipientsExportSeveralPages(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	second := bt.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": bt.chatInbox, "name": "Offers", "channel_id": bt.emailChannel}).str("id")
	id := bt.draft(t, nil)
	const bulk = 1000
	bt.subscribeMany(t, "bulk", bulk)
	bt.exec(t, `INSERT INTO broadcast_deliveries (id, workspace_id, broadcast_id, contact_id, list_id, email, email_token, header_message_id, state, created_at)
		SELECT gen_random_uuid(), $1, $2, contact_id, CASE WHEN email < 'bulk-0990' THEN $3::uuid ELSE $4::uuid END, email,
			translate(substr(replace(contact_id::text, '-', ''), 9, 24), '0189', 'ghij'), '<' || contact_id || '@x>', 'queued', now()
		FROM contact_emails WHERE workspace_id = $1 AND email LIKE 'bulk-%'`, bt.ws, id, bt.list, second)
	e := exportRecipients(t, bt.owner, id, "")
	seen, lists := map[string]bool{}, map[string]int{}
	for _, r := range e.rows {
		seen[r["email"]] = true
		lists[r["list"]]++
	}
	if len(e.rows) != bulk || len(seen) != bulk || lists["Product news"] != 990 || lists["Offers"] != 10 {
		t.Fatalf("%d rows, %d different, lists %v", len(e.rows), len(seen), lists)
	}
	if entry := actionEntries(t, bt.owner, "broadcast.recipients_exported"); len(entry) != 1 || detailsOf(entry[0])["count"] != float64(bulk) {
		t.Fatalf("audit %v", entry)
	}
}

func TestBroadcastRecipientsExportAccessAndAudit(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	other := newTeam(t, h)
	bt.subscribe(t, "ada@example.org")
	id := bt.draft(t, nil)
	bt.schedule(t, id)
	bt.run(t)
	path := "/v1/broadcasts/" + id + "/deliveries/export"

	refused := func(c *client) {
		t.Helper()
		r := c.expect(http.StatusForbidden, "GET", path, nil)
		if r.str("code") != "forbidden" || r.str("detail") != "your role does not allow this" {
			t.Fatalf("refusal %s", r.raw)
		}
	}
	bt.agent.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id, nil)
	refused(bt.agent)
	limited := h.client()
	limited.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{
		"name": "limited", "scopes": []string{"broadcasts:read", "contacts:read"}, "inbox_ids": []string{bt.chatInbox}}).str("secret")
	refused(limited)
	for scope, missing := range map[string]string{"broadcasts:read": "contacts:read", "contacts:read": "broadcasts:read"} {
		r := keyClient(h, bt.owner, scope).expect(http.StatusForbidden, "GET", path, nil)
		if r.str("code") != "insufficient_scope" || r.str("scope") != missing {
			t.Fatalf("with %s only: %s", scope, r.raw)
		}
	}
	h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", path, nil)
	r := other.owner.expect(http.StatusNotFound, "GET", path, nil)
	if r.str("code") != "not_found" || r.str("detail") != "no such broadcast" {
		t.Fatalf("another workspace: %s", r.raw)
	}
	if n := len(actionEntries(t, bt.owner, "broadcast.recipients_exported")); n != 0 {
		t.Fatalf("%d entries for refused exports", n)
	}

	key := keyClient(h, bt.owner, "broadcasts:read", "contacts:read")
	if e := exportRecipients(t, key, id, "?"+url.Values{"q": {"ada@example"}, "state": {"sent"}, "replied": {"false"}}.Encode()); len(e.rows) != 1 {
		t.Fatalf("a key: %s", e.raw.raw)
	}
	entries := actionEntries(t, bt.owner, "broadcast.recipients_exported")
	if len(entries) != 1 {
		t.Fatalf("audit %v", entries)
	}
	target, details := targetOf(entries[0]), detailsOf(entries[0])
	if target["type"] != "broadcast" || target["id"] != id || details["count"] != float64(1) ||
		!slices.Equal(details["filters"].([]any), []any{"q", "replied", "state"}) || strings.Contains(h.auditRows(bt.ws), "ada@example") {
		t.Fatalf("audit %v", entries[0])
	}
}
