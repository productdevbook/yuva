package api_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

const noSuchID = "00000000-0000-7000-8000-000000000000"

func (tm team) newTag(name string) string {
	return tm.owner.expect(http.StatusCreated, "POST", "/v1/contact-tags", map[string]any{"name": name}).str("id")
}

func (tm team) newTags(prefix string, n int) []string {
	out := make([]string, n)
	for i := range out {
		out[i] = tm.newTag(fmt.Sprintf("%s %02d", prefix, i))
	}
	return out
}

func (tm team) newContact(body map[string]any) string {
	return tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", body).str("id")
}

func tagsIn(v any) []string {
	out := []string{}
	for _, id := range v.([]any) {
		out = append(out, id.(string))
	}
	return out
}

func tagsOf(c *client, contact string) []string {
	c.h.t.Helper()
	return tagsIn(c.expect(http.StatusOK, "GET", "/v1/contacts/"+contact, nil).body["tag_ids"])
}

func expectTags(t *testing.T, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("tags %v, want %v", got, want)
	}
}

func expectRefusal(t *testing.T, r response, status int, code, detail string) {
	t.Helper()
	if r.status != status || r.str("code") != code || r.str("detail") != detail {
		t.Fatalf("want %d %s %q: %d %s", status, code, detail, r.status, r.raw)
	}
}

func tagContacts(t *testing.T, c *client, contacts, add, remove []string) (float64, map[string]string) {
	t.Helper()
	r := c.expect(http.StatusOK, "POST", "/v1/contacts/tags", map[string]any{"contact_ids": contacts, "add": add, "remove": remove})
	failed := map[string]string{}
	for _, f := range r.body["failed"].([]any) {
		m := f.(map[string]any)
		failed[m["contact_id"].(string)] = m["code"].(string) + ": " + m["detail"].(string)
	}
	return r.body["changed"].(float64), failed
}

func updatedContacts(c *client, after int64) []map[string]any {
	var out []map[string]any
	for _, e := range feed(c, after) {
		if e["type"] == "contact.updated" {
			out = append(out, e["data"].(map[string]any))
		}
	}
	return out
}

func TestContactTagDefinitions(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	const path = "/v1/contact-tags"

	vip := tm.owner.expect(http.StatusCreated, "POST", path, map[string]any{"name": " VIP "})
	if vip.str("name") != "VIP" || vip.str("color") != "#6b7280" || vip.str("created_at") == "" {
		t.Fatalf("created %s", vip.raw)
	}
	id := vip.str("id")
	beta := tm.apiKey(h).expect(http.StatusCreated, "POST", path, map[string]any{"name": "beta", "color": "#FF0000"})
	if beta.str("color") != "#ff0000" {
		t.Fatalf("created by a key %s", beta.raw)
	}
	expectRefusal(t, tm.owner.do("POST", path, map[string]any{"name": "vip"}), http.StatusConflict, "tag_taken", "another tag has this name")
	expectRefusal(t, tm.owner.do("PATCH", path+"/"+id, map[string]any{"name": "BETA"}), http.StatusConflict, "tag_taken", "another tag has this name")
	for _, body := range []map[string]any{{"name": " "}, {"name": strings.Repeat("a", 65)}, {"name": "x", "color": "red"}} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, body)
	}
	if r := tm.owner.expect(http.StatusOK, "PATCH", path+"/"+id, map[string]any{"name": "vip"}); r.str("name") != "vip" || r.str("color") != "#6b7280" {
		t.Fatalf("renamed %s", r.raw)
	}
	names := func(c *client) []string {
		var out []string
		for _, x := range c.expect(http.StatusOK, "GET", path, nil).body["items"].([]any) {
			out = append(out, x.(map[string]any)["name"].(string))
		}
		return out
	}
	if got := names(tm.agent); !slices.Equal(got, []string{"beta", "vip"}) {
		t.Fatalf("the agent lists %v", got)
	}

	for _, c := range []*client{tm.agent, keyClient(h, tm.owner, "contacts:read")} {
		code := "forbidden"
		if c != tm.agent {
			code = "insufficient_scope"
		}
		c.expectProblem(http.StatusForbidden, code, "POST", path, map[string]any{"name": "mine"})
		c.expectProblem(http.StatusForbidden, code, "PATCH", path+"/"+id, map[string]any{"name": "mine"})
		c.expectProblem(http.StatusForbidden, code, "DELETE", path+"/"+id, nil)
	}
	keyClient(h, tm.owner, "conversations:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", path, nil)

	if got := names(other.owner); len(got) != 0 {
		t.Fatalf("another workspace lists %v", got)
	}
	other.newTag("vip")
	expectRefusal(t, other.owner.do("PATCH", path+"/"+id, map[string]any{"name": "taken over"}), http.StatusNotFound, "not_found", "no such tag")
	expectRefusal(t, other.owner.do("DELETE", path+"/"+id, nil), http.StatusNotFound, "not_found", "no such tag")

	tm.owner.expect(http.StatusNoContent, "DELETE", path+"/"+id, nil)
	expectRefusal(t, tm.owner.do("DELETE", path+"/"+id, nil), http.StatusNotFound, "not_found", "no such tag")
	for action, want := range map[string][]string{"contact_tag.created": {"beta", "VIP"}, "contact_tag.deleted": {"vip"}} {
		var got []string
		for _, e := range actionEntries(t, tm.owner, action) {
			got = append(got, detailsOf(e)["name"].(string))
			if targetOf(e)["type"] != "contact_tag" {
				t.Fatalf("%s target %v", action, e)
			}
		}
		slices.SortFunc(got, func(a, b string) int { return strings.Compare(strings.ToLower(a), strings.ToLower(b)) })
		if !slices.Equal(got, want) {
			t.Fatalf("%s entries %v, want %v", action, got, want)
		}
	}
}

func TestContactTagLimit(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	if _, err := h.st.Pool.Exec(t.Context(), `INSERT INTO contact_tags (id, workspace_id, name, color, created_at)
		SELECT gen_random_uuid(), $1, 'tag ' || g, '#6b7280', now() FROM generate_series(1, 197) g`, tm.ws); err != nil {
		t.Fatal(err)
	}
	statuses := make([]int, 8)
	var wg sync.WaitGroup
	for i := range statuses {
		wg.Go(func() {
			statuses[i] = tm.owner.do("POST", "/v1/contact-tags", map[string]any{"name": fmt.Sprintf("parallel %d", i)}).status
		})
	}
	wg.Wait()
	created := 0
	for _, s := range statuses {
		if s == http.StatusCreated {
			created++
		} else if s != http.StatusConflict {
			t.Fatalf("statuses %v", statuses)
		}
	}
	if created != 3 {
		t.Fatalf("%d created with three left", created)
	}
	expectRefusal(t, tm.owner.do("POST", "/v1/contact-tags", map[string]any{"name": "one more"}), http.StatusConflict, "limit_reached", "a workspace has at most 200 tags")
}

func TestContactTagsOnCreateAndUpdate(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	many := tm.newTags("tag", 21)
	foreign := other.newTag("foreign")

	expectTags(t, tagsOf(tm.owner, tm.contact))
	r := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Tagged", "tag_ids": []string{many[1], many[0], many[1]}})
	expectTags(t, tagsIn(r.body["tag_ids"]), many[0], many[1])
	id := r.str("id")
	path := "/v1/contacts/" + id
	expectTags(t, tagsIn(tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"name": "Renamed"}).body["tag_ids"]), many[0], many[1])

	after := lastEvent(tm.owner)
	expectTags(t, tagsIn(tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"tag_ids": []string{many[2]}}).body["tag_ids"]), many[2])
	if evs := updatedContacts(tm.owner, after); len(evs) != 1 || !slices.Equal(tagsIn(evs[0]["tag_ids"]), []string{many[2]}) {
		t.Fatalf("events %v", evs)
	}

	const unknown, tooMany = "tag_ids names a tag that does not exist", "a contact has at most 20 tags"
	for _, bad := range []struct {
		ids    []string
		detail string
	}{{[]string{many[0], noSuchID}, unknown}, {[]string{foreign}, unknown}, {many, tooMany}} {
		expectDetail(t, tm.owner.do("PATCH", path, map[string]any{"name": "Kept out", "tag_ids": bad.ids}), "tag_ids", bad.detail)
		expectDetail(t, tm.owner.do("POST", "/v1/contacts", map[string]any{"name": "Kept out", "tag_ids": bad.ids}), "tag_ids", bad.detail)
	}
	expectTags(t, tagsOf(tm.owner, id), many[2])
	if n := len(contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?q=kept", nil))); n != 0 {
		t.Fatalf("%d contacts written by refused calls", n)
	}
	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"tag_ids": many[:20]})
	expectTags(t, tagsIn(tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"tag_ids": []string{}}).body["tag_ids"]))
}

func TestTagSeveralContacts(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	const path = "/v1/contacts/tags"
	tags := tm.newTags("tag", 21)
	full := tm.newContact(map[string]any{"name": "Full", "tag_ids": tags[:20]})
	fresh := tm.newContact(map[string]any{"name": "Fresh"})
	done := tm.newContact(map[string]any{"name": "Done", "tag_ids": []string{tags[20]}})

	after := lastEvent(tm.owner)
	changed, failed := tagContacts(t, tm.owner, []string{full, fresh, fresh, done, noSuchID, other.contact}, []string{tags[20]}, nil)
	want := map[string]string{full: "limit_reached: a contact has at most 20 tags", noSuchID: "not_found: no such contact", other.contact: "not_found: no such contact"}
	if changed != 1 || fmt.Sprint(failed) != fmt.Sprint(want) {
		t.Fatalf("changed %v, failed %v", changed, failed)
	}
	if evs := updatedContacts(tm.owner, after); len(evs) != 1 || evs[0]["id"] != fresh || !slices.Equal(tagsIn(evs[0]["tag_ids"]), []string{tags[20]}) {
		t.Fatalf("events %v", evs)
	}
	expectTags(t, tagsOf(tm.owner, full), tags[:20]...)
	expectTags(t, tagsOf(other.owner, other.contact))

	if changed, failed = tagContacts(t, tm.owner, []string{full, done}, []string{tags[20]}, []string{tags[0]}); changed != 1 || len(failed) != 0 {
		t.Fatalf("swapping one of 20: changed %v, failed %v", changed, failed)
	}
	expectTags(t, tagsOf(tm.owner, full), tags[1:]...)

	one, foreign := []string{fresh}, other.newTag("foreign")
	tooMany := slices.Repeat(one, 101)
	for _, bad := range []struct {
		body   map[string]any
		detail string
	}{
		{map[string]any{"contact_ids": one}, "add or remove must name a tag"},
		{map[string]any{"contact_ids": one, "add": []string{}, "remove": []string{}}, "add or remove must name a tag"},
		{map[string]any{"contact_ids": one, "add": tags[:2], "remove": tags[1:3]}, "add and remove name the same tag"},
		{map[string]any{"contact_ids": []string{}, "add": tags[:1]}, "contact_ids must name 1 to 100 contacts"},
		{map[string]any{"contact_ids": tooMany, "add": tags[:1]}, "contact_ids must name 1 to 100 contacts"},
		{map[string]any{"contact_ids": one, "add": tags}, "add names at most 20 tags"},
		{map[string]any{"contact_ids": one, "add": []string{foreign}}, "add names a tag that does not exist"},
		{map[string]any{"contact_ids": one, "remove": []string{noSuchID}}, "remove names a tag that does not exist"},
	} {
		expectRefusal(t, tm.owner.do("POST", path, bad.body), http.StatusBadRequest, "validation_failed", bad.detail)
	}
	expectTags(t, tagsOf(tm.owner, fresh), tags[20])
	keyClient(h, tm.owner, "contacts:read").expectProblem(http.StatusForbidden, "insufficient_scope", "POST", path, map[string]any{"contact_ids": one, "add": tags[:1]})
}

func TestContactTagsAgentVisibility(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	hidden := tm.newInbox("Private")
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	key, tag := tm.apiKey(h), tm.newTag("vip")
	secret := tm.newContact(map[string]any{"name": "Secret", "tag_ids": []string{tag}})
	key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": hidden, "contact_id": secret})
	tm.conversation(tm.owner)

	changed, failed := tagContacts(t, tm.agent, []string{tm.contact, secret}, nil, []string{tag})
	if changed != 0 || len(failed) != 1 || failed[secret] != "not_found: no such contact" {
		t.Fatalf("changed %v, failed %v", changed, failed)
	}
	if changed, failed = tagContacts(t, tm.agent, []string{tm.contact, secret}, []string{tag}, nil); changed != 1 || len(failed) != 1 {
		t.Fatalf("changed %v, failed %v", changed, failed)
	}
	expectTags(t, tagsOf(tm.owner, secret), tag)
	if got := contactIDs(tm.agent.expect(http.StatusOK, "GET", "/v1/contacts?tag_id="+tag, nil)); !slices.Equal(got, []string{tm.contact}) {
		t.Fatalf("the agent lists %v", got)
	}
	if c := contactCounts(tm.agent, "?tag_id="+tag); c["total"] != 1.0 {
		t.Fatalf("the agent counts %v", c)
	}
	tm.agent.expect(http.StatusOK, "PATCH", "/v1/contacts/"+tm.contact, map[string]any{"tag_ids": []string{}})
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/contacts/"+secret, map[string]any{"tag_ids": []string{}})
}

func TestContactTagFilterViewsAndExport(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	a, b, c := tm.newTag("alpha"), tm.newTag("Beta"), tm.newTag("=gamma")
	create := func(name string, tags ...string) string {
		h.clock.Advance(time.Second)
		return tm.newContact(map[string]any{"name": name, "tag_ids": tags})
	}
	both, onlyA := create("Both", b, a), create("Only A", a)
	onlyC := create("Only C", c)

	for query, want := range map[string][]string{
		"tag_id=" + a:                      {onlyA, both},
		"tag_id=" + a + "&tag_id=" + b:     {both},
		"tag_id=" + a + "&tag_id=" + a:     {onlyA, both},
		"tag_id=" + b + "&tag_id=" + c:     nil,
		"tag_id=" + a + "&q=only":          {onlyA},
		"tag_id=" + noSuchID:               nil,
		"tag_id=" + other.newTag("theirs"): nil,
	} {
		if got := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?"+query, nil)); !slices.Equal(got, want) {
			t.Errorf("list %q gave %v, want %v", query, got, want)
		}
		if got := contactIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?sort=last_seen&"+query, nil)); len(got) != len(want) {
			t.Errorf("list by activity %q gave %v, want %v", query, got, want)
		}
		if got := exportContacts(t, tm.owner, "?"+query).ids(); !slices.Equal(got, want) {
			t.Errorf("export %q gave %v, want %v", query, got, want)
		}
		if got := contactCounts(tm.owner, "?"+query); got["total"] != float64(len(want)) {
			t.Errorf("counts %q gave %v, want %d", query, got, len(want))
		}
	}
	for _, path := range []string{"/v1/contacts", "/v1/contacts/counts", "/v1/contacts/export"} {
		expectField(t, tm.owner.do("GET", path+"?"+strings.Repeat("tag_id="+a+"&", 11), nil), http.StatusBadRequest, "validation_failed", "tag_id")
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", path+"?tag_id=x", nil)
	}
	h.clock.Advance(time.Second)
	e := exportContacts(t, tm.owner, "?tag_id="+a)
	if got := e.row(t, both)["tags"]; got != "alpha; Beta" {
		t.Fatalf("tags cell %q", got)
	}
	if got := exportContacts(t, tm.owner, "?id="+onlyC).row(t, onlyC)["tags"]; got != "'=gamma" {
		t.Fatalf("formula cell %q", got)
	}
	named := false
	for _, entry := range actionEntries(t, tm.owner, "contacts.exported") {
		named = named || fmt.Sprint(detailsOf(entry)["filters"]) == "[tag_id]"
	}
	if !named {
		t.Fatal("no audit entry names the tag_id filter")
	}

	view := func(name, tags string) response {
		return tm.newView(tm.owner, map[string]any{"object": "contact", "visibility": "workspace", "name": name, "filters": map[string]any{"tag_id": tags, "kind": "visitor"}})
	}
	two, one := view("Two", strings.ToUpper(a)+", "+b+","+a), view("One", a)
	if two.body["count"] != 1.0 || one.body["count"] != 2.0 || two.body["filters"].(map[string]any)["tag_id"] != a+","+b {
		t.Fatalf("views %s %s", two.raw, one.raw)
	}
	for _, bad := range []string{"x", noSuchID, a + "," + noSuchID, ""} {
		expectField(t, tm.owner.do("POST", "/v1/views", map[string]any{"object": "contact", "visibility": "workspace", "name": "Bad",
			"filters": map[string]any{"tag_id": bad}}), http.StatusBadRequest, "validation_failed", "tag_id")
	}

	after := lastEvent(tm.owner)
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contact-tags/"+a, nil)
	if evs := updatedContacts(tm.owner, after); len(evs) != 0 {
		t.Fatalf("deleting a tag sent %v", evs)
	}
	expectTags(t, tagsOf(tm.owner, both), b)
	expectTags(t, tagsOf(tm.owner, onlyA))
	filters := map[string]map[string]any{}
	for _, v := range tm.owner.expect(http.StatusOK, "GET", "/v1/views?object=contact", nil).body["items"].([]any) {
		m := v.(map[string]any)
		filters[m["name"].(string)] = m["filters"].(map[string]any)
	}
	if f := filters["Two"]; f["tag_id"] != b || f["kind"] != "visitor" {
		t.Fatalf("the view of two tags holds %v", f)
	}
	if f := filters["One"]; f["tag_id"] != nil || f["kind"] != "visitor" {
		t.Fatalf("the view of the deleted tag holds %v", f)
	}
}

func TestContactTagsMergeAndDeletion(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	tm := ct.team
	tags := tm.newTags("tag", 25)
	keep := tm.newContact(map[string]any{"name": "Keep", "tag_ids": tags[:15]})
	gone := tm.newContact(map[string]any{"name": "Gone", "tag_ids": tags[10:]})
	after := lastEvent(tm.owner)
	r := tm.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+keep+"/merge", map[string]any{"source_id": gone})
	expectTags(t, tagsIn(r.body["tag_ids"]), tags...)
	if evs := updatedContacts(tm.owner, after); len(evs) != 1 || len(tagsIn(evs[0]["tag_ids"])) != 25 {
		t.Fatalf("events %v", evs)
	}
	if changed, failed := tagContacts(t, tm.owner, []string{keep}, nil, tags[:1]); changed != 1 || len(failed) != 0 {
		t.Fatalf("taking one of 25: %v %v", changed, failed)
	}
	if changed, failed := tagContacts(t, tm.owner, []string{keep}, tags[:1], nil); changed != 0 || !strings.HasPrefix(failed[keep], "limit_reached") {
		t.Fatalf("adding to 24: %v %v", changed, failed)
	}

	visitor := ct.session(h, map[string]any{})
	person := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-tags"})})
	tagContacts(t, tm.owner, []string{visitor.contactID}, tags[:2], nil)
	tagContacts(t, tm.owner, []string{person.contactID}, tags[1:3], nil)
	merged := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-tags"}), "visitor_id": visitor.visitor})
	if merged.contactID != person.contactID {
		t.Fatalf("the visitor became %s, want %s", merged.contactID, person.contactID)
	}
	expectTags(t, tagsOf(tm.owner, person.contactID), tags[:3]...)
	if raw := fmt.Sprint(merged.body); strings.Contains(raw, "tag_ids") || strings.Contains(raw, tags[0]) {
		t.Fatalf("the contact's session shows tags: %s", raw)
	}

	id, _ := finishedExport(h, tm.owner, tm.ws, person.contactID, map[string]any{})
	if got := fmt.Sprint(openExport(t, tm.owner, person.contactID, id).json("contact.json")["tags"]); got != "[tag 00 tag 01 tag 02]" {
		t.Fatalf("contact.json tags %s", got)
	}

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+keep, nil)
	var left int
	if err := h.st.Pool.QueryRow(t.Context(), "SELECT count(*) FROM contact_tag_assignments WHERE workspace_id = $1", tm.ws).Scan(&left); err != nil || left != 3 {
		t.Fatalf("%d assignments left, %v", left, err)
	}
	if n := len(tm.owner.expect(http.StatusOK, "GET", "/v1/contact-tags", nil).body["items"].([]any)); n != 25 {
		t.Fatalf("%d tags after deleting a contact", n)
	}
}

func TestContactTagsWebhook(t *testing.T) {
	h := privateHarness(t)
	tm := newTeam(t, h)
	rcv := newReceiver(t)
	tm.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"contact.updated"}})
	tag := tm.newTag("vip")
	tagContacts(t, tm.owner, []string{tm.contact}, []string{tag}, nil)
	h.runWebhooks(tm.ws)
	if got := rcv.take(); len(got) != 1 || !strings.Contains(strings.ReplaceAll(string(got[0].body), " ", ""), `"tag_ids":["`+tag+`"]`) {
		t.Fatalf("webhooks %v", got)
	}
}

func TestMCPContactTags(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	a, b := tm.newTag("alpha"), tm.newTag("beta")
	cs := h.mcpSession(apiKey(tm.owner, unique("tagger"), "contacts:read", "contacts:write"))
	out, errText := callTool(t, cs, "list_contact_tags", map[string]any{})
	if items, _ := out["items"].([]any); errText != "" || len(items) != 2 || items[0].(map[string]any)["name"] != "alpha" {
		t.Fatalf("list_contact_tags: %v %s", out, errText)
	}
	made, errText := callTool(t, cs, "create_contact", map[string]any{"name": "Made", "tag_ids": []string{a}})
	if errText != "" {
		t.Fatal(errText)
	}
	expectTags(t, tagsIn(made["tag_ids"]), a)
	id := made["id"].(string)
	out, errText = callTool(t, cs, "tag_contacts", map[string]any{"contact_ids": []string{id, noSuchID}, "add": []string{b}})
	if errText != "" || out["changed"] != 1.0 || len(out["failed"].([]any)) != 1 {
		t.Fatalf("tag_contacts: %v %s", out, errText)
	}
	out, errText = callTool(t, cs, "search_contacts", map[string]any{"tag_ids": []string{a, b}})
	if items, _ := out["items"].([]any); errText != "" || len(items) != 1 || items[0].(map[string]any)["id"] != id {
		t.Fatalf("search_contacts: %v %s", out, errText)
	}
	if out, errText = callTool(t, cs, "update_contact", map[string]any{"contact_id": id, "tag_ids": []string{}}); errText != "" || len(out["tag_ids"].([]any)) != 0 {
		t.Fatalf("update_contact: %v %s", out, errText)
	}
	if out, errText = callTool(t, cs, "search_contacts", map[string]any{}); errText != "" || len(out["items"].([]any)) != 2 {
		t.Fatalf("search_contacts without tags: %v %s", out, errText)
	}
}
