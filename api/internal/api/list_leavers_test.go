package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

func TestListGrowthLeavers(t *testing.T) {
	h := newHarness(t)
	lt := newListTeam(t, h)
	news := lt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts", map[string]any{"inbox_id": lt.chatInbox, "name": "Kasım güncellemeleri"}).str("id")
	other := lt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts", map[string]any{"inbox_id": lt.chatInbox, "name": "Ekim güncellemeleri"}).str("id")

	empty := lt.owner.expect(http.StatusOK, "GET", "/v1/lists/"+lt.list+"/growth", nil).body["leavers"].(map[string]any)
	if empty["total"] != 0.0 || len(empty["by_reason"].([]any)) != 0 || empty["recent"].(map[string]any)["top_broadcast"] != nil {
		t.Fatalf("leavers of a list nobody left: %v", empty)
	}

	ids := map[string]string{}
	for _, name := range []string{"link", "one-click", "complaint", "erasure", "member", "old", "other", "stays"} {
		addr := name + "@example.test"
		ids[name] = lt.owner.expect(http.StatusCreated, "POST", "/v1/lists/"+lt.list+"/subscriptions", map[string]any{"email": addr, "consent": map[string]any{"confirmed": true}}).str("id")
	}
	now := time.Now()
	leave := func(name, reason string, at time.Time, broadcast any) {
		t.Helper()
		if _, err := h.st.Pool.Exec(context.Background(), `UPDATE list_subscriptions SET state = 'unsubscribed', unsubscribe_reason = $3,
			unsubscribed_at = $4, unsubscribe_broadcast_id = $5 WHERE workspace_id = $1 AND id = $2`, lt.ws, ids[name], reason, at, broadcast); err != nil {
			t.Fatal(err)
		}
	}
	leave("link", "link", now.Add(-time.Hour), news)
	leave("one-click", "one_click", now.Add(-2*time.Hour), news)
	leave("complaint", "complaint", now.Add(-3*time.Hour), news)
	leave("erasure", "erasure", now.Add(-4*time.Hour), nil)
	leave("member", "link", now.AddDate(0, 0, -40), news)
	leave("old", "member", now.AddDate(0, 0, -60), nil)
	leave("other", "link", now.Add(-5*time.Hour), other)

	g := lt.owner.expect(http.StatusOK, "GET", "/v1/lists/"+lt.list+"/growth", nil).body["leavers"].(map[string]any)
	if g["total"] != 7.0 {
		t.Fatalf("total: %v", g)
	}
	want := []string{"link:3", "complaint:1", "erasure:1", "member:1", "one_click:1"}
	got := []string{}
	for _, r := range g["by_reason"].([]any) {
		m := r.(map[string]any)
		got = append(got, m["reason"].(string)+":"+jsonNumber(m["count"]))
	}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("by_reason %v, want %v", got, want)
	}
	recent := g["recent"].(map[string]any)
	top, _ := recent["top_broadcast"].(map[string]any)
	if recent["days"] != 30.0 || recent["count"] != 5.0 || top == nil || top["count"] != 3.0 ||
		top["broadcast"].(map[string]any)["id"] != news || top["broadcast"].(map[string]any)["name"] != "Kasım güncellemeleri" {
		t.Fatalf("recent: %v", recent)
	}
	if r := lt.owner.expect(http.StatusOK, "GET", "/v1/lists/"+lt.list+"/growth?days=90", nil).body["leavers"].(map[string]any)["recent"].(map[string]any); r["days"] != 90.0 || r["count"] != 7.0 || r["top_broadcast"].(map[string]any)["count"] != 4.0 {
		t.Fatalf("recent over 90 days: %v", r)
	}

	foreign := newListTeam(t, h)
	foreign.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/lists/"+lt.list+"/growth", nil)
}

func jsonNumber(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func (c *client) uploadImport(path, csv string, fields map[string]string) response {
	c.h.t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	for k, v := range fields {
		_ = w.WriteField(k, v)
	}
	fw, _ := w.CreateFormFile("file", "people.csv")
	_, _ = fw.Write([]byte(csv))
	_ = w.Close()
	req, _ := http.NewRequest("POST", c.h.url+path, &buf)
	req.Header.Set("Content-Type", w.FormDataContentType())
	req.Header.Set("X-Forwarded-For", c.ip)
	if c.bearer != "" {
		req.Header.Set("Authorization", "Bearer "+c.bearer)
	} else {
		req.Header.Set("Origin", testOrigin)
	}
	if c.workspace != "" {
		req.Header.Set("Yuva-Workspace", c.workspace)
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.h.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := response{status: res.StatusCode, raw: raw, header: res.Header}
	_ = json.Unmarshal(raw, &out.body)
	return out
}

func TestListImportConstantsLimitsAndSize(t *testing.T) {
	h := newHarnessWith(t, func(d *api.Deps) { d.Imports.Resolver, d.Imports.MaxRows = importMX{}, 5000 })
	tm := newTeam(t, h)
	list := tm.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": tm.inbox, "name": "Zirve", "double_opt_in": false}).str("id")
	known := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Bora", "emails": []string{"bora@example.test"}, "attributes": map[string]any{"event": "zirve-2025"},
	}).str("id")

	csv := "email,name,city\nada@example.test,Ada,İzmir\nbora@example.test,Bora,Ankara\n"
	cols := []map[string]any{{"index": 0, "field": "email"}, {"index": 1, "field": "name"}, {"index": 2, "field": "attribute", "attribute": "city"}}
	mapping := func(constants any) string {
		m := map[string]any{"columns": cols}
		if constants != nil {
			m["constants"] = constants
		}
		b, _ := json.Marshal(m)
		return string(b)
	}
	consent := func(m string) map[string]string {
		return map[string]string{"attestation": "Everyone signed up at the fair.", "consent_source": "Zirve 2026 stand, November", "mapping": m}
	}
	base := "/v1/lists/" + list + "/imports"

	tooMany := []map[string]any{}
	for i := range 11 {
		tooMany = append(tooMany, map[string]any{"attribute": "k" + string(rune('a'+i)), "value": "v"})
	}
	for name, constants := range map[string]any{
		"over 10":            tooMany,
		"a mapped column":    []map[string]any{{"attribute": "city", "value": "Bursa"}},
		"named twice":        []map[string]any{{"attribute": "event", "value": "a"}, {"attribute": "event", "value": "b"}},
		"empty value":        []map[string]any{{"attribute": "event", "value": "  "}},
		"control characters": []map[string]any{{"attribute": "event", "value": "zirve\x002026"}},
		"bad attribute":      []map[string]any{{"attribute": "ev ent", "value": "x"}},
	} {
		if r := tm.owner.uploadImport(base, csv, consent(mapping(constants))); r.status != http.StatusBadRequest || r.body["code"] != "validation_failed" {
			t.Fatalf("constants %s: %d %s", name, r.status, r.raw)
		}
	}

	up := tm.owner.uploadImport(base, csv, consent(mapping([]map[string]any{{"attribute": "event", "value": " zirve-2026 "}})))
	if up.status != http.StatusAccepted {
		t.Fatalf("upload: %d %s", up.status, up.raw)
	}
	imp := up.str("id")
	if up.body["size_bytes"] != float64(len(csv)) || jsonNumber(up.body["constants"]) != `[{"attribute":"event","value":"zirve-2026"}]` {
		t.Fatalf("upload body: %s", up.raw)
	}
	runListImports(t, h, tm.ws)
	ready := tm.owner.expect(http.StatusOK, "GET", base+"/"+imp, nil)
	if ready.body["state"] != "ready" || ready.body["counts"].(map[string]any)["valid"] != 2.0 {
		t.Fatalf("validated: %s", ready.raw)
	}

	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", base+"/"+imp, map[string]any{
		"columns": cols, "constants": []map[string]any{{"attribute": "city", "value": "Bursa"}},
	})
	resent := tm.owner.expect(http.StatusOK, "PATCH", base+"/"+imp, map[string]any{"columns": cols})
	if resent.body["state"] != "validating" || jsonNumber(resent.body["constants"]) != `[{"attribute":"event","value":"zirve-2026"}]` || len(h.jobs("list_import", tm.ws)) != 1 {
		t.Fatalf("the same columns sent again without constants: %s", resent.raw)
	}
	runListImports(t, h, tm.ws)
	tm.owner.expect(http.StatusCreated, "POST", "/v1/custom-fields", map[string]any{"object": "contact", "key": "seats", "name": "Seats", "type": "number"})
	seats := []map[string]any{{"attribute": "seats", "value": "ten"}}
	if p := tm.owner.do("PATCH", base+"/"+imp, map[string]any{"columns": cols, "constants": seats}); p.status != http.StatusBadRequest || p.str("code") != "validation_failed" || !strings.Contains(p.str("detail"), "seats") {
		t.Fatalf("a constant the number field refuses: %d %s", p.status, p.raw)
	}
	if r := tm.owner.uploadImport(base, csv, consent(mapping(seats))); r.status != http.StatusBadRequest || !strings.Contains(r.str("detail"), "seats") {
		t.Fatalf("upload with a constant the number field refuses: %d %s", r.status, r.raw)
	}
	if r := tm.owner.uploadImport("/v1/contact-imports", csv, map[string]string{"mapping": mapping(seats)}); r.status != http.StatusBadRequest || !strings.Contains(r.str("detail"), "seats") {
		t.Fatalf("contact upload with a constant the number field refuses: %d %s", r.status, r.raw)
	}
	changed := tm.owner.expect(http.StatusOK, "PATCH", base+"/"+imp, map[string]any{
		"columns": cols, "constants": []map[string]any{{"attribute": "event", "value": "zirve-2026"}, {"attribute": "source", "value": "fair"}, {"attribute": "seats", "value": "10"}},
	})
	if changed.body["state"] != "ready" || len(changed.body["constants"].([]any)) != 3 || len(h.jobs("list_import", tm.ws)) != 0 {
		t.Fatalf("only constants changed: %s", changed.raw)
	}
	tm.owner.expect(http.StatusAccepted, "POST", base+"/"+imp+"/start", nil)
	runListImports(t, h, tm.ws)
	if done := tm.owner.expect(http.StatusOK, "GET", base+"/"+imp, nil); done.body["state"] != "done" || done.body["counts"].(map[string]any)["added"] != 2.0 {
		t.Fatalf("imported: %s", done.raw)
	}

	attrs := func(email string) map[string]any {
		t.Helper()
		found := items(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?q="+url.QueryEscape(email), nil))
		if len(found) != 1 {
			t.Fatalf("contacts for %s: %v", email, found)
		}
		return found[0]["attributes"].(map[string]any)
	}
	if a := attrs("ada@example.test"); a["event"] != "zirve-2026" || a["source"] != "fair" || a["city"] != "İzmir" || a["seats"] != 10.0 {
		t.Fatalf("new contact: %v", a)
	}
	if a := attrs("bora@example.test"); a["event"] != "zirve-2025" || a["source"] != "fair" || a["city"] != "Ankara" {
		t.Fatalf("existing contact %s: %v", known, a)
	}

	page := tm.owner.expect(http.StatusOK, "GET", base, nil)
	want := `{"error_rows_kept_days":7,"max_bytes":20971520,"max_rows":5000,"running_per_workspace":1,"unstarted_cancel_days":7}`
	if jsonNumber(page.body["limits"]) != want {
		t.Fatalf("limits: %s", page.raw)
	}
	if got := jsonNumber(tm.owner.expect(http.StatusOK, "GET", "/v1/contact-imports", nil).body["limits"]); got != want {
		t.Fatalf("contact import limits: %s", got)
	}

	contactCSV := "email\ncem@example.test\n"
	contacts := tm.owner.uploadImport("/v1/contact-imports", contactCSV, map[string]string{
		"mapping": `{"columns":[{"index":0,"field":"email"}],"constants":[{"attribute":"event","value":"zirve-2026"}]}`,
	})
	if contacts.status != http.StatusAccepted || contacts.body["size_bytes"] != float64(len(contactCSV)) || len(contacts.body["constants"].([]any)) != 1 {
		t.Fatalf("contact import: %d %s", contacts.status, contacts.raw)
	}

	other := newTeam(t, h)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", base, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", base+"/"+imp, map[string]any{"columns": cols, "constants": []any{}})
	if r := other.owner.uploadImport(base, csv, consent(mapping(nil))); r.status != http.StatusNotFound {
		t.Fatalf("upload to another workspace's list: %d %s", r.status, r.raw)
	}
}

func TestImportFindsATagBehindTheCountedNames(t *testing.T) {
	h := newHarnessWith(t, func(d *api.Deps) { d.Imports.Resolver = importMX{} })
	tm := newTeam(t, h)
	vip := tm.newTag("VIP")
	var csv strings.Builder
	csv.WriteString("email,Tags\n")
	for row := range 100 {
		fmt.Fprintf(&csv, "p%d@example.test,x%d", row, row*100)
		for n := range 99 {
			fmt.Fprintf(&csv, ";x%d", row*100+n+1)
		}
		csv.WriteString("\n")
	}
	csv.WriteString("last@example.test,vip\n")
	up := tm.owner.uploadImport("/v1/contact-imports", csv.String(), nil)
	if up.status != http.StatusAccepted {
		t.Fatalf("upload: %d %s", up.status, up.raw)
	}
	path := "/v1/contact-imports/" + up.str("id")
	runListImports(t, h, tm.ws)
	tm.owner.expect(http.StatusAccepted, "POST", path+"/start", nil)
	runListImports(t, h, tm.ws)
	if done := tm.owner.expect(http.StatusOK, "GET", path, nil); done.str("state") != "done" || done.body["counts"].(map[string]any)["unknown_tags"] != 10000.0 {
		t.Fatalf("done: %s", done.raw)
	}
	found := items(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?q=last@example.test", nil))
	if len(found) != 1 {
		t.Fatalf("contacts: %v", found)
	}
	expectTags(t, tagsIn(found[0]["tag_ids"]), vip)
}

func TestImportsAddContactTags(t *testing.T) {
	h := newHarnessWith(t, func(d *api.Deps) { d.Imports.Resolver = importMX{} })
	tm := newTeam(t, h)
	list := tm.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": tm.inbox, "name": "News", "double_opt_in": false}).str("id")
	vip, lead, keep := tm.newTag("VIP"), tm.newTag("Lead"), tm.newTag("Keep")
	newTeam(t, h).newTag("Nope")
	many := tm.newTags("many", 19)
	csv := "email,Tags\n" +
		"ada@example.test,\" vip ; LEAD;vip;nope;Nope;;\"\n" +
		"bora@example.test,lead;gone\n" +
		"cem@example.test,\n" +
		"full@example.test,Keep;VIP;Lead\n" +
		"not-an-address,refused\n"

	tagsByEmail := func(email string) []string {
		t.Helper()
		found := items(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?q="+url.QueryEscape(email), nil))
		if len(found) != 1 {
			t.Fatalf("contacts for %s: %v", email, found)
		}
		return tagsIn(found[0]["tag_ids"])
	}
	for name, c := range map[string]struct {
		base   string
		fields map[string]string
	}{
		"contacts": {"/v1/contact-imports", nil},
		"list":     {"/v1/lists/" + list + "/imports", map[string]string{"attestation": "They agreed.", "consent_source": "Fair"}},
	} {
		file := strings.ReplaceAll(csv, "@", "@"+name+".")
		tm.newContact(map[string]any{"name": "Bora", "emails": []string{"bora@" + name + ".example.test"}, "tag_ids": []string{keep}})
		tm.newContact(map[string]any{"name": "Full", "emails": []string{"full@" + name + ".example.test"}, "tag_ids": many})
		up := tm.owner.uploadImport(c.base, file, c.fields)
		if up.status != http.StatusAccepted {
			t.Fatalf("%s: upload %d %s", name, up.status, up.raw)
		}
		path := c.base + "/" + up.str("id")
		runListImports(t, h, tm.ws)
		ready := tm.owner.expect(http.StatusOK, "GET", path, nil)
		counts := ready.body["counts"].(map[string]any)
		if ready.str("state") != "ready" || ready.body["columns"].([]any)[1].(map[string]any)["field"] != "tags" || counts["unknown_tags"] != 2.0 {
			t.Fatalf("%s: validated %s", name, ready.raw)
		}
		late := tm.newTag("gone")
		seen := lastEvent(tm.owner)
		if started := tm.owner.expect(http.StatusAccepted, "POST", path+"/start", nil); started.body["counts"].(map[string]any)["unknown_tags"] != 2.0 {
			t.Fatalf("%s: started %s", name, started.raw)
		}
		runListImports(t, h, tm.ws)
		done := tm.owner.expect(http.StatusOK, "GET", path, nil)
		if done.str("state") != "done" || done.body["counts"].(map[string]any)["unknown_tags"] != 1.0 {
			t.Fatalf("%s: done %s", name, done.raw)
		}
		expectTags(t, tagsByEmail("ada@"+name+".example.test"), lead, vip)
		expectTags(t, tagsByEmail("bora@"+name+".example.test"), late, keep, lead)
		expectTags(t, tagsByEmail("cem@"+name+".example.test"))
		expectTags(t, tagsByEmail("full@"+name+".example.test"), append([]string{keep}, many...)...)
		if n := len(updatedContacts(tm.owner, seen)); n != 0 {
			t.Fatalf("%s: %d contact.updated for an import", name, n)
		}
		tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/contact-tags/"+late, nil)
	}
	if n := len(items(tm.owner.expect(http.StatusOK, "GET", "/v1/contact-tags", nil))); n != 22 {
		t.Fatalf("an import created tags: %d", n)
	}
}

func TestImportTagsOnlyContactsTheStarterSees(t *testing.T) {
	h := newHarnessWith(t, func(d *api.Deps) { d.Imports.Resolver = importMX{} })
	tm := newTeam(t, h)
	vip := tm.newTag("VIP")
	other := tm.newInbox(unique("other"))
	list := tm.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": tm.inbox, "name": "News", "double_opt_in": false}).str("id")
	key := func(scopes ...string) *client {
		c := h.client()
		c.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": unique("key"), "inbox_ids": []string{tm.inbox}, "scopes": scopes}).str("secret")
		return c
	}
	full := key("lists:read", "lists:write", "contacts:read", "contacts:write")
	tagsOf := func(email string) []string {
		t.Helper()
		found := items(tm.owner.expect(http.StatusOK, "GET", "/v1/contacts?q="+url.QueryEscape(email), nil))
		if len(found) != 1 {
			t.Fatalf("contacts for %s: %v", email, found)
		}
		return tagsIn(found[0]["tag_ids"])
	}
	consent := map[string]string{"attestation": "They agreed.", "consent_source": "Fair"}
	lists := "/v1/lists/" + list + "/imports"
	for name, c := range map[string]struct {
		base   string
		fields map[string]string
		upload *client
		start  *client
		hidden bool
	}{
		"contacts": {"/v1/contact-imports", nil, full, full, true},
		"started":  {"/v1/contact-imports", nil, tm.owner, full, true},
		"list":     {lists, consent, full, full, true},
		"owner":    {lists, consent, full, tm.owner, false},
	} {
		at := "@" + name + ".example.test"
		for who, inbox := range map[string]string{"hidden": other, "seen": tm.inbox} {
			tm.newContact(map[string]any{"name": who, "emails": []string{who + at}, "external_ids": []map[string]any{{"inbox_id": inbox, "external_id": who + name}}})
		}
		up := c.upload.uploadImport(c.base, "email,Tags\nhidden"+at+",vip\nseen"+at+",vip\nnew"+at+",vip\nplain"+at+",\n", c.fields)
		if up.status != http.StatusAccepted {
			t.Fatalf("%s: upload %d %s", name, up.status, up.raw)
		}
		path := c.base + "/" + up.str("id")
		runListImports(t, h, tm.ws)
		c.start.expect(http.StatusAccepted, "POST", path+"/start", nil)
		runListImports(t, h, tm.ws)
		done := tm.owner.expect(http.StatusOK, "GET", path, nil)
		want, hidden := 0.0, []string{vip}
		if c.hidden {
			want, hidden = 1.0, nil
		}
		if done.str("state") != "done" || done.body["counts"].(map[string]any)["not_tagged"] != want {
			t.Fatalf("%s: done %s", name, done.raw)
		}
		expectTags(t, tagsOf("hidden"+at), hidden...)
		expectTags(t, tagsOf("seen"+at), vip)
		expectTags(t, tagsOf("new"+at), vip)
		rows := string(tm.owner.do("GET", path+"/errors", nil).raw)
		if got := strings.Contains(rows, "hidden"+at) && strings.Contains(rows, "not_tagged"); got != c.hidden || strings.Contains(rows, "seen"+at) {
			t.Fatalf("%s: errors %s", name, rows)
		}
	}

	narrow := key("lists:read", "lists:write")
	mapped := map[string]string{"mapping": `{"columns":[{"index":0,"field":"email"},{"index":1,"field":"tags"}]}`}
	for k, v := range consent {
		mapped[k] = v
	}
	csv := "email,Tags\nlast@example.test,vip\n"
	if r := narrow.uploadImport(lists, csv, mapped); r.status != http.StatusForbidden || r.str("code") != "insufficient_scope" {
		t.Fatalf("tags mapped without contacts:write: %d %s", r.status, r.raw)
	}
	up := narrow.uploadImport(lists, csv, consent)
	if up.status != http.StatusAccepted {
		t.Fatalf("upload: %d %s", up.status, up.raw)
	}
	path := lists + "/" + up.str("id")
	runListImports(t, h, tm.ws)
	narrow.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", path+"/start", nil)
	narrow.expect(http.StatusOK, "PATCH", path, map[string]any{"columns": []map[string]any{{"index": 0, "field": "email"}}})
	runListImports(t, h, tm.ws)
	narrow.expect(http.StatusAccepted, "POST", path+"/start", nil)
	runListImports(t, h, tm.ws)
	expectTags(t, tagsOf("last@example.test"))
}
