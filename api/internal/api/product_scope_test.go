package api_test

import (
	"context"
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"
)

func TestProductInboxScopesContactsReportsAndHome(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	key := tm.apiKey(h)
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	mail, unrelated := mailInbox(o), mailInbox(o)
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"product_inbox_id": tm.inbox})
	if _, err := h.srv.RollupReports(context.Background(), uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}

	contacts := map[string]string{}
	talk := func(name, inbox string, rating string) {
		t.Helper()
		contact := o.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": name}).str("id")
		contacts[name] = contact
		conv := o.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": inbox, "contact_id": contact, "subject": name}).str("id")
		post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "hello"})
		h.clock.Advance(time.Minute)
		post(o, conv, map[string]any{"kind": "message", "body": "hi"})
		if rating != "" {
			setRated(t, h, conv, rating, h.clock.Now())
		}
	}
	talk("support", tm.inbox, "good")
	talk("mailbox", mail, "bad")
	talk("elsewhere", unrelated, "")

	names := func(c *client, query string) []string {
		t.Helper()
		var out []string
		for _, it := range c.expect(http.StatusOK, "GET", "/v1/contacts?"+query, nil).body["items"].([]any) {
			for name, id := range contacts {
				if it.(map[string]any)["id"] == id {
					out = append(out, name)
				}
			}
		}
		slices.Sort(out)
		return out
	}
	today := localDay(h.clock.Now(), time.UTC)
	report := func(c *client, query string) float64 {
		t.Helper()
		return reportOf(t, c, "from="+today+"&to="+today+"&metrics=opened,replies&"+query)["totals"].(map[string]any)["opened"].(float64)
	}
	activity := func(c *client, query string) map[string]any {
		return homeBlock(homeWith(c, "?"+query), "activity")
	}

	product := "product_inbox_id=" + tm.inbox
	if got := names(o, "inbox_id="+tm.inbox); !slices.Equal(got, []string{"support"}) {
		t.Errorf("inbox_id lists %v", got)
	}
	for _, sort := range []string{"", "&sort=last_seen"} {
		if got := names(o, product+sort); !slices.Equal(got, []string{"mailbox", "support"}) {
			t.Errorf("owner's product contacts%s: %v", sort, got)
		}
		if got := names(tm.agent, product+sort); !slices.Equal(got, []string{"support"}) {
			t.Errorf("agent's product contacts%s: %v", sort, got)
		}
	}
	if got := names(o, "product_inbox_id="+mail); !slices.Equal(got, []string{"mailbox"}) {
		t.Errorf("a mail inbox stands for itself: %v", got)
	}

	if n := report(o, ""); n != 1 {
		t.Errorf("whole report opened %v", n)
	}
	if n := report(o, product); n != 2 {
		t.Errorf("owner's product report opened %v", n)
	}
	if n := report(tm.agent, product); n != 1 {
		t.Errorf("agent's product report opened %v", n)
	}
	groups := reportOf(t, o, "from="+today+"&to="+today+"&group_by=inbox&"+product)["groups"].([]any)
	if got := ids(groups, "key"); !slices.Equal(got, slices.Sorted(slices.Values([]string{tm.inbox, mail}))) {
		t.Errorf("report groups %v", got)
	}
	csv := o.expect(http.StatusOK, "GET", "/v1/reports/export?from="+today+"&to="+today+"&metrics=opened&group_by=inbox&"+product, nil)
	if n := len(csv.raw); n == 0 {
		t.Error("empty export")
	}

	a := activity(o, product)
	if a["conversations"] != 2.0 || a["first_replies"] != 2.0 || a["good"] != 1.0 || a["bad"] != 1.0 || a["median_first_reply_seconds"] != 61.0 {
		t.Errorf("owner's product activity: %v", a)
	}
	if a := activity(o, ""); a["conversations"] != 2.0 || a["first_replies"] != 2.0 || a["good"] != 1.0 || a["bad"] != 1.0 {
		t.Errorf("whole activity counts the product's mail and no other: %v", a)
	}
	if a := activity(tm.agent, product); a["conversations"] != 1.0 || a["bad"] != 0.0 {
		t.Errorf("agent's product activity: %v", a)
	}
	r := homeWith(o, "?"+product)
	if in := homeBlock(r, "inbox"); in["open"] != 2.0 {
		t.Errorf("product inbox block: %v", in)
	}
	p := r.body["products"].([]any)
	if len(p) != 1 || p[0].(map[string]any)["inbox_id"] != tm.inbox || p[0].(map[string]any)["conversations"] != 2.0 || p[0].(map[string]any)["open"] != 2.0 {
		t.Errorf("product entry: %v", p)
	}

	whole := homeWith(o, "").body["products"].([]any)
	if len(whole) != 1 {
		t.Fatalf("whole products: %v", whole)
	}
	w := whole[0].(map[string]any)
	for _, k := range []string{"inbox_id", "open", "conversations", "good", "bad"} {
		if w[k] != p[0].(map[string]any)[k] {
			t.Errorf("product %s is %v unfiltered and %v filtered", k, w[k], p[0].(map[string]any)[k])
		}
	}
	if w["conversations"] != 2.0 || w["good"] != 1.0 || w["bad"] != 1.0 {
		t.Errorf("whole product entry: %v", w)
	}

	for _, path := range []string{"/v1/contacts?", "/v1/reports?from=" + today + "&to=" + today + "&", "/v1/reports/export?from=" + today + "&to=" + today + "&", "/v1/home?"} {
		other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path+product, nil)
		tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", path+"product_inbox_id="+mail, nil)
		o.expectProblem(http.StatusBadRequest, "validation_failed", "GET", path+"product_inbox_id=nope", nil)
	}
}

func TestHomeProductScopeRespectsEveryFilterAndViewer(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	o := tm.owner
	key := tm.apiKey(h)
	mailAgent, mailAgentID := tm.newAgent()
	mail := mailInbox(o)
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+tm.inbox, map[string]any{"name": "Zeta"})
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"name": "Aaa", "product_inbox_id": tm.inbox})
	beta := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Beta", "slug": unique("beta")}).body["inbox"].(map[string]any)["id"].(string)
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+mail+"/members/"+mailAgentID, nil)

	conv := o.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": mail, "contact_id": tm.contact, "subject": "Mail"}).str("id")
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "hello"})

	mine := o.expect(http.StatusCreated, "POST", "/v1/broadcasts", map[string]any{"inbox_id": tm.inbox, "name": "Ours"}).str("id")
	theirs := o.expect(http.StatusCreated, "POST", "/v1/broadcasts", map[string]any{"inbox_id": beta, "name": "Theirs"}).str("id")
	at := h.clock.Now().Add(-48 * time.Hour)
	setBroadcastSent(t, h, mine, at, map[string]any{"recipients": 5, "sent": 5})
	setBroadcastSent(t, h, theirs, at.Add(time.Hour), map[string]any{"recipients": 9, "sent": 9})
	for _, in := range []string{tm.inbox, beta} {
		o.expect(http.StatusCreated, "POST", "/v1/status-pages", map[string]any{"inbox_id": in, "name": "Status", "slug": unique("st")})
	}

	if last := homeBlock(homeWith(o, "?product_inbox_id="+tm.inbox), "broadcasts")["last_sent"].(map[string]any); last["id"] != mine {
		t.Errorf("product's last broadcast: %v", last)
	}
	pages := func(query string) int {
		return len(homeWith(o, query).body["status_pages"].([]any))
	}
	if n := pages("?inbox_id=" + beta + "&product_inbox_id=" + tm.inbox); n != 0 {
		t.Errorf("an inbox outside the product shows %d status pages", n)
	}
	if last := homeBlock(homeWith(o, "?inbox_id="+beta+"&product_inbox_id="+tm.inbox), "broadcasts")["last_sent"]; last != nil {
		t.Errorf("an inbox outside the product shows broadcast %v", last)
	}
	if n := pages("?inbox_id=" + tm.inbox + "&product_inbox_id=" + tm.inbox); n != 1 {
		t.Errorf("the product's own inbox shows %d status pages", n)
	}

	if got := ids(homeWith(o, "").body["products"], "inbox_id"); !slices.Equal(got, []string{beta, tm.inbox}) {
		t.Errorf("products follow the product's name: %v", got)
	}

	for _, query := range []string{"", "?product_inbox_id=" + mail} {
		r := homeWith(mailAgent, query)
		if p := r.body["products"].([]any); len(p) != 0 {
			t.Errorf("a reader of the mailbox alone gets products %v for %q", p, query)
		}
		if in := homeBlock(r, "inbox"); in["open"] != 1.0 {
			t.Errorf("their own totals for %q: %v", query, in)
		}
		if a := homeBlock(r, "activity"); a["conversations"] != 1.0 {
			t.Errorf("their own activity for %q: %v", query, a)
		}
	}
}
