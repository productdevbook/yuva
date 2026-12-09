package api_test

import (
	"net/http"
	"testing"
)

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
