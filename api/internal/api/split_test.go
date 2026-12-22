package api_test

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"
)

func splitBody(message string, later bool) map[string]any {
	return map[string]any{"message_id": message, "include_later": later}
}

func messageWith(t *testing.T, c *client, conv, body string) string {
	t.Helper()
	for _, m := range messages(c, conv) {
		if text, _ := m["body"].(string); strings.Contains(text, body) {
			return m["id"].(string)
		}
	}
	t.Fatalf("no message with %q in %s", body, conv)
	return ""
}

func bodiesOf(c *client, conv string) []string {
	var out []string
	for _, m := range messages(c, conv) {
		if m["kind"] != "event" {
			out = append(out, m["body"].(string))
		}
	}
	return out
}

func eventOf(c *client, conv, typ string) map[string]any {
	for _, m := range messages(c, conv) {
		if ev, ok := m["event"].(map[string]any); ok && ev["type"] == typ {
			return ev
		}
	}
	return nil
}

func (h *harness) mailIn(et emailTeam, subject, id, body string, headers map[string]string) string {
	h.t.Helper()
	h.clock.Advance(time.Second)
	r := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: subject, messageID: id, body: body, headers: headers}), nil)
	if r.str("conversation_id") == "" {
		h.t.Fatalf("ingest: %d %v", r.status, r.body)
	}
	return r.str("conversation_id")
}

func TestSplitMovesMailAndThreading(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, true)
	first, second, third := newMessageID(), newMessageID(), newMessageID()
	conv := h.mailIn(et, "Invoice", first, "Where is my invoice?", nil)
	h.mailIn(et, "Re: Refund too", second, "And my refund?", map[string]string{"In-Reply-To": "<" + first + ">", "References": "<" + first + ">"})
	label := et.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "billing"}).str("id")
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"labels": []string{label}, "priority": "high", "assignee_id": et.agentID})
	h.clock.Advance(time.Second)
	et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "checked the refund"})
	h.mailIn(et, "Re: Invoice", third, "The invoice number is 7", map[string]string{"In-Reply-To": "<" + first + ">"})
	if n := h.count("WITH u AS (INSERT INTO conversation_participants (workspace_id, conversation_id, email, role, status, created_at) VALUES ($1, $2, 'cc@example.net', 'cc', 'active', now()) RETURNING 1) SELECT count(*) FROM u", et.ws, conv); n != 1 {
		t.Fatal("no participant added")
	}
	et.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	h.runAutomations(et.ws)
	original := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
	outgoing := h.count("SELECT count(*) FROM messages WHERE workspace_id = $1 AND direction = 'out'", et.ws)
	h.clock.Advance(time.Minute)
	at := h.clock.Now()
	after := lastEvent(et.owner)

	path := "/v1/conversations/" + conv + "/split"
	refund := messageWith(t, et.owner, conv, "And my refund?")
	got := et.agent.expect(http.StatusCreated, "POST", path, splitBody(refund, false))
	id := got.str("id")
	if id == conv || got.str("split_from_id") != conv || got.str("subject") != "Re: Refund too" || got.str("status") != "open" || got.str("priority") != "high" ||
		got.str("assignee_id") != et.agentID || fmt.Sprint(got.body["labels"]) != "["+label+"]" || got.body["number"] == original.body["number"] ||
		got.str("contact_id") != original.str("contact_id") || got.str("channel_id") != et.channel {
		t.Fatalf("new conversation: %s", got.raw)
	}
	near(t, "split_at", got.body["split_at"], at)
	near(t, "split_at of the original", et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["split_at"], at)
	if b := bodiesOf(et.owner, id); !slices.Equal(b, []string{"And my refund?"}) {
		t.Fatalf("moved messages: %q", b)
	}
	if b := strings.Join(bodiesOf(et.owner, conv), "|"); strings.Contains(b, "And my refund?") || !strings.Contains(b, "checked the refund") || !strings.Contains(b, "The invoice number is 7") {
		t.Fatalf("messages that stayed: %s", b)
	}
	if ev := eventOf(et.owner, id, "split_from"); ev == nil || ev["conversation_id"] != conv {
		t.Fatalf("split_from: %v", ev)
	}
	if ev := eventOf(et.owner, conv, "split_to"); ev == nil || ev["conversation_id"] != id {
		t.Fatalf("split_to: %v", ev)
	}
	for table, want := range map[string]int{"message_emails": 1, "conversation_participants": 1, "conversation_followers": 0} {
		if n := h.count("SELECT count(*) FROM "+table+" WHERE workspace_id = $1 AND conversation_id = $2", et.ws, id); n != want {
			t.Errorf("%s of the new conversation: %d, want %d", table, n, want)
		}
	}
	if n := h.count("SELECT count(*) FROM messages WHERE workspace_id = $1 AND direction = 'out'", et.ws); n != outgoing {
		t.Errorf("a split sent %d messages", n-outgoing)
	}
	if n := h.count("SELECT count(*) FROM events WHERE workspace_id = $1 AND conversation_id = $2 AND type = 'message.created' AND payload->>'id' = $3", et.ws, id, refund); n != 1 {
		t.Errorf("the moved message's event is filed %d times under the new conversation", n)
	}
	for _, c := range []struct {
		client *client
		unread bool
	}{{et.owner, false}, {et.agent, true}} {
		for _, it := range items(c.client.expect(http.StatusOK, "GET", "/v1/conversations?limit=100", nil)) {
			if it["id"] == id && it["unread"] != c.unread {
				t.Errorf("unread of the new conversation is %v, want %v", it["unread"], c.unread)
			}
		}
	}
	var types []string
	for _, e := range feed(et.owner, after) {
		if typ := e["type"].(string); strings.HasPrefix(typ, "conversation.") {
			types = append(types, typ+":"+e["conversation_id"].(string))
		}
	}
	if !slices.Contains(types, "conversation.updated:"+conv) || !slices.Contains(types, "conversation.created:"+id) {
		t.Errorf("events: %v", types)
	}
	entry := oneAudit(t, auditLog(t, et.owner, ""), "conversation.split")
	details := entry["details"].(map[string]any)
	if entry["target"].(map[string]any)["id"] != id || details["source_id"] != conv || details["inbox_id"] != et.inbox || details["message_count"] != float64(1) || len(details) != 3 {
		t.Errorf("audit: %v", entry)
	}

	reply := h.mailIn(et, "Re: Refund too", newMessageID(), "Any news on the refund?", map[string]string{"In-Reply-To": "<" + second + ">", "References": "<" + first + "> <" + third + "> <" + second + ">"})
	if reply != id {
		t.Errorf("a reply to the moved mail landed in %s, want %s", reply, id)
	}
	if reply = h.mailIn(et, "Re: Invoice", newMessageID(), "Any news on the invoice?", map[string]string{"In-Reply-To": "<" + third + ">", "References": "<" + first + "> <" + second + "> <" + third + ">"}); reply != conv {
		t.Errorf("a reply to a mail that stayed landed in %s, want %s", reply, conv)
	}
}

func TestSplitIncludesLaterAndRetries(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("first question")
	h.clock.Advance(time.Second)
	cs.say(conv, "second question")
	h.clock.Advance(time.Second)
	reply(ct.owner, conv, nil)
	h.clock.Advance(time.Second)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "a note"})
	draft := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "a draft", "draft": true}).str("id")
	cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/read", nil)
	h.clock.Advance(time.Minute)

	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.nextOf("ready")
	body := splitBody(messageWith(t, ct.owner, conv, "second question"), true)
	body["subject"] = "  Another matter "
	key := h.client()
	key.bearer = apiKey(ct.owner, "Splitter", "conversations:write")
	got := key.postIdempotent("/v1/conversations/"+conv+"/split", "split-once", body)
	again := key.postIdempotent("/v1/conversations/"+conv+"/split", "split-once", body)
	id := got.str("id")
	if got.status != http.StatusCreated {
		t.Fatalf("split: %d %s", got.status, got.raw)
	}
	if again.status != http.StatusCreated || again.str("id") != id {
		t.Fatalf("a retry with the same key split again: %s", again.raw)
	}
	if got.str("subject") != "Another matter" {
		t.Errorf("subject: %s", got.str("subject"))
	}
	if b := bodiesOf(ct.owner, id); !slices.Equal(b, []string{"second question", "On it.", "a note"}) {
		t.Fatalf("moved messages: %q", b)
	}
	if n := h.count("SELECT count(*) FROM conversations c JOIN contact_reads r ON r.conversation_id = c.id WHERE c.workspace_id = $1 AND c.id = ANY($2::uuid[]) AND c.last_read_by_contact_at = r.last_read_at", ct.ws, []string{conv, id}); n != 2 {
		t.Errorf("%d of the two conversations show how far the contact has read", n)
	}
	if n := h.count("SELECT count(*) FROM messages WHERE workspace_id = $1 AND conversation_id = $2 AND id = $3 AND draft", ct.ws, conv, draft); n != 1 {
		t.Error("the draft did not stay")
	}

	ws.nextOf("resync_required")
	if m := ws.nextOf("conversation.updated"); m.ConversationID != conv || !strings.Contains(string(m.Data), `"split_at"`) {
		t.Errorf("updated frame: %+v %s", m, m.Data)
	}
	if m := ws.nextOf("conversation.created"); m.ConversationID != id || !strings.Contains(string(m.Data), `"split_at"`) {
		t.Errorf("created frame: %+v %s", m, m.Data)
	}
	ws.close()
	listed := items(cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil))
	if len(listed) != 2 {
		t.Fatalf("the contact sees %d conversations", len(listed))
	}
	for _, c := range listed {
		if c["split_at"] == nil || c["unread"] == true {
			t.Errorf("client conversation: %v", c)
		}
	}
	if fresh := cs.start("unrelated"); cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+fresh, nil).body["split_at"] != nil {
		t.Error("split_at on a conversation that was never split")
	}

	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/merge", map[string]any{"source_ids": []string{id}})
	if b := bodiesOf(ct.owner, conv); !slices.Contains(b, "second question") {
		t.Errorf("messages after merging back: %q", b)
	}
}

func TestSplitTakesTheLatestPageWithItsMessage(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	conv := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "first question", "client_id": unique("c"), "page_url": ct.origin + "/pricing"}).
		body["conversation"].(map[string]any)["id"].(string)
	say := func(text, page string) {
		h.clock.Advance(time.Second)
		cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": text, "client_id": unique("c"), "page_url": page})
	}
	pageOf := func(id string) any {
		page, _ := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+id, nil).body["latest_page"].(map[string]any)
		return page["url"]
	}
	split := func(text string) string {
		return ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, ct.owner, conv, text), false)).str("id")
	}
	say("second question", ct.origin+"/docs")
	say("third question", ct.origin+"/billing")
	if id := split("second question"); pageOf(id) != nil || pageOf(conv) != ct.origin+"/billing" {
		t.Errorf("an earlier message moved: new %v, original %v", pageOf(id), pageOf(conv))
	}
	id := split("third question")
	if pageOf(id) != ct.origin+"/billing" || pageOf(conv) != ct.origin+"/pricing" {
		t.Errorf("the last message moved: new %v, original %v", pageOf(id), pageOf(conv))
	}
	contact := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")
	export, _ := finishedExport(h, ct.owner, ct.ws, contact, nil)
	if c := openExport(t, ct.owner, contact, export).json("conversations/" + id + ".json"); c["split_from_id"] != conv || c["split_at"] == nil {
		t.Errorf("exported split %v %v", c["split_from_id"], c["split_at"])
	}
}

func TestSplitMovesAttachments(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	first := newMessageID()
	conv := h.ingest(et.address, buildMail(mailOpts{from: "newcust@example.net", to: et.address, subject: "Before", messageID: first, body: "plain"}), nil).str("conversation_id")
	h.clock.Advance(time.Second)
	raw := strings.Replace(fmt.Sprintf(attachmentMail, et.address, newMessageID()), "MIME-Version:", "In-Reply-To: <"+first+">\r\nMIME-Version:", 1)
	r := h.ingest(et.address, []byte(raw), nil)
	if r.str("conversation_id") != conv {
		t.Fatalf("second mail: %d %v", r.status, r.body)
	}
	var message map[string]any
	for _, m := range messages(et.owner, conv) {
		if atts, _ := m["attachments"].([]any); len(atts) > 0 {
			message = m
		}
	}
	if message == nil {
		t.Fatal("no message with attachments")
	}
	id := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(message["id"].(string), false)).str("id")
	moved := messageByID(et.owner, id, message["id"].(string))
	if fmt.Sprint(len(moved["attachments"].([]any))) != fmt.Sprint(len(message["attachments"].([]any))) {
		t.Errorf("attachments after the split: %v", moved["attachments"])
	}
	if n := h.count("SELECT count(*) FROM attachments WHERE workspace_id = $1 AND conversation_id = $2", et.ws, conv); n != 0 {
		t.Errorf("%d attachments stayed with the original", n)
	}
}

func TestSplitRefusals(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := h.mailIn(et, "Invoice", newMessageID(), "only message", nil)
	path := "/v1/conversations/" + conv + "/split"
	only := messageWith(t, et.owner, conv, "only message")
	refuse := func(c *client, status int, code, detail, path string, body map[string]any) {
		t.Helper()
		if r := c.do("POST", path, body); r.status != status || r.str("code") != code || (detail != "" && r.str("detail") != detail) {
			t.Errorf("want %d %s, got %d %s", status, code, r.status, r.raw)
		}
	}
	const notHere, notWritten = "message_id must be a message of this conversation", "choose a message the customer wrote"
	const left, state = "the conversation would be left empty; choose a later message", "feedback, spam, trashed and unsent conversations cannot be split"

	et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "a note"})
	refuse(et.owner, http.StatusConflict, "split_nothing_left", left, path, splitBody(only, false))
	other := h.mailIn(et, "Other", newMessageID(), "elsewhere", nil)
	refuse(et.owner, http.StatusBadRequest, "validation_failed", notHere, path, splitBody(messageWith(t, et.owner, other, "elsewhere"), false))
	refuse(et.owner, http.StatusBadRequest, "validation_failed", notHere, path, splitBody(conv, false))
	long := splitBody(only, false)
	long["subject"] = strings.Repeat("x", 501)
	refuse(et.owner, http.StatusBadRequest, "validation_failed", "", path, long)
	refuse(et.owner, http.StatusUnprocessableEntity, "split_not_from_contact", notWritten, path, splitBody(messageWith(t, et.owner, conv, "a note"), false))
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"priority": "low", "status": "pending"})
	for _, m := range messages(et.owner, conv) {
		if m["kind"] == "event" {
			refuse(et.owner, http.StatusUnprocessableEntity, "split_not_from_contact", notWritten, path, splitBody(m["id"].(string), false))
		}
	}

	refuse(newTeam(t, h).owner, http.StatusNotFound, "not_found", "", path, splitBody(only, false))
	refuse(et.agent, http.StatusNotFound, "not_found", "", path, splitBody(only, false))
	reader := h.client()
	reader.bearer = apiKey(et.owner, "Reader", "conversations:read")
	refuse(reader, http.StatusForbidden, "insufficient_scope", "", path, splitBody(only, false))

	set := func(change string) {
		t.Helper()
		if n := h.count("WITH u AS (UPDATE conversations SET "+change+" WHERE workspace_id = $1 AND id = $2 RETURNING 1) SELECT count(*) FROM u", et.ws, conv); n != 1 {
			t.Fatalf("%s changed %d rows", change, n)
		}
	}
	for _, c := range [][2]string{{"spam = true", "spam = false"}, {"trashed_at = now()", "trashed_at = NULL"}, {"kind = 'feedback', feedback = '{\"category\":\"bug\"}'", "kind = 'conversation', feedback = NULL"}} {
		set(c[0])
		refuse(et.owner, http.StatusConflict, "not_splittable", state, path, splitBody(only, false))
		set(c[1])
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND split_at IS NOT NULL", et.ws); n != 0 {
		t.Errorf("a refused split marked %d conversations", n)
	}
}

func TestSplitRunsNoRulesAndReachesWebhooks(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("first question")
	h.clock.Advance(time.Second)
	cs.say(conv, "second question")
	for _, trigger := range []string{"conversation_created", "message_received", "status_changed"} {
		ct.owner.expect(http.StatusCreated, "POST", "/v1/automation-rules", map[string]any{
			"name": trigger, "trigger": trigger, "conditions": []any{}, "actions": []any{map[string]any{"type": "set_priority", "priority": "urgent"}},
		})
	}
	h.runAutomations(ct.ws)
	rcv := newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"conversation.created", "message.created"}})
	h.runWebhooks(ct.ws)
	h.runNotifications(ct.ws)
	assign, feedItems := len(h.jobs("auto_assign", ct.ws)), h.count("SELECT count(*) FROM member_feed WHERE workspace_id = $1", ct.ws)
	h.clock.Advance(time.Minute)

	id := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, ct.owner, conv, "second question"), false)).str("id")
	if n := len(h.automationJobs(ct.ws)); n != 0 {
		t.Errorf("a split queued %d rule runs", n)
	}
	if n := len(h.jobs("auto_assign", ct.ws)); n != assign {
		t.Errorf("a split queued %d automatic assignments", n-assign)
	}
	preview := func() any {
		return ct.owner.expect(http.StatusOK, "POST", "/v1/automation-rules/preview", map[string]any{"inbox_id": ct.chatInbox, "trigger": "conversation_created"}).body["count"]
	}
	if n := preview(); n != float64(1) {
		t.Errorf("the preview of conversation_created counts %v, want the original alone", n)
	}
	h.runNotifications(ct.ws)
	if n := h.count("SELECT count(*) FROM member_feed WHERE workspace_id = $1", ct.ws); n != feedItems {
		t.Errorf("a split wrote %d feed items", n-feedItems)
	}
	h.runWebhooks(ct.ws)
	if n := h.count("SELECT count(*) FROM webhook_deliveries WHERE workspace_id = $1 AND conversation_id = $2 AND event_type = 'conversation.created' AND payload::jsonb #>> '{data,conversation,split_from_id}' = $3", ct.ws, id, conv); n != 1 {
		t.Errorf("conversation.created deliveries naming the original: %d", n)
	}

	h.clock.Advance(time.Minute)
	cs.say(id, "third question")
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+id+"/split", splitBody(messageWith(t, ct.owner, id, "third question"), false))
	if n := h.count("WITH d AS (DELETE FROM conversations WHERE id = $1 RETURNING 1) SELECT count(*) FROM d", conv); n != 1 {
		t.Fatal("the original was not deleted")
	}
	if n := preview(); n != float64(0) {
		t.Errorf("the preview counts %v conversations that splits created", n)
	}
}

func TestSplitSLA(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 60, "next_reply_minutes": 60, "resolution_minutes": 600, "warn_minutes": 0})
	cs := ct.session(h, map[string]any{})
	conv := cs.start("first question")
	h.clock.Advance(time.Minute)
	reply(ct.owner, conv, nil)
	h.clock.Advance(time.Minute)
	cs.say(conv, "moved question")
	h.clock.Advance(20 * time.Minute)
	kept := h.clock.Now()
	cs.say(conv, "kept question")
	resolution := slaTarget(t, slaOf(t, ct.owner, conv), "resolution")["due_at"]
	h.clock.Advance(20 * time.Minute)
	at := h.clock.Now()

	got := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, ct.owner, conv, "moved question"), false))
	id := got.str("id")
	for _, sla := range []map[string]any{got.body["sla"].(map[string]any), slaOf(t, ct.owner, id)} {
		for _, it := range sla["targets"].([]any) {
			if start := slaTime(t, it.(map[string]any)["started_at"]); start.Before(at.Add(-time.Millisecond)) {
				t.Errorf("a target starts at %s, before the split at %s", start, at)
			}
		}
		near(t, "first reply due", slaTarget(t, sla, "first_reply")["due_at"], at.Add(time.Hour))
		near(t, "resolution due", slaTarget(t, sla, "resolution")["due_at"], at.Add(10*time.Hour))
	}
	sla := slaOf(t, ct.owner, conv)
	near(t, "next reply of the original", slaTarget(t, sla, "next_reply")["due_at"], kept.Add(time.Hour))
	if due := slaTarget(t, sla, "resolution")["due_at"]; due != resolution {
		t.Errorf("the original's resolution moved from %v to %v", resolution, due)
	}
	updated := eventsOf(ct.owner, 0, "conversation.updated")
	if shown := updated[len(updated)-1]["data"].(map[string]any); shown["id"] != conv || shown["sla"] == nil {
		t.Errorf("conversation.updated of the original: %v", shown)
	}

	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, ct.owner, conv, "kept question"), false))
	for _, it := range slaOf(t, ct.owner, conv)["targets"].([]any) {
		if m := it.(map[string]any); m["target"] == "next_reply" {
			t.Errorf("the original still waits for a reply: %v", m)
		}
	}
	h.clock.Advance(41 * time.Minute)
	h.runSLAChecks(ct.ws)
	if out := h.slaOutcomes(conv); !slices.Equal(out, []string{"first_reply:met"}) {
		t.Errorf("outcomes of the original: %v", out)
	}
	reply(ct.owner, id, nil)
	if out := h.slaOutcomes(id); !slices.Equal(out, []string{"first_reply:met"}) {
		t.Errorf("outcomes of the new conversation: %v", out)
	}
}

func TestSplitSLAKeepsPauses(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 60, "warn_minutes": 0})
	cs := ct.session(h, map[string]any{})
	split := func(paused bool) string {
		t.Helper()
		conv := cs.start("moved question")
		h.clock.Advance(5 * time.Minute)
		cs.say(conv, "kept question")
		h.clock.Advance(5 * time.Minute)
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "snoozed", "snooze_until": h.clock.Now().Add(24 * time.Hour).Format(time.RFC3339Nano)})
		h.clock.Advance(24*time.Hour + time.Second)
		if !paused {
			if err := h.srv.WakeSnoozedIn(context.Background(), uuid.MustParse(ct.ws)); err != nil {
				t.Fatal(err)
			}
			h.clock.Advance(5 * time.Minute)
		}
		ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, ct.owner, conv, "moved question"), false))
		return conv
	}

	conv := split(false)
	near(t, "first reply after a pause", slaTarget(t, slaOf(t, ct.owner, conv), "first_reply")["due_at"], h.clock.Now().Add(50*time.Minute))
	h.runSLAChecks(ct.ws)
	if out := h.slaOutcomes(conv); len(out) != 0 {
		t.Errorf("outcomes right after the split: %v", out)
	}

	conv = split(true)
	target := slaTarget(t, slaOf(t, ct.owner, conv), "first_reply")
	if left, _ := target["remaining_seconds"].(float64); target["state"] != "paused" || left != 55*60 {
		t.Errorf("a paused target after the split: %v", target)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "open"})
	near(t, "first reply once reopened", slaTarget(t, slaOf(t, ct.owner, conv), "first_reply")["due_at"], h.clock.Now().Add(55*time.Minute))
}

func TestSplitThenRedactReachesQuotes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	for _, moveQuoted := range []bool{false, true} {
		secret := "zq" + unique("split")[5:]
		first := newMessageID()
		conv := h.mailIn(et, "Access", first, "My password is "+secret, nil)
		re := map[string]string{"In-Reply-To": "<" + first + ">", "References": "<" + first + ">"}
		quoting := "It still fails.\n\nOn Monday Mail wrote:\n> My password is " + secret + "\n"
		if got := h.mailIn(et, "Re: Access", newMessageID(), quoting, re); got != conv {
			t.Fatalf("the quoting mail landed in %s", got)
		}
		secretID, quotingID := messageWith(t, et.owner, conv, secret), messageWith(t, et.owner, conv, "It still fails.")
		full := func() response {
			return et.owner.expect(http.StatusOK, "GET", "/v1/messages/"+quotingID+"/email", nil)
		}
		if !strings.Contains(full().str("full_text"), secret) {
			t.Fatal("the second mail does not quote the first")
		}
		moved := quotingID
		if moveQuoted {
			moved = secretID
		}
		et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(moved, false))
		et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+secretID+"/redact", nil)
		if f := full(); strings.Contains(string(f.raw), secret) || !strings.Contains(f.str("full_text"), "It still fails.") {
			t.Errorf("quote after the redaction, quoted mail moved %v: %s", moveQuoted, f.raw)
		}
		et.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/messages/"+quotingID+"/raw", nil)
		h.runStorageDeletes(et.ws)
		if l := h.leaks(et.ws, secret); len(l) != 0 {
			t.Errorf("text left in %v, quoted mail moved %v", l, moveQuoted)
		}
	}
}

func TestSplitThenScrubReachesSlackSLAPosts(t *testing.T) {
	t.Parallel()
	fake := newFakeSlack(t)
	h := slackHarness(t, fake)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 30, "warn_minutes": 5})
	if got := connectSlack(t, h, ct.owner, ct.owner, "good"); got != "connected" {
		t.Fatalf("install: %s", got)
	}
	ct.owner.expect(http.StatusOK, "PUT", "/v1/inboxes/"+ct.chatInbox+"/slack", map[string]any{"sla_channel_id": "G0MENTIONS", "include_content": true})
	for _, c := range []struct {
		name, text        string
		unnamed, original bool
		change            func(conv, split, message string)
	}{
		{name: "redacted", text: "Message removed", change: func(_, _, message string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+message+"/redact", nil)
		}},
		{name: "redacted, recorded without its message", unnamed: true, text: "Message removed", change: func(_, _, message string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+message+"/redact", nil)
		}},
		{name: "new one trashed", text: "in the trash", change: func(_, split, _ string) {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+split, nil)
		}},
		{name: "original trashed", original: true, text: "in the trash", change: func(conv, _, _ string) {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
		}},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("plain question")
		h.clock.Advance(time.Minute)
		cs.say(conv, "secret order 4711")
		h.clock.Advance(32 * time.Minute)
		h.runSLAChecks(ct.ws)
		h.runSlackSLAPosts(ct.ws)
		posts := slices.DeleteFunc(fake.take("chat.postMessage"), func(p url.Values) bool { return !strings.Contains(p.Get("text"), "/conversations/"+conv) })
		if len(posts) != 1 || !strings.Contains(posts[0].Get("text"), "4711") {
			t.Fatalf("%s: posts %v", c.name, posts)
		}
		if c.unnamed {
			if n := h.count("WITH u AS (UPDATE slack_posts SET message_id = NULL WHERE workspace_id = $1 AND conversation_id = $2 RETURNING 1) SELECT count(*) FROM u", ct.ws, conv); n != 1 {
				t.Fatalf("%s: %d posts recorded", c.name, n)
			}
		}
		h.clock.Advance(time.Minute)
		message := messageWith(t, ct.owner, conv, "4711")
		split := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(message, false)).str("id")
		c.change(conv, split, message)
		h.runSlackScrubs(ct.ws)
		linked := conv
		if c.text == "in the trash" && !c.original {
			linked = split
		}
		if got := fake.take("chat.update"); len(got) != 1 || !strings.Contains(got[0].Get("text"), c.text) || !strings.Contains(got[0].Get("text"), "/conversations/"+linked) {
			t.Errorf("%s: updates %v", c.name, got)
		}
	}
}

func TestSplitSLAGivesBackOnlyTimeThatRan(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 60, "warn_minutes": 0})
	cs := ct.session(h, map[string]any{})
	for _, paused := range []bool{false, true} {
		conv := cs.start("moved question")
		h.clock.Advance(5 * time.Minute)
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})
		h.clock.Advance(3 * time.Hour)
		cs.say(conv, "kept question")
		kept := h.clock.Now()
		h.clock.Advance(10 * time.Minute)
		if paused {
			ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})
			h.clock.Advance(time.Hour)
		}
		ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, ct.owner, conv, "moved question"), false))
		target := slaTarget(t, slaOf(t, ct.owner, conv), "first_reply")
		if !paused {
			near(t, "first reply counted from the message that stayed", target["due_at"], kept.Add(time.Hour))
		} else if left, _ := target["remaining_seconds"].(float64); left != 50*60 {
			t.Errorf("a paused target after the split: %v", target)
		}
	}
}

func TestReadingWaitsForASplit(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	for _, c := range []struct {
		name, table string
		read        func(conv string) response
	}{
		{"contact", "contact_reads", func(conv string) response {
			return cs.do("POST", "/client/v1/conversations/"+conv+"/read", nil)
		}},
		{"member", "conversation_reads", func(conv string) response {
			return ct.agent.do("POST", "/v1/conversations/"+conv+"/read", nil)
		}},
	} {
		conv, other := cs.start("kept question"), cs.start("elsewhere")
		h.clock.Advance(time.Second)
		cs.say(conv, "moved question")
		moved := messageWith(t, ct.owner, conv, "moved question")
		tx := h.begin()
		execTx(t, tx, "lock the conversation", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", conv)
		done := behind(h, tx, func() response { return c.read(conv) })
		execTx(t, tx, "move the message", "UPDATE messages SET conversation_id = $1 WHERE id = $2", other, moved)
		commitTx(t, tx)
		if r := <-done; r.status != http.StatusOK {
			t.Fatalf("%s: %d %s", c.name, r.status, r.raw)
		}
		if n := h.count("SELECT count(*) FROM "+c.table+" r JOIN messages m ON m.id = r.last_read_message_id AND m.conversation_id = r.conversation_id WHERE r.conversation_id = $1", conv); n != 1 {
			t.Errorf("the %s's place is not on a message of the conversation", c.name)
		}
	}
}

func TestSplitThenRedactReachesAnswersToOurQuotes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	secret := "zq" + unique("split")[5:]
	first, third := newMessageID(), newMessageID()
	toFirst := map[string]string{"In-Reply-To": "<" + first + ">", "References": "<" + first + ">"}
	conv := h.mailIn(et, "Access", first, "I cannot sign in", nil)
	h.mailIn(et, "Re: Access", newMessageID(), "My password is "+secret, toFirst)
	h.mailIn(et, "Re: Access", third, "Any news?", toFirst)
	h.clock.Advance(time.Second)
	text, _ := et.answer(t, h, conv, "We are looking.", nil)
	if !strings.Contains(text, secret) {
		t.Fatalf("our reply does not quote the earlier mail: %s", text)
	}
	ours := lastOf(messages(et.owner, conv), "message")["email"].(map[string]any)["message_id"].(string)
	quote := "\n\nOn Monday Support wrote:\n> We are looking.\n>\n> My password is " + secret + "\n"
	h.mailIn(et, "Re: Access", newMessageID(), "Thank you."+quote, map[string]string{"In-Reply-To": "<" + ours + ">", "References": "<" + ours + ">"})
	quoting, moved := messageWith(t, et.owner, conv, "Thank you."), messageWith(t, et.owner, conv, secret)

	h.clock.Advance(time.Second)
	unrelated := h.mailIn(et, "Something else", newMessageID(), "A new matter", nil)
	h.clock.Advance(time.Second)
	et.answer(t, h, unrelated, "Noted.", nil)
	later := lastOf(messages(et.owner, unrelated), "message")["email"].(map[string]any)["message_id"].(string)
	h.mailIn(et, "Re: Something else", newMessageID(), "Fine."+quote, map[string]string{"In-Reply-To": "<" + later + ">", "References": "<" + later + ">"})
	kept := messageWith(t, et.owner, unrelated, "Fine.")

	h.clock.Advance(time.Second)
	et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(moved, false))
	h.clock.Advance(time.Second)
	last := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(messageWith(t, et.owner, conv, "Any news?"), true)).str("id")
	if b := strings.Join(bodiesOf(et.owner, last), "|"); !strings.Contains(b, "We are looking.") || !strings.Contains(b, "Thank you.") {
		t.Fatalf("messages of the second split: %s", b)
	}

	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+moved+"/redact", nil)
	full := et.owner.expect(http.StatusOK, "GET", "/v1/messages/"+quoting+"/email", nil)
	if strings.Contains(string(full.raw), secret) || !strings.Contains(full.str("full_text"), "Thank you.") {
		t.Errorf("answer to our reply after the redaction: %s", full.raw)
	}
	et.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/messages/"+quoting+"/raw", nil)
	if full := et.owner.expect(http.StatusOK, "GET", "/v1/messages/"+kept+"/email", nil); !strings.Contains(full.str("full_text"), "We are looking.") {
		t.Errorf("an answer in a conversation that no split separated lost its history: %s", full.raw)
	}
}

func TestSlackPostOfAMessageThatLeftWhileItWasPosted(t *testing.T) {
	t.Parallel()
	fake := newFakeSlack(t)
	h := slackHarness(t, fake)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 30, "warn_minutes": 5})
	if got := connectSlack(t, h, ct.owner, ct.owner, "good"); got != "connected" {
		t.Fatalf("install: %s", got)
	}
	ct.owner.expect(http.StatusOK, "PUT", "/v1/inboxes/"+ct.chatInbox+"/slack", map[string]any{"sla_channel_id": "G0MENTIONS", "include_content": true})
	for _, c := range []struct {
		name, text string
		split      bool
		leave      func(id string) func()
	}{
		{name: "split off, trash finished", split: true, text: "in the trash", leave: func(id string) func() {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+id, nil)
			return nil
		}},
		{name: "split off, deleted for good", split: true, text: "was deleted", leave: func(id string) func() {
			h.count("WITH d AS (DELETE FROM conversations WHERE id = $1 RETURNING 1) SELECT count(*) FROM d", id)
			return nil
		}},
		{name: "split off, trash in progress", split: true, text: "in the trash", leave: func(id string) func() {
			return trashInProgress(t, h, id)
		}},
		{name: "original, trash in progress", text: "in the trash", leave: func(id string) func() {
			return trashInProgress(t, h, id)
		}},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("plain question")
		h.clock.Advance(time.Minute)
		cs.say(conv, "secret order 4711")
		message := messageWith(t, ct.owner, conv, "4711")
		h.clock.Advance(32 * time.Minute)
		h.runSLAChecks(ct.ws)
		linked := conv
		fake.posting = func() {
			fake.posting = nil
			if c.split {
				linked = ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", splitBody(message, false)).str("id")
			}
			if finish := c.leave(linked); finish != nil {
				go finish()
			}
		}
		h.runSlackSLAPosts(ct.ws)
		if posts := fake.take("chat.postMessage"); len(posts) != 1 || !strings.Contains(posts[0].Get("text"), "4711") {
			t.Fatalf("%s: posts %v", c.name, posts)
		}
		h.runSlackScrubs(ct.ws)
		if got := fake.take("chat.update"); len(got) != 1 || !strings.Contains(got[0].Get("text"), c.text) || strings.Contains(got[0].Get("text"), "4711") {
			t.Errorf("%s: updates %v", c.name, got)
		}
		if n := h.count("SELECT count(*) FROM slack_posts WHERE workspace_id = $1", ct.ws); n != 0 {
			t.Errorf("%s: %d posts still recorded", c.name, n)
		}
	}
}

// trashInProgress has looked for the conversation's posts already and commits once something waits for it.
func trashInProgress(t *testing.T, h *harness, id string) func() {
	tx := h.begin()
	execTx(t, tx, "lock the conversation", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", id)
	execTx(t, tx, "trash it", "UPDATE conversations SET trashed_at = now() WHERE id = $1", id)
	return func() {
		h.waitBehind(tx)
		commitTx(t, tx)
	}
}
