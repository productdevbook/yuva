package api_test

import (
	"bytes"
	"net/http"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

const (
	passHeader = testAuthservID + "; dmarc=pass header.from=example.net"
	failHeader = testAuthservID + "; dmarc=fail header.from=example.net"
)

type triage struct {
	t  *testing.T
	h  *harness
	et emailTeam
}

func newTriage(t *testing.T, configure func(*api.Deps)) triage {
	t.Helper()
	h := newHarnessWith(t, func(d *api.Deps) {
		d.Ingress.SpamHeader, d.Ingress.SpamValue = "X-SES-Spam-Verdict", "FAIL"
		if configure != nil {
			configure(d)
		}
	})
	return triage{t, h, newEmailTeam(t, h, true)}
}

// mailChannel adds a mail inbox with an e-mail address and returns both.
func (tr triage) mailChannel() (string, string) {
	tr.t.Helper()
	inbox, address := mailInbox(tr.et.owner), unique("desk")+"@example.com"
	tr.et.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+inbox+"/channels", map[string]any{"kind": "email", "name": "Mail", "email": map[string]any{
		"address": address, "display_name": "Desk", "smtp": map[string]any{"host": "smtp.example.com", "port": 2525, "username": "mailer", "password": "smtp-secret", "tls": "starttls"},
	}})
	return inbox, address
}

func (tr triage) mail(name, from, to string, headers map[string]string) string {
	tr.t.Helper()
	tr.h.clock.Advance(time.Second)
	raw := buildMail(mailOpts{from: from, to: to, subject: unique("Subject"), messageID: newMessageID(), body: "x", headers: headers})
	r := tr.h.ingest(to, bytes.Replace(raw, []byte("From: Customer "), []byte("From: \""+name+"\" "), 1), nil)
	if r.status != http.StatusAccepted || r.str("status") != "stored" {
		tr.t.Fatalf("ingest: %d %v", r.status, r.body)
	}
	return r.str("conversation_id")
}

func (tr triage) get(id string) map[string]any {
	tr.t.Helper()
	return tr.et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+id, nil).body
}

func (tr triage) flagged(id string) []any {
	var out []any
	for _, m := range messages(tr.et.owner, id) {
		if ev, _ := m["event"].(map[string]any); ev != nil && ev["type"] == "spam_flagged" {
			if m["author_type"] != "system" && m["author"].(map[string]any)["type"] != "system" {
				tr.t.Fatalf("spam_flagged author: %v", m)
			}
			out = append(out, ev["spam_reason"])
		}
	}
	return out
}

func (tr triage) expectSpam(id, reason string) {
	tr.t.Helper()
	c, got := tr.get(id), tr.flagged(id)
	if c["spam"] != (reason != "") || (reason == "" && len(got) != 0) || (reason != "" && (len(got) != 1 || got[0] != reason)) {
		tr.t.Fatalf("spam %v, reasons %v, want %q", c["spam"], got, reason)
	}
}

func sender() string { return unique("ada") + "@example.net" }

func TestAutomaticSpamReasons(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	to := tr.et.address
	relay := map[string]string{"x-ses-spam-verdict": "fail", "Authentication-Results": passHeader}

	tr.expectSpam(tr.mail("Ada", sender(), to, map[string]string{"Authentication-Results": failHeader}), "dmarc")
	tr.expectSpam(tr.mail("Ada", sender(), to, relay), "relay")
	tr.expectSpam(tr.mail("PayPal Support", sender(), to, map[string]string{"Authentication-Results": passHeader}), "brand")
	tr.expectSpam(tr.mail("PayPal", sender(), to, map[string]string{"Authentication-Results": failHeader, "X-SES-Spam-Verdict": "FAIL"}), "dmarc")
	tr.expectSpam(tr.mail("PayPal", sender(), to, relay), "relay")
	for _, name := range []string{"Ada", "Apple Müller", "Stripe via Acme", "Ali from PayPal"} {
		tr.expectSpam(tr.mail(name, sender(), to, map[string]string{"X-SES-Spam-Verdict": "PASS"}), "")
	}
	tr.expectSpam(tr.mail("Amazon", unique("x")+"@amazon.de", to, nil), "")

	ws := tr.et.ws
	if n := tr.h.count("SELECT count(*) FROM spam_senders WHERE workspace_id = $1", ws); n != 0 {
		t.Fatalf("automatic spam marked %d senders", n)
	}
	if n := tr.h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1 AND spam_sender", ws); n != 0 {
		t.Fatalf("automatic spam set spam_sender on %d conversations", n)
	}
	if n := tr.h.count("SELECT count(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.workspace_id = $1 AND c.spam AND m.direction = 'out'", ws); n != 0 {
		t.Fatalf("%d greetings in spam", n)
	}
	counts := tr.et.owner.expect(http.StatusOK, "GET", "/v1/conversations/counts", nil).body
	if counts["spam"] != 5.0 || counts["all"] != 5.0 {
		t.Fatalf("counts: %v", counts)
	}
}

func TestAutomaticSpamSparesKnownSenders(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	to, relay := tr.et.address, map[string]string{"X-SES-Spam-Verdict": "FAIL"}

	from := sender()
	first, second := tr.mail("Ada", from, to, relay), tr.mail("Ada", from, to, relay)
	tr.expectSpam(first, "relay")
	tr.expectSpam(second, "relay")
	if r := tr.et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+first, map[string]any{"spam": false}); r.body["spam"] != false {
		t.Fatalf("not spam: %s", r.raw)
	}
	tr.expectSpam(tr.mail("Ada", from, to, relay), "")
	tr.expectSpam(tr.mail("PayPal", from, to, nil), "")
	tr.expectSpam(tr.mail("Ada", from, to, map[string]string{"Authentication-Results": failHeader}), "dmarc")

	marked := sender()
	id := tr.mail("Ada", marked, to, nil)
	tr.et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+id, map[string]any{"spam": true})
	next := tr.mail("PayPal", marked, to, relay)
	if c := tr.get(next); c["spam"] != true || len(tr.flagged(next)) != 0 {
		t.Fatalf("a marked sender's mail: spam %v, reasons %v", c["spam"], tr.flagged(next))
	}
	if n := tr.h.count("SELECT count(*) FROM conversations WHERE id = $1 AND spam_sender", next); n != 1 {
		t.Fatal("a marked sender's mail lost spam_sender")
	}
}

func TestAutomaticSpamNeverMovesReplies(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	from, root := sender(), newMessageID()
	r := tr.h.ingest(tr.et.address, buildMail(mailOpts{from: from, to: tr.et.address, subject: "Order", messageID: root, body: "x"}), nil)
	reply := tr.mail("PayPal", from, tr.et.address, map[string]string{"In-Reply-To": "<" + root + ">", "X-SES-Spam-Verdict": "FAIL"})
	if reply != r.str("conversation_id") {
		t.Fatal("the reply opened another conversation")
	}
	tr.expectSpam(reply, "")
}

func TestAutomaticSpamSparesAnswers(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	to, root := tr.et.address, newMessageID()
	thread := tr.h.ingest(to, buildMail(mailOpts{from: sender(), to: to, subject: "Order", messageID: root, body: "x"}), nil).str("conversation_id")
	answer := func(headers string, value string) string {
		return tr.mail("PayPal", sender(), to, map[string]string{"In-Reply-To": "<" + root + ">", headers: value})
	}
	id := answer("X-SES-Spam-Verdict", "FAIL")
	if c := tr.get(id); id == thread || c["related_conversation_id"] != thread {
		t.Fatalf("a stranger's answer: %v", c)
	}
	tr.expectSpam(id, "")
	tr.expectSpam(answer("Authentication-Results", passHeader), "")
	tr.expectSpam(answer("Authentication-Results", failHeader), "dmarc")
	tr.expectSpam(tr.mail("PayPal", sender(), to, map[string]string{"In-Reply-To": "<" + newMessageID() + ">"}), "brand")
}

func TestAutomaticSpamSparesBroadcastAnswers(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	bt.schedule(t, bt.draft(t, nil))
	bt.run(t)
	address := bt.owner.expect(http.StatusOK, "GET", "/v1/channels/"+bt.emailChannel, nil).body["email"].(map[string]any)["address"].(string)
	tr := triage{t, h, emailTeam{team: bt.team, channel: bt.emailChannel, address: address}}
	ref := map[string]string{"In-Reply-To": bs.to("ada@example.org")[0].Header.Get("Message-Id")}
	tr.expectSpam(tr.mail("PayPal", "ada@example.org", address, ref), "")
	tr.expectSpam(tr.mail("PayPal", sender(), address, ref), "")
	tr.expectSpam(tr.mail("PayPal", sender(), address, nil), "brand")
}

func TestAutomaticSpamIgnoresHiddenConversations(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	to, o := tr.et.address, tr.et.owner
	trashed, kept := sender(), sender()
	tr.mail("Ada", kept, to, nil)
	id := tr.mail("Ada", trashed, to, nil)
	o.expect(http.StatusOK, "DELETE", "/v1/conversations/"+id, nil)
	tr.expectSpam(tr.mail("PayPal", kept, to, nil), "")
	tr.expectSpam(tr.mail("PayPal", trashed, to, nil), "brand")

	written := sender()
	contact := o.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Grace", "emails": []string{written}}).str("id")
	draft := o.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tr.et.inbox, "contact_id": contact, "subject": "Draft"}).str("id")
	if n := tr.h.count("WITH u AS (UPDATE conversations c SET draft_of = (SELECT id FROM members WHERE workspace_id = c.workspace_id LIMIT 1) WHERE c.id = $1 RETURNING 1) SELECT count(*) FROM u", draft); n != 1 {
		t.Fatal("the conversation is not a private draft")
	}
	tr.expectSpam(tr.mail("PayPal", written, to, nil), "brand")
}

func (tr triage) automatic(id string) bool {
	tr.t.Helper()
	v, ok := tr.get(id)["automatic"].(bool)
	if !ok {
		tr.t.Fatal("no automatic on the conversation")
	}
	return v
}

func (tr triage) listed(query string) map[string]bool {
	tr.t.Helper()
	out := map[string]bool{}
	for _, it := range tr.et.owner.expect(http.StatusOK, "GET", "/v1/conversations?limit=100"+query, nil).body["items"].([]any) {
		m := it.(map[string]any)
		out[m["id"].(string)] = m["automatic"].(bool)
	}
	return out
}

func TestAutomaticMail(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	o := tr.et.owner
	inbox, desk := tr.mailChannel()
	auto := map[string]string{"Auto-Submitted": "auto-generated"}

	notice := tr.mail("CI", sender(), desk, auto)
	letter := tr.mail("News", sender(), desk, map[string]string{"List-Unsubscribe": "<https://example.net/u>"})
	machine := tr.mail("Shop", unique("no-reply+")+"@example.net", desk, nil)
	person := tr.mail("Ada", sender(), desk, nil)
	support := tr.mail("CI", sender(), tr.et.address, auto)
	spam := tr.mail("CI", sender(), desk, map[string]string{"Auto-Submitted": "auto-generated", "Authentication-Results": failHeader})
	for id, want := range map[string]bool{notice: true, letter: true, machine: true, person: false, support: false, spam: true} {
		if got := tr.automatic(id); got != want {
			t.Fatalf("automatic %v, want %v: %v", got, want, tr.get(id))
		}
	}
	if c := tr.get(notice); c["status"] != "open" || c["spam"] != false {
		t.Fatalf("automatic mail is not open: %v", c)
	}

	if got := tr.listed("&automatic=true"); len(got) != 3 || !got[notice] || !got[letter] || !got[machine] {
		t.Fatalf("automatic=true: %v", got)
	}
	got := tr.listed("&automatic=false")
	if _, ok := got[person]; !ok || len(got) != 2 {
		t.Fatalf("automatic=false: %v", got)
	}
	if got := tr.listed(""); len(got) != 5 {
		t.Fatalf("no filter: %v", got)
	}
	o.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?automatic=maybe", nil)
	view := o.expect(http.StatusCreated, "POST", "/v1/views", map[string]any{"object": "conversation", "visibility": "personal", "name": "Automatic", "filters": map[string]string{"automatic": "true"}})
	if f := view.body["filters"].(map[string]any); f["automatic"] != "true" {
		t.Fatalf("view: %s", view.raw)
	}

	counts := o.expect(http.StatusOK, "GET", "/v1/conversations/counts", nil)
	if c := counts.body; c["automatic"] != 3.0 || countIDs(counts, "automatic_inboxes")[inbox] != 3.0 || c["all"] != 2.0 || c["unassigned"] != 2.0 ||
		countIDs(counts, "inboxes")[inbox] != 1.0 || countIDs(counts, "unassigned_inboxes")[inbox] != 1.0 || c["spam"] != 1.0 {
		t.Fatalf("counts: %s", counts.raw)
	}
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+inbox, map[string]any{"product_inbox_id": tr.et.inbox})
	if home := homeBlock(homeOf(o), "inbox"); home["open"] != 2.0 || home["waiting"] != 2.0 || home["unassigned"] != 2.0 {
		t.Fatalf("home: %v", home)
	}

	member := o.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	o.expect(http.StatusOK, "PATCH", "/v1/conversations/"+notice, map[string]any{"assignee_id": member})
	counts = o.expect(http.StatusOK, "GET", "/v1/conversations/counts", nil)
	if c := counts.body; c["mine"] != 1.0 || c["automatic"] != 3.0 || c["all"] != 2.0 || !tr.automatic(notice) {
		t.Fatalf("counts with one assigned: %s", counts.raw)
	}

	for _, it := range o.expect(http.StatusOK, "GET", "/v1/conversations?sort=waiting&limit=100", nil).body["items"].([]any) {
		if m := it.(map[string]any); (m["waiting_since"] != nil) == (m["automatic"] == true) {
			t.Fatalf("waiting_since of %v", m)
		}
	}

	other := newTeam(t, tr.h)
	if n := len(other.owner.expect(http.StatusOK, "GET", "/v1/conversations?automatic=true", nil).body["items"].([]any)); n != 0 {
		t.Fatalf("another workspace lists %d", n)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+notice, nil)
}

func TestAutomaticMailClears(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	o := tr.et.owner
	inbox, desk := tr.mailChannel()
	start := func() (id, from, root string) {
		t.Helper()
		from, root = sender(), newMessageID()
		r := tr.h.ingest(desk, buildMail(mailOpts{from: from, to: desk, subject: unique("Notice"), messageID: root, body: "x", headers: map[string]string{"Auto-Submitted": "auto-generated"}}), nil)
		id = r.str("conversation_id")
		if !tr.automatic(id) {
			t.Fatal("not automatic at the start")
		}
		return id, from, root
	}

	id, _, _ := start()
	post(o, id, map[string]any{"kind": "note", "body": "looks fine"})
	if !tr.automatic(id) {
		t.Fatal("a note cleared it")
	}
	events := tr.h.count("SELECT count(*) FROM events WHERE conversation_id = $1 AND type = 'conversation.updated'", id)
	post(o, id, map[string]any{"kind": "message", "body": "On it."})
	if tr.automatic(id) {
		t.Fatal("a member's reply left it automatic")
	}
	if n := tr.h.count("SELECT count(*) FROM events WHERE conversation_id = $1 AND type = 'conversation.updated'", id); n <= events {
		t.Fatal("no conversation.updated for the cleared flag")
	}

	o.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	id, _, _ = start()
	post(tr.et.apiKey(tr.h), id, map[string]any{"kind": "message", "direction": "out", "body": "On it."})
	if tr.automatic(id) {
		t.Fatal("a key's reply left it automatic")
	}

	id, _, _ = start()
	draft := post(o, id, map[string]any{"kind": "message", "body": "On it.", "draft": true})
	if !tr.automatic(id) {
		t.Fatal("a draft cleared it")
	}
	o.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	if tr.automatic(id) {
		t.Fatal("a sent draft left it automatic")
	}

	id, from, root := start()
	joins := func(headers map[string]string) {
		t.Helper()
		headers["In-Reply-To"] = "<" + root + ">"
		if got := tr.mail("Ada", from, desk, headers); got != id {
			t.Fatalf("mail joined %s, want %s", got, id)
		}
	}
	joins(map[string]string{"Auto-Submitted": "auto-generated"})
	joins(map[string]string{"List-Unsubscribe": "<https://example.net/u>"})
	if !tr.automatic(id) {
		t.Fatal("more automatic mail cleared it")
	}
	joins(map[string]string{})
	if tr.automatic(id) {
		t.Fatal("a person's mail left it automatic")
	}
	joins(map[string]string{"Auto-Submitted": "auto-generated"})
	if tr.automatic(id) {
		t.Fatal("it became automatic again")
	}

	a, owner, _ := start()
	b := tr.mail("CI", owner, desk, map[string]string{"Auto-Submitted": "auto-generated"})
	human := tr.mail("Ada", owner, desk, nil)
	if r := o.do("POST", "/v1/conversations/"+a+"/merge", map[string]any{"source_ids": []string{b}}); r.status != http.StatusOK || !tr.automatic(a) {
		t.Fatalf("merge of automatic mail: %d %s", r.status, r.raw)
	}
	if r := o.do("POST", "/v1/conversations/"+a+"/merge", map[string]any{"source_ids": []string{human}}); r.status != http.StatusOK || tr.automatic(a) {
		t.Fatalf("merge of a person's mail: %d %s", r.status, r.raw)
	}

	moved, _, _ := start()
	stays, _, _ := start()
	second, _ := tr.mailChannel()
	o.expect(http.StatusOK, "POST", "/v1/conversations/"+moved+"/move", map[string]any{"inbox_id": second})
	if !tr.automatic(moved) {
		t.Fatal("a move to another mail inbox cleared it")
	}
	o.expect(http.StatusOK, "POST", "/v1/conversations/"+moved+"/move", map[string]any{"inbox_id": tr.et.inbox})
	if tr.automatic(moved) {
		t.Fatal("automatic in a support inbox after a move")
	}
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+inbox, map[string]any{"purpose": "support"})
	if tr.automatic(stays) {
		t.Fatal("automatic after its inbox became a support inbox")
	}
}

func TestAutomaticMailSparesPeople(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	_, desk := tr.mailChannel()
	form := tr.mail("Site", "noreply@"+unique("site")+".example", desk, map[string]string{"Reply-To": "Ada <" + sender() + ">"})
	post := tr.mail("Ada", sender(), desk, map[string]string{"List-Id": "<team.example.net>", "List-Post": "<mailto:team@example.net>", "Precedence": "list"})
	if tr.automatic(form) || tr.automatic(post) {
		t.Fatalf("automatic: contact form %v, group post %v", tr.automatic(form), tr.automatic(post))
	}
	if n := tr.h.count("SELECT count(*) FROM message_emails WHERE conversation_id = $1 AND auto AND headers ? 'List-Post'", post); n != 1 {
		t.Fatal("a group post lost its loop protection or its List-Post header")
	}
}

func TestAutomaticMailCorrection(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	o := tr.et.owner
	_, desk := tr.mailChannel()
	notice := func() string {
		return tr.mail("CI", sender(), desk, map[string]string{"Auto-Submitted": "auto-generated"})
	}
	person, answered := tr.mail("Ada", sender(), desk, nil), notice()
	post(o, answered, map[string]any{"kind": "message", "body": "On it."})
	moved, untouched, noted, listed := notice(), notice(), notice(), tr.mail("News", sender(), desk, map[string]string{"List-Unsubscribe": "<https://example.net/u>"})
	machine := tr.mail("Shop", unique("no-reply+")+"@example.net", desk, nil)
	post(o, noted, map[string]any{"kind": "note", "body": "fine"})
	// What a server of the previous version leaves behind.
	tr.h.count("WITH u AS (UPDATE conversations SET automatic = true WHERE id IN ($1, $2) RETURNING 1) SELECT count(*) FROM u", person, answered)
	tr.h.count("WITH u AS (UPDATE conversations SET inbox_id = $2 WHERE id = $1 RETURNING 1) SELECT count(*) FROM u", moved, tr.et.inbox)
	if !tr.automatic(person) || !tr.automatic(answered) || !tr.automatic(moved) {
		t.Fatal("setup")
	}
	updated := func() int {
		return tr.h.count("SELECT count(*) FROM events WHERE conversation_id = $1 AND type = 'conversation.updated'", person)
	}
	before := updated()
	for range 2 {
		if err := tr.h.srv.CorrectAutomatic(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	for id, want := range map[string]bool{person: false, answered: false, moved: false, untouched: true, noted: true, listed: true, machine: true} {
		if got := tr.automatic(id); got != want {
			t.Errorf("automatic %v, want %v: %v", got, want, tr.get(id))
		}
	}
	if n := updated() - before; n != 1 {
		t.Errorf("%d conversation.updated events, want 1", n)
	}
}

func TestAutomaticMailNotifications(t *testing.T) {
	t.Parallel()
	keys := testVAPIDKeys(t)
	fake := newFakePushService(t, keys.PublicKey)
	tr := newTriage(t, func(d *api.Deps) {
		d.Webhooks.AllowPrivate = true
		d.Push = api.PushSettings{Keys: keys, HTTPClient: fake.srv.Client()}
	})
	o := tr.et.owner
	on := map[string]any{"push": true, "email": false}
	o.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{"new_async_conversation": on, "message_in_unassigned_conversation": on}})
	owner := fake.subscribe(o)
	_, desk := tr.mailChannel()
	from, root, auto := sender(), newMessageID(), map[string]string{"Auto-Submitted": "auto-generated"}

	id := tr.h.ingest(desk, buildMail(mailOpts{from: from, to: desk, subject: "Notice", messageID: root, body: "x", headers: auto}), nil).str("conversation_id")
	tr.mail("CI", from, desk, map[string]string{"Auto-Submitted": "auto-generated", "In-Reply-To": "<" + root + ">"})
	tr.h.runNotifications(tr.et.ws)
	expectPushes(t, fake.take(), owner)

	tr.mail("Ada", from, desk, map[string]string{"In-Reply-To": "<" + root + ">"})
	tr.h.runNotifications(tr.et.ws)
	expectPushes(t, fake.take(), owner, "message_in_unassigned_conversation")
	if tr.automatic(id) {
		t.Fatal("still automatic")
	}
	tr.mail("Ada", sender(), desk, nil)
	tr.h.runNotifications(tr.et.ws)
	expectPushes(t, fake.take(), owner, "new_async_conversation")
}

func TestMCPWaitingAndAutomatic(t *testing.T) {
	t.Parallel()
	tr := newTriage(t, nil)
	inbox, desk := tr.mailChannel()
	first := tr.mail("Ada", sender(), desk, nil)
	notice := tr.mail("CI", sender(), desk, map[string]string{"Auto-Submitted": "auto-generated"})
	tr.mail("Grace", sender(), desk, nil)
	flagged := tr.mail("PayPal", sender(), desk, nil)
	cs := tr.h.mcpSession(tr.h.oauthToken(tr.et.owner, tr.et.ws, "Claude Code", testOrigin+"/mcp", []string{"conversations:read"}))

	items := func(args map[string]any) []any {
		t.Helper()
		out, errText := callTool(t, cs, "search_conversations", args)
		if errText != "" {
			t.Fatal(errText)
		}
		return out["items"].([]any)
	}
	rest := tr.et.owner.expect(http.StatusOK, "GET", "/v1/conversations?sort=waiting&inbox_id="+inbox, nil).body["items"].([]any)
	got := items(map[string]any{"sort": "waiting", "inbox_id": inbox})
	if len(got) != 3 || len(rest) != 3 || got[0].(map[string]any)["id"] != first {
		t.Fatalf("sort waiting: %v", got)
	}
	for i := range got {
		a, b := got[i].(map[string]any), rest[i].(map[string]any)
		if a["id"] != b["id"] || a["waiting_since"] != b["waiting_since"] || a["automatic"] != b["automatic"] {
			t.Fatalf("item %d: MCP %v, REST %v", i, a, b)
		}
	}
	if got := items(map[string]any{"automatic": true}); len(got) != 1 || got[0].(map[string]any)["id"] != notice {
		t.Fatalf("automatic: %v", got)
	}
	if got := items(map[string]any{"automatic": false}); len(got) != 2 {
		t.Fatalf("not automatic: %v", got)
	}
	if _, errText := callTool(t, cs, "search_conversations", map[string]any{"sort": "oldest"}); errText == "" {
		t.Fatal("an unknown sort passed")
	}
	counts, errText := callTool(t, cs, "get_counts", map[string]any{})
	if errText != "" || counts["automatic"] != 1.0 || counts["all"] != 2.0 || len(counts["automatic_inboxes"].([]any)) != 1 {
		t.Fatalf("counts: %v %s", counts, errText)
	}
	conv, errText := callTool(t, cs, "get_conversation", map[string]any{"conversation_id": flagged})
	if errText != "" || !bytes.Contains(mustJSONTest(conv), []byte(`"spam_reason":"brand"`)) {
		t.Fatalf("get_conversation: %v %s", conv, errText)
	}
}
