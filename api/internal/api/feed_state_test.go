package api_test

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/store"
)

func (h *harness) wakeFeed(ws string) int64 {
	h.t.Helper()
	n, err := h.srv.WakeFeedIn(context.Background(), uuid.MustParse(ws))
	if err != nil {
		h.t.Fatal(err)
	}
	return n
}

func feedCounts(c *client) map[string]any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", "/v1/me/feed/counts", nil).body
}

func feedIDs(r response) []string {
	var out []string
	for _, it := range pageItems(r) {
		out = append(out, it["id"].(string))
	}
	return out
}

// feedTeam gives the agent two items in one conversation: assigned_to_me (older) and mentioned.
func feedTeam(t *testing.T, h *harness) (team, *client, string, string, string) {
	t.Helper()
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	conv := tm.conversation(tm.owner)
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "my refund?"})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": tm.agentID})
	post(tm.owner, conv, map[string]any{"kind": "note", "body": "look", "mentions": []string{tm.agentID}})
	h.runNotifications(tm.ws)
	items := pageItems(page(tm.agent, "/v1/me/feed"))
	if len(items) != 2 || items[0]["event"] != "mentioned" || items[0]["state"] != "inbox" {
		t.Fatalf("feed: %v", items)
	}
	return tm, key, conv, items[1]["id"].(string), items[0]["id"].(string)
}

func TestFeedSnoozeWake(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, _, _, assigned, mention := feedTeam(t, h)
	other := newTeam(t, h)

	until := h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	for _, body := range []map[string]any{
		{"ids": []string{assigned}},
		{"ids": []string{assigned}, "until": until, "until_reply": true},
		{"ids": []string{}, "until": until},
		{"ids": []string{assigned}, "until": h.clock.Now().Add(30 * time.Second).UTC().Format(time.RFC3339)},
		{"ids": []string{assigned}, "until": h.clock.Now().Add(367 * 24 * time.Hour).UTC().Format(time.RFC3339)},
	} {
		tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/me/feed/snooze", body)
	}
	if r := tm.owner.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{assigned}, "until": until}); r.body["snoozed"] != float64(0) {
		t.Fatalf("another member snoozed the agent's item: %s", r.raw)
	}
	if r := other.owner.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{assigned}, "until": until}); r.body["snoozed"] != float64(0) {
		t.Fatalf("another workspace snoozed the agent's item: %s", r.raw)
	}
	r := tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{assigned}, "until": until})
	if r.body["snoozed"] != float64(1) || r.body["unread"] != float64(1) {
		t.Fatalf("snooze: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed"); fmt.Sprint(feedIDs(r)) != fmt.Sprint([]string{mention}) || r.body["total"] != float64(1) || r.body["unread"] != float64(1) {
		t.Fatalf("inbox after snooze: %s", r.raw)
	}
	r = page(tm.agent, "/v1/me/feed?state=snoozed")
	if items := pageItems(r); len(items) != 1 || items[0]["id"] != assigned || items[0]["state"] != "snoozed" || items[0]["snoozed_until"] == nil || r.body["total"] != float64(1) {
		t.Fatalf("snoozed list: %s", r.raw)
	}
	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/me/feed?state=later", nil)

	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"ids": []string{assigned}})
	h.clock.Advance(59 * time.Minute)
	if n := h.wakeFeed(tm.ws); n != 0 {
		t.Fatalf("woke %d items early", n)
	}
	h.clock.Advance(2 * time.Minute)
	if n := h.wakeFeed(tm.ws); n != 1 {
		t.Fatalf("woke %d items", n)
	}
	if n := h.wakeFeed(tm.ws); n != 0 {
		t.Fatalf("woke %d items twice", n)
	}
	r = page(tm.agent, "/v1/me/feed")
	items := pageItems(r)
	if len(items) != 2 || items[0]["id"] != assigned || items[0]["read"] != false || items[0]["returned_at"] == nil || items[0]["state"] != "inbox" ||
		items[0]["snoozed_until"] != nil || r.body["unread"] != float64(2) {
		t.Fatalf("after wake: %s", r.raw)
	}
	near(t, "returned_at", items[0]["returned_at"], h.clock.Now())
	if r = page(tm.agent, "/v1/me/feed?state=snoozed"); len(pageItems(r)) != 0 {
		t.Fatalf("still snoozed: %s", r.raw)
	}
}

func TestFeedSnoozeUntilReply(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, key, conv, assigned, mention := feedTeam(t, h)

	tm.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	if r := tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{assigned}, "until_reply": true}); r.body["snoozed"] != float64(1) {
		t.Fatalf("snooze: %s", r.raw)
	}
	it := pageItems(page(tm.agent, "/v1/me/feed?state=snoozed"))
	if len(it) != 1 || it[0]["snooze_until_reply"] != true || it[0]["snoozed_until"] != nil {
		t.Fatalf("snoozed until reply: %v", it)
	}

	post(tm.agent, conv, map[string]any{"kind": "note", "body": "a note to myself", "mentions": []string{tm.agentID}})
	h.runNotifications(tm.ws)
	if it := pageItems(page(tm.agent, "/v1/me/feed?state=snoozed")); len(it) != 1 {
		t.Fatalf("a note woke the item: %v", it)
	}
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "any news?"})
	h.runNotifications(tm.ws)
	if it := pageItems(page(tm.agent, "/v1/me/feed?state=snoozed")); len(it) != 0 {
		t.Fatalf("the contact's reply left it snoozed: %v", it)
	}
	r := page(tm.agent, "/v1/me/feed")
	items := pageItems(r)
	if len(items) != 2 || items[0]["id"] != assigned || items[0]["read"] != false || items[0]["returned_at"] == nil || items[1]["id"] != mention {
		t.Fatalf("after reply: %s", r.raw)
	}
}

func TestFeedDone(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, _, conv, assigned, mention := feedTeam(t, h)
	other := newTeam(t, h)

	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/me/feed/done", map[string]any{"done": true})
	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/me/feed/done", map[string]any{"done": true, "all": true, "ids": []string{assigned}})
	if r := other.owner.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "ids": []string{assigned}}); r.body["changed"] != float64(0) {
		t.Fatalf("another workspace: %s", r.raw)
	}
	if r := tm.owner.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "conversation_id": conv}); r.body["changed"] != float64(0) {
		t.Fatalf("another member: %s", r.raw)
	}

	r := tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "ids": []string{assigned}})
	if r.body["changed"] != float64(1) || r.body["unread"] != float64(1) {
		t.Fatalf("done: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed?state=done"); fmt.Sprint(feedIDs(r)) != fmt.Sprint([]string{assigned}) || pageItems(r)[0]["state"] != "done" {
		t.Fatalf("done list: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed"); fmt.Sprint(feedIDs(r)) != fmt.Sprint([]string{mention}) {
		t.Fatalf("inbox list: %s", r.raw)
	}
	if r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": false, "ids": []string{assigned}}); r.body["changed"] != float64(1) || r.body["unread"] != float64(2) {
		t.Fatalf("undo: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed"); fmt.Sprint(feedIDs(r)) != fmt.Sprint([]string{mention, assigned}) {
		t.Fatalf("undo puts it back where it was: %s", r.raw)
	}

	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{mention}, "until_reply": true})
	if r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "all": true}); r.body["changed"] != float64(1) {
		t.Fatalf("all leaves snoozed items alone: %s", r.raw)
	}
	if r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "conversation_id": conv}); r.body["changed"] != float64(1) {
		t.Fatalf("by conversation: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed?state=done"); r.body["total"] != float64(2) {
		t.Fatalf("done total: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed?state=snoozed"); r.body["total"] != float64(0) {
		t.Fatalf("done ends the snooze: %s", r.raw)
	}
	if r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": false, "all": true}); r.body["changed"] != float64(2) || r.body["unread"] != float64(2) {
		t.Fatalf("undo all: %s", r.raw)
	}
}

func TestFeedCountsAndFilters(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, key, _, assigned, mention := feedTeam(t, h)
	other := newTeam(t, h)

	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": unique("billing")}).body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+second+"/members/"+tm.agentID, nil)
	conv2 := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": second, "contact_id": tm.contact, "subject": "Invoice"}).str("id")
	post(tm.owner, conv2, map[string]any{"kind": "note", "body": "yours", "mentions": []string{tm.agentID}})
	h.runNotifications(tm.ws)
	_ = key

	r := page(tm.agent, "/v1/me/feed?limit=1")
	if len(pageItems(r)) != 1 || r.body["total"] != float64(3) || r.str("next_cursor") == "" {
		t.Fatalf("total over pages: %s", r.raw)
	}
	r = page(tm.agent, "/v1/me/feed?limit=1&cursor="+url.QueryEscape(r.str("next_cursor")))
	if len(pageItems(r)) != 1 || r.body["total"] != float64(3) {
		t.Fatalf("second page: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed?inbox_id="+second); len(pageItems(r)) != 1 || r.body["total"] != float64(1) || r.body["unread"] != float64(3) {
		t.Fatalf("inbox filter: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed?product_inbox_id="+tm.inbox); r.body["total"] != float64(2) {
		t.Fatalf("product filter: %s", r.raw)
	}
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/me/feed?inbox_id="+other.inbox, nil)

	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{assigned}, "until_reply": true})
	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "ids": []string{mention}})
	c := feedCounts(tm.agent)
	total := func(q string) float64 { return page(tm.agent, "/v1/me/feed?"+q).body["total"].(float64) }
	if c["unread"] != total("unread=true") || c["snoozed"] != total("state=snoozed") || c["done"] != total("state=done") ||
		c["unread"] != float64(1) || c["snoozed"] != float64(1) || c["done"] != float64(1) {
		t.Fatalf("counts %v disagree with the lists", c)
	}
	if fmt.Sprint(c["events"]) != "[map[event:mentioned unread:1]]" || fmt.Sprint(c["inboxes"]) != fmt.Sprintf("[map[id:%s unread:1]]", second) {
		t.Fatalf("grouped counts: %v", c)
	}
	if c = feedCounts(other.owner); c["unread"] != float64(0) || c["snoozed"] != float64(0) || c["done"] != float64(0) || len(c["events"].([]any)) != 0 {
		t.Fatalf("another workspace's counts: %v", c)
	}

	key.expectProblem(http.StatusForbidden, "member_session_required", "GET", "/v1/me/feed/counts", nil)
	key.expectProblem(http.StatusForbidden, "member_session_required", "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{assigned}, "until_reply": true})
	key.expectProblem(http.StatusForbidden, "member_session_required", "POST", "/v1/me/feed/done", map[string]any{"done": true, "all": true})

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+second+"/members/"+tm.agentID, nil)
	if c = feedCounts(tm.agent); c["unread"] != float64(0) || len(c["inboxes"].([]any)) != 0 {
		t.Fatalf("counts of an inbox the agent left: %v", c)
	}
}

func TestFeedNewItemAfterDoneOrSnooze(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, _, conv, assigned, mention := feedTeam(t, h)
	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/done", map[string]any{"done": true, "ids": []string{assigned}})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nil})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": tm.agentID})
	h.runNotifications(tm.ws)
	items := pageItems(page(tm.agent, "/v1/me/feed?event=assigned_to_me"))
	if len(items) != 1 || items[0]["id"] == assigned || items[0]["read"] != false {
		t.Fatalf("assigned again after done: %v", items)
	}

	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{mention}, "until_reply": true})
	ctx := context.Background()
	if _, err := h.st.DeleteOldFeed(ctx, store.DeleteOldFeedParams{WorkspaceID: uuid.MustParse(tm.ws), Before: h.clock.Now().Add(100 * 24 * time.Hour)}); err != nil {
		t.Fatal(err)
	}
	if it := pageItems(page(tm.agent, "/v1/me/feed?state=snoozed")); len(it) != 1 || it[0]["id"] != mention {
		t.Fatalf("retention removed a snoozed item: %v", it)
	}
	if r := page(tm.agent, "/v1/me/feed?state=done"); r.body["total"] != float64(0) {
		t.Fatalf("retention kept an old done item: %s", r.raw)
	}
}

func TestFeedSLATargets(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	policy := ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 30, "next_reply_minutes": 20, "warn_minutes": 0})
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Hello")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID})
	h.runNotifications(ct.ws)
	h.clock.Advance(31 * time.Minute)
	h.runSLAChecks(ct.ws)
	h.runSLANotifications(ct.ws)
	reply(ct.owner, conv, nil)
	cs.say(conv, "still there?")
	h.clock.Advance(21 * time.Minute)
	h.runSLAChecks(ct.ws)
	h.runSLANotifications(ct.ws)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/sla-policies/"+policy, map[string]any{"first_reply_minutes": 45, "name": "Chat v2"})

	items := pageItems(page(ct.agent, "/v1/me/feed?event=sla_breached"))
	got := map[string]any{}
	for _, it := range items {
		sla := it["sla"].(map[string]any)
		got[sla["target"].(string)] = sla["target_minutes"]
		if sla["policy_id"] != policy || sla["policy_name"] != "Chat v2" || it["read"] != false {
			t.Fatalf("sla item: %v", it)
		}
	}
	if len(items) != 2 || got["first_reply"] != float64(30) || got["next_reply"] != float64(20) {
		t.Fatalf("one item per breached target with its minutes then: %v", items)
	}
}

func TestFeedSLAPolicy(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat promise", "first_reply_minutes": 30, "warn_minutes": 5})
	conv := ct.session(h, map[string]any{}).start("Hello")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID})
	h.runNotifications(ct.ws)
	h.clock.Advance(31 * time.Minute)
	h.runSLAChecks(ct.ws)
	h.runSLANotifications(ct.ws)
	items := pageItems(page(ct.agent, "/v1/me/feed?event=sla_breached"))
	if len(items) != 1 {
		t.Fatalf("sla items: %v", items)
	}
	sla, _ := items[0]["sla"].(map[string]any)
	if sla == nil || sla["target"] != "first_reply" || sla["policy_name"] != "Chat promise" || sla["target_minutes"] != float64(30) || sla["policy_id"] == nil {
		t.Fatalf("sla item: %v", items[0])
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/sla-policies/"+sla["policy_id"].(string), nil)
	if items = pageItems(page(ct.agent, "/v1/me/feed?event=sla_breached")); len(items) != 1 || items[0]["sla"] != nil {
		t.Fatalf("sla of a deleted policy: %v", items)
	}
}

func TestFeedBroadcastSubject(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	b := tm.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts", map[string]any{"inbox_id": tm.inbox, "name": "Spring sale"}).str("id")
	if _, err := h.st.Pool.Exec(context.Background(),
		"INSERT INTO member_feed (id, workspace_id, member_id, event, broadcast_id, created_at, sort_at) VALUES ($1, $2, $3, 'broadcast_approval_requested', $4, now(), now())",
		uuid.New(), tm.ws, tm.agentID, b); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(context.Background(),
		"INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, broadcast_id, created_at, sort_at) VALUES ($1, $2, $3, 'broadcast_approval_requested', $4, $5, now(), now())",
		uuid.New(), tm.ws, tm.agentID, tm.conversation(tm.owner), b); err == nil {
		t.Fatal("an item with two subjects was stored")
	}
	r := page(tm.agent, "/v1/me/feed")
	items := pageItems(r)
	if len(items) != 1 || items[0]["conversation"] != nil || fmt.Sprint(items[0]["broadcast"]) != fmt.Sprintf("map[id:%s inbox_id:%s name:Spring sale]", b, tm.inbox) ||
		items[0]["event"] != "broadcast_approval_requested" || r.body["unread"] != float64(1) {
		t.Fatalf("broadcast item: %s", r.raw)
	}
	if c := feedCounts(tm.agent); fmt.Sprint(c["inboxes"]) != fmt.Sprintf("[map[id:%s unread:1]]", tm.inbox) {
		t.Fatalf("counts: %v", c)
	}
	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{items[0]["id"].(string)}})
	if r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{items[0]["id"].(string)}, "until_reply": true}); r.body["snoozed"] != float64(0) {
		t.Fatalf("a broadcast item waits for a reply: %s", r.raw)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	if r = page(tm.agent, "/v1/me/feed"); len(pageItems(r)) != 0 || r.body["unread"] != float64(0) {
		t.Fatalf("broadcast item of an inbox the agent left: %s", r.raw)
	}
}
