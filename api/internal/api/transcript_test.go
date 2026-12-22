package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (ct chatTeam) mailChannel() string {
	ct.owner.h.t.Helper()
	addr := unique("support") + "@example.com"
	ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{
		"kind": "email", "name": "Support mail",
		"email": map[string]any{"address": addr, "display_name": "Acme", "smtp": map[string]any{"host": "smtp.example.com", "port": 2525, "tls": "starttls"}},
	})
	return addr
}

// runTranscripts makes one attempt of each queued transcript, as the job queue would.
func (h *harness) runTranscripts(ws string) int {
	h.t.Helper()
	for _, j := range h.jobs("confirmed_transcript", ws) {
		if strings.Contains(string(j.args), "@") {
			h.t.Fatalf("the job holds an address: %s", j.args)
		}
		var a api.ConfirmedTranscriptArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if err := h.srv.QueueConfirmedTranscript(context.Background(), a); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
	}
	jobs := h.jobs("transcript_mail", ws)
	for _, j := range jobs {
		if strings.Contains(string(j.args), "@") {
			h.t.Fatalf("the job holds an address: %s", j.args)
		}
		var a api.TranscriptArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if err := h.srv.SendTranscript(context.Background(), a, false); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
	}
	return len(jobs)
}

func (h *harness) lastTranscript() (sentMail, *email.Message) {
	h.t.Helper()
	sent, _ := h.smtp.last(h.t)
	m, err := email.Parse(sent.raw)
	if err != nil {
		h.t.Fatal(err)
	}
	return sent, m
}

func (h *harness) suppress(ws, addr, reason string) {
	h.t.Helper()
	if err := h.st.SuppressEmail(context.Background(), store.SuppressEmailParams{WorkspaceID: uuid.MustParse(ws), Email: addr, Reason: reason, Now: h.clock.Now()}); err != nil {
		h.t.Fatal(err)
	}
}

func refused(t *testing.T, r response, status int, code, detail string) {
	t.Helper()
	if r.status != status || r.str("code") != code || (detail != "" && !strings.Contains(string(r.raw), detail)) {
		t.Fatalf("want %d %s %q: %d %s", status, code, detail, r.status, r.raw)
	}
}

func verified(ct chatTeam, h *harness, addr, name string) contactSession {
	return ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": unique("user"), "email": addr, "email_verified": true, "name": name})})
}

func TestMemberTranscript(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	addr := unique("jane") + "@example.com"
	cs := verified(ct, h, addr, "Jane Doe")
	conv := cs.start("Where is my parcel?")
	path := "/v1/conversations/" + conv + "/transcript"

	refused(t, ct.agent.do("POST", path, nil), http.StatusConflict, "no_email_channel", "the inbox has no e-mail channel that can send")
	support := ct.mailChannel()
	refused(t, ct.agent.do("POST", path, map[string]any{"to": "someone@example.com"}), http.StatusBadRequest, "validation_failed", "to must be one of the contact's addresses")
	refused(t, other.owner.do("POST", path, nil), http.StatusNotFound, "not_found", "")

	post(ct.agent, conv, map[string]any{"kind": "message", "body": "It left yesterday."})
	post(ct.agent, conv, map[string]any{"kind": "note", "body": "secret remark"})
	post(ct.agent, conv, map[string]any{"kind": "message", "body": "unsent words", "draft": true})
	gone := post(ct.agent, conv, map[string]any{"kind": "message", "body": "a password"})
	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+gone+"/redact", nil)

	if r := ct.agent.expect(http.StatusAccepted, "POST", path, nil); r.str("to") != addr {
		t.Fatalf("answer: %s", r.raw)
	}
	if n := h.runTranscripts(ct.ws); n != 1 {
		t.Fatalf("%d transcripts queued", n)
	}
	sent, m := h.lastTranscript()
	if len(sent.to) != 1 || sent.to[0] != addr {
		t.Fatalf("sent to %v", sent.to)
	}
	_, parsed := h.smtp.last(t)
	if parsed.Header.Get("Auto-Submitted") != "auto-generated" || !strings.Contains(parsed.Header.Get("Reply-To"), support) {
		t.Fatalf("headers: %v", parsed.Header)
	}
	for _, want := range []string{"Jane Doe", "Where is my parcel?", "It left yesterday."} {
		if !strings.Contains(m.Text, want) {
			t.Fatalf("%q is missing: %s", want, m.Text)
		}
	}
	for _, never := range []string{"secret remark", "unsent words", "a password"} {
		if bytes.Contains(sent.raw, []byte(never)) || strings.Contains(m.Text, never) || strings.Contains(m.HTML, never) {
			t.Fatalf("%q went out: %s", never, m.Text)
		}
	}
	if ev := eventOf(ct.agent, conv, "transcript_sent"); ev == nil || ev["email"] != addr {
		t.Fatalf("timeline: %v", ev)
	}
	for _, it := range messages(ct.agent, conv) {
		if it["kind"] == "event" && it["email"] != nil {
			t.Fatalf("the event shows its mail: %v", it)
		}
	}
	if public := string(cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).raw); strings.Contains(public, "transcript_sent") {
		t.Fatalf("the visitor sees the event: %s", public)
	}
	entry := oneAudit(t, auditLog(t, ct.owner, ""), "conversation.transcript_sent")
	if d := detailsOf(entry); targetOf(entry)["id"] != conv || d["inbox_id"] != ct.chatInbox || len(d) != 1 {
		t.Fatalf("audit: %v", entry)
	}

	answer := h.ingest(support, buildMail(mailOpts{from: addr, to: support, subject: "Re: transcript", messageID: newMessageID(), body: "Thank you!",
		headers: map[string]string{"In-Reply-To": parsed.Header.Get("Message-Id")}}), nil)
	if answer.str("conversation_id") != conv {
		t.Fatalf("the answer went to %v", answer.body)
	}

	for range 2 {
		ct.agent.expect(http.StatusAccepted, "POST", path, map[string]any{"to": strings.ToUpper(addr)})
	}
	r := ct.agent.do("POST", path, nil)
	refused(t, r, http.StatusTooManyRequests, "rate_limited", "")
	if r.header.Get("Retry-After") == "" {
		t.Fatal("no Retry-After")
	}
	if n := h.runTranscripts(ct.ws); n != 2 {
		t.Fatalf("%d transcripts queued, want 2", n)
	}
	h.clock.Advance(time.Hour + time.Second)

	key := ct.apiKey(h)
	refused(t, key.do("POST", path, nil), http.StatusForbidden, "bot_sending_disabled", "")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	key.expect(http.StatusAccepted, "POST", path, nil)
	h.runTranscripts(ct.ws)
	reader := h.client()
	reader.bearer = ct.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "reader", "scopes": []string{"conversations:read"}}).str("secret")
	refused(t, reader.do("POST", path, nil), http.StatusForbidden, "insufficient_scope", "")

	_, last := h.smtp.last(t)
	h.ingestFrom(support, "", dsnMail(support, strings.Trim(last.Header.Get("Message-Id"), "<>"), addr, "5.1.1"), nil)
	refused(t, ct.agent.do("POST", path, nil), http.StatusConflict, "suppressed", "mail to this address bounced or was reported as spam")
	for _, it := range messages(ct.agent, conv) {
		if it["kind"] == "event" && it["delivery"] != nil {
			t.Fatalf("a bounce marked the event: %v", it)
		}
	}

	anon := ct.session(h, map[string]any{})
	refused(t, ct.agent.do("POST", "/v1/conversations/"+anon.start("hello")+"/transcript", nil), http.StatusConflict, "no_contact_address", "the contact has no e-mail address")
	empty := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Empty", "emails": []string{unique("empty") + "@example.com"}}).str("id")
	blank := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": ct.chatInbox, "contact_id": empty, "subject": "Help"}).str("id")
	refused(t, ct.agent.do("POST", "/v1/conversations/"+blank+"/transcript", nil), http.StatusConflict, "transcript_empty", "there is nothing to send yet")
}

func TestTranscriptContent(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"timezone": "Europe/Istanbul"})
	addr := unique("ali") + "@example.com"
	cs := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": unique("user"), "email": addr, "email_verified": true, "locale": "tr"})})
	conv := cs.start("first of all")
	start := h.clock.Now()
	if _, err := h.st.Pool.Exec(context.Background(), `INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, body, created_at)
		SELECT gen_random_uuid(), $1, $2, 'message', 'out', 'system', 'line ' || n || '.', $3::timestamptz + n * interval '1 second' FROM generate_series(1, 200) n`,
		ct.ws, conv, start); err != nil {
		t.Fatal(err)
	}
	h.clock.Advance(time.Hour)
	cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", nil)
	h.clock.Advance(time.Second)
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "after the request", "client_id": unique("c")})
	h.runTranscripts(ct.ws)
	_, m := h.lastTranscript()
	if !strings.Contains(m.Text, "line 1.") || !strings.Contains(m.Text, "line 200.") || strings.Contains(m.Text, "first of all") || strings.Contains(m.Text, "after the request") {
		t.Fatalf("not the latest 200 up to the request: %s", m.Text)
	}
	zone, _ := time.LoadLocation("Europe/Istanbul")
	for _, want := range []string{"Europe/Istanbul", start.Add(time.Second).In(zone).Format("2006-01-02 15:04"), "Yalnızca en son mesajlar"} {
		if !strings.Contains(m.Text, want) {
			t.Fatalf("%q is missing: %.600s", want, m.Text)
		}
	}
	number := fmt.Sprint("#", ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["number"])
	if !strings.Contains(m.Subject, number) {
		t.Fatalf("subject %q without %s", m.Subject, number)
	}
}

func TestTranscriptLeavesOutMailTheContactWasNotOn(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("corp") + ".example"
	jane, bob, first := "jane@"+d, "bob@"+d, newMessageID()
	conv := h.ingest(et.address, buildMail(mailOpts{from: jane, to: et.address, subject: "Offer", messageID: first, body: "Can we meet?",
		headers: map[string]string{"Cc": bob, "Authentication-Results": dmarcPass(d)}}), nil).str("conversation_id")
	h.clock.Advance(time.Second)
	if got := h.ingest(et.address, buildMail(mailOpts{from: bob, to: et.address, subject: "Re: Offer", messageID: newMessageID(), body: "Between us, do not agree.",
		headers: map[string]string{"In-Reply-To": "<" + first + ">", "Authentication-Results": dmarcPass(d)}}), nil).str("conversation_id"); got != conv {
		t.Fatalf("the participant's answer went to %s", got)
	}
	et.owner.expect(http.StatusAccepted, "POST", "/v1/conversations/"+conv+"/transcript", nil)
	h.runTranscripts(et.ws)
	sent, m := h.lastTranscript()
	if sent.to[0] != jane || !strings.Contains(m.Text, "Can we meet?") || strings.Contains(m.Text, "Between us") {
		t.Fatalf("to %v: %s", sent.to, m.Text)
	}
	h.clock.Advance(time.Second)
	id := post(et.owner, conv, map[string]any{"kind": "message", "body": "Tuesday?"})
	h.sendQueued(t, et.ws, id)
	if _, reply := h.smtp.last(t); reply.Header.Get("In-Reply-To") == "<"+m.MessageID+">" {
		t.Fatal("a reply answers the transcript")
	}
}

func TestClientTranscript(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	on := func(cs contactSession) any {
		return cs.expect(http.StatusOK, "GET", "/client/v1/session", nil).body["inbox"].(map[string]any)["chat"].(map[string]any)["transcript"]
	}
	addr := unique("jane") + "@example.com"
	cs := verified(ct, h, addr, "Jane Doe")
	conv := cs.start("Where is my parcel?")
	path := "/client/v1/conversations/" + conv + "/transcript"
	if on(cs) != false {
		t.Fatal("transcripts are offered without an e-mail channel")
	}
	refused(t, cs.do("POST", path, nil), http.StatusConflict, "no_email_channel", "")
	ct.mailChannel()
	if on(cs) != true {
		t.Fatal("transcripts are not offered")
	}
	if r := cs.expect(http.StatusAccepted, "POST", path, nil); r.str("state") != "sent" {
		t.Fatalf("verified address: %s", r.raw)
	}
	h.runTranscripts(ct.ws)
	if sent, m := h.lastTranscript(); sent.to[0] != addr || !strings.Contains(m.Text, "Where is my parcel?") {
		t.Fatalf("to %v: %s", sent.to, m.Text)
	}
	if ev := eventOf(ct.owner, conv, "transcript_sent"); ev == nil || ev["email"] != addr {
		t.Fatalf("timeline: %v", ev)
	}
	if n := len(auditOf(auditLog(t, ct.owner, ""), "conversation.transcript_sent")); n != 0 {
		t.Fatalf("%d audit entries for a visitor", n)
	}

	stranger := ct.session(h, map[string]any{})
	own := stranger.start("hello there")
	refused(t, stranger.do("POST", path, map[string]any{"email": addr}), http.StatusNotFound, "not_found", "")
	other := newChatTeam(t, h, "live", true)
	refused(t, other.session(h, map[string]any{}).do("POST", path, nil), http.StatusNotFound, "not_found", "")
	ownPath := "/client/v1/conversations/" + own + "/transcript"
	refused(t, stranger.do("POST", ownPath, nil), http.StatusConflict, "no_contact_address", "the contact has no e-mail address")
	refused(t, stranger.do("POST", ownPath, map[string]any{"email": "nonsense"}), http.StatusBadRequest, "validation_failed", "")

	before := h.smtp.count()
	if r := stranger.expect(http.StatusAccepted, "POST", ownPath, map[string]any{"email": addr}); r.str("state") != "confirm_email" {
		t.Fatalf("another contact's address: %s", r.raw)
	}
	complained := unique("spam") + "@example.com"
	h.suppress(ct.ws, complained, "complaint")
	if r := stranger.expect(http.StatusAccepted, "POST", ownPath, map[string]any{"email": complained}); r.str("state") != "confirm_email" {
		t.Fatalf("a suppressed unverified address: %s", r.raw)
	}
	typed := unique("visitor") + "@example.com"
	if r := stranger.expect(http.StatusAccepted, "POST", ownPath, map[string]any{"email": typed}); r.str("state") != "confirm_email" {
		t.Fatalf("unverified address: %s", r.raw)
	}
	r := stranger.do("POST", ownPath, map[string]any{"email": typed})
	refused(t, r, http.StatusTooManyRequests, "rate_limited", "")
	if r.header.Get("Retry-After") == "" {
		t.Fatal("no Retry-After")
	}
	link := confirmLink(t, h.mail.wait(t, typed, 1)[0].Text)
	if len(h.mail.to(addr)) != 0 || len(h.mail.to(complained)) != 0 || h.runTranscripts(ct.ws) != 0 || h.smtp.count() != before || eventOf(ct.owner, own, "transcript_sent") != nil {
		t.Fatal("something went to an unverified address before it was confirmed")
	}
	confirmTypedEmail(t, h, link)
	if n := h.runTranscripts(ct.ws); n != 1 {
		t.Fatalf("%d transcripts after the confirmation", n)
	}
	if sent, m := h.lastTranscript(); sent.to[0] != typed || !strings.Contains(m.Text, "hello there") {
		t.Fatalf("to %v: %s", sent.to, m.Text)
	}
	if ev := eventOf(ct.owner, own, "transcript_sent"); ev == nil || ev["email"] != typed {
		t.Fatalf("timeline: %v", ev)
	}

	h.suppress(ct.ws, addr, "bounce")
	refused(t, cs.do("POST", path, nil), http.StatusConflict, "suppressed", "")
}

func TestTranscriptAfterMergeAndLimits(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	cs := ct.session(h, map[string]any{})
	a, b := cs.start("first question"), cs.start("second question")
	typed := unique("visitor") + "@example.com"
	send := func(conv string) response {
		return cs.do("POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": typed})
	}
	if r := send(a); r.status != http.StatusAccepted {
		t.Fatalf("%d %s", r.status, r.raw)
	}
	cs.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": typed})
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+b+"/merge", map[string]any{"source_ids": []string{a}})
	links := h.mail.wait(t, typed, 2)
	confirmTypedEmail(t, h, confirmLink(t, links[1].Text))
	if n := h.runTranscripts(ct.ws); n != 1 {
		t.Fatalf("%d transcripts after confirming with the later link", n)
	}
	if _, m := h.lastTranscript(); !strings.Contains(m.Text, "first question") || !strings.Contains(m.Text, "second question") {
		t.Fatalf("after a merge: %s", m.Text)
	}
	c := cs.start("third question")
	for i, conv := range []string{b, b, c, c} {
		if r := send(conv); r.status != http.StatusAccepted {
			t.Fatalf("request %d: %d %s", i, r.status, r.raw)
		}
	}
	refused(t, send(c), http.StatusTooManyRequests, "rate_limited", "")
	h.clock.Advance(24*time.Hour + time.Second)
	if r := send(c); r.status != http.StatusAccepted {
		t.Fatalf("the next day: %d %s", r.status, r.raw)
	}
	last := h.smtp.count()
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+c, nil)
	h.runTranscripts(ct.ws)
	if h.smtp.count() != last+2 {
		t.Fatalf("%d mails, want the 2 of the conversation outside the trash", h.smtp.count()-last)
	}
}

func TestTranscriptsOfTwoConversationsWaitForOneAddress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	cs := ct.session(h, map[string]any{})
	a, b := cs.start("first question"), cs.start("second question")
	typed := unique("visitor") + "@example.com"
	for _, conv := range []string{a, a, a, b} {
		if r := cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": typed}); r.str("state") != "confirm_email" {
			t.Fatalf("state: %s", r.raw)
		}
	}
	links := h.mail.wait(t, typed, 3)
	confirmTypedEmail(t, h, confirmLink(t, links[0].Text))
	if n := h.runTranscripts(ct.ws); n != 2 {
		t.Fatalf("%d transcripts, want one of each conversation", n)
	}
	for _, conv := range []string{a, b} {
		if ev := eventOf(ct.owner, conv, "transcript_sent"); ev == nil || ev["email"] != typed {
			t.Fatalf("timeline of %s: %v", conv, ev)
		}
	}
}

func TestConfirmedTranscriptRunTwiceSendsOne(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	cs := ct.session(h, map[string]any{})
	conv := cs.start("a question")
	typed := unique("visitor") + "@example.com"
	cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": typed})
	confirmTypedEmail(t, h, confirmLink(t, h.mail.wait(t, typed, 1)[0].Text))
	queued := h.jobs("confirmed_transcript", ct.ws)
	if len(queued) != 1 {
		t.Fatalf("%d jobs", len(queued))
	}
	var a api.ConfirmedTranscriptArgs
	if err := json.Unmarshal(queued[0].args, &a); err != nil {
		t.Fatal(err)
	}
	if err := h.srv.QueueConfirmedTranscript(t.Context(), a); err != nil {
		t.Fatal(err)
	}
	if n := h.runTranscripts(ct.ws); n != 1 {
		t.Fatalf("%d mails after a second run", n)
	}
	if n := h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND event ->> 'type' = 'transcript_sent'", conv); n != 1 {
		t.Fatalf("%d events", n)
	}
}

func TestConfirmedTranscriptOfAConversationMergedMeanwhile(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	cs := ct.session(h, map[string]any{})
	from, to := cs.start("first question"), cs.start("second question")
	typed := unique("visitor") + "@example.com"
	cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+from+"/transcript", map[string]any{"email": typed})
	confirmTypedEmail(t, h, confirmLink(t, h.mail.wait(t, typed, 1)[0].Text))
	queued := h.jobs("confirmed_transcript", ct.ws)
	if len(queued) != 1 {
		t.Fatalf("%d jobs", len(queued))
	}
	var a api.ConfirmedTranscriptArgs
	if err := json.Unmarshal(queued[0].args, &a); err != nil {
		t.Fatal(err)
	}
	h.dropJob(queued[0].id)
	tx := h.begin()
	execTx(t, tx, "hold the conversation", "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ct.ws, from)
	var queueErr error
	done := behind(h, tx, func() response {
		queueErr = h.srv.QueueConfirmedTranscript(context.Background(), a)
		return response{}
	})
	execTx(t, tx, "redirect", "INSERT INTO conversation_redirects (from_id, workspace_id, to_id, created_at) VALUES ($2, $1, $3, now())", ct.ws, from, to)
	execTx(t, tx, "take the source away", "DELETE FROM conversations WHERE workspace_id = $1 AND id = $2", ct.ws, from)
	commitTx(t, tx)
	if <-done; queueErr != nil {
		t.Fatal(queueErr)
	}
	if n := h.runTranscripts(ct.ws); n != 1 {
		t.Fatalf("%d transcripts", n)
	}
	if sent, m := h.lastTranscript(); !slices.Equal(sent.to, []string{typed}) || !strings.Contains(m.Text, "second question") {
		t.Fatalf("to %v: %s", sent.to, m.Text)
	}
}

func TestTranscriptJobRunTwiceMailsOnce(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	for _, relay := range []string{"", "relay-id@mail.example.com"} {
		h.smtp.mu.Lock()
		h.smtp.relay = relay
		h.smtp.mu.Unlock()
		cs := verified(ct, h, unique("visitor")+"@example.com", "Ada")
		conv := cs.start("a question")
		cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{})
		queued := h.jobs("transcript_mail", ct.ws)
		if len(queued) != 1 {
			t.Fatalf("%d jobs", len(queued))
		}
		var a api.TranscriptArgs
		if err := json.Unmarshal(queued[0].args, &a); err != nil {
			t.Fatal(err)
		}
		before := h.smtp.count()
		for range 2 {
			if err := h.srv.SendTranscript(t.Context(), a, false); err != nil {
				t.Fatal(err)
			}
		}
		h.dropJob(queued[0].id)
		if n := h.smtp.count() - before; n != 1 {
			t.Errorf("relay id %q: %d mails", relay, n)
		}
	}
}

// A message locks its conversation and then the contact who wrote it.
func TestTranscriptsDoNotHoldTheContactWhileTheyWaitForTheConversation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	ctx := context.Background()
	known := verified(ct, h, unique("jane")+"@example.com", "Jane")
	stranger := ct.session(h, map[string]any{})
	own, waiting := known.start("mine"), stranger.start("hello")
	typed := unique("visitor") + "@example.com"
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = ANY($2::uuid[]) FOR UPDATE", ct.ws, []string{own, waiting}); err != nil {
		t.Fatal(err)
	}

	confirmed := make(chan struct{})
	go func() {
		defer close(confirmed)
		if r := stranger.do("POST", "/client/v1/conversations/"+waiting+"/transcript", map[string]any{"email": typed}); r.status != http.StatusAccepted {
			t.Errorf("asking for a confirmation: %d %s", r.status, r.raw)
			return
		}
		if status, page := confirmStatus(t, h, "POST", confirmLink(t, h.mail.wait(t, typed, 1)[0].Text)); status != http.StatusOK {
			t.Errorf("confirming: %d %s", status, page)
		}
	}()
	select {
	case <-confirmed:
	case <-time.After(10 * time.Second):
		t.Fatal("confirming an address waits for the conversation")
	}

	done := make(chan response, 1)
	go func() { done <- known.do("POST", "/client/v1/conversations/"+own+"/transcript", nil) }()
	blocked := false
	for range 200 {
		if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&blocked); err != nil {
			t.Fatal(err)
		}
		if blocked {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !blocked {
		t.Fatal("the transcript does not wait for the conversation")
	}
	if _, err := tx.Exec(ctx, "SELECT 1 FROM contacts WHERE workspace_id = $1 AND id = $2 FOR NO KEY UPDATE NOWAIT", ct.ws, known.contactID); err != nil {
		t.Fatalf("the transcript holds the contact while it waits for the conversation: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusAccepted || r.str("state") != "sent" {
		t.Fatalf("transcript: %d %s", r.status, r.raw)
	}
	if n := h.runTranscripts(ct.ws); n != 2 {
		t.Fatalf("%d transcripts, want 2", n)
	}
}

func TestTranscriptSetting(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	path := "/v1/channels/" + ct.channel
	patch := func(fields map[string]any) any {
		t.Helper()
		chat := map[string]any{"allowed_origins": []string{ct.origin}, "allow_anonymous": true}
		for k, v := range fields {
			chat[k] = v
		}
		return ct.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"chat": chat}).body["chat"].(map[string]any)["transcript"]
	}
	offered := func() any {
		c := h.client()
		c.origin = ct.origin
		return c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body["chat"].(map[string]any)["transcript"]
	}
	if v := ct.owner.expect(http.StatusOK, "GET", path, nil).body["chat"].(map[string]any)["transcript"]; v != true || offered() != true {
		t.Fatalf("default: %v, offered %v", v, offered())
	}
	cs := ct.session(h, map[string]any{})
	conv := cs.start("hello")
	typed := unique("visitor") + "@example.com"
	cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": typed})
	if v := patch(map[string]any{"transcript": false}); v != false || offered() != false {
		t.Fatalf("off: %v, offered %v", v, offered())
	}
	if v := patch(map[string]any{"greeting": "Hello"}); v != false {
		t.Fatalf("absent does not keep it: %v", v)
	}
	refused(t, cs.do("POST", "/client/v1/conversations/"+conv+"/transcript", nil), http.StatusForbidden, "forbidden", "transcripts are off")
	confirmTypedEmail(t, h, confirmLink(t, h.mail.wait(t, typed, 1)[0].Text))
	if n := h.runTranscripts(ct.ws); n != 0 {
		t.Fatalf("%d transcripts after they were turned off", n)
	}

	mcp := h.mcpSession(h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read", "inboxes:manage"}))
	up, errText := callTool(t, mcp, "update_chat_channel", map[string]any{"channel_id": ct.channel, "greeting": "Welcome"})
	if errText != "" || up["transcript"] != false {
		t.Fatalf("update_chat_channel without it: %v %s", up, errText)
	}
	if up, errText = callTool(t, mcp, "update_chat_channel", map[string]any{"channel_id": ct.channel, "transcript": true}); errText != "" || up["transcript"] != true {
		t.Fatalf("update_chat_channel: %v %s", up, errText)
	}
	for want, args := range map[bool]map[string]any{true: {}, false: {"transcript": false}} {
		args["inbox_id"], args["name"], args["origins"] = ct.chatInbox, "Docs", []string{"https://docs.example"}
		if ch, errText := callTool(t, mcp, "create_chat_channel", args); errText != "" || ch["transcript"] != want {
			t.Fatalf("create_chat_channel: %v %s, want %v", ch, errText, want)
		}
	}

	app := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "app", "name": "App", "app": map[string]any{"allow_anonymous": true}})
	c := h.client()
	r := c.expect(http.StatusCreated, "POST", "/client/v1/session", map[string]any{"channel_key": app.body["app"].(map[string]any)["public_key"]})
	if v := r.body["inbox"].(map[string]any)["chat"].(map[string]any)["transcript"]; v != false {
		t.Fatalf("an app channel offers transcripts: %v", v)
	}
	c.bearer = r.str("token")
	started := c.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "hi", "client_id": unique("c")})
	refused(t, c.do("POST", "/client/v1/conversations/"+started.body["conversation"].(map[string]any)["id"].(string)+"/transcript", nil), http.StatusForbidden, "forbidden", "transcripts are off")
}

func TestTranscriptScrubbedAddress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	addr := unique("jane") + "@example.com"
	cs := verified(ct, h, addr, "Jane")
	conv := cs.start("hello")
	ct.owner.expect(http.StatusAccepted, "POST", "/v1/conversations/"+conv+"/transcript", nil)
	if err := h.st.ScrubTranscriptAddresses(context.Background(), store.ScrubTranscriptAddressesParams{WorkspaceID: uuid.MustParse(ct.ws), Emails: []string{addr}}); err != nil {
		t.Fatal(err)
	}
	if ev := eventOf(ct.owner, conv, "transcript_sent"); ev == nil || ev["email"] != nil {
		t.Fatalf("scrubbed event: %v", ev)
	}
}
