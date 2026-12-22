package api_test

import (
	"net/http"
	"testing"
	"time"
)

func TestClientUnread(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	at := newAppTeam(t, h, false)
	cs := at.session(h, "user-1")
	const path = "/client/v1/unread"
	check := func(when string, cs contactSession, want int) {
		t.Helper()
		r := cs.expect(http.StatusOK, "GET", path, nil)
		if n, ok := r.body["conversations"].(float64); !ok || int(n) != want || len(r.body) != 1 {
			t.Fatalf("%s: %s, want %d", when, r.raw, want)
		}
		flagged := 0
		for _, it := range cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil).body["items"].([]any) {
			if it.(map[string]any)["unread"].(bool) {
				flagged++
			}
		}
		if flagged != want {
			t.Fatalf("%s: %d conversations are flagged unread, want %d", when, flagged, want)
		}
	}
	say := func(at appTeam, conv, kind, body string) {
		t.Helper()
		h.clock.Advance(time.Second)
		at.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": kind, "body": body})
	}
	read := func(cs contactSession, conv string) {
		t.Helper()
		cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/read", map[string]any{})
	}

	check("no conversation", cs, 0)
	chat := cs.start("where is my order")
	check("own message", cs, 0)
	say(at, chat, "note", "ask the courier")
	check("a member's note", cs, 0)
	say(at, chat, "message", "Looking")
	say(at, chat, "message", "It ships today")
	check("two replies in one conversation", cs, 1)
	check("asked again", cs, 1)

	fb := cs.expect(http.StatusCreated, "POST", "/client/v1/feedback", map[string]any{"category": "bug", "body": "it crashes"}).body["conversation"].(map[string]any)["id"].(string)
	check("unanswered feedback", cs, 1)
	say(at, fb, "message", "Fixed")
	check("answered feedback", cs, 2)

	read(cs, chat)
	check("after reading the chat", cs, 1)
	say(at, chat, "message", "Delivered")
	check("a reply after reading", cs, 2)
	at.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+chat, nil)
	check("the chat in the trash", cs, 1)
	read(cs, fb)
	check("after reading the feedback", cs, 0)

	stranger := at.session(h, "user-2")
	say(at, stranger.start("hello"), "message", "Hi")
	check("another contact's reply", cs, 0)
	check("the other contact", stranger, 1)

	in := at.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second app", "slug": "second", "mode": "async"})
	second := at
	second.appInbox, second.secret = in.body["inbox"].(map[string]any)["id"].(string), in.str("identity_secret")
	second.key = at.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+second.appInbox+"/channels", map[string]any{"kind": "app", "name": "Second"}).body["app"].(map[string]any)["public_key"].(string)
	there := second.session(h, "user-1")
	say(at, there.start("hello"), "message", "Hi")
	at.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+cs.contactID+"/merge", map[string]any{"source_id": there.contactID})
	there = second.session(h, "user-1")
	if there.contactID != cs.contactID {
		t.Fatalf("the merged contact is %s in the second inbox, want %s", there.contactID, cs.contactID)
	}
	check("the same contact's reply in another inbox", cs, 0)
	check("the other inbox", there, 1)

	other := newAppTeam(t, h, false)
	elsewhere := other.session(h, "user-1")
	say(other, elsewhere.start("hello"), "message", "Hi")
	check("another workspace's reply", cs, 0)
	check("the other workspace", elsewhere, 1)
}

func TestClientUnreadRefused(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	const path = "/client/v1/unread"
	refused := func(when string, c *client, status int, code, message string) {
		t.Helper()
		r := c.do("GET", path, nil)
		if r.status != status || r.str("code") != code || r.str("detail") != message {
			t.Fatalf("%s: %d %s, want %d %s %q", when, r.status, r.raw, status, code, message)
		}
	}

	c := h.client()
	c.origin = ct.origin
	refused("no session", c, http.StatusUnauthorized, "unauthenticated", "start a contact session and send its token")
	c.bearer = "yuva_cs_nope"
	refused("unknown token", c, http.StatusUnauthorized, "unauthenticated", "start a contact session and send its token")
	refused("a member's session", ct.owner, http.StatusUnauthorized, "unauthenticated", "start a contact session and send its token")

	cs := ct.session(h, map[string]any{})
	cs.expect(http.StatusOK, "GET", path, nil)
	cs.origin = "https://elsewhere.example"
	refused("another origin", cs.client, http.StatusForbidden, "origin_not_allowed", "this origin may not use the channel")
	cs.origin = ct.origin
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+cs.contactID, map[string]any{"blocked": true})
	refused("a blocked contact", cs.client, http.StatusForbidden, "contact_blocked", "this contact may not chat")
}
