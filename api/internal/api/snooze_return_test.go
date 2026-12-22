package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"
)

func (h *harness) wakeSnoozed(ws string) {
	h.t.Helper()
	if err := h.srv.WakeSnoozedIn(context.Background(), uuid.MustParse(ws)); err != nil {
		h.t.Fatal(err)
	}
}

func snoozeHour(c *client, conv string) {
	c.h.t.Helper()
	c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "snoozed", "snooze_until": c.h.clock.Now().Add(time.Hour).Format(time.RFC3339Nano)})
}

// quietConversation is a conversation both members have read, with nothing left to notify.
func (nt notifyTeam) quietConversation(h *harness, fake *fakePushService) string {
	h.t.Helper()
	conv := nt.open(h, nt.live, "hello")
	for _, c := range []*client{nt.owner, nt.agent} {
		c.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	}
	h.runNotifications(nt.ws)
	fake.take()
	return conv
}

func returnedItems(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range pageItems(page(c, "/v1/me/feed?event=snooze_returned")) {
		if it["conversation"].(map[string]any)["id"] == conv {
			out = append(out, it)
		}
	}
	return out
}

func isUnread(c *client, conv string) bool {
	c.h.t.Helper()
	for _, it := range pageItems(page(c, "/v1/conversations")) {
		if it["id"] == conv {
			return it["unread"] == true
		}
	}
	c.h.t.Fatalf("conversation %s is not in the list", conv)
	return false
}

func wakeReasons(c *client, conv string) (out []string) {
	c.h.t.Helper()
	for _, m := range messages(c, conv) {
		if ev, _ := m["event"].(map[string]any); ev["type"] == "status_changed" && ev["status"] == "open" {
			r, _ := ev["reason"].(string)
			out = append(out, r)
		}
	}
	return out
}

func returnedAt(c *client, conv string) any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["snooze_returned_at"]
}

func TestSnoozeReturnNotifiesTheAssignee(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	other := newNotifyTeam(t, h)
	owner, agent := fake.subscribe(nt.owner), fake.subscribe(nt.agent)
	conv := nt.quietConversation(h, fake)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.agentID})
	snoozeHour(nt.owner, conv)
	nt.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	h.runNotifications(nt.ws)
	fake.take()

	h.clock.Advance(30 * time.Minute)
	h.wakeSnoozed(nt.ws)
	if at := returnedAt(nt.owner, conv); at != nil || len(returnedItems(nt.agent, conv)) != 0 {
		t.Fatalf("returned before its time: %v", at)
	}
	h.clock.Advance(31 * time.Minute)
	h.wakeSnoozed(other.ws)
	if at := returnedAt(nt.owner, conv); at != nil {
		t.Fatalf("another workspace's wake returned it: %v", at)
	}
	h.wakeSnoozed(nt.ws)
	h.wakeSnoozed(nt.ws)
	h.runNotifications(nt.ws)

	near(t, "snooze_returned_at", returnedAt(nt.owner, conv), h.clock.Now())
	if got := wakeReasons(nt.owner, conv); len(got) != 1 || got[0] != "snooze_ended" {
		t.Fatalf("reasons %v", got)
	}
	items := returnedItems(nt.agent, conv)
	if len(items) != 1 || items[0]["read"] != false || items[0]["message_id"] == nil || len(returnedItems(nt.owner, conv)) != 0 {
		t.Fatalf("assignee's items %v, snoozer's %v", items, returnedItems(nt.owner, conv))
	}
	if !isUnread(nt.agent, conv) || isUnread(nt.owner, conv) {
		t.Fatalf("unread for the assignee %v, for the snoozer %v", isUnread(nt.agent, conv), isUnread(nt.owner, conv))
	}
	got := fake.take()
	d := expectPushes(t, got, agent, "snooze_returned")[0]
	expectPushes(t, got, owner)
	if d.payload["body"] != "Snooze ended" || d.payload["conversation_id"] != conv {
		t.Fatalf("payload %v", d.payload)
	}
	if n := len(h.emailChecks(nt.ws)); n != 0 {
		t.Fatalf("%d e-mail checks though e-mail is off by default", n)
	}

	nt.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	if isUnread(nt.agent, conv) || returnedItems(nt.agent, conv)[0]["read"] != true {
		t.Fatal("reading the conversation leaves the return unread")
	}

	post(nt.owner, conv, map[string]any{"kind": "note", "body": "looking"})
	post(nt.owner, conv, map[string]any{"kind": "message", "body": "a draft", "draft": true})
	nt.write(h, conv, "any news?")
	if returnedAt(nt.owner, conv) == nil {
		t.Fatal("a note, a draft or a contact's message cleared snooze_returned_at")
	}
	post(nt.owner, conv, map[string]any{"kind": "message", "body": "here it is"})
	if at := returnedAt(nt.owner, conv); at != nil {
		t.Fatalf("snooze_returned_at %v after a reply", at)
	}

	snoozeHour(nt.agent, conv)
	h.clock.Advance(61 * time.Minute)
	h.wakeSnoozed(nt.ws)
	draft := post(nt.owner, conv, map[string]any{"kind": "message", "body": "later", "draft": true})
	nt.owner.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	if at := returnedAt(nt.owner, conv); at != nil {
		t.Fatalf("snooze_returned_at %v after a sent draft", at)
	}

	snoozeHour(nt.agent, conv)
	h.clock.Advance(61 * time.Minute)
	h.wakeSnoozed(nt.ws)
	if returnedAt(nt.owner, conv) == nil {
		t.Fatal("no snooze_returned_at after another snooze")
	}
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"priority": "high"})
	if returnedAt(nt.owner, conv) == nil {
		t.Fatal("a change of priority cleared snooze_returned_at")
	}
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})
	if at := returnedAt(nt.owner, conv); at != nil {
		t.Fatalf("snooze_returned_at %v after a status change", at)
	}
	if n := len(returnedItems(nt.agent, conv)); n != 3 {
		t.Fatalf("%d items after three returns", n)
	}
}

func TestSnoozeReturnUnassigned(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	owner, agent := fake.subscribe(nt.owner), fake.subscribe(nt.agent)

	wake := func() []pushDelivery {
		t.Helper()
		h.clock.Advance(61 * time.Minute)
		h.wakeSnoozed(nt.ws)
		h.runNotifications(nt.ws)
		return fake.take()
	}
	nobody := func(what, conv string) {
		t.Helper()
		got := wake()
		expectPushes(t, got, owner)
		expectPushes(t, got, agent)
		if returnedAt(nt.owner, conv) == nil || len(returnedItems(nt.owner, conv)) != 0 || len(returnedItems(nt.agent, conv)) != 0 || isUnread(nt.owner, conv) {
			t.Fatalf("%s: returned at %v, items %v %v", what, returnedAt(nt.owner, conv), returnedItems(nt.owner, conv), returnedItems(nt.agent, conv))
		}
	}

	mine := nt.quietConversation(h, fake)
	snoozeHour(nt.agent, mine)
	got := wake()
	expectPushes(t, got, agent, "snooze_returned")
	expectPushes(t, got, owner)
	if len(returnedItems(nt.agent, mine)) != 1 || !isUnread(nt.agent, mine) || isUnread(nt.owner, mine) {
		t.Fatalf("snoozer's items %v", returnedItems(nt.agent, mine))
	}

	bulk := nt.quietConversation(h, fake)
	nt.agent.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{
		"conversation_ids": []string{bulk}, "status": "snoozed", "snooze_until": h.clock.Now().Add(time.Hour).Format(time.RFC3339Nano),
	})
	expectPushes(t, wake(), agent, "snooze_returned")

	macro := nt.quietConversation(h, fake)
	id := nt.owner.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{"name": "Later", "shortcut": "later", "visibility": "shared", "body": "Back soon.", "actions": map[string]any{"snooze_minutes": 60}}).str("id")
	post(nt.agent, macro, map[string]any{"kind": "message", "body": "Back soon.", "macro_id": id})
	expectPushes(t, wake(), agent, "snooze_returned")

	byKey := nt.quietConversation(h, fake)
	snoozeHour(nt.key, byKey)
	nobody("key", byKey)

	resnoozed := nt.quietConversation(h, fake)
	snoozeHour(nt.agent, resnoozed)
	h.clock.Advance(time.Minute)
	snoozeHour(nt.key, resnoozed)
	nobody("key after a member", resnoozed)

	nt.rule(nt.owner, map[string]any{"name": "Wait", "trigger": "status_changed",
		"conditions": []map[string]any{{"field": "status", "operator": "in", "values": []string{"pending"}}},
		"actions":    []map[string]any{{"type": "snooze", "snooze_minutes": 60}}})
	byRule := nt.quietConversation(h, fake)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+byRule, map[string]any{"status": "pending"})
	h.runAutomations(nt.ws)
	if s := nt.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+byRule, nil).str("status"); s != "snoozed" {
		t.Fatalf("the rule left it %s", s)
	}
	nobody("rule", byRule)

	lost := nt.quietConversation(h, fake)
	snoozeHour(nt.agent, lost)
	nt.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+nt.live+"/members/"+nt.agentID, nil)
	nobody("lost access", lost)
	nt.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+nt.live+"/members/"+nt.agentID, nil)
	if n := len(returnedItems(nt.agent, lost)); n != 0 {
		t.Fatalf("%d items for a member who had no access at the return", n)
	}

	removed := nt.quietConversation(h, fake)
	snoozeHour(nt.agent, removed)
	nt.owner.expect(http.StatusNoContent, "DELETE", "/v1/members/"+nt.agentID, nil)
	h.clock.Advance(61 * time.Minute)
	h.wakeSnoozed(nt.ws)
	h.runNotifications(nt.ws)
	expectPushes(t, fake.take(), owner)
	if returnedAt(nt.owner, removed) == nil || len(returnedItems(nt.owner, removed)) != 0 {
		t.Fatal("the return after its snoozer left")
	}
}

func TestSnoozeReturnSettings(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent := fake.subscribe(nt.agent)
	email := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	channels := func(push, mail bool) map[string]any {
		return map[string]any{"events": map[string]any{"snooze_returned": map[string]any{"push": push, "email": mail}}}
	}
	back := func(want ...string) string {
		t.Helper()
		conv := nt.quietConversation(h, fake)
		snoozeHour(nt.agent, conv)
		h.clock.Advance(61 * time.Minute)
		h.wakeSnoozed(nt.ws)
		h.runNotifications(nt.ws)
		expectPushes(t, fake.take(), agent, want...)
		if len(returnedItems(nt.agent, conv)) != 1 {
			t.Fatalf("feed items %v", returnedItems(nt.agent, conv))
		}
		return conv
	}

	r := nt.agent.expect(http.StatusOK, "GET", "/v1/me/notifications", nil)
	if d := r.body["defaults"].(map[string]any)["snooze_returned"].(map[string]any); d["push"] != true || d["email"] != false {
		t.Fatalf("defaults %v", d)
	}
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", channels(false, false))
	back()
	nt.agent.expect(http.StatusOK, "PUT", "/v1/me/notifications/inboxes/"+nt.live, channels(true, true))
	h.emailChecks(nt.ws)
	conv := back("snooze_returned")

	checks := h.emailChecks(nt.ws)
	if len(checks) != 1 || checks[0].ConversationID.String() != conv {
		t.Fatalf("e-mail checks %+v", checks)
	}
	before := len(h.mail.to(email))
	h.clock.Advance(16 * time.Minute)
	if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil {
		t.Fatalf("next %v err %v", next, err)
	}
	mails := h.mail.to(email)[before:]
	if len(mails) != 1 || mails[0].Subject != "Live: a snoozed conversation is back" || !strings.Contains(mails[0].Text, "The snooze of a conversation in Live ended") {
		t.Fatalf("mails %+v", mails)
	}

	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"notifications_paused_until": h.clock.Now().Add(6 * time.Hour)})
	back()
}

func TestSnoozeEndedByTheContact(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	ct := newChatTeam(t, h, "live", true)
	agent := fake.subscribe(ct.agent)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Hello")
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID})
	h.runNotifications(ct.ws)
	fake.take()
	snoozeHour(ct.agent, conv)
	h.clock.Advance(10 * time.Minute)
	cs.say(conv, "One more thing")
	h.clock.Advance(time.Hour)
	h.wakeSnoozed(ct.ws)
	h.runNotifications(ct.ws)

	expectPushes(t, fake.take(), agent, "message_in_my_conversation")
	r := ct.agent.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
	if r.str("status") != "open" || r.body["snooze_returned_at"] != nil || len(returnedItems(ct.agent, conv)) != 0 {
		t.Fatalf("after the contact's message %s, items %v", r.raw, returnedItems(ct.agent, conv))
	}
	if got := wakeReasons(ct.agent, conv); len(got) != 1 || got[0] != "" {
		t.Fatalf("reasons %v", got)
	}
}

func TestSnoozeReturnNotifiedLate(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent := fake.subscribe(nt.agent)
	conv := nt.quietConversation(h, fake)
	for range 2 {
		snoozeHour(nt.agent, conv)
		h.clock.Advance(61 * time.Minute)
		h.wakeSnoozed(nt.ws)
	}
	h.runNotifications(nt.ws)
	expectPushes(t, fake.take(), agent, "snooze_returned")
}
