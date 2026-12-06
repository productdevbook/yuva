package api_test

import (
	"context"
	"net/http"
	"slices"
	"testing"
	"time"
)

func TestProductInboxRules(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	mail, sales := mailInbox(o), mailInbox(o)
	product := func(inbox string) any {
		t.Helper()
		return o.expect(http.StatusOK, "GET", "/v1/inboxes/"+inbox, nil).body["product_inbox_id"]
	}
	patch := func(c *client, inbox string, v any) response {
		t.Helper()
		return c.do("PATCH", "/v1/inboxes/"+inbox, map[string]any{"product_inbox_id": v})
	}

	if r := patch(o, mail, tm.inbox); r.status != http.StatusOK || r.str("product_inbox_id") != tm.inbox {
		t.Fatalf("link: %d %s", r.status, r.raw)
	}
	created := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": unique("billing"), "purpose": "mail", "product_inbox_id": tm.inbox})
	if in := created.body["inbox"].(map[string]any); in["product_inbox_id"] != tm.inbox {
		t.Fatalf("created: %s", created.raw)
	}
	o.expectProblem(http.StatusConflict, "purpose_mismatch", "POST", "/v1/inboxes", map[string]any{"name": "X", "slug": unique("x"), "product_inbox_id": tm.inbox})
	for _, bad := range []struct {
		c             *client
		inbox, target string
		status        int
	}{
		{o, sales, mail, http.StatusConflict},
		{o, sales, sales, http.StatusConflict},
		{o, tm.inbox, tm.inbox, http.StatusConflict},
		{o, sales, other.inbox, http.StatusNotFound},
		{other.owner, sales, other.inbox, http.StatusNotFound},
		{tm.agent, sales, tm.inbox, http.StatusForbidden},
	} {
		if r := patch(bad.c, bad.inbox, bad.target); r.status != bad.status {
			t.Fatalf("%s to %s: %d %s", bad.inbox, bad.target, r.status, r.raw)
		}
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/inboxes", map[string]any{"name": "X", "slug": unique("x"), "purpose": "mail", "product_inbox_id": tm.inbox})
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE inboxes SET product_inbox_id = $2 WHERE id = $1", sales, other.inbox); err == nil {
		t.Fatal("the database took an inbox of another workspace")
	}

	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"name": "Renamed"})
	if product(mail) != tm.inbox {
		t.Fatal("another change cleared the product")
	}
	o.expectProblem(http.StatusConflict, "purpose_mismatch", "PATCH", "/v1/inboxes/"+tm.inbox, map[string]any{"purpose": "mail"})
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"purpose": "support"})
	if product(mail) != nil {
		t.Fatal("a support inbox belongs to a product")
	}
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"purpose": "mail", "product_inbox_id": tm.inbox})
	if r := patch(o, mail, nil); r.status != http.StatusOK || r.body["product_inbox_id"] != nil {
		t.Fatalf("clear: %d %s", r.status, r.raw)
	}

	patch(o, mail, tm.inbox)
	for _, purpose := range []string{"mail", "support"} {
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE inboxes SET purpose = $2 WHERE id = $1", tm.inbox, purpose); err != nil {
			t.Fatalf("the previous release's purpose change: %v", err)
		}
	}
	if product(mail) != nil {
		t.Fatal("a mail inbox belongs to a mail inbox")
	}
	patch(o, mail, tm.inbox)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE inboxes SET purpose = 'support' WHERE id = $1", mail); err != nil {
		t.Fatalf("the previous release's purpose change: %v", err)
	}
	if product(mail) != nil {
		t.Fatal("a support inbox belongs to a product")
	}

	patch(o, sales, tm.inbox)
	o.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox, nil)
	if product(sales) != nil {
		t.Fatal("the product outlived its support inbox")
	}
}

func TestProductInboxFilterKeepsInboxAccess(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	mailAgent, mailAgentID := tm.newAgent()
	outsider, outsiderID := tm.newAgent()
	mail, unrelated := mailInbox(o), mailInbox(o)
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"product_inbox_id": tm.inbox})
	private := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{
		"name": "Private", "slug": unique("private"), "owner_member_id": outsiderID, "product_inbox_id": tm.inbox,
	}).body["inbox"].(map[string]any)["id"].(string)
	outsider.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/inboxes/"+private, map[string]any{"product_inbox_id": nil})
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+mail+"/members/"+mailAgentID, nil)

	open := func(c *client, inbox, status string) string {
		t.Helper()
		contact := c.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Writer"}).str("id")
		id := c.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": inbox, "contact_id": contact}).str("id")
		switch status {
		case "pending":
			c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+id, map[string]any{"status": status})
		case "snoozed":
			c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+id, map[string]any{"status": status, "snooze_until": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339)})
		}
		return id
	}
	support := []string{open(o, tm.inbox, "open"), open(o, tm.inbox, "pending"), open(o, tm.inbox, "snoozed")}
	mails := []string{open(o, mail, "open"), open(o, mail, "pending")}
	own := []string{open(outsider, private, "open"), open(outsider, private, "pending"), open(outsider, private, "snoozed")}
	open(o, unrelated, "pending")
	other.conversation(other.owner)
	spam := open(o, mail, "pending")
	o.expect(http.StatusOK, "PATCH", "/v1/conversations/"+spam, map[string]any{"spam": true})

	limited := h.client()
	limited.bearer = o.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "mail", "scopes": []string{"conversations:read"}, "inbox_ids": []string{mail}}).str("secret")

	for _, tc := range []struct {
		name                   string
		c                      *client
		want                   []string
		open, pending, snoozed float64
	}{
		{"owner", o, slices.Concat(support, mails), 2, 2, 1},
		{"key", tm.apiKey(h), slices.Concat(support, mails), 2, 2, 1},
		{"support agent", tm.agent, support, 1, 1, 1},
		{"mail agent", mailAgent, mails, 1, 1, 0},
		{"limited key", limited, mails, 1, 1, 0},
		{"mailbox owner", outsider, own, 1, 1, 1},
	} {
		var got []string
		for _, it := range tc.c.expect(http.StatusOK, "GET", "/v1/conversations?limit=100&product_inbox_id="+tm.inbox, nil).body["items"].([]any) {
			got = append(got, it.(map[string]any)["id"].(string))
		}
		slices.Sort(got)
		want := slices.Sorted(slices.Values(tc.want))
		if !slices.Equal(got, want) {
			t.Errorf("%s lists %v, want %v", tc.name, got, want)
		}
		c := tc.c.expect(http.StatusOK, "GET", "/v1/conversations/counts?product_inbox_id="+tm.inbox, nil).body
		if c["all"] != tc.open || c["pending"] != tc.pending || c["snoozed"] != tc.snoozed {
			t.Errorf("%s counts all %v pending %v snoozed %v", tc.name, c["all"], c["pending"], c["snoozed"])
		}
	}

	all := o.expect(http.StatusOK, "GET", "/v1/conversations/counts", nil).body
	if all["all"] != 2.0 || all["pending"] != 3.0 || all["snoozed"] != 1.0 {
		t.Errorf("owner's whole counts: all %v pending %v snoozed %v", all["all"], all["pending"], all["snoozed"])
	}
	if c := o.expect(http.StatusOK, "GET", "/v1/conversations/counts?purpose=mail&product_inbox_id="+tm.inbox, nil).body; c["all"] != 1.0 || c["pending"] != 1.0 || c["snoozed"] != 0.0 {
		t.Errorf("purpose with product: %v", c)
	}
	if n := len(o.expect(http.StatusOK, "GET", "/v1/conversations?inbox_id="+tm.inbox, nil).body["items"].([]any)); n != len(support) {
		t.Errorf("inbox_id lists %d", n)
	}
	if n := len(o.expect(http.StatusOK, "GET", "/v1/conversations?inbox_id="+unrelated+"&product_inbox_id="+tm.inbox, nil).body["items"].([]any)); n != 0 {
		t.Errorf("an inbox outside the product lists %d", n)
	}

	for _, path := range []string{"/v1/conversations?product_inbox_id=", "/v1/conversations/counts?product_inbox_id="} {
		other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path+tm.inbox, nil)
		tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", path+mail, nil)
		o.expectProblem(http.StatusNotFound, "not_found", "GET", path+private, nil)
	}
}

func TestSendDraftWithThen(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	macro := o.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"visibility": "shared", "name": "Urgent", "shortcut": "urgent", "actions": map[string]any{"priority": "urgent", "status": "open"}}).str("id")
	conv := tm.conversation(o)
	draft := post(o, conv, map[string]any{"kind": "message", "body": "Done.", "draft": true})
	send := "/v1/messages/" + draft + "/send"

	for _, bad := range []map[string]any{
		{"then": map[string]any{"status": "pending", "assignee_id": other.agentID}},
		{"then": map[string]any{"status": "snoozed"}},
		{"then": map[string]any{"status": "pending"}, "send_at": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339)},
	} {
		o.expectProblem(http.StatusBadRequest, "validation_failed", "POST", send, bad)
	}
	o.expectProblem(http.StatusNotFound, "not_found", "POST", send, map[string]any{"macro_id": other.agentID})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", send, map[string]any{"then": map[string]any{"status": "closed"}})
	if c := conversationOf(o, conv); c["status"] != "open" || c["assignee_id"] != nil {
		t.Fatalf("a refused send changed the conversation: %v", c)
	}

	sent := o.expect(http.StatusOK, "POST", send, map[string]any{"macro_id": macro, "then": map[string]any{"status": "pending", "assignee_id": tm.agentID}})
	if sent.body["draft"] == true {
		t.Fatalf("not sent: %s", sent.raw)
	}
	if c := conversationOf(o, conv); c["status"] != "pending" || c["assignee_id"] != tm.agentID || c["priority"] != "urgent" {
		t.Fatalf("not applied: %v", c)
	}
	o.expectProblem(http.StatusConflict, "not_a_draft", "POST", send, map[string]any{"then": map[string]any{"status": "closed"}})
	if c := conversationOf(o, conv); c["status"] != "pending" {
		t.Fatalf("a second send changed the conversation: %v", c)
	}
}

func TestThenAssignsTheTeam(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	o := tm.owner
	granted := tm.newTeamOf("Support", nil, []string{tm.inbox})
	stranger := tm.newTeamOf("Sales", nil, nil)
	for name, send := range map[string]func(conv string) func(then map[string]any) response{
		"reply": func(conv string) func(map[string]any) response {
			return func(then map[string]any) response {
				return o.do("POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "Hi", "then": then})
			}
		},
		"draft": func(conv string) func(map[string]any) response {
			draft := post(o, conv, map[string]any{"kind": "message", "body": "Hi", "draft": true})
			return func(then map[string]any) response {
				return o.do("POST", "/v1/messages/"+draft+"/send", map[string]any{"then": then})
			}
		},
	} {
		conv := tm.conversation(o)
		do := send(conv)
		if r := do(map[string]any{"team_id": stranger}); r.status != http.StatusUnprocessableEntity || r.str("code") != "team_access" {
			t.Errorf("%s to a team without the inbox: %d %s", name, r.status, r.raw)
		}
		if r := do(map[string]any{"team_id": granted}); r.status != http.StatusOK && r.status != http.StatusCreated {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
		if c := conversationOf(o, conv); c["team_id"] != granted {
			t.Errorf("%s left team %v, want %s", name, c["team_id"], granted)
		}
	}
	conv := tm.conversation(o)
	o.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"team_id": granted})
	post(o, conv, map[string]any{"kind": "message", "body": "Hi", "then": map[string]any{"status": "pending"}})
	if c := conversationOf(o, conv); c["team_id"] != granted {
		t.Errorf("then without team_id left team %v", c["team_id"])
	}
	post(o, conv, map[string]any{"kind": "message", "body": "Hi", "then": map[string]any{"team_id": nil}})
	if c := conversationOf(o, conv); c["team_id"] != nil {
		t.Errorf("then with team_id null left team %v", c["team_id"])
	}
}

func TestDeletedProductUpdatesItsMailInboxes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	mailAgent, mailAgentID := tm.newAgent()
	mailboxOwner, mailboxOwnerID := tm.newAgent()
	mail, unrelated := mailInbox(o), mailInbox(o)
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+mail, map[string]any{"product_inbox_id": tm.inbox})
	private := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{
		"name": "Private", "slug": unique("private"), "owner_member_id": mailboxOwnerID, "product_inbox_id": tm.inbox,
	}).body["inbox"].(map[string]any)["id"].(string)
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+mail+"/members/"+mailAgentID, nil)
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+unrelated+"/members/"+tm.agentID, nil)

	after := lastEvent(o)
	o.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox, nil)
	for _, tc := range []struct {
		name string
		c    *client
		want []string
	}{
		{"owner", o, []string{mail, private}},
		{"mail agent", mailAgent, []string{mail}},
		{"mailbox owner", mailboxOwner, []string{private}},
		{"agent of another inbox", tm.agent, nil},
		{"another workspace", other.owner, nil},
	} {
		var got []string
		for _, ev := range feed(tc.c, after) {
			if ev["type"] != "inbox.updated" {
				continue
			}
			data := ev["data"].(map[string]any)
			if data["product_inbox_id"] != nil {
				t.Errorf("%s: still linked in the event: %v", tc.name, data)
			}
			got = append(got, data["id"].(string))
		}
		slices.Sort(got)
		if want := slices.Sorted(slices.Values(tc.want)); !slices.Equal(got, want) {
			t.Errorf("%s got inbox.updated of %v, want %v", tc.name, got, want)
		}
	}
}
