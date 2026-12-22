package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/store"
)

func follow(c *client, conv string) {
	c.h.t.Helper()
	c.expect(http.StatusNoContent, "PUT", "/v1/conversations/"+conv+"/follow", nil)
}

func followerIDs(t *testing.T, body map[string]any) []string {
	t.Helper()
	raw, ok := body["follower_ids"].([]any)
	if !ok {
		t.Fatalf("follower_ids is %v", body["follower_ids"])
	}
	out := []string{}
	for _, id := range raw {
		out = append(out, id.(string))
	}
	return out
}

func expectFollowers(c *client, conv string, want ...string) {
	c.h.t.Helper()
	got := followerIDs(c.h.t, c.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body)
	if !slices.Equal(got, append([]string{}, want...)) {
		c.h.t.Fatalf("followers %v, want %v", got, want)
	}
}

// followerUpdates gives follower_ids of each conversation.updated of the conversation, oldest first.
func followerUpdates(c *client, conv string) [][]string {
	c.h.t.Helper()
	var out [][]string
	for _, e := range c.expect(http.StatusOK, "GET", "/v1/events?after=0&limit=500", nil).body["events"].([]any) {
		ev := e.(map[string]any)
		if d, _ := ev["data"].(map[string]any); ev["type"] == "conversation.updated" && d["id"] == conv {
			out = append(out, followerIDs(c.h.t, d))
		}
	}
	return out
}

func followedItems(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range pageItems(page(c, "/v1/me/feed?event=followed_activity")) {
		if it["conversation"].(map[string]any)["id"] == conv {
			out = append(out, it)
		}
	}
	return out
}

func followSettings(c *client, body map[string]any) map[string]any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "PATCH", "/v1/me/notifications", body).body
}

func TestFollowConversation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	nt := newNotifyTeam(t, h)
	conv, rest := nt.conversation(nt.owner), nt.conversation(nt.owner)
	path := "/v1/conversations/" + conv + "/follow"
	expectFollowers(nt.owner, conv)

	h.clock.Advance(time.Second)
	follow(nt.agent, conv)
	follow(nt.agent, conv)
	expectFollowers(nt.owner, conv, nt.agentID)
	if got := followerUpdates(nt.owner, conv); len(got) != 1 || !slices.Equal(got[0], []string{nt.agentID}) {
		t.Fatalf("updates after two follows %v", got)
	}

	token, unscoped := h.client(), h.client()
	token.bearer = h.oauthToken(nt.owner, nt.ws, "Claude Code", testOrigin, []string{"conversations:read"})
	unscoped.bearer = h.oauthToken(nt.owner, nt.ws, "Other app", testOrigin, []string{"inboxes:read"})
	h.clock.Advance(time.Second)
	follow(token, conv)
	expectFollowers(token, conv, nt.agentID, nt.ownerID)
	for _, m := range []string{"PUT", "DELETE"} {
		unscoped.expectProblem(http.StatusForbidden, "insufficient_scope", m, path, nil)
		nt.key.expectProblem(http.StatusForbidden, "member_session_required", m, path, nil)
		newTeam(t, h).owner.expectProblem(http.StatusNotFound, "not_found", m, path, nil)
		outsider, _ := nt.newAgent()
		outsider.expectProblem(http.StatusNotFound, "not_found", m, path, nil)
		nt.owner.expectProblem(http.StatusNotFound, "not_found", m, "/v1/conversations/"+uuid.New().String()+"/follow", nil)
	}

	for _, c := range []*client{nt.agent, token} {
		if got := conversationIDs(c, "?following=true"); !slices.Equal(got, []string{conv}) {
			t.Fatalf("following=true %v", got)
		}
		if got := conversationIDs(c, "?following=false"); !slices.Equal(got, []string{rest}) {
			t.Fatalf("following=false %v", got)
		}
	}
	if got := followerIDs(t, itemByID(listItems(nt.key, ""), conv)); !slices.Equal(got, []string{nt.agentID, nt.ownerID}) {
		t.Fatalf("a key's list shows %v", got)
	}
	if got := followerIDs(t, itemByID(listItems(nt.key, ""), rest)); len(got) != 0 {
		t.Fatalf("followers of the other conversation %v", got)
	}
	if r := nt.key.expect(http.StatusBadRequest, "GET", "/v1/conversations?following=true", nil); r.str("code") != "validation_failed" || !strings.Contains(string(r.raw), "following needs a member session") {
		t.Fatalf("a key's filter: %s", r.raw)
	}

	token.expect(http.StatusNoContent, "DELETE", path, nil)
	token.expect(http.StatusNoContent, "DELETE", path, nil)
	expectFollowers(nt.owner, conv, nt.agentID)
	if got := followerUpdates(nt.owner, conv); len(got) != 3 {
		t.Fatalf("%d updates after three changes: %v", len(got), got)
	}
}

func TestFollowSettings(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	nt := newNotifyTeam(t, h)
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	s := nt.agent.expect(http.StatusOK, "GET", "/v1/me/notifications", nil).body
	if s["follow_on_reply"] != false || s["follow_on_mention"] != false {
		t.Fatalf("defaults %v %v", s["follow_on_reply"], s["follow_on_mention"])
	}
	if d := s["defaults"].(map[string]any)["followed_activity"].(map[string]any); d["push"] != true || d["email"] != false {
		t.Fatalf("channel defaults %v", d)
	}
	nt.agent.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/me/notifications", map[string]any{})

	reply := func(c *client, conv string) {
		c.h.t.Helper()
		post(c, conv, map[string]any{"kind": "message", "body": "answer"})
	}
	mention := func(conv string) {
		h.t.Helper()
		post(nt.owner, conv, map[string]any{"kind": "note", "body": "look", "mentions": []string{nt.agentID}})
	}
	off := nt.conversation(nt.owner)
	reply(nt.agent, off)
	mention(off)
	expectFollowers(nt.owner, off)

	if s = followSettings(nt.agent, map[string]any{"follow_on_reply": true}); s["follow_on_reply"] != true || s["follow_on_mention"] != false {
		t.Fatalf("after follow_on_reply %v", s)
	}
	expectFollowers(nt.owner, off)
	mentioned := nt.conversation(nt.owner)
	mention(mentioned)
	expectFollowers(nt.owner, mentioned)
	draft := post(nt.agent, mentioned, map[string]any{"kind": "message", "body": "later", "draft": true})
	expectFollowers(nt.owner, mentioned)
	nt.agent.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	expectFollowers(nt.owner, mentioned, nt.agentID)

	replied, noted := nt.conversation(nt.owner), nt.conversation(nt.owner)
	reply(nt.owner, replied)
	reply(nt.key, replied)
	expectFollowers(nt.owner, replied)
	reply(nt.agent, replied)
	expectFollowers(nt.owner, replied, nt.agentID)
	if got := followerUpdates(nt.owner, replied); len(got) == 0 || !slices.Equal(got[len(got)-1], []string{nt.agentID}) {
		t.Fatalf("updates %v", got)
	}
	post(nt.agent, noted, map[string]any{"kind": "note", "body": "mine"})
	expectFollowers(nt.owner, noted, nt.agentID)

	if s = followSettings(nt.agent, map[string]any{"follow_on_reply": false, "follow_on_mention": true}); s["follow_on_reply"] != false || s["follow_on_mention"] != true {
		t.Fatalf("after follow_on_mention %v", s)
	}
	asked := nt.conversation(nt.owner)
	reply(nt.agent, asked)
	post(nt.agent, asked, map[string]any{"kind": "note", "body": "me", "mentions": []string{nt.agentID}})
	expectFollowers(nt.owner, asked)
	mention(asked)
	expectFollowers(nt.owner, asked, nt.agentID)
	if s = followSettings(nt.agent, map[string]any{"email_delay_minutes": 20}); s["follow_on_mention"] != true {
		t.Fatal("another change reset follow_on_mention")
	}
}

func TestFollowedActivity(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	owner, agent := fake.subscribe(nt.owner), fake.subscribe(nt.agent)
	conv := nt.quietConversation(h, fake)
	follow(nt.agent, conv)
	run := func(ownerWant, agentWant []string) []pushDelivery {
		t.Helper()
		h.runNotifications(nt.ws)
		got := fake.take()
		expectPushes(t, got, owner, ownerWant...)
		return expectPushes(t, got, agent, agentWant...)
	}
	followed := []string{"followed_activity"}
	expectBody := func(want string) {
		t.Helper()
		if d := run(nil, followed)[0]; d.payload["body"] != want {
			t.Fatalf("body %q, want %q", d.payload["body"], want)
		}
	}
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Olivia"})

	nt.write(h, conv, "any   news?")
	d := run([]string{"message_in_unassigned_conversation"}, followed)[0]
	if d.payload["body"] != "any news?" || d.payload["conversation_id"] != conv {
		t.Fatalf("payload %v", d.payload)
	}
	post(nt.owner, conv, map[string]any{"kind": "message", "body": "on its way"})
	expectBody("Olivia: on its way")
	post(nt.key, conv, map[string]any{"kind": "message", "body": "from the backend"})
	expectBody("backend: from the backend")
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "check the address"})
	expectBody("Olivia: check the address")
	items := followedItems(nt.agent, conv)
	if len(items) != 1 || items[0]["read"] != false || items[0]["text"] != "any news?" || items[0]["actor"] != nil {
		t.Fatalf("items after four messages %v", items)
	}
	if n := len(followedItems(nt.owner, conv)); n != 0 {
		t.Fatalf("%d items for a member who does not follow", n)
	}
	if n := len(h.emailChecks(nt.ws)); n != 0 {
		t.Fatalf("%d e-mail checks though e-mail is off by default", n)
	}

	nt.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "done"})
	run(nil, followed)
	items = followedItems(nt.agent, conv)
	if len(items) != 2 || items[0]["read"] != false || items[0]["text"] != "done" || items[0]["actor"] == nil || items[1]["read"] != true {
		t.Fatalf("items after reading %v", items)
	}

	post(nt.agent, conv, map[string]any{"kind": "message", "body": "mine"})
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"priority": "high", "status": "pending"})
	own := post(nt.owner, conv, map[string]any{"kind": "message", "body": "a draft", "draft": true})
	run(nil, nil)
	nt.owner.expect(http.StatusOK, "POST", "/v1/messages/"+own+"/send", nil)
	run(nil, followed)
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "you?", "mentions": []string{nt.agentID}})
	run(nil, []string{"mentioned"})
	draft := post(nt.key, conv, map[string]any{"kind": "message", "body": "bot draft", "draft": true})
	nt.agent.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	run(nil, nil)

	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.agentID})
	run(nil, []string{"assigned_to_me"})
	nt.write(h, conv, "thanks")
	run(nil, []string{"message_in_my_conversation"})
	post(nt.owner, conv, map[string]any{"kind": "message", "body": "welcome"})
	run(nil, followed)
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nil})

	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"})
	nt.write(h, conv, "while away")
	run([]string{"message_in_unassigned_conversation"}, nil)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "auto"})

	ws := nt.agent.dial("")
	ws.ready()
	ws.send(map[string]any{"type": "viewing", "conversation_id": conv})
	h.waitViewing(nt.agentID, conv)
	nt.write(h, conv, "while looking")
	run([]string{"message_in_unassigned_conversation"}, nil)
	ws.send(map[string]any{"type": "viewing", "conversation_id": nil})
	h.waitViewing(nt.agentID, nil)

	nt.agent.expect(http.StatusNoContent, "DELETE", "/v1/conversations/"+conv+"/follow", nil)
	nt.write(h, conv, "still there?")
	run([]string{"message_in_unassigned_conversation"}, nil)
}

func TestFollowedActivitySnoozedItem(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	conv := nt.quietConversation(h, fake)
	follow(nt.agent, conv)
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "one"})
	h.runNotifications(nt.ws)
	id := followedItems(nt.agent, conv)[0]["id"].(string)
	nt.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{id}, "until_reply": true})
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "two"})
	h.runNotifications(nt.ws)
	if n := len(followedItems(nt.agent, conv)); n != 0 {
		t.Fatalf("%d items beside the snoozed one", n)
	}
	nt.write(h, conv, "the reply")
	h.runNotifications(nt.ws)
	if items := followedItems(nt.agent, conv); len(items) != 1 || items[0]["id"] != id || items[0]["read"] != false {
		t.Fatalf("items after the reply %v", items)
	}
}

func TestFollowedActivityEmail(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	email := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Olivia"})
	followSettings(nt.agent, map[string]any{"events": map[string]any{"followed_activity": map[string]any{"push": false, "email": true}}})
	conv := nt.quietConversation(h, fake)
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "before the follow"})
	h.runNotifications(nt.ws)
	h.clock.Advance(time.Second)
	follow(nt.agent, conv)
	post(nt.owner, conv, map[string]any{"kind": "message", "body": "sent the invoice"})
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "accounting knows"})
	h.runNotifications(nt.ws)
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
	if len(mails) != 1 || mails[0].Subject != "Live: news in a conversation you follow" {
		t.Fatalf("mails %+v", mails)
	}
	if text := mails[0].Text; !strings.Contains(text, "Olivia wrote in a conversation you follow:\n> sent the invoice") ||
		!strings.Contains(text, "> accounting knows") || strings.Contains(text, "before the follow") {
		t.Fatalf("text %s", text)
	}
}

func TestFollowedReplyOfImportedAuthor(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct{ name, author, want string }{
		{"name", `{"name": "Deniz", "address": "deniz@example.com"}`, "Deniz"},
		{"address", `{"name": "", "address": "deniz@example.com"}`, "deniz@example.com"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			h, fake := pushHarness(t)
			nt := newNotifyTeam(t, h)
			agent := fake.subscribe(nt.agent)
			email := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
			followSettings(nt.agent, map[string]any{"events": map[string]any{"followed_activity": map[string]any{"push": true, "email": true}}})
			conv := nt.quietConversation(h, fake)
			h.clock.Advance(time.Second)
			follow(nt.agent, conv)
			id := post(nt.owner, conv, map[string]any{"kind": "message", "body": "sent from my phone"})
			if _, err := h.st.Pool.Exec(context.Background(), "UPDATE messages SET author_member_id = NULL, imported_at = created_at, imported_author = $2 WHERE id = $1", id, tc.author); err != nil {
				t.Fatal(err)
			}
			h.runNotifications(nt.ws)
			if d := expectPushes(t, fake.take(), agent, "followed_activity")[0]; d.payload["body"] != tc.want+": sent from my phone" {
				t.Fatalf("payload %v", d.payload)
			}
			if items := followedItems(nt.agent, conv); len(items) != 1 || items[0]["actor"] != tc.want {
				t.Fatalf("items %v", items)
			}
			before := len(h.mail.to(email))
			h.clock.Advance(16 * time.Minute)
			if next, err := h.srv.SendNotificationEmail(context.Background(), h.emailChecks(nt.ws)[0]); err != nil || next != nil {
				t.Fatalf("next %v err %v", next, err)
			}
			mails := h.mail.to(email)[before:]
			if len(mails) != 1 || !strings.Contains(mails[0].Text, tc.want+" wrote in a conversation you follow:\n> sent from my phone") {
				t.Fatalf("mails %+v", mails)
			}
		})
	}
}

func TestFollowEndsWithAccess(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	nt := newNotifyTeam(t, h)
	conv, kept := nt.conversation(nt.owner), nt.conversation(nt.owner)
	access := "/v1/inboxes/" + nt.inbox + "/members/" + nt.agentID
	both := func() {
		t.Helper()
		h.clock.Advance(time.Second)
		follow(nt.owner, conv)
		h.clock.Advance(time.Second)
		follow(nt.agent, conv)
		expectFollowers(nt.owner, conv, nt.ownerID, nt.agentID)
	}
	both()
	nt.owner.expect(http.StatusNoContent, "DELETE", access, nil)
	expectFollowers(nt.owner, conv, nt.ownerID)
	if got := followerUpdates(nt.owner, conv); !slices.Equal(got[len(got)-1], []string{nt.ownerID}) {
		t.Fatalf("updates %v", got)
	}
	nt.owner.expect(http.StatusNoContent, "PUT", access, nil)
	expectFollowers(nt.owner, conv, nt.ownerID)

	team := nt.owner.expect(http.StatusCreated, "POST", "/v1/teams", map[string]any{"name": "Support", "handle": "support"}).str("id")
	nt.owner.expect(http.StatusNoContent, "PUT", "/v1/teams/"+team+"/members/"+nt.agentID, nil)
	nt.owner.expect(http.StatusNoContent, "PUT", "/v1/teams/"+team+"/inboxes/"+nt.inbox, nil)
	follow(nt.agent, conv)
	nt.owner.expect(http.StatusNoContent, "DELETE", access, nil)
	expectFollowers(nt.owner, conv, nt.ownerID, nt.agentID)
	nt.owner.expect(http.StatusNoContent, "DELETE", "/v1/teams/"+team+"/members/"+nt.agentID, nil)
	expectFollowers(nt.owner, conv, nt.ownerID)

	nt.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+nt.agentID, map[string]any{"role": "admin"})
	follow(nt.agent, conv)
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+nt.agentID, map[string]any{"role": "agent"})
	expectFollowers(nt.owner, conv, nt.ownerID)

	nt.owner.expect(http.StatusNoContent, "PUT", access, nil)
	h.clock.Advance(time.Second)
	follow(nt.agent, conv)
	follow(nt.agent, kept)
	expectFollowers(nt.owner, conv, nt.ownerID, nt.agentID)
	private := nt.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Private", "slug": "private"}).body["inbox"].(map[string]any)["id"].(string)
	moved := nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": private})
	if got := followerIDs(t, moved.body); !slices.Equal(got, []string{nt.ownerID}) {
		t.Fatalf("followers after the move %v", got)
	}
	nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+kept+"/move", map[string]any{"inbox_id": nt.live})
	expectFollowers(nt.owner, kept, nt.agentID)

	nt.owner.expect(http.StatusNoContent, "DELETE", "/v1/members/"+nt.agentID, nil)
	expectFollowers(nt.owner, kept)
}

func TestFollowPersonalMailboxDelegate(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	nt := newNotifyTeam(t, h)
	inbox, conv := personalMailboxWithMail(t, h, nt.agent, nt.agentID)
	reader, readerID := nt.newAgent()
	path := "/v1/conversations/" + conv + "/follow"
	nt.owner.expectProblem(http.StatusNotFound, "not_found", "PUT", path, nil)
	reader.expectProblem(http.StatusNotFound, "not_found", "PUT", path, nil)
	delegate := "/v1/inboxes/" + inbox + "/delegates/" + readerID
	nt.agent.expect(http.StatusOK, "PUT", delegate, map[string]any{"access": "read"})
	follow(reader, conv)
	expectFollowers(nt.agent, conv, readerID)
	nt.agent.expect(http.StatusNoContent, "DELETE", delegate, nil)
	expectFollowers(nt.agent, conv)
}

func TestFollowMerge(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	third, thirdID := nt.newAgent(nt.live)
	target, source, other := nt.quietConversation(h, fake), nt.quietConversation(h, fake), nt.quietConversation(h, fake)
	follow(nt.agent, target)
	h.clock.Advance(time.Second)
	follow(nt.agent, source)
	h.clock.Advance(time.Second)
	follow(third, source)
	follow(nt.agent, other)
	follow(third, other)
	for _, c := range []string{target, source, other} {
		post(nt.owner, c, map[string]any{"kind": "note", "body": "note"})
	}
	h.runNotifications(nt.ws)
	nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{source, other}})
	expectFollowers(nt.owner, target, nt.agentID, thirdID)
	for _, c := range []*client{nt.agent, third} {
		if n := len(followedItems(c, target)); n != 1 {
			t.Fatalf("%d unread items after the merge", n)
		}
	}
}

func TestFollowedActivityNotifiedTwiceAtOnce(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	conv := nt.quietConversation(h, fake)
	follow(nt.agent, conv)
	const n = 6
	var args []api.NotifyArgs
	for range n {
		id := post(nt.owner, conv, map[string]any{"kind": "note", "body": "note"})
		args = append(args, api.NotifyArgs{WorkspaceID: uuid.MustParse(nt.ws), MessageID: uuid.MustParse(id)})
	}
	errs := make(chan error, n)
	for _, a := range args {
		go func() { errs <- h.srv.Notify(context.Background(), a) }()
	}
	for range n {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	if items := followedItems(nt.agent, conv); len(items) != 1 {
		t.Fatalf("%d items", len(items))
	}
}

func TestFollowedSnoozedItemAfterMerge(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	for _, snooze := range []map[string]any{{"until_reply": true}, {"until": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339)}} {
		target, source := nt.quietConversation(h, fake), nt.quietConversation(h, fake)
		for _, c := range []string{target, source} {
			follow(nt.agent, c)
			post(nt.owner, c, map[string]any{"kind": "note", "body": "note"})
		}
		h.runNotifications(nt.ws)
		id := followedItems(nt.agent, source)[0]["id"].(string)
		snooze["ids"] = []string{id}
		nt.agent.expect(http.StatusOK, "POST", "/v1/me/feed/snooze", snooze)
		nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{source}})
		if n := len(pageItems(page(nt.agent, "/v1/me/feed?state=snoozed"))); n != 1 || len(followedItems(nt.agent, target)) != 1 {
			t.Fatalf("after the merge %d snoozed, active %v", n, followedItems(nt.agent, target))
		}
		if snooze["until"] == nil {
			nt.write(h, target, "the reply")
			h.runNotifications(nt.ws)
		} else {
			h.clock.Advance(2 * time.Hour)
			if n := h.wakeFeed(nt.ws); n != 1 {
				t.Fatalf("woke %d", n)
			}
		}
		if items := followedItems(nt.agent, target); len(items) != 1 || items[0]["id"] != id || items[0]["returned_at"] == nil {
			t.Fatalf("items after the wake %v", items)
		}
	}
}

func TestFollowedItemSnoozedDuringMerge(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	ctx := context.Background()
	target, source := nt.quietConversation(h, fake), nt.quietConversation(h, fake)
	for _, c := range []string{source, target} {
		follow(nt.agent, c)
		h.clock.Advance(time.Second)
		post(nt.owner, c, map[string]any{"kind": "note", "body": "note"})
	}
	h.runNotifications(nt.ws)
	id := followedItems(nt.agent, target)[0]["id"].(string)
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "UPDATE member_feed SET snooze_until_reply = true WHERE workspace_id = $1 AND id = $2", nt.ws, id); err != nil {
		t.Fatal(err)
	}
	done := make(chan response, 1)
	go func() {
		done <- nt.owner.do("POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{source}})
	}()
	time.Sleep(300 * time.Millisecond)
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusOK {
		t.Fatalf("merge: %d %s", r.status, r.raw)
	}
	if items := pageItems(page(nt.agent, "/v1/me/feed?state=snoozed")); len(items) != 1 || items[0]["id"] != id {
		t.Fatalf("snoozed items after the merge %v", items)
	}
}

func TestFollowWaitsForARevocation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	nt := newNotifyTeam(t, h)
	ctx := context.Background()
	ws := uuid.MustParse(nt.ws)
	followSettings(nt.agent, map[string]any{"follow_on_reply": true, "follow_on_mention": true})
	conv := nt.conversation(nt.owner)
	draft := post(nt.agent, conv, map[string]any{"kind": "message", "body": "later", "draft": true})
	for _, tc := range []struct {
		c      *client
		path   string
		body   any
		status int
	}{
		{nt.owner, "/v1/conversations/" + conv + "/messages", map[string]any{"kind": "note", "body": "look", "mentions": []string{nt.agentID}}, http.StatusBadRequest},
		{nt.agent, "/v1/messages/" + draft + "/send", nil, http.StatusNotFound},
	} {
		tx, err := h.st.Pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if err := store.New(tx).LockInboxAccess(ctx, ws); err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, "DELETE FROM inbox_members WHERE workspace_id = $1 AND inbox_id = $2 AND member_id = $3", nt.ws, nt.inbox, nt.agentID); err != nil {
			t.Fatal(err)
		}
		done := make(chan response, 1)
		go func() { done <- tc.c.do("POST", tc.path, tc.body) }()
		select {
		case r := <-done:
			t.Fatalf("%s did not wait for the revocation: %d %s", tc.path, r.status, r.raw)
		case <-time.After(300 * time.Millisecond):
		}
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		if r := <-done; r.status != tc.status {
			t.Fatalf("%s after the revocation: %d %s", tc.path, r.status, r.raw)
		}
		expectFollowers(nt.owner, conv)
		nt.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+nt.inbox+"/members/"+nt.agentID, nil)
	}
}

func TestNotificationEmailPastManyNotes(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	email := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	conv := nt.quietConversation(h, fake)
	follow(nt.agent, conv)
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.agentID})
	nt.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	h.clock.Advance(time.Second)
	for range 50 {
		post(nt.owner, conv, map[string]any{"kind": "note", "body": "internal"})
	}
	h.clock.Advance(time.Second)
	nt.write(h, conv, "are you there?")
	h.runNotifications(nt.ws)
	checks := h.emailChecks(nt.ws)
	if len(checks) != 1 {
		t.Fatalf("e-mail checks %+v", checks)
	}
	before := len(h.mail.to(email))
	h.clock.Advance(16 * time.Minute)
	if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil {
		t.Fatalf("next %v err %v", next, err)
	}
	if mails := h.mail.to(email)[before:]; len(mails) != 1 || !strings.Contains(mails[0].Text, "> are you there?") || strings.Contains(mails[0].Text, "internal") {
		t.Fatalf("mails %+v", mails)
	}
}
