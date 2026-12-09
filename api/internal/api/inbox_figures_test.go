package api_test

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"
	"uuid"
)

func slaOutcome(t *testing.T, h *harness, conv string, policy *string, outcome string, at time.Time) {
	t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), `INSERT INTO sla_outcomes (id, workspace_id, conversation_id, inbox_id, policy_id, target, started_at, outcome, at)
		SELECT $1, workspace_id, id, inbox_id, $3, 'first_reply', $5::timestamptz - interval '1 hour', $4, $5 FROM conversations WHERE id = $2`,
		uuid.New(), conv, policy, outcome, at); err != nil {
		t.Fatal(err)
	}
}

func TestConversationMessageCount(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	conv := tm.conversation(tm.owner)
	empty := tm.conversation(tm.owner)
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "help"})
	post(tm.owner, conv, map[string]any{"kind": "message", "body": "on it"})
	gone := post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "my card number"})
	post(tm.owner, conv, map[string]any{"kind": "note", "body": "internal"})
	post(tm.owner, conv, map[string]any{"kind": "message", "body": "not yet", "draft": true})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})
	tm.owner.expect(http.StatusOK, "POST", "/v1/messages/"+gone+"/redact", nil)

	items := listItems(tm.owner, "")
	if n := itemByID(items, conv)["message_count"]; n != float64(3) {
		t.Fatalf("message_count %v, want 3 (drafts, notes and events left out, the redacted one kept)", n)
	}
	if n := itemByID(items, empty)["message_count"]; n != float64(0) {
		t.Fatalf("message_count of an empty conversation %v", n)
	}
}

func TestBulkMoveConversations(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	other := newTeam(t, h)
	o := et.owner
	target := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": unique("billing")}).body["inbox"].(map[string]any)["id"].(string)
	mailConv := o.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": et.inbox, "contact_id": et.contact, "channel_id": et.channel, "subject": "Invoice"}).str("id")
	plain := et.conversation(o)
	foreign := other.conversation(other.owner)
	after := lastEvent(o)

	r := o.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{mailConv, plain, foreign}, "inbox_id": target})
	updated := r.body["updated"].([]any)
	if len(updated) != 1 || updated[0].(map[string]any)["id"] != plain || updated[0].(map[string]any)["inbox_id"] != target {
		t.Fatalf("updated: %s", r.raw)
	}
	failed := map[string]string{}
	for _, f := range r.body["failed"].([]any) {
		m := f.(map[string]any)
		failed[m["id"].(string)] = m["code"].(string)
	}
	if len(failed) != 2 || failed[mailConv] != "no_email_channel" || failed[foreign] != "not_found" {
		t.Fatalf("failed: %s", r.raw)
	}
	if got := o.expect(http.StatusOK, "GET", "/v1/conversations/"+mailConv, nil).body["inbox_id"]; got != et.inbox {
		t.Fatalf("refused conversation moved to %v", got)
	}
	if got := other.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+foreign, nil).body["inbox_id"]; got != other.inbox {
		t.Fatalf("another workspace's conversation moved to %v", got)
	}
	if n := len(eventsOf(o, after, "conversation.moved")); n != 1 {
		t.Fatalf("conversation.moved events: %d", n)
	}
	moved := false
	for _, m := range messages(o, plain) {
		if ev, ok := m["event"].(map[string]any); ok && ev["type"] == "moved" && ev["inbox_id"] == target {
			moved = true
		}
	}
	if !moved {
		t.Fatalf("no moved event in the timeline")
	}

	o.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{plain}, "inbox_id": et.inbox, "status": "closed"})
	o.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{plain}, "inbox_id": other.inbox})
	o.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{plain}, "inbox_id": et.inbox, "trashed": true})
	other.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{plain}, "inbox_id": target})
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	et.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{mailConv}, "inbox_id": target})
}

func TestConversationsBreachedFilter(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	second := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": unique("billing")}).body["inbox"].(map[string]any)["id"].(string)
	policy := o.expect(http.StatusCreated, "POST", "/v1/sla-policies", map[string]any{"name": "Billing", "inbox_ids": []string{second}, "first_reply_minutes": 30}).str("id")
	now := h.clock.Now()
	from, until := now.Add(-48*time.Hour), now.Add(-24*time.Hour)

	inRange, early, met, otherPolicy := tm.conversation(o), tm.conversation(o), tm.conversation(o), tm.conversation(o)
	tm.conversation(o)
	slaOutcome(t, h, inRange, &policy, "breached", from.Add(time.Hour))
	slaOutcome(t, h, early, &policy, "breached", from.Add(-time.Hour))
	slaOutcome(t, h, met, &policy, "met", from.Add(time.Hour))
	slaOutcome(t, h, otherPolicy, nil, "breached", from.Add(2*time.Hour))
	foreign := other.conversation(other.owner)
	slaOutcome(t, h, foreign, nil, "breached", from.Add(time.Hour))

	ids := func(q url.Values) []string {
		t.Helper()
		got := itemIDs(o.expect(http.StatusOK, "GET", "/v1/conversations?"+q.Encode(), nil))
		slices.Sort(got)
		return got
	}
	sorted := func(s ...string) []string { slices.Sort(s); return s }
	rng := url.Values{"sla_breached_after": {from.Format(time.RFC3339)}, "sla_breached_before": {until.Format(time.RFC3339)}}
	if got := ids(rng); !slices.Equal(got, sorted(inRange, otherPolicy)) {
		t.Fatalf("breached in range: %v, want %v", got, sorted(inRange, otherPolicy))
	}
	rng.Set("sla_policy_id", policy)
	if got := ids(rng); !slices.Equal(got, []string{inRange}) {
		t.Fatalf("breached in range under the policy: %v", got)
	}
	if got := ids(url.Values{"sla_policy_id": {policy}}); !slices.Equal(got, sorted(inRange, early)) {
		t.Fatalf("breached under the policy: %v", got)
	}
	if got := ids(url.Values{"sla_breached_before": {from.Format(time.RFC3339)}}); !slices.Equal(got, []string{early}) {
		t.Fatalf("breached before: %v", got)
	}
	o.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?"+url.Values{"sla_breached_after": {until.Format(time.RFC3339)}, "sla_breached_before": {from.Format(time.RFC3339)}}.Encode(), nil)

	view := o.expect(http.StatusCreated, "POST", "/v1/views", map[string]any{"name": "Missed", "visibility": "personal", "filters": map[string]string{"sla_policy_id": policy}}).str("id")
	for _, it := range o.expect(http.StatusOK, "GET", "/v1/views", nil).body["items"].([]any) {
		if v := it.(map[string]any); v["id"] == view && v["count"] != float64(2) {
			t.Fatalf("saved view counts %v", v)
		}
	}
}

func TestHomeClosedByMeAndSLA(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	o := tm.owner
	key := tm.apiKey(h)
	o.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	hidden := o.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": unique("billing")}).body["inbox"].(map[string]any)["id"].(string)

	closeAs := func(c *client, conv string) {
		t.Helper()
		h.clock.Advance(time.Second)
		c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	}
	byOwner, byAgent, byKey := tm.conversation(o), tm.conversation(o), tm.conversation(o)
	closeAs(o, byOwner)
	closeAs(tm.agent, byAgent)
	closeAs(key, byKey)
	o.expect(http.StatusOK, "PATCH", "/v1/conversations/"+byOwner, map[string]any{"status": "open"})
	closeAs(o, byOwner)

	overdue := tm.conversation(o)
	hiddenConv := o.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": hidden, "contact_id": tm.contact, "subject": "Invoice"}).str("id")
	now := h.clock.Now()
	if _, err := h.st.Pool.Exec(context.Background(), `UPDATE conversations SET sla_due_at = $2 WHERE id = ANY($1::uuid[])`, []string{overdue, hiddenConv}, now.Add(-time.Minute)); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(context.Background(), `INSERT INTO conversation_sla (workspace_id, conversation_id, match_key, warn_minutes, created_at, updated_at)
		SELECT workspace_id, id, 'test', 0, $2, $2 FROM conversations WHERE id = ANY($1::uuid[])`, []string{overdue, hiddenConv}, now); err != nil {
		t.Fatal(err)
	}
	slaOutcome(t, h, overdue, nil, "met", now.Add(-time.Hour))
	slaOutcome(t, h, overdue, nil, "breached", now.Add(-2*time.Hour))
	slaOutcome(t, h, hiddenConv, nil, "breached", now.Add(-time.Hour))
	slaOutcome(t, h, overdue, nil, "breached", now.AddDate(0, 0, -20))
	foreign := other.conversation(other.owner)
	slaOutcome(t, h, foreign, nil, "met", now.Add(-time.Hour))

	num := func(m map[string]any, k string) float64 { t.Helper(); return m[k].(float64) }
	product := func(r response, inbox string) map[string]any {
		for _, p := range r.body["products"].([]any) {
			if m := p.(map[string]any); m["inbox_id"] == inbox {
				return m
			}
		}
		return nil
	}

	r := homeOf(o)
	act := homeBlock(r, "activity")
	days := act["days"].([]any)
	today := days[len(days)-1].(map[string]any)
	if num(act, "closed") != 4 || num(act, "closed_by_me") != 2 || num(today, "closed") != 4 || num(today, "closed_by_me") != 2 {
		t.Fatalf("owner's closes: %s", r.raw)
	}
	prev := act["previous"].(map[string]any)
	if num(act, "sla_met") != 1 || num(act, "sla_breached") != 2 || num(prev, "sla_breached") != 1 || num(prev, "sla_met") != 0 {
		t.Fatalf("owner's SLA outcomes: %s", r.raw)
	}
	if num(homeBlock(r, "inbox"), "sla_breached") != 2 {
		t.Fatalf("owner's open breached: %s", r.raw)
	}
	if p := product(r, hidden); p == nil || num(p, "open_sla_breached") != 1 || num(p, "sla_breached") != 1 || num(p, "sla_met") != 0 {
		t.Fatalf("owner's hidden product: %s", r.raw)
	}

	r = homeOf(tm.agent)
	act = homeBlock(r, "activity")
	days = act["days"].([]any)
	today = days[len(days)-1].(map[string]any)
	if num(act, "closed") != 4 || num(act, "closed_by_me") != 1 || num(today, "closed_by_me") != 1 {
		t.Fatalf("agent's closes: %s", r.raw)
	}
	if num(act, "sla_met") != 1 || num(act, "sla_breached") != 1 || num(homeBlock(r, "inbox"), "sla_breached") != 1 {
		t.Fatalf("agent sees SLA figures of an inbox outside access: %s", r.raw)
	}
	if product(r, hidden) != nil {
		t.Fatalf("agent sees the hidden product: %s", r.raw)
	}
	if p := product(r, tm.inbox); p == nil || num(p, "open_sla_breached") != 1 || num(p, "sla_met") != 1 || num(p, "sla_breached") != 1 {
		t.Fatalf("agent's product: %s", r.raw)
	}

	r = homeOf(other.owner)
	if act := homeBlock(r, "activity"); num(act, "sla_met") != 1 || num(act, "sla_breached") != 0 || num(act, "closed_by_me") != 0 {
		t.Fatalf("another workspace: %s", r.raw)
	}
}

func TestDraftSummaryWaitingAndChannel(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	tm := et.team
	key := tm.apiKey(h)
	waits := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": et.inbox, "contact_id": et.contact, "channel_id": et.channel, "subject": "Invoice"}).str("id")
	answered := tm.conversation(tm.owner)
	asked := post(key, waits, map[string]any{"kind": "message", "direction": "in", "body": "help"})
	post(tm.owner, waits, map[string]any{"kind": "message", "body": "draft", "draft": true})
	post(key, answered, map[string]any{"kind": "message", "direction": "in", "body": "help"})
	post(tm.owner, answered, map[string]any{"kind": "message", "body": "done"})
	post(tm.owner, answered, map[string]any{"kind": "message", "body": "draft", "draft": true})

	r := tm.owner.expect(http.StatusOK, "GET", "/v1/drafts", nil)
	by := map[string]map[string]any{}
	for _, it := range r.body["items"].([]any) {
		c := it.(map[string]any)["conversation"].(map[string]any)
		by[c["id"].(string)] = c
	}
	since, _ := time.Parse(time.RFC3339Nano, by[waits]["waiting_since"].(string))
	if !since.Equal(messageTime(t, tm.owner, waits, asked)) {
		t.Fatalf("waiting_since of the waiting conversation: %s", r.raw)
	}
	if _, ok := by[answered]["waiting_since"]; ok {
		t.Fatalf("an answered conversation waits: %s", r.raw)
	}
	if _, ok := by[answered]["channel_kind"]; by[waits]["channel_kind"] != "email" || ok {
		t.Fatalf("channel_kind: %s", r.raw)
	}
}
