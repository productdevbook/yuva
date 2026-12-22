package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/realtime"
)

func proactive(fields map[string]any) map[string]any {
	out := map[string]any{"name": "Pricing", "text": "Questions about a plan?", "url_patterns": []string{"/pricing"}}
	for k, v := range fields {
		out[k] = v
	}
	return out
}

func proactiveNames(items []map[string]any) string {
	var out []string
	for i, m := range items {
		if m["position"] != float64(i) {
			return fmt.Sprintf("position %v at %d", m["position"], i)
		}
		out = append(out, m["name"].(string))
	}
	return strings.Join(out, " ")
}

func TestProactiveMessagePermissions(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	id := ct.owner.expect(http.StatusCreated, "POST", path, proactive(nil)).str("id")

	adminEmail := unique("admin") + "@example.com"
	ct.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": adminEmail, "role": "admin"})
	admin := h.client()
	admin.signIn(adminEmail)
	oauth := h.client()
	oauth.bearer = h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin, []string{"inboxes:read", "inboxes:manage"})
	for who, c := range map[string]*client{"owner": ct.owner, "admin": admin, "key": ct.scopedKey(h, "inboxes:read", "inboxes:manage"), "OAuth": oauth} {
		made := c.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"name": who})).str("id")
		if got := c.expect(http.StatusOK, "PATCH", path+"/"+made, map[string]any{"enabled": false}); got.body["enabled"] != false {
			t.Fatalf("%s: %s", who, got.raw)
		}
		c.expect(http.StatusOK, "PUT", path+"/order", map[string]any{"ids": []string{made, id}})
		c.expect(http.StatusNoContent, "DELETE", path+"/"+made, nil)
		if got := items(c.expect(http.StatusOK, "GET", path, nil)); len(got) != 1 || got[0]["id"] != id {
			t.Fatalf("%s lists %v", who, got)
		}
	}

	refused := func(c *client, channel string, status int, code string) {
		t.Helper()
		at := "/v1/channels/" + channel + "/proactive-messages"
		c.expectProblem(status, code, "POST", at, proactive(nil))
		c.expectProblem(status, code, "PATCH", at+"/"+id, map[string]any{"name": "Theirs"})
		c.expectProblem(status, code, "DELETE", at+"/"+id, nil)
		c.expectProblem(status, code, "PUT", at+"/order", map[string]any{"ids": []string{id}})
	}
	ct.agent.expect(http.StatusOK, "GET", path, nil)
	refused(ct.agent, ct.channel, http.StatusForbidden, "forbidden")
	reader := ct.scopedKey(h, "inboxes:read")
	reader.expect(http.StatusOK, "GET", path, nil)
	refused(reader, ct.channel, http.StatusForbidden, "insufficient_scope")
	ct.scopedKey(h, "conversations:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", path, nil)

	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path, nil)
	refused(other.owner, ct.channel, http.StatusNotFound, "not_found")
	theirs := "/v1/channels/" + other.channel + "/proactive-messages"
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", theirs+"/"+id, map[string]any{"name": "Theirs"})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", theirs+"/"+id, nil)
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.inbox+"/channels", map[string]any{
		"kind": "chat", "name": "Docs", "chat": map[string]any{"allowed_origins": []string{ct.origin}},
	}).str("id")
	ct.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/channels/"+second+"/proactive-messages/"+id, map[string]any{"name": "Moved"})
	ct.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/channels/"+second+"/proactive-messages", nil)

	mailOwner, mailOwnerID := ct.newAgent()
	mailbox := mailOwner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Mine", "slug": unique("mine"), "owner_member_id": mailOwnerID}).body["inbox"].(map[string]any)["id"].(string)
	mail := mailOwner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+mailbox+"/channels", map[string]any{
		"kind": "email", "name": "My mail", "email": map[string]any{"address": unique("me") + "@example.com"},
	}).str("id")
	ct.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/channels/"+mail+"/proactive-messages", nil)
	refused(ct.owner, mail, http.StatusNotFound, "not_found")
	for _, c := range []response{
		mailOwner.do("GET", "/v1/channels/"+mail+"/proactive-messages", nil),
		mailOwner.do("POST", "/v1/channels/"+mail+"/proactive-messages", proactive(nil)),
	} {
		expectRefusal(t, c, http.StatusBadRequest, "validation_failed", "only chat channels have proactive messages")
	}
	app := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "app", "name": "App"}).str("id")
	expectRefusal(t, ct.owner.do("POST", "/v1/channels/"+app+"/proactive-messages", proactive(nil)), http.StatusBadRequest, "validation_failed", "only chat channels have proactive messages")

	if got := items(ct.owner.expect(http.StatusOK, "GET", path, nil)); len(got) != 1 || got[0]["name"] != "Pricing" {
		t.Fatalf("refused writes changed %v", got)
	}
}

func TestProactiveMessageFields(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	if got := ct.owner.expect(http.StatusOK, "GET", path, nil); fmt.Sprint(got.body) != "map[items:[]]" {
		t.Fatalf("no messages: %s", got.raw)
	}

	made := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"name": " Pricing "}))
	if made.body["name"] != "Pricing" || made.body["enabled"] != true || made.body["business_hours_only"] != false || made.body["delay_seconds"] != 0.0 ||
		made.body["revision"] != 1.0 || made.body["position"] != 0.0 || made.body["conversations"] != 0.0 || fmt.Sprint(made.body["translations"]) != "map[]" {
		t.Fatalf("defaults: %s", made.raw)
	}
	one := path + "/" + made.str("id")

	const patterns = "url_patterns must list 1 to 10 paths such as /pricing or /billing/*"
	eleven := make([]string, 11)
	for i := range eleven {
		eleven[i] = fmt.Sprintf("/%d", i)
	}
	for _, bad := range []struct {
		field string
		value any
		want  string
	}{
		{"name", " ", "name must be 1 to 80 characters"},
		{"name", strings.Repeat("ş", 81), "name must be 1 to 80 characters"},
		{"text", "", "text must be 1 to 500 characters"},
		{"text", strings.Repeat("ş", 501), "text must be 1 to 500 characters"},
		{"text", "a\x00b", "text must be plain text"},
		{"translations", map[string]string{"tr_TR": "x"}, "translations keys must be language tags such as tr or pt-BR"},
		{"translations", map[string]string{"tr": " "}, "translations.tr must be 1 to 500 characters"},
		{"url_patterns", []string{}, patterns},
		{"url_patterns", eleven, patterns},
		{"url_patterns", []string{"/ok", "pricing"}, patterns},
		{"url_patterns", []string{"https://example.com/pricing"}, patterns},
		{"url_patterns", []string{"/pricing?plan=pro"}, patterns},
		{"url_patterns", []string{"/" + strings.Repeat("a", 500)}, patterns},
		{"delay_seconds", -1, "delay_seconds must be 0 to 3600"},
		{"delay_seconds", 3601, "delay_seconds must be 0 to 3600"},
	} {
		body := map[string]any{bad.field: bad.value}
		expectRefusal(t, ct.owner.do("POST", path, proactive(body)), http.StatusBadRequest, "validation_failed", bad.want)
		expectRefusal(t, ct.owner.do("PATCH", one, body), http.StatusBadRequest, "validation_failed", bad.want)
	}
	expectRefusal(t, ct.owner.do("POST", path, map[string]any{"name": "x", "text": "x"}), http.StatusBadRequest, "validation_failed", patterns)

	revision := 1.0
	for _, step := range []struct {
		body  map[string]any
		rises bool
	}{
		{map[string]any{"name": strings.Repeat("ş", 80)}, false},
		{map[string]any{"delay_seconds": 3600, "business_hours_only": true, "enabled": false}, false},
		{map[string]any{"text": strings.Repeat("ş", 500)}, true},
		{map[string]any{"translations": map[string]string{"pt-BR": " Oi "}}, true},
		{map[string]any{"translations": map[string]string{"pt-br": "Oi"}}, false},
		{map[string]any{"url_patterns": []string{"/pricing", "/billing/*", "/pricing"}}, true},
		{map[string]any{"url_patterns": []string{"/pricing", "/billing/*"}}, false},
		{map[string]any{}, false},
	} {
		if step.rises {
			revision++
		}
		if got := ct.owner.expect(http.StatusOK, "PATCH", one, step.body); got.body["revision"] != revision {
			t.Fatalf("revision after %v: %v, want %v", step.body, got.body["revision"], revision)
		}
	}
	got := items(ct.owner.expect(http.StatusOK, "GET", path, nil))[0]
	if got["name"] != strings.Repeat("ş", 80) || got["text"] != strings.Repeat("ş", 500) || fmt.Sprint(got["translations"]) != "map[pt-br:Oi]" ||
		fmt.Sprint(got["url_patterns"]) != "[/pricing /billing/*]" || got["delay_seconds"] != 3600.0 || got["business_hours_only"] != true || got["enabled"] != false {
		t.Fatalf("absent fields did not keep: %v", got)
	}
}

func TestProactiveMessageLimitAndOrder(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	list := func() []map[string]any {
		t.Helper()
		return items(ct.owner.expect(http.StatusOK, "GET", path, nil))
	}
	order := func(ids ...string) response {
		t.Helper()
		return ct.owner.do("PUT", path+"/order", map[string]any{"ids": append([]string{}, ids...)})
	}
	ids := map[string]string{}
	for _, name := range []string{"a", "b", "c"} {
		ids[name] = ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"name": name})).str("id")
	}
	if got := proactiveNames(list()); got != "a b c" {
		t.Fatalf("created order: %s", got)
	}
	for _, bad := range [][]string{{}, {ids["a"], ids["b"]}, {ids["a"], ids["b"], ids["b"]}, {ids["a"], ids["b"], uuid.New().String()}, {ids["a"], ids["b"], ids["c"], ids["c"]}} {
		expectRefusal(t, order(bad...), http.StatusBadRequest, "validation_failed", "ids must list every proactive message of the channel once")
	}
	if r := order(ids["c"], ids["a"], ids["b"]); r.status != http.StatusOK || proactiveNames(items(r)) != "c a b" {
		t.Fatalf("reordered: %d %s", r.status, r.raw)
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", path+"/"+ids["c"], nil)
	ct.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", path+"/"+ids["c"], nil)
	order(ids["b"], ids["a"])
	ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"name": "d"}))
	if got := proactiveNames(list()); got != "b a d" {
		t.Fatalf("after a delete and a create: %s", got)
	}

	var wg sync.WaitGroup
	statuses := make([]int, 24)
	for i := range statuses {
		wg.Go(func() { statuses[i] = ct.owner.do("POST", path, proactive(nil)).status })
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
	if all := list(); created != 17 || len(all) != 20 || strings.HasPrefix(proactiveNames(all), "position") {
		t.Fatalf("%d created, %d listed: %s", created, len(all), proactiveNames(all))
	}
	expectRefusal(t, ct.owner.do("POST", path, proactive(nil)), http.StatusConflict, "limit_reached", "a chat channel has at most 20 proactive messages")
}

func TestProactiveMessageConversationsAuditAndSignals(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	sub := h.hub.Subscribe(uuid.MustParse(ct.ws))
	defer h.hub.Unsubscribe(sub)
	signalled := func(after string) {
		t.Helper()
		timeout := time.After(10 * time.Second)
		for {
			select {
			case e := <-sub.Events():
				if e.Type == realtime.ChannelUpdated && strings.Contains(string(e.Data), ct.channel) {
					return
				}
			case <-timeout:
				t.Fatalf("no channel.updated after %s", after)
			}
		}
	}
	memberEvents := func() int { return h.count("SELECT count(*) FROM events WHERE workspace_id = $1", ct.ws) }
	before := memberEvents()
	const secret = "Zebra offer"
	id := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"text": secret})).str("id")
	signalled("create")
	one := path + "/" + id
	ct.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"name": "Plans", "text": secret + " two", "enabled": true})
	signalled("update")
	ct.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"name": "Plans"})
	signalled("an unchanged update")
	ct.owner.expect(http.StatusOK, "PUT", path+"/order", map[string]any{"ids": []string{id}})
	signalled("order")
	if n := memberEvents(); n != before {
		t.Fatalf("%d member events, want %d", n, before)
	}

	kept, trashed := ct.conversation(ct.owner), ct.conversation(ct.owner)
	before = memberEvents()
	if _, err := h.st.Pool.Exec(t.Context(), "UPDATE conversations SET proactive_message_id = $2 WHERE workspace_id = $1", ct.ws, id); err != nil {
		t.Fatal(err)
	}
	h.trashBySQL(ct.ws, trashed)
	if got := items(ct.owner.expect(http.StatusOK, "GET", path, nil))[0]["conversations"]; got != 1.0 {
		t.Fatalf("%v conversations, want 1", got)
	}
	if got := ct.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"delay_seconds": 5}).body["conversations"]; got != 1.0 {
		t.Fatalf("PATCH answers %v conversations, want 1", got)
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", one, nil)
	signalled("delete")
	ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+kept, nil)
	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND proactive_message_id IS NULL", ct.ws); n != 2 {
		t.Fatalf("%d conversations left after the delete, want 2", n)
	}
	if n := memberEvents(); n != before {
		t.Fatalf("%d member events after the delete, want %d", n, before)
	}

	all := auditLog(t, ct.owner, "")
	for action, want := range map[string]string{
		"channel.proactive_message_created": "map[name:Pricing]",
		"channel.proactive_message_deleted": "map[name:Plans]",
	} {
		if e := oneAudit(t, all, action); fmt.Sprint(detailsOf(e)) != want || e["target"].(map[string]any)["id"] != ct.channel || e["target"].(map[string]any)["type"] != "channel" {
			t.Fatalf("%s: %v", action, e)
		}
	}
	updates := auditOf(all, "channel.proactive_message_updated")
	if len(updates) != 2 || fmt.Sprint(detailsOf(updates[0])) != "map[fields:[delay_seconds] name:Plans]" || fmt.Sprint(detailsOf(updates[1])) != "map[fields:[name text] name:Plans]" {
		t.Fatalf("updates: %v", updates)
	}
	if strings.Contains(h.auditRows(ct.ws), "Zebra") {
		t.Fatal("the audit log holds the text")
	}

	ct.owner.expect(http.StatusCreated, "POST", path, proactive(nil))
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/channels/"+ct.channel, nil)
	if n := h.count("SELECT count(*) FROM proactive_messages WHERE workspace_id = $1", ct.ws); n != 0 {
		t.Fatalf("%d messages outlive their channel", n)
	}
}

func TestMCPProactiveMessages(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	manage := []string{"inboxes:read", "inboxes:manage"}
	cs := h.mcpSession(h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin+"/mcp", manage))
	made, errText := callTool(t, cs, "create_proactive_message", map[string]any{
		"channel_id": ct.channel, "name": "Pricing", "text": "Need help?", "url_patterns": []string{"/pricing"}, "translations": map[string]string{"tr": "Yardım?"},
	})
	if errText != "" || made["enabled"] != true || made["revision"] != 1.0 {
		t.Fatalf("create_proactive_message: %v %s", made, errText)
	}
	ref := map[string]any{"channel_id": ct.channel, "proactive_message_id": made["id"]}
	up, errText := callTool(t, cs, "update_proactive_message", map[string]any{"channel_id": ct.channel, "proactive_message_id": made["id"], "enabled": false, "delay_seconds": 30})
	if errText != "" || up["enabled"] != false || up["delay_seconds"] != 30.0 || up["revision"] != 1.0 || fmt.Sprint(up["url_patterns"], up["translations"]) != "[/pricing] map[tr:Yardım?]" {
		t.Fatalf("update_proactive_message: %v %s", up, errText)
	}
	up, errText = callTool(t, cs, "update_proactive_message", map[string]any{"channel_id": ct.channel, "proactive_message_id": made["id"], "translations": map[string]string{}, "url_patterns": []string{"/billing/*"}})
	if errText != "" || up["translations"] != nil || up["revision"] != 2.0 || fmt.Sprint(up["url_patterns"]) != "[/billing/*]" {
		t.Fatalf("update_proactive_message: %v %s", up, errText)
	}

	agent := h.mcpSession(h.oauthToken(ct.agent, ct.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read"}))
	if got, errText := callTool(t, agent, "list_proactive_messages", map[string]any{"channel_id": ct.channel}); errText != "" || len(got["items"].([]any)) != 1 {
		t.Fatalf("list_proactive_messages for an agent: %v %s", got, errText)
	}
	theirs := h.mcpSession(h.oauthToken(other.owner, other.ws, "Claude Code", testOrigin+"/mcp", manage))
	for name, args := range map[string]map[string]any{
		"create_proactive_message": {"channel_id": ct.channel, "name": "x", "text": "x", "url_patterns": []string{"/"}},
		"update_proactive_message": ref,
		"delete_proactive_message": ref,
	} {
		if _, errText := callTool(t, agent, name, args); !strings.Contains(errText, "inboxes:manage") {
			t.Fatalf("%s for an agent: %q", name, errText)
		}
		if _, errText := callTool(t, theirs, name, args); !strings.Contains(errText, "not_found") {
			t.Fatalf("%s from another workspace: %q", name, errText)
		}
	}
	if _, errText := callTool(t, theirs, "list_proactive_messages", map[string]any{"channel_id": ct.channel}); !strings.Contains(errText, "not_found") {
		t.Fatalf("list_proactive_messages from another workspace: %q", errText)
	}
	if out, errText := callTool(t, cs, "delete_proactive_message", ref); errText != "" || out["deleted"] != true {
		t.Fatalf("delete_proactive_message: %v %s", out, errText)
	}
}

func openAllDay(h *harness, open bool) map[string]any {
	day := h.clock.Now().UTC()
	if !open {
		day = day.AddDate(0, 0, 2)
	}
	return map[string]any{"timezone": "UTC", "business_hours": map[string]any{"enabled": true, "intervals": []any{
		map[string]any{"day": strings.ToLower(day.Weekday().String()[:3]), "start": "00:00", "end": "24:00"},
	}}}
}

func TestClientProactiveMessages(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	cs := ct.session(h, map[string]any{})
	offered := func(inbox map[string]any) string {
		t.Helper()
		list, ok := inbox["chat"].(map[string]any)["proactive_messages"].([]any)
		if !ok {
			return "absent"
		}
		var texts []string
		for _, m := range list {
			m := m.(map[string]any)
			if len(m) != 5 {
				t.Fatalf("a visitor sees %v", m)
			}
			texts = append(texts, m["text"].(string))
		}
		return strings.Join(texts, ", ")
	}
	check := func(when, language, want string) {
		t.Helper()
		cs.language = language
		c := h.client()
		c.origin, c.language = ct.origin, language
		started := c.expect(http.StatusCreated, "POST", "/client/v1/session", map[string]any{"channel_key": ct.key})
		for what, inbox := range map[string]map[string]any{
			"channel":     c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body,
			"new session": started.body["inbox"].(map[string]any),
			"session":     cs.expect(http.StatusOK, "GET", "/client/v1/session", nil).body["inbox"].(map[string]any),
		} {
			if got := offered(inbox); got != want {
				t.Fatalf("%s, %s: %s, want %s", when, what, got, want)
			}
		}
	}
	check("none", "en", "absent")

	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	defer ws.close()
	ws.ready()
	plans := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{
		"text": "Plans?", "translations": map[string]string{"tr": "Planlar?"}, "url_patterns": []string{"/pricing", "/billing/*"}, "delay_seconds": 20,
	})).str("id")
	if m := ws.nextNot("presence"); m.Type != "inbox.updated" || !strings.Contains(string(m.Data), "Plans?") {
		t.Fatalf("frame after a create: %s %s", m.Type, m.Data)
	}
	ct.owner.expect(http.StatusOK, "PATCH", path+"/"+plans, map[string]any{"name": "Team only"})
	ws.quiet(300*time.Millisecond, "presence")

	cs.language = "en"
	first := cs.expect(http.StatusOK, "GET", "/client/v1/session", nil).body["inbox"].(map[string]any)["chat"].(map[string]any)["proactive_messages"].([]any)[0].(map[string]any)
	if first["id"] != plans || first["revision"] != 1.0 || fmt.Sprint(first["url_patterns"]) != "[/pricing /billing/*]" || first["delay_seconds"] != 20.0 {
		t.Fatalf("offered: %v", first)
	}

	hours := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"text": "We are here", "business_hours_only": true})).str("id")
	off := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"text": "Off", "enabled": false})).str("id")
	check("no business hours", "tr-TR, en;q=0.5", "Planlar?, We are here")
	ct.owner.expect(http.StatusOK, "PUT", path+"/order", map[string]any{"ids": []string{off, hours, plans}})
	check("reordered", "de", "We are here, Plans?")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, openAllDay(h, false))
	check("closed", "en", "Plans?")
	ct.owner.expect(http.StatusOK, "PATCH", path+"/"+plans, map[string]any{"enabled": false})
	check("closed and none left", "en", "absent")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, openAllDay(h, true))
	check("open", "en", "We are here")

	app := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "app", "name": "App"})
	if got := offered(h.client().expect(http.StatusOK, "GET", "/client/v1/channels/"+app.body["app"].(map[string]any)["public_key"].(string), nil).body); got != "absent" {
		t.Fatalf("app channel: %s", got)
	}
}

func TestProactiveMessageStartsConversation(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	ct.policy(map[string]any{"name": "Fast", "first_reply_minutes": 30})
	rcv := newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"message.created"}})
	id := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"text": "Questions?", "translations": map[string]string{"tr": "Sorunuz mu var?"}})).str("id")
	disabled := ct.owner.expect(http.StatusCreated, "POST", path, proactive(map[string]any{"enabled": false})).str("id")
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{
		"kind": "chat", "name": "Docs", "chat": map[string]any{"allowed_origins": []string{ct.origin}},
	}).str("id")
	elsewhere := ct.owner.expect(http.StatusCreated, "POST", "/v1/channels/"+second+"/proactive-messages", proactive(nil)).str("id")
	foreign := other.owner.expect(http.StatusCreated, "POST", "/v1/channels/"+other.channel+"/proactive-messages", proactive(nil)).str("id")

	cs := ct.session(h, map[string]any{})
	cs.language = "tr"
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	defer ws.close()
	ws.ready()
	after := lastEvent(ct.owner)
	before := h.count("SELECT coalesce(sum(messages), 0)::int FROM usage_counters WHERE workspace_id = $1", ct.ws)
	asked := h.clock.Now()
	body := map[string]any{"body": "Yes, one", "client_id": "answer-1", "proactive_message_id": id}
	r := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", body)
	started := r.body["conversation"].(map[string]any)
	conv := started["id"].(string)
	if m := r.body["message"].(map[string]any); m["body"] != "Yes, one" || started["unread"] != false || started["last_message"].(map[string]any)["text"] != "Yes, one" || strings.Contains(string(r.raw), "proactive") {
		t.Fatalf("started: %s", r.raw)
	}
	if again := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", body); again.body["conversation"].(map[string]any)["id"] != conv {
		t.Fatalf("a retry started another conversation: %s", again.raw)
	}

	timeline := func() string {
		t.Helper()
		var out []string
		for _, m := range messages(ct.owner, conv) {
			if m["kind"] == "message" {
				out = append(out, fmt.Sprint(m["author"].(map[string]any)["type"], " ", m["direction"], " ", m["body"]))
				if m["delivery"] != nil || m["email"] != nil {
					t.Fatalf("a chat message has a delivery: %v", m)
				}
			}
		}
		return strings.Join(out, ", ")
	}
	const want = "system out Sorunuz mu var?, contact in Yes, one"
	if got := timeline(); got != want {
		t.Fatalf("timeline: %s", got)
	}
	var seen []string
	for _, m := range items(cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil)) {
		seen = append(seen, fmt.Sprint(m["author"].(map[string]any)["type"], " ", m["direction"], " ", m["body"]))
	}
	if got := strings.Join(seen, ", "); got != want {
		t.Fatalf("the visitor sees %s", got)
	}
	var frames []string
	for len(frames) < 2 {
		if m := ws.nextNot("presence"); m.Type == "message.created" {
			var data map[string]any
			_ = json.Unmarshal(m.Data, &data)
			frames = append(frames, fmt.Sprint(data["body"]))
		}
	}
	if fmt.Sprint(frames) != "[Sorunuz mu var? Yes, one]" {
		t.Fatalf("frames: %v", frames)
	}
	created := eventsOf(ct.owner, after, "conversation.created")
	if len(created) != 1 || created[0]["data"].(map[string]any)["proactive_message_id"] != id || len(eventsOf(ct.owner, after, "message.created")) != 2 {
		t.Fatalf("events: %v", feed(ct.owner, after))
	}
	h.runWebhooks(ct.ws)
	if hooks := rcv.take(); len(hooks) != 2 {
		t.Fatalf("%d webhooks, want 2", len(hooks))
	}
	if n := h.count("SELECT coalesce(sum(messages), 0)::int FROM usage_counters WHERE workspace_id = $1", ct.ws); n != before+2 {
		t.Fatalf("usage counts %d messages, want 2", n-before)
	}

	detail := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
	if detail.body["proactive_message_id"] != id || detail.body["assignee_id"] != nil {
		t.Fatalf("conversation: %s", detail.raw)
	}
	if got := slaTarget(t, detail.body["sla"].(map[string]any), "first_reply"); got["state"] == "met" || got["met_at"] != nil {
		t.Fatalf("the proactive message met the first reply: %v", got)
	} else {
		near(t, "first reply due", got["due_at"], asked.Add(30*time.Minute))
	}
	it := listed(ct.owner.expect(http.StatusOK, "GET", "/v1/conversations", nil), conv)
	if it["proactive_message_id"] != id || it["waiting_since"] == nil {
		t.Fatalf("list item: %v", it)
	}
	h.clock.Advance(time.Minute)
	if _, err := h.srv.RollupReports(t.Context(), uuid.MustParse(ct.ws)); err != nil {
		t.Fatal(err)
	}
	totals := reportOf(t, ct.owner, "from="+localDay(asked, time.UTC)+"&to="+localDay(asked, time.UTC))["totals"].(map[string]any)
	if opened, replies := rnum(totals, "opened"), rnum(totals, "replies"); opened != 1 || replies != 0 {
		t.Fatalf("reports count %d opened and %d replies, want 1 and 0", opened, replies)
	}

	for name, dropped := range map[string]string{"disabled": disabled, "another channel": elsewhere, "another workspace": foreign, "unknown": uuid.New().String()} {
		made := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Hi", "client_id": unique("c"), "proactive_message_id": dropped})
		kept := made.body["conversation"].(map[string]any)["id"].(string)
		if c := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+kept, nil); c.body["proactive_message_id"] != nil || len(messages(ct.owner, kept)) != 1 {
			t.Fatalf("%s was kept: %s", name, c.raw)
		}
	}
	for value, kept := range map[string]any{id: id, "not-an-id": nil} {
		up := cs.upload("/client/v1/conversations", map[string]string{"body": "A file", "client_id": unique("c"), "proactive_message_id": value}, []file{{"a.txt", "text/plain", []byte("a")}})
		if up.status != http.StatusCreated {
			t.Fatalf("multipart: %d %s", up.status, up.raw)
		}
		sent := up.body["conversation"].(map[string]any)["id"].(string)
		if c := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+sent, nil); c.body["proactive_message_id"] != kept {
			t.Fatalf("multipart %s: %s", value, c.raw)
		}
		if kept != nil {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+sent, nil)
		}
	}
	if n := listed(ct.owner.expect(http.StatusOK, "GET", path, nil), id)["conversations"]; n != 1.0 {
		t.Fatalf("%v conversations, want 1 outside the trash", n)
	}

	ct.owner.expect(http.StatusOK, "PATCH", path+"/"+id, map[string]any{"text": "Changed", "translations": map[string]string{}})
	ct.owner.expect(http.StatusNoContent, "DELETE", path+"/"+id, nil)
	if c := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil); c.body["proactive_message_id"] != nil || timeline() != want {
		t.Fatalf("after the delete: %s, %s", c.raw, timeline())
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+conv, nil)
}

func TestConversationsStartedAtOnceWithOneClientID(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	id := ct.owner.expect(http.StatusCreated, "POST", "/v1/channels/"+ct.channel+"/proactive-messages", proactive(nil)).str("id")
	cs := ct.session(h, map[string]any{})
	contact := cs.body["contact"].(map[string]any)["id"].(string)
	tx := h.begin()
	execTx(t, tx, "hold the contact", "SELECT 1 FROM contacts WHERE workspace_id = $1 AND id = $2 FOR NO KEY UPDATE", ct.ws, contact)
	const senders = 2
	answers := make(chan response, senders)
	for range senders {
		go func() {
			answers <- cs.upload("/client/v1/conversations", map[string]string{"body": "Yes, one", "client_id": "answer-1", "proactive_message_id": id}, []file{{"a.txt", "text/plain", []byte("a")}})
		}()
	}
	h.waitBehind(tx)
	if err := tx.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	seen := map[any]bool{}
	for range senders {
		r := <-answers
		if r.status != http.StatusCreated {
			t.Fatalf("%d %s", r.status, r.raw)
		}
		seen[r.body["conversation"].(map[string]any)["id"]] = true
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND contact_id = $2", ct.ws, contact); n != 1 || len(seen) != 1 {
		t.Fatalf("%d conversations, %d answered", n, len(seen))
	}
	if n := h.count("SELECT count(*) FROM attachments WHERE workspace_id = $1", ct.ws); n != 1 {
		t.Fatalf("%d attachments", n)
	}
}

// Deleting an inbox locks it first and its channels last.
func TestProactiveAnswerWaitsForTheInboxFirst(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	id := ct.owner.expect(http.StatusCreated, "POST", "/v1/channels/"+ct.channel+"/proactive-messages", proactive(nil)).str("id")
	conv := ct.session(h, map[string]any{}).start("an older conversation")
	cs := ct.session(h, map[string]any{})
	ctx := t.Context()
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ct.ws, conv); err != nil {
		t.Fatal(err)
	}
	queued := func(what string, want int) {
		t.Helper()
		var got int
		for range 200 {
			if err := h.st.Pool.QueryRow(ctx, `WITH RECURSIVE w AS (
				SELECT pid FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid))
				UNION SELECT l.pid FROM pg_locks l JOIN w ON w.pid = ANY(pg_blocking_pids(l.pid)) WHERE NOT l.granted
			) SELECT count(*) FROM w`, int32(tx.Conn().PgConn().PID())).Scan(&got); err != nil {
				t.Fatal(err)
			}
			if got >= want {
				return
			}
			time.Sleep(20 * time.Millisecond)
		}
		t.Fatalf("%s does not wait", what)
	}
	deleted, answered := make(chan response, 1), make(chan response, 1)
	go func() { deleted <- ct.owner.do("DELETE", "/v1/inboxes/"+ct.chatInbox, nil) }()
	queued("deleting the inbox", 1)
	go func() {
		answered <- cs.do("POST", "/client/v1/conversations", map[string]any{"body": "Yes, one", "client_id": "answer-1", "proactive_message_id": id})
	}()
	queued("the answer", 2)
	for _, lock := range []string{
		"SELECT 1 FROM channels WHERE workspace_id = $1 AND id = $2 FOR UPDATE NOWAIT",
		"SELECT 1 FROM proactive_messages WHERE workspace_id = $1 AND channel_id = $2 FOR UPDATE NOWAIT",
	} {
		if _, err := tx.Exec(ctx, lock, ct.ws, ct.channel); err != nil {
			t.Fatalf("the answer holds a row while it waits for the inbox: %v", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-deleted; r.status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", r.status, r.raw)
	}
	if r := <-answered; r.status/100 == 2 {
		t.Fatalf("an answer in a deleted inbox: %s", r.raw)
	}
}

// Deleting the message lets its conversations go; deleting the inbox or the channel locks those first and the chat channel last.
func TestProactiveDeleteWaitsForTheInboxAndChannelFirst(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel + "/proactive-messages"
	for _, held := range []struct{ what, lock, id string }{
		{"inbox", "SELECT 1 FROM inboxes WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ct.chatInbox},
		{"channel", "SELECT 1 FROM channels WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ct.channel},
	} {
		id := ct.owner.expect(http.StatusCreated, "POST", path, proactive(nil)).str("id")
		tx := h.begin()
		execTx(t, tx, "hold the "+held.what, held.lock, ct.ws, held.id)
		done := behind(h, tx, func() response { return ct.owner.do("DELETE", path+"/"+id, nil) })
		execTx(t, tx, "the deletion holds the chat channel while it waits for the "+held.what,
			"SELECT 1 FROM chat_channels WHERE workspace_id = $1 AND channel_id = $2 FOR UPDATE NOWAIT", ct.ws, ct.channel)
		commitTx(t, tx)
		if r := <-done; r.status != http.StatusNoContent {
			t.Fatalf("delete behind the %s: %d %s", held.what, r.status, r.raw)
		}
	}
}

func TestProactiveMessageNotifiesAsNewConversation(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	for _, mode := range []string{"live", "async"} {
		ct := newChatTeam(t, h, mode, true)
		owner := fake.subscribe(ct.owner)
		id := ct.owner.expect(http.StatusCreated, "POST", "/v1/channels/"+ct.channel+"/proactive-messages", proactive(nil)).str("id")
		cs := ct.session(h, map[string]any{})
		conv := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Yes, one", "client_id": unique("c"), "proactive_message_id": id}).body["conversation"].(map[string]any)["id"].(string)
		h.runNotifications(ct.ws)
		if d := expectPushes(t, fake.take(), owner, "new_"+mode+"_conversation")[0]; d.payload["body"] != "Yes, one" {
			t.Fatalf("payload %v", d.payload)
		}
		h.clock.Advance(time.Second)
		cs.say(conv, "Still there?")
		h.runNotifications(ct.ws)
		expectPushes(t, fake.take(), owner, "message_in_unassigned_conversation")
	}

	nt := newNotifyTeam(t, h)
	owner := fake.subscribe(nt.owner)
	conv := nt.key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": nt.live, "contact_id": nt.contact}).str("id")
	post(nt.owner, conv, map[string]any{"kind": "message", "body": "We wrote first"})
	nt.write(h, conv, "An answer")
	h.runNotifications(nt.ws)
	expectPushes(t, fake.take(), owner, "message_in_unassigned_conversation")
}

func TestRedactFirstMessageAfterProactiveMessage(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	in := h.ingest(et.address, []byte(fmt.Sprintf(attachmentMail, et.address, newMessageID())), nil)
	conv := in.str("conversation_id")
	if _, err := h.st.Pool.Exec(t.Context(), `INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, body, created_at)
		SELECT $1, workspace_id, conversation_id, 'message', 'out', 'system', 'Questions?', created_at - interval '1 microsecond' FROM messages WHERE id = $2`,
		uuid.NewV7(), in.str("message_id")); err != nil {
		t.Fatal(err)
	}
	if c := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil); c.str("subject") != "Broken export" {
		t.Fatalf("subject: %s", c.raw)
	}
	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+in.str("message_id")+"/redact", nil)
	if c := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil); c.str("subject") != "" {
		t.Fatalf("subject of the redacted first message kept: %s", c.raw)
	}
}

func TestSplitLeavesNoProactiveMessageAlone(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	id := ct.owner.expect(http.StatusCreated, "POST", "/v1/channels/"+ct.channel+"/proactive-messages", proactive(nil)).str("id")
	cs := ct.session(h, map[string]any{})
	conv := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{
		"body": "How much is it", "proactive_message_id": id, "page_url": ct.origin + "/pricing",
	}).body["conversation"].(map[string]any)["id"].(string)
	path := "/v1/conversations/" + conv + "/split"
	ct.owner.expectProblem(http.StatusConflict, "split_nothing_left", "POST", path, splitBody(messageWith(t, ct.owner, conv, "How much is it"), false))

	h.clock.Advance(time.Second)
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "And an invoice", "page_url": ct.origin + "/billing"})
	split := ct.owner.expect(http.StatusCreated, "POST", path, splitBody(messageWith(t, ct.owner, conv, "And an invoice"), false))
	if split.body["proactive_message_id"] != nil || split.body["latest_page"].(map[string]any)["url"] != ct.origin+"/billing" {
		t.Errorf("the new conversation: %s", split.raw)
	}
	kept := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
	if kept.body["proactive_message_id"] != id || kept.body["latest_page"].(map[string]any)["url"] != ct.origin+"/pricing" {
		t.Errorf("the original: %s", kept.raw)
	}
}
