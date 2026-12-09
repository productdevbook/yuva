package api_test

import (
	"context"
	"net/http"
	"slices"
	"testing"
	"time"
)

func keyClient(h *harness, owner *client, scopes ...string) *client {
	k := h.client()
	k.bearer = apiKey(owner, unique("key"), scopes...)
	return k
}

func contactCounts(c *client, query string) map[string]any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", "/v1/contacts/counts"+query, nil).body
}

func TestContactAttributeFilterAndCounts(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Private", "slug": "private"}).body["inbox"].(map[string]any)["id"].(string)
	key := tm.apiKey(h)

	pro := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Pro One", "emails": []string{"pro@example.com"}, "attributes": map[string]any{"plan": "pro", "country": "TR"}}).str("id")
	tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Free", "attributes": map[string]any{"plan": "free"}})
	visitor := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Visitor", "attributes": map[string]any{"plan": "pro"}}).str("id")
	secret := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Secret", "emails": []string{"secret@example.com"}, "attributes": map[string]any{"plan": "pro"}}).str("id")
	other.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Elsewhere", "attributes": map[string]any{"plan": "pro"}})
	key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": pro})
	key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": hidden, "contact_id": secret})

	ids := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?attribute.plan=pro", nil))
	slices.Sort(ids)
	want := []string{pro, visitor, secret}
	slices.Sort(want)
	if !slices.Equal(ids, want) {
		t.Fatalf("attribute filter %v, want %v", ids, want)
	}
	if ids := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?attribute.plan=pro&attribute.country=TR", nil)); len(ids) != 1 || ids[0] != pro {
		t.Fatalf("two attributes %v", ids)
	}
	c := contactCounts(tm.owner, "?attribute.plan=pro")
	if c["total"] != float64(len(want)) || c["known"] != float64(2) || c["visitor"] != float64(1) || c["has_open"] != float64(2) || c["count_unavailable"] != nil {
		t.Fatalf("owner counts %v", c)
	}
	total := len(contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?limit=100", nil)))
	if c := contactCounts(tm.owner, ""); c["total"] != float64(total) {
		t.Fatalf("total %v, the list has %d", c["total"], total)
	}

	agentIDs := contactIDs(tm.agent.expect(http.StatusOK, "GET", "/v1/contacts?attribute.plan=pro", nil))
	if len(agentIDs) != 1 || agentIDs[0] != pro {
		t.Fatalf("agent sees %v", agentIDs)
	}
	if c := contactCounts(tm.agent, "?attribute.plan=pro"); c["total"] != float64(1) || c["known"] != float64(1) || c["visitor"] != float64(0) || c["has_open"] != float64(1) {
		t.Fatalf("agent counts %v", c)
	}
	if c := contactCounts(other.owner, "?attribute.plan=pro"); c["total"] != float64(1) {
		t.Fatalf("another workspace counts %v", c)
	}

	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/contacts?attribute.bad%21=pro", nil)
	host := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Host App", "attributes": map[string]any{"planTier": "gold", "app.build": "7", "seats": 5, "beta": true}}).str("id")
	for _, q := range []string{"attribute.planTier=gold", "attribute.app.build=7", "attribute.seats=5", "attribute.seats=5.0", "attribute.beta=true", "attribute.seats=5&attribute.beta=true"} {
		if ids := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?"+q, nil)); len(ids) != 1 || ids[0] != host {
			t.Fatalf("%s gave %v", q, ids)
		}
	}
	for _, q := range []string{"attribute.seats=6", "attribute.beta=false", "attribute.app.build=8"} {
		if ids := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?"+q, nil)); len(ids) != 0 {
			t.Fatalf("%s gave %v", q, ids)
		}
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/contacts/counts?attribute.plan=a&attribute.plan=b", nil)
	many := "?"
	for i := range 11 {
		many += "attribute.k" + string(rune('a'+i)) + "=x&"
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/contacts"+many, nil)

	view := tm.newView(tm.owner, map[string]any{"object": "contact", "visibility": "workspace", "name": "Pro customers",
		"filters": map[string]any{"attribute.plan": "pro", "kind": "known"}})
	if view.body["object"] != "contact" || view.body["count"] != float64(2) {
		t.Fatalf("contact view %s", view.raw)
	}
	if _, listed := viewsOf(tm.owner)[view.str("id")]; listed {
		t.Fatal("a contact view is in the conversation rail")
	}
	rail := tm.agent.expect(http.StatusOK, "GET", "/v1/views?object=contact", nil).body["items"].([]any)
	if len(rail) != 1 || rail[0].(map[string]any)["count"] != float64(1) {
		t.Fatalf("agent's contact rail %v", rail)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/views", map[string]any{"object": "contact", "visibility": "workspace",
		"name": "Bad", "filters": map[string]any{"status": "open"}})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/views", map[string]any{"object": "contact", "visibility": "workspace",
		"name": "Bad", "filters": map[string]any{"attribute.bad!": "pro"}})
	field := tm.newField(map[string]any{"object": "contact", "key": "tier", "name": "Tier", "type": "text"})
	tiered := tm.newView(tm.owner, map[string]any{"object": "contact", "visibility": "workspace", "name": "Gold",
		"filters": map[string]any{"attribute.tier": "gold", "attribute.plan": "pro"}}).str("id")
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/custom-fields/"+field, nil)
	filters := tm.owner.expect(http.StatusOK, "GET", "/v1/views/"+tiered, nil).body["filters"].(map[string]any)
	if _, ok := filters["attribute.tier"]; ok || filters["attribute.plan"] != "pro" {
		t.Fatalf("filters after deleting the tier field %v", filters)
	}
	convOnly := keyClient(h, tm.owner, "conversations:read", "views:write")
	convOnly.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/views?object=contact", nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/views/"+view.str("id"), nil)
}

func duplicatePairs(c *client, query string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range c.expect(http.StatusOK, "GET", "/v1/contacts/duplicates"+query, nil).body["items"].([]any) {
		out = append(out, it.(map[string]any))
	}
	return out
}

func pairOf(d map[string]any) [2]string {
	a, b := d["a"].(map[string]any)["id"].(string), d["b"].(map[string]any)["id"].(string)
	return [2]string{a, b}
}

func TestContactDuplicates(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	mk := func(c *client, body map[string]any) string { return c.expect(http.StatusCreated, "POST", "/v1/contacts", body).str("id") }

	jose1 := mk(tm.owner, map[string]any{"name": "José  Álvarez"})
	jose2 := mk(tm.owner, map[string]any{"name": "jose alvarez", "emails": []string{"jose@example.org"}})
	mk(other.owner, map[string]any{"name": "Jose Alvarez"})
	mk(tm.owner, map[string]any{"name": "Madonna", "emails": []string{"m@one.example"}})
	mk(tm.owner, map[string]any{"name": "madonna", "emails": []string{"m@two.example"}})
	cher1 := mk(tm.owner, map[string]any{"name": "Cher", "emails": []string{"c1@same.example"}})
	cher2 := mk(tm.owner, map[string]any{"name": "CHER", "emails": []string{"c2@same.example"}})
	mk(tm.owner, map[string]any{"name": "Al"})
	mk(tm.owner, map[string]any{"name": "al"})
	ext1 := mk(tm.owner, map[string]any{"name": "Deniz", "external_ids": []map[string]any{{"inbox_id": tm.inbox, "external_id": "u-42"}}})
	ext2 := mk(tm.owner, map[string]any{"name": "deniz", "external_ids": []map[string]any{{"inbox_id": second, "external_id": "u-42"}}})
	mk(tm.owner, map[string]any{"name": "First", "external_ids": []map[string]any{{"inbox_id": tm.inbox, "external_id": "42"}}})
	mk(tm.owner, map[string]any{"name": "Second", "external_ids": []map[string]any{{"inbox_id": second, "external_id": "42"}}})
	mk(tm.owner, map[string]any{"name": "Maria", "emails": []string{"maria.one@gmail.com"}})
	mk(tm.owner, map[string]any{"name": "maria", "emails": []string{"maria.two@gmail.com"}})

	sorted := func(a, b string) [2]string {
		if a > b {
			return [2]string{b, a}
		}
		return [2]string{a, b}
	}
	want := map[[2]string]string{sorted(jose1, jose2): "same_name", sorted(cher1, cher2): "same_name", sorted(ext1, ext2): "same_external_id"}
	got := map[[2]string]string{}
	for _, d := range duplicatePairs(tm.owner, "") {
		got[pairOf(d)] = d["reason"].(string)
	}
	if len(got) != len(want) {
		t.Fatalf("pairs %v, want %v", got, want)
	}
	for k, v := range want {
		if got[k] != v {
			t.Fatalf("pair %v: %q, want %q (all %v)", k, got[k], v, got)
		}
	}

	var paged [][2]string
	cursor := ""
	for range 5 {
		r := tm.owner.expect(http.StatusOK, "GET", "/v1/contacts/duplicates?limit=1"+cursor, nil)
		for _, it := range r.body["items"].([]any) {
			paged = append(paged, pairOf(it.(map[string]any)))
		}
		next, ok := r.body["next_cursor"].(string)
		if !ok {
			break
		}
		cursor = "&cursor=" + next
	}
	if len(paged) != len(want) {
		t.Fatalf("pages gave %v", paged)
	}

	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", "/v1/contacts/duplicates", nil)
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PUT", "/v1/contacts/duplicates/dismissals", map[string]any{"a": jose1, "b": jose2})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PUT", "/v1/contacts/duplicates/dismissals", map[string]any{"a": jose1, "b": jose2})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", "/v1/contacts/duplicates/dismissals", map[string]any{"a": jose1, "b": jose1})

	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/contacts/duplicates/dismissals", map[string]any{"a": jose2, "b": jose1})
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/contacts/duplicates/dismissals", map[string]any{"a": jose1, "b": jose2})
	for _, d := range duplicatePairs(tm.owner, "") {
		if pairOf(d) == sorted(jose1, jose2) {
			t.Fatal("a dismissed pair is listed")
		}
	}
	if n := len(duplicatePairs(tm.owner, "")); n != len(want)-1 {
		t.Fatalf("%d pairs after a dismissal", n)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/duplicates/dismissals?a="+jose1+"&b="+jose2, nil)
	if n := len(duplicatePairs(tm.owner, "")); n != len(want) {
		t.Fatalf("%d pairs after undoing the dismissal", n)
	}
	if n := len(duplicatePairs(other.owner, "")); n != 0 {
		t.Fatalf("another workspace sees %d pairs", n)
	}
}

func TestContactTimelineVerifiedAndMergePrefer(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	site := consentProperty(t, tm)
	h.clock.Set(time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	send(h, site.key, "203.0.113.10", uaMac, consented("/pricing", pidAyse))
	identify(h, site.key, pidAyse, identity(h, site.secret, "u-1"))
	h.flushAnalytics()
	ayse := contactBySub(h, tm.ws, site.inbox, "u-1")

	external := func(id string) map[string]any {
		return tm.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+id, nil).body["external_ids"].([]any)[0].(map[string]any)
	}
	if x := external(ayse); x["verified"] != true {
		t.Fatalf("an id from an identity token is not verified: %v", x)
	}
	byAPI := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Real Name", "locale": "de", "attributes": map[string]any{"plan": "pro"},
		"external_ids": []map[string]any{{"inbox_id": tm.inbox, "external_id": "u-2", "verified": true}}}).str("id")
	if x := external(byAPI); x["verified"] != false {
		t.Fatalf("an id set through /v1 is verified: %v", x)
	}
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+ayse, map[string]any{"name": "Old Name", "attributes": map[string]any{"plan": "free"},
		"external_ids": []map[string]any{{"inbox_id": site.inbox, "external_id": "u-1"}, {"inbox_id": tm.inbox, "external_id": "u-1b"}}})
	for _, x := range tm.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+ayse, nil).body["external_ids"].([]any) {
		m := x.(map[string]any)
		if (m["external_id"] == "u-1") != (m["verified"] == true) {
			t.Fatalf("after a /v1 update: %v", m)
		}
	}

	conv := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": ayse}).str("id")
	h.clock.Advance(time.Minute)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})

	kinds := func(c *client, id string) []string {
		c.h.t.Helper()
		var out []string
		for _, it := range c.expect(http.StatusOK, "GET", "/v1/contacts/"+id+"/timeline", nil).body["items"].([]any) {
			out = append(out, it.(map[string]any)["kind"].(string))
		}
		return out
	}
	owner := kinds(tm.owner, ayse)
	if !slices.Contains(owner, "visit") || !slices.Contains(owner, "conversation_started") || !slices.Contains(owner, "conversation_closed") {
		t.Fatalf("owner's timeline %v", owner)
	}
	if k := kinds(keyClient(h, tm.owner, "contacts:read", "conversations:read"), ayse); slices.Contains(k, "visit") || !slices.Contains(k, "conversation_started") {
		t.Fatalf("a key without analytics:read sees %v", k)
	}
	if k := kinds(keyClient(h, tm.owner, "contacts:read"), ayse); slices.Contains(k, "conversation_started") || slices.Contains(k, "visit") {
		t.Fatalf("a key with contacts:read alone sees %v", k)
	}
	only := tm.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+ayse+"/timeline?kinds=visit", nil).body["items"].([]any)
	if len(only) != 1 || only[0].(map[string]any)["kind"] != "visit" || only[0].(map[string]any)["property_id"] != site.id {
		t.Fatalf("kinds=visit %v", only)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/contacts/"+ayse+"/timeline?limit=51", nil)
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/contacts/"+ayse+"/timeline", nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/contacts/"+ayse+"/timeline", nil)

	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/contacts/"+ayse+"/merge", map[string]any{"source_id": byAPI, "prefer": []string{"email"}})
	merged := tm.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+ayse+"/merge", map[string]any{"source_id": byAPI, "prefer": []string{"name", "attributes.plan"}})
	if merged.body["name"] != "Real Name" || merged.body["attributes"].(map[string]any)["plan"] != "pro" {
		t.Fatalf("merge with prefer %s", merged.raw)
	}
	keep := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Another Name"}).str("id")
	if r := tm.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+ayse+"/merge", map[string]any{"source_id": keep}); r.body["name"] != "Real Name" {
		t.Fatalf("merge without prefer took the source's name: %s", r.raw)
	}
	if k := kinds(tm.owner, ayse); !slices.Contains(k, "merged") {
		t.Fatalf("timeline after a merge %v", k)
	}

	pm := tm.personalMailbox(h)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE analytics_properties SET inbox_id = $1 WHERE workspace_id = $2 AND id = $3", pm.inbox, tm.ws, site.id); err != nil {
		t.Fatal(err)
	}
	if k := kinds(tm.owner, ayse); slices.Contains(k, "visit") {
		t.Fatalf("the owner sees visits to another member's personal inbox: %v", k)
	}
}
