package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

type spamMail struct {
	t  *testing.T
	h  *harness
	et emailTeam
}

func (m spamMail) send(from, to, messageID string, headers map[string]string) string {
	m.t.Helper()
	if messageID == "" {
		messageID = newMessageID()
	}
	r := m.h.ingest(to, buildMail(mailOpts{from: from, to: to, subject: unique("Alert"), messageID: messageID, body: "x", headers: headers}), nil)
	if r.status != http.StatusAccepted {
		m.t.Fatalf("ingest: %d %v", r.status, r.body)
	}
	return r.str("conversation_id")
}

func (m spamMail) spam(id string) any {
	m.t.Helper()
	return m.et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+id, nil).body["spam"]
}

func TestSpamAppliesToTheSender(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	sender, bystander := unique("alerts")+"@example.net", unique("customer")+"@example.net"
	mail := func(from string) string {
		t.Helper()
		r := h.ingest(et.address, buildMail(mailOpts{from: from, to: et.address, subject: unique("Login alert"), messageID: newMessageID(), body: "x"}), nil)
		if r.status != http.StatusAccepted {
			t.Fatalf("ingest: %d %v", r.status, r.body)
		}
		return r.str("conversation_id")
	}
	spamOf := func(id string) any {
		t.Helper()
		return et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+id, nil).body["spam"]
	}
	updated := func(id string) int {
		t.Helper()
		return h.count("SELECT count(*) FROM events WHERE workspace_id = $1 AND conversation_id = $2 AND type = 'conversation.updated'", et.ws, id)
	}
	a, b, c, other := mail(sender), mail(sender), mail(sender), mail(bystander)

	r := et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+a, map[string]any{"spam": true})
	if r.body["spam"] != true || r.body["spam_spread"] != 2.0 {
		t.Fatalf("marked: %s", r.raw)
	}
	if spamOf(b) != true || spamOf(c) != true || spamOf(other) != false {
		t.Fatal("the sender's other conversations were not flagged, or another sender's was")
	}
	if updated(b) != 1 || updated(other) != 0 {
		t.Fatalf("conversation.updated: %d for a flagged one, %d for another sender's", updated(b), updated(other))
	}
	if got := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+b, nil); got.body["spam_spread"] != nil {
		t.Fatalf("spam_spread outside a change: %s", got.raw)
	}
	d := mail(sender)
	if spamOf(d) != true {
		t.Fatal("new mail from a spam sender landed in the inbox")
	}

	r = et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+c, map[string]any{"spam": false})
	if r.body["spam"] != false || r.body["spam_spread"] != 3.0 {
		t.Fatalf("not spam: %s", r.raw)
	}
	for _, id := range []string{a, b, d} {
		if spamOf(id) != false {
			t.Fatalf("%s stayed in spam after the undo", id)
		}
	}
	e := mail(sender)
	if spamOf(e) != false {
		t.Fatal("new mail after the undo landed in spam")
	}

	bulk := et.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{a, b}, "spam": true})
	items := bulk.body["updated"].([]any)
	if len(items) != 2 || items[0].(map[string]any)["spam_spread"] != 4.0 || items[1].(map[string]any)["spam_spread"] != 0.0 {
		t.Fatalf("bulk: %s", bulk.raw)
	}
	for _, id := range []string{c, d, e} {
		if spamOf(id) != true {
			t.Fatalf("bulk spam did not reach %s", id)
		}
	}
	bulk = et.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{e}, "spam": false})
	if bulk.body["updated"].([]any)[0].(map[string]any)["spam_spread"] != 4.0 || spamOf(a) != false {
		t.Fatalf("bulk undo: %s", bulk.raw)
	}

	stranger := newTeam(t, h)
	stranger.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/conversations/"+a, map[string]any{"spam": true})
	if spamOf(b) != false {
		t.Fatal("another workspace's request flagged the sender")
	}
}

func TestAutomaticSpamDoesNotSpread(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	sender := unique("customer") + "@example.net"
	mail := func(headers map[string]string) string {
		t.Helper()
		r := h.ingest(et.address, buildMail(mailOpts{from: sender, to: et.address, subject: unique("Invoice"), messageID: newMessageID(), body: "x", headers: headers}), nil)
		if r.status != http.StatusAccepted {
			t.Fatalf("ingest: %d %v", r.status, r.body)
		}
		return r.str("conversation_id")
	}
	spamOf := func(id string) any {
		t.Helper()
		return et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+id, nil).body["spam"]
	}
	genuine := mail(nil)
	forged := mail(map[string]string{"Authentication-Results": testAuthservID + "; spf=fail; dkim=none; dmarc=fail (p=reject) header.from=example.net"})
	if spamOf(forged) != true {
		t.Fatal("mail failing DMARC was not flagged")
	}
	if spamOf(genuine) != false || spamOf(mail(nil)) != false {
		t.Fatal("a DMARC verdict spread to the sender")
	}

	r := et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+genuine, map[string]any{"spam": true})
	if r.body["spam_spread"] != 1.0 {
		t.Fatalf("marked: %s", r.raw)
	}
	r = et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+genuine, map[string]any{"spam": false})
	if r.body["spam_spread"] != 1.0 || spamOf(forged) != true {
		t.Fatalf("the undo brought back mail that failed DMARC: %s", r.raw)
	}
}

func TestSenderSpamKeepsJoinedThreads(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	m := spamMail{t, h, et}
	sender, first := unique("alerts")+"@example.net", newMessageID()
	a := m.send(sender, et.address, first, nil)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+a, map[string]any{"spam": true})
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE conversations SET spam = false, spam_sender = false WHERE workspace_id = $1 AND id = $2", et.ws, a); err != nil {
		t.Fatal(err)
	}
	reply := m.send(sender, et.address, "", map[string]string{"In-Reply-To": "<" + first + ">", "References": "<" + first + ">"})
	if reply != a || m.spam(a) != false {
		t.Fatalf("a reply to the sender's thread that is not spam was split off or flagged: %s", reply)
	}
	if m.spam(m.send(sender, et.address, "", nil)) != true {
		t.Fatal("a new conversation of a spam sender landed in the inbox")
	}
}

func TestSenderSpamStaysInTheCallersInboxes(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	m := spamMail{t, h, et}
	other := et.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Other", "slug": "other"}).body["inbox"].(map[string]any)["id"].(string)
	otherAddr := unique("other") + "@example.com"
	et.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+other+"/channels", map[string]any{
		"kind": "email", "name": "Other mail",
		"email": map[string]any{"address": otherAddr, "display_name": "Other", "smtp": map[string]any{"host": "smtp.example.com", "port": 2525, "username": "mailer", "password": "smtp-secret", "tls": "starttls"}},
	})
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	sender := unique("alerts") + "@example.net"
	a, b := m.send(sender, et.address, "", nil), m.send(sender, otherAddr, "", nil)

	r := et.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+a, map[string]any{"spam": true})
	if r.body["spam_spread"] != 0.0 || m.spam(b) != false {
		t.Fatalf("an agent's mark reached an inbox they cannot see: %s", r.raw)
	}
	if m.spam(m.send(sender, otherAddr, "", nil)) != false {
		t.Fatal("an agent's mark routed mail of an inbox they cannot write")
	}
	if m.spam(m.send(sender, et.address, "", nil)) != true {
		t.Fatal("mail to the agent's inbox was not routed to spam")
	}

	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+b, map[string]any{"spam": true})
	et.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+a, map[string]any{"spam": false})
	if m.spam(m.send(sender, otherAddr, "", nil)) != true {
		t.Fatal("an agent's undo lifted the sender in an inbox they cannot write")
	}
	if m.spam(m.send(sender, et.address, "", nil)) != false {
		t.Fatal("the agent's undo did not lift the sender in their inbox")
	}
}

func TestSenderSpamSurvivesAContactMerge(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	m := spamMail{t, h, et}
	sender := unique("alerts") + "@example.net"
	a := m.send(sender, et.address, "", nil)
	from := et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+a, map[string]any{"spam": true}).str("contact_id")
	keep := et.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Alerts", "emails": []string{unique("keep") + "@example.net"}}).str("id")
	et.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+keep+"/merge", map[string]any{"source_id": from})
	if n := h.count("SELECT count(*) FROM spam_senders WHERE workspace_id = $1 AND contact_id = $2", et.ws, keep); n != 1 {
		t.Fatalf("spam inboxes of the merged contact: %d", n)
	}
	if m.spam(m.send(sender, et.address, "", nil)) != true {
		t.Fatal("after a merge the sender's mail landed in the inbox")
	}
}

func TestSenderSpamRefusesAConversationThatChangedContact(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	m := spamMail{t, h, et}
	a := m.send(unique("alerts")+"@example.net", et.address, "", nil)
	from := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+a, nil).str("contact_id")
	to := et.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Other", "emails": []string{unique("other") + "@example.net"}}).str("id")

	ctx := context.Background()
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('yuva_spam_sender:' || $1::uuid::text || ':' || $2::uuid::text, 0))", et.ws, from); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "UPDATE conversations SET contact_id = $3 WHERE workspace_id = $1 AND id = $2", et.ws, a, to); err != nil {
		t.Fatal(err)
	}
	done := make(chan response, 1)
	go func() { done <- et.owner.do("PATCH", "/v1/conversations/"+a, map[string]any{"spam": true}) }()
	deadline := time.Now().Add(10 * time.Second)
	for h.count("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted") == 0 {
		if time.Now().After(deadline) {
			t.Fatal("the change never waited for the sender lock")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	r := <-done
	if r.status != http.StatusConflict || !strings.Contains(string(r.raw), "contact_changed") {
		t.Fatalf("a conversation that changed contact: %d %s", r.status, r.raw)
	}
	if m.spam(a) != false || h.count("SELECT count(*) FROM spam_senders WHERE workspace_id = $1", et.ws) != 0 {
		t.Fatal("a refused change left spam behind")
	}
}
