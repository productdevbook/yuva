package api_test

import (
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
