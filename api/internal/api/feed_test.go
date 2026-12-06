package api_test

import (
	"net/http"
	"testing"
)

func TestFeed(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	key := tm.apiKey(h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	conv := tm.conversation(tm.owner)
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "my refund?"})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": tm.agentID})
	note := post(tm.owner, conv, map[string]any{"kind": "note", "body": "can you  take\nthis?", "mentions": []string{tm.agentID}})
	h.runNotifications(tm.ws)

	r := page(tm.agent, "/v1/me/feed")
	items := pageItems(r)
	if len(items) != 2 || items[0]["event"] != "mentioned" || items[1]["event"] != "assigned_to_me" || r.body["unread"] != float64(2) {
		t.Fatalf("feed: %s", r.raw)
	}
	if items[0]["message_id"] != note || items[0]["text"] != "can you take this?" || items[0]["actor"] == nil || items[0]["read"] != false ||
		items[0]["conversation"].(map[string]any)["id"] != conv {
		t.Fatalf("mention item: %v", items[0])
	}
	if n := len(pageItems(page(tm.owner, "/v1/me/feed"))); n != 0 {
		t.Fatalf("the owner caused both, yet has %d items", n)
	}
	if r = page(tm.agent, "/v1/me/feed?event=assigned_to_me&limit=1"); len(pageItems(r)) != 1 || r.str("next_cursor") != "" {
		t.Fatalf("filtered: %s", r.raw)
	}

	r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"ids": []string{items[1]["id"].(string)}})
	if r.body["marked"] != float64(1) || r.body["unread"] != float64(1) {
		t.Fatalf("mark one: %s", r.raw)
	}
	if r = page(tm.agent, "/v1/me/feed?unread=true"); len(pageItems(r)) != 1 || pageItems(r)[0]["event"] != "mentioned" {
		t.Fatalf("unread only: %s", r.raw)
	}
	tm.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	if r = page(tm.agent, "/v1/me/feed"); r.body["unread"] != float64(0) {
		t.Fatalf("reading the conversation leaves items unread: %s", r.raw)
	}

	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/me/feed/read", map[string]any{"all": true, "conversation_id": conv})
	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/me/feed/read", map[string]any{})
	if r = tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"all": true}); r.body["marked"] != float64(0) {
		t.Fatalf("all again: %s", r.raw)
	}
	if r = other.owner.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"ids": []string{items[0]["id"].(string)}}); r.body["marked"] != float64(0) {
		t.Fatalf("another workspace marked an item: %s", r.raw)
	}
	key.expectProblem(http.StatusForbidden, "member_session_required", "GET", "/v1/me/feed", nil)
	if n := len(pageItems(page(other.owner, "/v1/me/feed"))); n != 0 {
		t.Fatalf("another workspace's feed: %d", n)
	}

	post(tm.agent, conv, map[string]any{"kind": "note", "body": "me myself", "mentions": []string{tm.agentID}})
	h.runNotifications(tm.ws)
	if r = page(tm.agent, "/v1/me/feed"); len(pageItems(r)) != 2 {
		t.Fatalf("mentioning yourself adds an item: %s", r.raw)
	}

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	if r = page(tm.agent, "/v1/me/feed"); len(pageItems(r)) != 0 {
		t.Fatalf("items in an inbox the agent left: %s", r.raw)
	}
}

func TestFeedReadBeforeNotify(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	conv := tm.conversation(tm.owner)
	post(tm.owner, conv, map[string]any{"kind": "note", "body": "look", "mentions": []string{tm.agentID}})
	tm.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	h.runNotifications(tm.ws)
	r := page(tm.agent, "/v1/me/feed")
	if items := pageItems(r); len(items) != 1 || items[0]["read"] != true || r.body["unread"] != float64(0) {
		t.Fatalf("a mention already read when recorded: %s", r.raw)
	}
}
