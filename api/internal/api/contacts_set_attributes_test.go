package api_test

import (
	"fmt"
	"maps"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

func setAttributes(set map[string]any) map[string]any {
	return map[string]any{"set_attributes": set}
}

func contactAttrs(c *client, id string) map[string]any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", "/v1/contacts/"+id, nil).body["attributes"].(map[string]any)
}

func expectAttrs(t *testing.T, got any, want map[string]any) {
	t.Helper()
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("attributes %v, want %v", got, want)
	}
}

func expectDetail(t *testing.T, r response, detail string) {
	t.Helper()
	if r.status != http.StatusBadRequest || r.str("code") != "validation_failed" || r.str("detail") != detail {
		t.Fatalf("want validation_failed %q: %d %s", detail, r.status, r.raw)
	}
}

func TestSetAttributesMerges(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", false)
	tm := ct.team
	sub := "u-" + unique("set")
	identify := func(attrs map[string]any) string {
		return ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": sub, "name": "Ada", "attrs": attrs})}).contactID
	}
	id := identify(map[string]any{"plan": "free", "seats": 3})
	path := "/v1/contacts/" + id

	read := contactAttrs(tm.owner, id)
	identify(map[string]any{"plan": "pro", "version": "2.1"})
	after := lastEvent(tm.owner)
	r := tm.owner.expect(http.StatusOK, "PATCH", path, setAttributes(map[string]any{"city": "Izmir", "seats": nil, "absent": nil}))
	want := map[string]any{"plan": "pro", "version": "2.1", "city": "Izmir"}
	expectAttrs(t, r.body["attributes"], want)
	expectAttrs(t, contactAttrs(tm.owner, id), want)
	if read["plan"] != "free" {
		t.Fatalf("the member read %v", read)
	}
	var updated []map[string]any
	for _, e := range feed(tm.owner, after) {
		if e["type"] == "contact.updated" {
			updated = append(updated, e)
		}
	}
	if len(updated) != 1 {
		t.Fatalf("contact.updated events %v", updated)
	}

	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"name": "Ada L.", "set_attributes": map[string]any{}})
	expectAttrs(t, contactAttrs(tm.owner, id), want)

	var wg sync.WaitGroup
	statuses := make([]int, 8)
	for i := range statuses {
		wg.Go(func() {
			statuses[i] = tm.owner.do("PATCH", path, setAttributes(map[string]any{fmt.Sprintf("k%d", i): i})).status
		})
	}
	wg.Wait()
	all := maps.Clone(want)
	for i, status := range statuses {
		if status != http.StatusOK {
			t.Fatalf("parallel write %d: %d", i, status)
		}
		all[fmt.Sprintf("k%d", i)] = i
	}
	expectAttrs(t, contactAttrs(tm.owner, id), all)
}

func TestSetAttributesErrors(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	path := "/v1/contacts/" + tm.contact
	tm.newField(map[string]any{"object": "contact", "key": "seats", "name": "Seats", "type": "number"})
	stored := map[string]any{"plan": "pro", "seats": 5}
	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"attributes": stored})

	both := setAttributes(map[string]any{"plan": "free"})
	both["attributes"] = map[string]any{}
	expectDetail(t, tm.owner.do("PATCH", path, both), "send attributes or set_attributes, not both")
	for _, key := range []string{"", "two words", "é", strings.Repeat("k", 65)} {
		for _, v := range []any{"x", nil} {
			expectDetail(t, tm.owner.do("PATCH", path, setAttributes(map[string]any{key: v})), "set_attributes keys are letters, digits, _, . or -, at most 64")
		}
	}
	many := map[string]any{}
	for i := range 51 {
		many[fmt.Sprintf("k%d", i)] = nil
	}
	expectDetail(t, tm.owner.do("PATCH", path, setAttributes(many)), "set_attributes takes at most 50 keys")
	delete(many, "k0")
	tm.owner.expect(http.StatusOK, "PATCH", path, setAttributes(many))
	expectDetail(t, tm.owner.do("PATCH", path, setAttributes(map[string]any{"bio": strings.Repeat("x", 16<<10)})), "attributes must be at most 16 KiB")
	expectField(t, tm.owner.do("PATCH", path, setAttributes(map[string]any{"plan": "free", "seats": "ten"})), http.StatusBadRequest, "field_invalid", "seats")
	expectAttrs(t, contactAttrs(tm.owner, tm.contact), stored)

	half := strings.Repeat("x", 9<<10)
	tm.owner.expect(http.StatusOK, "PATCH", path, setAttributes(map[string]any{"a": half}))
	expectDetail(t, tm.owner.do("PATCH", path, setAttributes(map[string]any{"b": half})), "attributes must be at most 16 KiB")
	tm.owner.expect(http.StatusOK, "PATCH", path, setAttributes(map[string]any{"a": nil, "b": half, "seats": nil}))
	expectAttrs(t, contactAttrs(tm.owner, tm.contact), map[string]any{"plan": "pro", "b": half})
}

func TestSetAttributesAccess(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	path := "/v1/contacts/" + tm.contact
	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"attributes": map[string]any{"plan": "pro"}})
	tm.conversation(tm.owner)
	set := setAttributes(map[string]any{"city": "Izmir"})

	gone := func(c *client) {
		t.Helper()
		if r := c.do("PATCH", path, set); r.status != http.StatusNotFound || r.str("code") != "not_found" || r.str("detail") != "no such contact" {
			t.Fatalf("want no such contact: %d %s", r.status, r.raw)
		}
	}
	gone(tm.agent)
	gone(other.owner)
	gone(other.apiKey(h))
	tm.scopedKey(h, "contacts:read").expectProblem(http.StatusForbidden, "insufficient_scope", "PATCH", path, set)
	expectAttrs(t, contactAttrs(tm.owner, tm.contact), map[string]any{"plan": "pro"})

	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.agent.expect(http.StatusOK, "PATCH", path, set)
	expectAttrs(t, contactAttrs(tm.owner, tm.contact), map[string]any{"plan": "pro", "city": "Izmir"})
}

func TestSetAttributesTriggers(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	setClock(h.clock, time.Date(2026, 10, 14, 9, 0, 0, 0, time.UTC))
	bt := newBroadcastTeam(t, h, bs)
	id := bt.triggeredOn(t, "service", 0, map[string]any{
		"event": "attribute_changed", "condition": map[string]any{"attribute": "plan", "op": "eq", "value": "pro"},
	})
	bt.start(t, id, map[string]any{"confirm_service": true})
	quiet := bt.identifyWith(t, unique("q"), unique("q")+"@example.org", map[string]any{"plan": "free"})
	loud := bt.identifyWith(t, unique("l"), unique("l")+"@example.org", map[string]any{"plan": "free"})
	set := setAttributes(map[string]any{"city": "Izmir"})
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+loud, set)
	if enrollmentOf(t, bt.owner, id, loud) != nil {
		t.Fatal("setting another attribute enrolled the contact")
	}
	set = setAttributes(map[string]any{"plan": "pro"})
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+loud, set)
	set["skip_triggers"] = true
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+quiet, set)
	if enrollmentOf(t, bt.owner, id, loud) == nil || enrollmentOf(t, bt.owner, id, quiet) != nil {
		t.Fatalf("enrolled %v", enrollments(t, bt.owner, id, ""))
	}
}

func TestSetAttributesMCP(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+tm.contact, map[string]any{"attributes": map[string]any{"plan": "pro", "seats": 3}})
	cs := h.mcpSession(tm.scopedKey(h, "contacts:read", "contacts:write").bearer)
	if _, errText := callTool(t, cs, "update_contact", map[string]any{"contact_id": tm.contact, "set_attributes": map[string]any{"city": "Izmir", "seats": nil}}); errText != "" {
		t.Fatalf("update_contact: %s", errText)
	}
	expectAttrs(t, contactAttrs(tm.owner, tm.contact), map[string]any{"plan": "pro", "city": "Izmir"})
	if _, errText := callTool(t, cs, "update_contact", map[string]any{
		"contact_id": tm.contact, "attributes": map[string]any{}, "set_attributes": map[string]any{"city": nil},
	}); !strings.Contains(errText, "not both") {
		t.Fatalf("update_contact with both: %q", errText)
	}
}
