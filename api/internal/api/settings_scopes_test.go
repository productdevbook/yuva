package api_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

func scopeIDs(v any) []string {
	out := []string{}
	for _, x := range v.([]any) {
		out = append(out, x.(string))
	}
	return out
}

func listed(r response, id string) map[string]any {
	for _, it := range items(r) {
		if it["id"] == id {
			return it
		}
	}
	return nil
}

func TestRuleReplyFillsVariables(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	canned := ct.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{
		"shortcut": "hi", "title": "Hi",
		"body": "Hi {{contact.first_name}}, this is {{member.name}} ({{member.first_name}}) at {{ inbox.name }}. [{{contact.name}}]",
	})
	if got := scopeIDs(canned.body["variables"]); !slices.Equal(got, []string{"contact.first_name", "member.name", "member.first_name", "inbox.name", "contact.name"}) {
		t.Fatalf("variables %v", got)
	}
	rule := ct.rule(ct.owner, map[string]any{"name": "Greet", "trigger": "message_received", "actions": []map[string]any{{"type": "send_reply", "canned_reply_id": canned.str("id")}}})
	ruleReply := func(name string) (string, map[string]any) {
		t.Helper()
		cs := ct.session(h, map[string]any{})
		if name != "" {
			ct.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+cs.contactID, map[string]any{"name": name})
		}
		conv := cs.start("Hello?")
		h.runAutomations(ct.ws)
		run := ruleRuns(ct.owner, rule)[0]
		sent := byRule(messages(ct.owner, conv), "message")
		if len(sent) == 0 {
			return "", run
		}
		return sent[0]["body"].(string), run
	}

	if got, run := ruleReply("Ayşe Yılmaz"); got != "Hi Ayşe, this is Chat (Chat) at Chat. [Ayşe Yılmaz]" {
		t.Fatalf("named contact: %q (%v)", got, run)
	}
	if got, run := ruleReply(""); got != "Hi , this is Chat (Chat) at Chat. []" {
		t.Fatalf("contact without a name: %q (%v)", got, run)
	}
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE canned_replies SET body = $2 WHERE id = $1", canned.str("id"), "Hello {{contact.nickname}}{{ }}from {{inbox.name}}!"); err != nil {
		t.Fatal(err)
	}
	if got, run := ruleReply("Ada"); got != "Hello from Chat!" || strings.Contains(got, "{{") {
		t.Fatalf("unknown variable stored before the check: %q (%v)", got, run)
	}

	ct.owner.expect(http.StatusOK, "PATCH", "/v1/canned-replies/"+canned.str("id"), map[string]any{"inbox_ids": []string{ct.inbox}})
	if got, run := ruleReply("Ada"); got != "" || run["outcome"] != "failed" || run["error"] != "canned_reply_inbox" {
		t.Fatalf("reply outside its inboxes: %q %v", got, run)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/canned-replies/"+canned.str("id"), map[string]any{"inbox_ids": []string{ct.inbox, ct.chatInbox}})
	if got, run := ruleReply("Ada"); got != "Hello from Chat!" {
		t.Fatalf("reply in one of its inboxes: %q %v", got, run)
	}
}

func TestCannedReplyVariablesAndScopes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)

	vars := items(tm.owner.expect(http.StatusOK, "GET", "/v1/canned-replies/variables", nil))
	if len(vars) != 5 || vars[0]["key"] != "contact.name" || vars[0]["description"] == "" {
		t.Fatalf("variables %v", vars)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/canned-replies", map[string]any{"shortcut": "x", "title": "X", "body": "Hi {{contact.nickname}}"})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/canned-replies", map[string]any{"shortcut": "x", "title": "X", "body": "Hi {{contact.name}"})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "X", "shortcut": "x", "body": "{{member.title}}"})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/canned-replies", map[string]any{"shortcut": "x", "title": "X", "body": "Hi", "inbox_ids": []string{other.inbox}})

	everywhere := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "all", "title": "All", "body": "Hi"}).str("id")
	support := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "sup", "title": "Support", "body": "Hi", "inbox_ids": []string{tm.inbox}}).str("id")
	both := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "both", "title": "Both", "body": "Hi", "inbox_ids": []string{tm.inbox, billing}}).str("id")
	bill := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "bill", "title": "Billing", "body": "Hi", "inbox_ids": []string{billing}}).str("id")

	shown := func(c *client, query string) []string {
		t.Helper()
		out := []string{}
		for _, it := range items(c.expect(http.StatusOK, "GET", "/v1/canned-replies"+query, nil)) {
			out = append(out, it["id"].(string))
		}
		slices.Sort(out)
		return out
	}
	sorted := func(in ...string) []string { slices.Sort(in); return in }
	if got := shown(tm.owner, "?inbox_id="+tm.inbox); !slices.Equal(got, sorted(everywhere, support, both)) {
		t.Fatalf("support inbox lists %v", got)
	}
	if got := shown(tm.owner, "?inbox_id="+billing); !slices.Equal(got, sorted(everywhere, both, bill)) {
		t.Fatalf("billing inbox lists %v", got)
	}
	if got := shown(tm.owner, ""); len(got) != 4 {
		t.Fatalf("owner lists %v", got)
	}
	if got := shown(tm.agent, ""); !slices.Equal(got, []string{everywhere}) {
		t.Fatalf("an agent without inboxes lists %v", got)
	}
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	if got := shown(tm.agent, ""); !slices.Equal(got, sorted(everywhere, support, both)) {
		t.Fatalf("a support agent lists %v", got)
	}

	limited := h.client()
	limited.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{tm.inbox}, "scopes": []string{"conversations:read", "canned_replies:write"}}).str("secret")
	if got := shown(limited, ""); !slices.Equal(got, sorted(everywhere, support, both)) {
		t.Fatalf("a limited key lists %v", got)
	}
	if got := scopeIDs(listed(limited.expect(http.StatusOK, "GET", "/v1/canned-replies", nil), both)["inbox_ids"]); !slices.Equal(got, []string{tm.inbox}) {
		t.Fatalf("a limited key reads inbox_ids %v", got)
	}
	limited.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/canned-replies/"+bill, map[string]any{"title": "Mine"})
	limited.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/canned-replies/"+support, map[string]any{"inbox_ids": []string{billing}})
	limited.expect(http.StatusOK, "PATCH", "/v1/canned-replies/"+both, map[string]any{"inbox_ids": []string{}})
	if got := scopeIDs(listed(tm.owner.expect(http.StatusOK, "GET", "/v1/canned-replies", nil), both)["inbox_ids"]); !slices.Equal(got, []string{billing}) {
		t.Fatalf("a limited key's change dropped an inbox it does not see: %v", got)
	}

	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/canned-replies/"+support, map[string]any{"title": "Theirs"})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/canned-replies/"+support, nil)
	if got := shown(other.owner, ""); len(got) != 0 {
		t.Fatalf("another workspace lists %v", got)
	}
}

func TestInboxDeletionStripsScopes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	both := []string{tm.inbox, billing}
	only := []string{billing}
	canned := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "c", "title": "C", "body": "Hi", "inbox_ids": both}).str("id")
	cannedOnly := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "co", "title": "CO", "body": "Hi", "inbox_ids": only}).str("id")
	macro := tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "M", "shortcut": "m", "body": "Hi", "inbox_ids": both}).str("id")
	macroOnly := tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "MO", "shortcut": "mo", "body": "Hi", "inbox_ids": only}).str("id")
	field := tm.owner.expect(http.StatusCreated, "POST", "/v1/custom-fields", map[string]any{"object": "conversation", "key": "order", "name": "Order", "type": "text", "required_on_close": true, "inbox_ids": both}).str("id")
	fieldOnly := tm.owner.expect(http.StatusCreated, "POST", "/v1/custom-fields", map[string]any{"object": "conversation", "key": "invoice", "name": "Invoice", "type": "text", "required_on_close": true, "inbox_ids": only}).str("id")
	view := tm.owner.expect(http.StatusCreated, "POST", "/v1/views", map[string]any{"visibility": "workspace", "name": "Invoices", "filters": map[string]any{"field.invoice": "x"}}).str("id")
	everywhere := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "all", "title": "All", "body": "Hi"}).str("id")

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+billing, nil)

	replies := tm.owner.expect(http.StatusOK, "GET", "/v1/canned-replies", nil)
	if got := scopeIDs(listed(replies, canned)["inbox_ids"]); !slices.Equal(got, []string{tm.inbox}) {
		t.Fatalf("canned reply inbox_ids %v", got)
	}
	if listed(replies, cannedOnly) != nil || listed(replies, everywhere) == nil {
		t.Fatalf("after the delete: %s", replies.raw)
	}
	if got := scopeIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/macros/"+macro, nil).body["inbox_ids"]); !slices.Equal(got, []string{tm.inbox}) {
		t.Fatalf("macro inbox_ids %v", got)
	}
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/macros/"+macroOnly, nil)
	if got := scopeIDs(tm.owner.expect(http.StatusOK, "GET", "/v1/custom-fields/"+field, nil).body["inbox_ids"]); !slices.Equal(got, []string{tm.inbox}) {
		t.Fatalf("field inbox_ids %v", got)
	}
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/custom-fields/"+fieldOnly, nil)
	if f := tm.owner.expect(http.StatusOK, "GET", "/v1/views/"+view, nil).body["filters"]; fmt.Sprint(f) != "map[]" {
		t.Fatalf("a deleted field stays in a view's filters: %v", f)
	}
	conv := tm.conversation(tm.owner)
	tm.owner.expectProblem(http.StatusConflict, "field_required", "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed", "fields": map[string]any{"order": "A-1"}})
}

func TestScopedMacrosAndFieldsStayInTheirInboxes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	macro := tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{
		"visibility": "shared", "name": "Refund", "shortcut": "refund", "body": "Hi", "inbox_ids": []string{billing},
		"actions": map[string]any{"priority": "urgent"},
	}).str("id")
	support := tm.conversation(tm.owner)
	bill := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": billing, "contact_id": tm.contact, "subject": "Invoice"}).str("id")

	tm.owner.expectProblem(http.StatusConflict, "macro_inbox", "POST", "/v1/macros/"+macro+"/preview", map[string]any{"conversation_id": support})
	tm.owner.expectProblem(http.StatusConflict, "macro_inbox", "POST", "/v1/conversations/"+support+"/messages", map[string]any{
		"kind": "note", "body": "Refunding.", "macro_id": macro, "client_id": "m-1",
	})
	if n := len(messages(tm.owner, support)); n != 0 {
		t.Fatalf("a refused macro left %d messages", n)
	}
	if p := conversationOf(tm.owner, support)["priority"]; p == "urgent" {
		t.Fatal("a macro outside its inboxes changed the conversation")
	}
	tm.owner.expect(http.StatusOK, "POST", "/v1/macros/"+macro+"/preview", map[string]any{"conversation_id": bill})
	tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+bill+"/messages", map[string]any{
		"kind": "note", "body": "Refunding.", "macro_id": macro, "client_id": "m-2",
	})
	if p := conversationOf(tm.owner, bill)["priority"]; p != "urgent" {
		t.Fatalf("the macro in its inbox left priority %v", p)
	}

	tm.owner.expect(http.StatusCreated, "POST", "/v1/custom-fields", map[string]any{"object": "conversation", "key": "invoice", "name": "Invoice", "type": "text", "inbox_ids": []string{billing}})
	expectField(t, tm.owner.do("PATCH", "/v1/conversations/"+support, map[string]any{"fields": map[string]any{"invoice": "F-1"}}), http.StatusBadRequest, "field_invalid", "invoice")
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+bill, map[string]any{"fields": map[string]any{"invoice": "F-1"}})
	res := tm.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{support, bill}, "fields": map[string]any{"invoice": "F-2"}})
	updated, failed := res.body["updated"].([]any), res.body["failed"].([]any)
	if len(updated) != 1 || updated[0].(map[string]any)["id"] != bill || len(failed) != 1 || failed[0].(map[string]any)["id"] != support || failed[0].(map[string]any)["code"] != "field_invalid" {
		t.Fatalf("bulk %s", res.raw)
	}
	if f := conversationOf(tm.owner, support)["fields"].(map[string]any); len(f) != 0 {
		t.Fatalf("a field of another inbox was written: %v", f)
	}
}

func TestFieldDeleteIsScoped(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	field := tm.owner.expect(http.StatusCreated, "POST", "/v1/custom-fields", map[string]any{"object": "conversation", "key": "invoice", "name": "Invoice", "type": "text", "inbox_ids": []string{billing}}).str("id")
	limited := h.client()
	limited.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{tm.inbox}, "scopes": []string{"conversations:read"}}).str("secret")
	if r := limited.do("DELETE", "/v1/custom-fields/"+field, nil); r.status != http.StatusForbidden && r.status != http.StatusNotFound {
		t.Fatalf("a key limited to another inbox deleted the field: %d %s", r.status, r.raw)
	}
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "DELETE", "/v1/custom-fields/"+field, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/custom-fields/"+field, nil)
	tm.owner.expect(http.StatusOK, "GET", "/v1/custom-fields/"+field, nil)
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/custom-fields/"+field, nil)
}

func TestFieldRequiredOnlyInItsInboxes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	field := tm.owner.expect(http.StatusCreated, "POST", "/v1/custom-fields", map[string]any{
		"object": "conversation", "key": "invoice", "name": "Invoice", "type": "text", "required_on_close": true, "inbox_ids": []string{billing},
	})
	if got := scopeIDs(field.body["inbox_ids"]); !slices.Equal(got, []string{billing}) {
		t.Fatalf("inbox_ids %v", got)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/custom-fields/"+field.str("id"), map[string]any{"inbox_ids": []string{other.inbox}})

	support := tm.conversation(tm.owner)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+support, map[string]any{"status": "closed"})
	bill := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": billing, "contact_id": tm.contact, "subject": "Invoice"}).str("id")
	tm.owner.expectProblem(http.StatusConflict, "field_required", "PATCH", "/v1/conversations/"+bill, map[string]any{"status": "closed"})

	listedIn := func(inbox string) bool {
		return listed(tm.owner.expect(http.StatusOK, "GET", "/v1/custom-fields?inbox_id="+inbox, nil), field.str("id")) != nil
	}
	if listedIn(tm.inbox) || !listedIn(billing) {
		t.Fatal("inbox_id filter")
	}

	tm.owner.expect(http.StatusOK, "PATCH", "/v1/custom-fields/"+field.str("id"), map[string]any{"inbox_ids": []string{}})
	again := tm.conversation(tm.owner)
	tm.owner.expectProblem(http.StatusConflict, "field_required", "PATCH", "/v1/conversations/"+again, map[string]any{"status": "closed"})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/custom-fields/"+field.str("id"), nil)
}

func TestMacroPreviewWritesNothing(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	label := tm.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "Refund"}).str("id")
	id := tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{
		"visibility": "shared", "name": "Refund", "shortcut": "refund", "body": "Hi {{contact.first_name}}, {{inbox.name}} here.",
		"actions": map[string]any{"add_labels": []string{label}, "assignee_id": tm.agentID, "status": "closed", "priority": "high"},
	}).str("id")
	conv := tm.conversation(tm.owner)
	state := func() string {
		c := tm.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body
		return fmt.Sprint(c["status"], c["priority"], c["assignee_id"], c["labels"], c["updated_at"], len(messages(tm.owner, conv)))
	}
	before := state()

	p := tm.owner.expect(http.StatusOK, "POST", "/v1/macros/"+id+"/preview", map[string]any{"conversation_id": conv}).body
	if p["body"] != "Hi Ayşe, Support here." {
		t.Fatalf("body %v", p["body"])
	}
	ch := p["changes"].(map[string]any)
	if ch["status"] != "closed" || ch["priority"] != "high" || fmt.Sprint(ch["labels"]) != "["+label+"]" || ch["assignee_id"] != nil {
		t.Fatalf("changes %v", ch)
	}
	if fmt.Sprint(p["skipped"]) != "[assignee]" {
		t.Fatalf("skipped %v", p["skipped"])
	}
	if after := state(); after != before {
		t.Fatalf("a preview wrote: %s, then %s", before, after)
	}

	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	p = tm.agent.expect(http.StatusOK, "POST", "/v1/macros/"+id+"/preview", map[string]any{"conversation_id": conv}).body
	if ch := p["changes"].(map[string]any); ch["assignee_id"] != tm.agentID || fmt.Sprint(p["skipped"]) != "[]" {
		t.Fatalf("agent's preview %v", p)
	}
	if !strings.HasPrefix(p["body"].(string), "Hi Ayşe") {
		t.Fatalf("agent's body %v", p["body"])
	}
	if after := state(); after != before {
		t.Fatalf("a preview wrote: %s, then %s", before, after)
	}

	scoped := tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "Billing", "shortcut": "bill", "body": "Hi", "inbox_ids": []string{billing}}).str("id")
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/macros/"+scoped+"/preview", map[string]any{"conversation_id": conv})
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/macros/"+scoped, nil)
	for _, m := range items(tm.agent.expect(http.StatusOK, "GET", "/v1/macros", nil)) {
		if m["id"] == scoped {
			t.Fatal("an agent lists a macro of an inbox it does not see")
		}
	}
	if listed(tm.owner.expect(http.StatusOK, "GET", "/v1/macros?inbox_id="+tm.inbox, nil), scoped) != nil {
		t.Fatal("inbox_id filter")
	}
	billConv := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": billing, "contact_id": tm.contact, "subject": "Invoice"}).str("id")
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/macros/"+id+"/preview", map[string]any{"conversation_id": billConv})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/macros/"+id+"/preview", map[string]any{"conversation_id": conv})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/macros/"+other.mustMacro(t)+"/preview", map[string]any{"conversation_id": conv})

	actionsOnly := tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "personal", "name": "Close", "shortcut": "close", "actions": map[string]any{"snooze_minutes": 60}}).str("id")
	p = tm.owner.expect(http.StatusOK, "POST", "/v1/macros/"+actionsOnly+"/preview", map[string]any{"conversation_id": conv}).body
	if _, ok := p["body"]; ok || p["changes"].(map[string]any)["status"] != "snoozed" || p["changes"].(map[string]any)["snooze_until"] == nil {
		t.Fatalf("actions only %v", p)
	}
	key := h.client()
	key.bearer = apiKey(tm.owner, "reader", "conversations:read")
	if p := key.expect(http.StatusOK, "POST", "/v1/macros/"+id+"/preview", map[string]any{"conversation_id": conv}).body; p["body"] != "Hi Ayşe, Support here." {
		t.Fatalf("key preview %v", p)
	}
	none := h.client()
	none.bearer = apiKey(tm.owner, "no read", "contacts:read")
	none.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", "/v1/macros/"+id+"/preview", map[string]any{"conversation_id": conv})
	if after := state(); after != before {
		t.Fatalf("a preview wrote: %s, then %s", before, after)
	}
}

func (tm team) mustMacro(t *testing.T) string {
	t.Helper()
	return tm.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "Theirs", "shortcut": "theirs", "body": "Hi"}).str("id")
}

func TestLabelAndInboxDescriptions(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	l := ct.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "Refund", "description": "  Money back  "})
	if l.body["description"] != "Money back" {
		t.Fatalf("label %v", l.body)
	}
	plain := ct.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "Plain"})
	if plain.body["description"] != "" {
		t.Fatalf("label %v", plain.body)
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/labels/"+l.str("id"), map[string]any{"description": strings.Repeat("x", 501)})
	if got := ct.owner.expect(http.StatusOK, "PATCH", "/v1/labels/"+l.str("id"), map[string]any{"description": ""}).body["description"]; got != "" {
		t.Fatalf("description %v", got)
	}

	in := ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"description": "Our chat", "languages": []string{"en", "tr", "en"}}).body
	if in["description"] != "Our chat" || fmt.Sprint(in["languages"]) != "[en tr]" {
		t.Fatalf("inbox %v", in)
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"languages": []string{"English"}})
	got := ct.owner.expect(http.StatusOK, "GET", "/v1/inboxes/"+ct.chatInbox, nil).body
	if fmt.Sprint(got["channel_counts"]) != "map[api:0 app:0 chat:1 email:0]" {
		t.Fatalf("channel_counts %v", got["channel_counts"])
	}
	for _, it := range items(ct.owner.expect(http.StatusOK, "GET", "/v1/inboxes", nil)) {
		want := "map[api:0 app:0 chat:0 email:0]"
		if it["id"] == ct.chatInbox {
			want = "map[api:0 app:0 chat:1 email:0]"
		}
		if fmt.Sprint(it["channel_counts"]) != want || it["languages"] == nil {
			t.Fatalf("listed %v", it)
		}
	}
}
