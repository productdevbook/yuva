package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func mergeInto(c *client, target string, sources ...string) response {
	c.h.t.Helper()
	return c.do("POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": sources})
}

func mergedEvent(msgs []map[string]any) map[string]any {
	for _, m := range msgs {
		if ev, ok := m["event"].(map[string]any); ok && ev["type"] == "merged" {
			return ev
		}
	}
	return nil
}

func TestMergeMovesMailAndThreading(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	first, second := newMessageID(), newMessageID()
	a := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Invoice", messageID: first, body: "Where is my invoice?"}), nil).str("conversation_id")
	b := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Refund", messageID: second, body: "And my refund?"}), nil).str("conversation_id")
	if a == "" || b == "" || a == b {
		t.Fatalf("conversations: %q %q", a, b)
	}
	label := et.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "billing"}).str("id")
	et.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{b}, "add_labels": []string{label}})
	et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+b+"/messages", map[string]any{"kind": "note", "body": "checked the refund"})
	token := "abcdefghijklmnopqrstuvwx"
	if n := h.count("WITH u AS (UPDATE conversations SET email_token = $3 WHERE workspace_id = $1 AND id = $2 RETURNING 1) SELECT count(*) FROM u", et.ws, b, token); n != 1 {
		t.Fatalf("token set on %d rows", n)
	}
	before := len(messages(et.owner, a)) + len(messages(et.owner, b))

	got := mergeInto(et.owner, a, b, b)
	if got.status != http.StatusOK || got.str("id") != a {
		t.Fatalf("merge: %d %s", got.status, got.raw)
	}
	if labels, _ := got.body["labels"].([]any); len(labels) != 1 {
		t.Fatalf("labels after merge: %s", got.raw)
	}
	msgs := messages(et.owner, a)
	if len(msgs) != before+1 {
		t.Fatalf("messages after merge: %d, want %d", len(msgs), before+1)
	}
	bodies := ""
	for _, m := range msgs {
		bodies += m["body"].(string) + "|"
	}
	if !strings.Contains(bodies, "And my refund?") || !strings.Contains(bodies, "checked the refund") {
		t.Fatalf("moved messages: %s", bodies)
	}
	if ev := mergedEvent(msgs); ev == nil || ev["source_count"] != float64(1) {
		t.Fatalf("merged event: %v", ev)
	}
	if n := h.count("SELECT count(*) FROM message_emails WHERE workspace_id = $1 AND conversation_id = $2", et.ws, a); n != 2 {
		t.Fatalf("raw e-mails of the target: %d", n)
	}
	if again := mergeInto(et.owner, a, b); again.status != http.StatusOK || again.str("id") != a {
		t.Fatalf("retried merge: %d %s", again.status, again.raw)
	}
	newTeam(t, h).owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/conversations/"+a+"/merge", map[string]any{"source_ids": []string{b}})
	missing := et.owner.expect(http.StatusNotFound, "GET", "/v1/conversations/"+b, nil)
	if missing.str("code") != "not_found" || missing.str("merged_into_id") != a {
		t.Fatalf("source after merge: %s", missing.raw)
	}

	reply := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Re: Refund", messageID: newMessageID(), body: "Any news?",
		headers: map[string]string{"In-Reply-To": "<" + second + ">", "References": "<" + second + ">"}}), nil)
	if reply.str("conversation_id") != a {
		t.Fatalf("reply to the source's Message-ID: %d %v", reply.status, reply.body)
	}
	relayed := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Re: Refund", messageID: newMessageID(), body: "Still waiting",
		headers: map[string]string{"In-Reply-To": "<" + token + ".abcdefghijklmnop@relay.example.org>"}}), nil)
	if relayed.str("conversation_id") != a {
		t.Fatalf("reply naming the source's token: %d %v", relayed.status, relayed.body)
	}

	var deleted map[string]any
	for _, e := range et.owner.expect(http.StatusOK, "GET", "/v1/events?after=0&limit=200", nil).body["events"].([]any) {
		ev := e.(map[string]any)
		if ev["conversation_id"] == b && ev["type"] != "conversation.deleted" {
			t.Fatalf("source event left in the feed: %v", ev)
		}
		if ev["type"] == "conversation.deleted" {
			deleted = ev["data"].(map[string]any)
		}
	}
	if deleted == nil || deleted["id"] != b || deleted["merged_into_id"] != a {
		t.Fatalf("conversation.deleted: %v", deleted)
	}

	entry := oneAudit(t, auditLog(t, et.owner, ""), "conversation.merged")
	details, _ := entry["details"].(map[string]any)
	if entry["target"].(map[string]any)["id"] != a || details["source_count"] != float64(1) || details["inbox_id"] != et.inbox || len(details) != 2 {
		t.Fatalf("audit: %v", entry)
	}
}

func TestMergeRefusals(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	target, other := tm.conversation(tm.owner), tm.conversation(tm.owner)

	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{}})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{other, target}})
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{other}})

	stranger := newTeam(t, h)
	foreign := stranger.conversation(stranger.owner)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{foreign}})
	stranger.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/conversations/"+foreign+"/merge", map[string]any{"source_ids": []string{target}})

	otherContact := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Can", "emails": []string{"can@example.com"}}).str("id")
	theirs := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": otherContact, "subject": "Other"}).str("id")
	tm.owner.expectProblem(http.StatusConflict, "contact_mismatch", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{theirs}})

	sales := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Sales", "slug": "sales"}).body["inbox"].(map[string]any)["id"].(string)
	elsewhere := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": sales, "contact_id": tm.contact, "subject": "Elsewhere"}).str("id")
	tm.owner.expectProblem(http.StatusConflict, "inbox_mismatch", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{elsewhere}})

	chatKind := tm.conversation(tm.owner)
	if n := h.count("WITH u AS (UPDATE conversations SET channel_kind = 'chat' WHERE workspace_id = $1 AND id = $2 RETURNING 1) SELECT count(*) FROM u", tm.ws, chatKind); n != 1 {
		t.Fatal("channel kind not set")
	}
	tm.owner.expectProblem(http.StatusConflict, "channel_mismatch", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{chatKind}})

	spam := tm.conversation(tm.owner)
	tm.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{spam}, "spam": true})
	tm.owner.expectProblem(http.StatusConflict, "not_mergeable", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{spam}})
	mailChannel := func(name string) string {
		return tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+tm.inbox+"/channels", map[string]any{"kind": "email", "name": name, "email": map[string]any{
			"address": unique(name) + "@example.com", "display_name": name,
			"smtp": map[string]any{"host": "smtp.example.com", "port": 2525, "username": "mailer", "password": "smtp-secret", "tls": "starttls"},
		}}).str("id")
	}
	onSupport, onBilling := tm.conversation(tm.owner), tm.conversation(tm.owner)
	for conv, ch := range map[string]string{onSupport: mailChannel("support"), onBilling: mailChannel("billing")} {
		if n := h.count("WITH u AS (UPDATE conversations SET channel_id = $3, channel_kind = 'email' WHERE workspace_id = $1 AND id = $2 RETURNING 1) SELECT count(*) FROM u", tm.ws, conv, ch); n != 1 {
			t.Fatal("channel not set")
		}
	}
	tm.owner.expectProblem(http.StatusConflict, "channel_mismatch", "POST", "/v1/conversations/"+onSupport+"/merge", map[string]any{"source_ids": []string{onBilling}})

	feedback := tm.conversation(tm.owner)
	if n := h.count("WITH u AS (UPDATE conversations SET kind = 'feedback', feedback = '{}'::jsonb WHERE workspace_id = $1 AND id = $2 RETURNING 1) SELECT count(*) FROM u", tm.ws, feedback); n != 1 {
		t.Fatal("feedback kind not set")
	}
	tm.owner.expectProblem(http.StatusConflict, "not_mergeable", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{feedback}})
	trashed := tm.conversation(tm.owner)
	tm.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+trashed, nil)
	tm.owner.expectProblem(http.StatusConflict, "not_mergeable", "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{trashed}})

	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND id = ANY($2::uuid[])", tm.ws, []string{target, other, theirs, elsewhere, chatKind, onSupport, onBilling, feedback, spam, trashed}); n != 10 {
		t.Fatalf("a refused merge changed conversations: %d left", n)
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE id = $1", foreign); n != 1 {
		t.Fatal("another workspace's conversation went")
	}
	if len(auditOf(auditLog(t, tm.owner, ""), "conversation.merged")) != 0 {
		t.Fatal("refused merges were audited")
	}
}

func TestMergeRedirectsWidgetAndChains(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", false)
	cs := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "user-merge"})})
	start := func(body, clientID string) (string, string) {
		r := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": body, "client_id": clientID})
		return r.body["conversation"].(map[string]any)["id"].(string), r.body["message"].(map[string]any)["id"].(string)
	}
	a, firstA := start("first", "a-1")
	b, _ := start("second", "b-1")
	c, _ := start("third", "c-1")
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.nextOf("ready")

	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+b+"/merge", map[string]any{"source_ids": []string{a}})
	if m := ws.nextOf("conversation.removed"); m.ConversationID != a || !strings.Contains(string(m.Data), `"merged_into_id":"`+b+`"`) {
		t.Fatalf("removed frame: %+v %s", m, m.Data)
	}
	ws.nextOf("resync_required")
	ws.close()
	if got := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+a, nil); got.str("id") != b {
		t.Fatalf("client read of the merged conversation: %s", got.raw)
	}
	if items := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+a+"/messages", nil).body["items"].([]any); !strings.Contains(fmt.Sprint(items), "first") || !strings.Contains(fmt.Sprint(items), "second") {
		t.Fatalf("client messages of the merged conversation: %v", items)
	}
	cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+a+"/read", nil)
	cs.expect(http.StatusNoContent, "POST", "/client/v1/conversations/"+a+"/typing", map[string]any{"typing": true})
	sent := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+a+"/messages", map[string]any{"body": "after the merge", "client_id": "a-2"})
	if sent.str("conversation_id") != b {
		t.Fatalf("message to the merged conversation: %s", sent.raw)
	}
	if again := cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+a+"/messages", map[string]any{"body": "first", "client_id": "a-1"}); again.str("id") != firstA {
		t.Fatalf("retry of a moved message: %s", again.raw)
	}

	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+c+"/merge", map[string]any{"source_ids": []string{b}})
	for _, gone := range []string{a, b} {
		if r := ct.owner.expect(http.StatusNotFound, "GET", "/v1/conversations/"+gone, nil); r.str("merged_into_id") != c {
			t.Fatalf("redirect of %s: %s", gone, r.raw)
		}
	}
	chained := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+a+"/messages", map[string]any{"body": "after two merges", "client_id": "a-3"})
	if chained.str("conversation_id") != c {
		t.Fatalf("message through a chain of merges: %s", chained.raw)
	}
	bodies := map[string]int{}
	for _, m := range messages(ct.owner, c) {
		if m["kind"] == "message" {
			bodies[m["body"].(string)]++
		}
	}
	for _, want := range []string{"first", "second", "third", "after the merge", "after two merges"} {
		if bodies[want] != 1 {
			t.Fatalf("messages of the last target: %v", bodies)
		}
	}
	if items := cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil).body["items"].([]any); len(items) != 1 {
		t.Fatalf("client list after merges: %v", items)
	}

	agentView := newTeam(t, h)
	agentView.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+a, nil)
	if r := agentView.owner.expect(http.StatusNotFound, "GET", "/v1/conversations/"+a, nil); r.body["merged_into_id"] != nil {
		t.Fatalf("another workspace learns the target: %s", r.raw)
	}
}

func TestMergeReopensAndTakesTheAssignee(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	a := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Invoice", messageID: newMessageID(), body: "Where is my invoice?"}), nil).str("conversation_id")
	b := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Refund", messageID: newMessageID(), body: "And my refund?"}), nil).str("conversation_id")
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+b, map[string]any{"assignee_id": et.agentID})
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+a, map[string]any{"status": "closed"})
	if ids := listedIDs(et.owner, "&status=open"); len(ids) != 1 || ids[0] != b {
		t.Fatalf("open before the merge: %v", ids)
	}

	got := mergeInto(et.owner, a, b)
	if got.status != http.StatusOK || got.str("status") != "open" || got.str("assignee_id") != et.agentID {
		t.Fatalf("merged target: %d %s", got.status, got.raw)
	}
	if ids := listedIDs(et.owner, "&status=open"); len(ids) != 1 || ids[0] != a {
		t.Fatalf("open after the merge: %v", ids)
	}
	var reopened, assigned bool
	for _, m := range messages(et.owner, a) {
		ev, _ := m["event"].(map[string]any)
		switch {
		case ev == nil:
		case ev["type"] == "status_changed" && ev["status"] == "open" && ev["previous_status"] == "closed":
			reopened = m["author"].(map[string]any)["type"] == "system"
		case ev["type"] == "assigned" && ev["assignee_id"] == et.agentID:
			assigned = true
		}
	}
	if !reopened || !assigned {
		t.Fatalf("timeline: reopened %v, assigned %v", reopened, assigned)
	}
}

func TestMergeKeepsPendingIncidentReply(t *testing.T) {
	h := newHarness(t)
	sp := newSupportTeam(t, h)
	inc := sp.owner.expect(http.StatusCreated, "POST", sp.path("/incidents"), map[string]any{"title": "Down", "message": "Looking", "publish": true}).str("id")
	target := sp.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": sp.inbox, "contact_id": sp.contact, "subject": "Target"}).str("id")
	source := sp.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": sp.inbox, "contact_id": sp.contact, "subject": "Source"}).str("id")
	sp.owner.expect(http.StatusNoContent, "PUT", sp.path("/incidents/"+inc+"/conversations/"+source), nil)
	r := sp.owner.expect(http.StatusAccepted, "POST", sp.path("/incidents/"+inc+"/reply"), map[string]any{"body": "We are on it."})
	if r.body["queued"] != float64(1) {
		t.Fatalf("queued %s", r.raw)
	}

	if got := mergeInto(sp.owner, target, source); got.status != http.StatusOK {
		t.Fatalf("merge: %d %s", got.status, got.raw)
	}
	h.runStatusReplies(t, sp.ws)

	sent := 0
	for _, m := range messages(sp.owner, target) {
		if m["kind"] == "message" && m["body"] == "We are on it." {
			sent++
		}
	}
	if sent != 1 {
		t.Fatalf("the target got the pending reply %d times", sent)
	}
	rep := sp.owner.expect(http.StatusOK, "GET", sp.path("/incidents/"+inc+"/replies/"+r.str("id")), nil)
	if byConv := outcomes(rep); byConv[target] != "sent" || len(byConv) != 1 {
		t.Fatalf("outcomes %v", byConv)
	}
}

func TestMergeRebuildsTheSLA(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	label := et.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "VIP"}).str("id")
	policy := et.owner.expect(http.StatusCreated, "POST", "/v1/sla-policies", map[string]any{"name": "VIP", "label_ids": []string{label}, "first_reply_minutes": 30}).str("id")
	a := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Invoice", messageID: newMessageID(), body: "Where is my invoice?"}), nil).str("conversation_id")
	b := h.ingest(et.address, buildMail(mailOpts{from: "mail@example.net", to: et.address, subject: "Refund", messageID: newMessageID(), body: "And my refund?"}), nil).str("conversation_id")
	et.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{b}, "add_labels": []string{label}})
	if sla := slaOf(t, et.owner, a); sla != nil {
		t.Fatalf("target before the merge: %v", sla)
	}
	if sla := slaOf(t, et.owner, b); sla == nil {
		t.Fatal("source before the merge has no SLA")
	}

	if got := mergeInto(et.owner, a, b); got.status != http.StatusOK {
		t.Fatalf("merge: %d %s", got.status, got.raw)
	}
	sla := slaOf(t, et.owner, a)
	if sla == nil || sla["policy_id"] != policy {
		t.Fatalf("target after the merge: %v", sla)
	}
	if first := slaTarget(t, sla, "first_reply"); first["due_at"] == nil || first["met_at"] != nil {
		t.Fatalf("first reply clock after the merge: %v", first)
	}
	if n := h.count("SELECT count(*) FROM conversation_sla WHERE workspace_id = $1 AND conversation_id = $2 AND dropped_at IS NULL", et.ws, a); n != 1 {
		t.Fatalf("live SLA rows of the target: %d", n)
	}
}
