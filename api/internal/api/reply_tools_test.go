package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/textproto"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jhillyerd/enmime/v2"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/email"
)

var pngPicture = []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89")

func (et emailTeam) open(h *harness, from, body string, headers map[string]string) string {
	h.t.Helper()
	r := h.ingest(et.address, buildMail(mailOpts{from: from, to: et.address, subject: "Question", messageID: newMessageID(), body: body, headers: headers}), nil)
	if r.status != http.StatusAccepted {
		h.t.Fatalf("ingest: %d %v", r.status, r.body)
	}
	return r.str("conversation_id")
}

func (et emailTeam) mailOf(id string) map[string]any {
	return et.owner.expect(http.StatusOK, "GET", "/v1/messages/"+id+"/email", nil).body
}

func asJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func (h *harness) failing(t *testing.T, ws, id string) {
	t.Helper()
	h.smtp.mu.Lock()
	h.smtp.fail = &email.PermanentError{Err: &textproto.Error{Code: 550, Msg: "refused"}}
	h.smtp.mu.Unlock()
	h.sendQueued(t, ws, id)
	h.smtp.mu.Lock()
	h.smtp.fail = nil
	h.smtp.mu.Unlock()
}

func TestReplyToIsShownOnly(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, true)
	for name, c := range map[string]struct{ header, want string }{
		"another address": {"Other <Other@Example.org>", "other@example.org"},
		"the sender":      {"person@example.net", ""},
		"two addresses":   {"a@example.org, b@example.org", ""},
		"our own address": {et.address, ""},
		"not plain":       {`"a b"@example.org`, ""},
		"none":            {"", ""},
	} {
		headers := map[string]string{}
		if c.header != "" {
			headers["Reply-To"] = c.header
		}
		conv := et.open(h, "person@example.net", "Hi", headers)
		got, _ := messages(et.owner, conv)[0]["email"].(map[string]any)["reply_to"].(string)
		if got != c.want {
			t.Errorf("%s: reply_to %q, want %q", name, got, c.want)
		}
	}

	conv := et.open(h, "auto@example.net", "Hi", map[string]string{"Reply-To": "victim@example.org", "Authentication-Results": dmarcPass("example.net")})
	et.answer(t, h, conv, "A member's answer without to.", nil)
	if sent, _ := h.smtp.last(t); !slices.Equal(sent.to, []string{"auto@example.net"}) {
		t.Fatalf("went to %v", sent.to)
	}
	if n := h.count("SELECT count(*) FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND 'victim@example.org' = ANY(to_addresses || cc_addresses || bcc_addresses)", et.ws); n != 0 {
		t.Fatal("mail went to an address a sender only claimed")
	}
	if n := h.count("SELECT count(*) FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND auto", et.ws); n == 0 {
		t.Fatal("no automatic reply was sent, so nothing was proved")
	}
}

func TestReplyToAnotherAddress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("to") + ".example.org"
	conv := et.open(h, "asker@example.net", "The first question.", nil)
	path := "/v1/conversations/" + conv + "/messages"
	contact := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")

	for name, in := range map[string]map[string]any{
		"two":  {"kind": "message", "body": "x", "to": []string{"a@" + d, "b@" + d}},
		"none": {"kind": "message", "body": "x", "to": []string{}},
		"ours": {"kind": "message", "body": "x", "to": []string{et.address}},
		"note": {"kind": "note", "body": "x", "to": []string{"a@" + d}},
	} {
		if r := et.owner.do("POST", path, in); r.status != http.StatusBadRequest || r.str("code") != "validation_failed" {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	key := h.client()
	key.bearer = et.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "Site", "scopes": []string{"messages:write"}}).str("secret")
	key.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"kind": "message", "direction": "in", "body": "x", "to": []string{"a@" + d}})
	chat := et.conversation(et.owner)
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/"+chat+"/messages", map[string]any{"kind": "message", "body": "x", "to": []string{"a@" + d}})
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/"+chat+"/messages", map[string]any{"kind": "message", "body": "x", "draft": true, "to": []string{"a@" + d}})

	text, _ := et.answer(t, h, conv, "To your colleague.", map[string]any{"to": []string{"Colleague@" + d}})
	sent, parsed := h.smtp.last(t)
	if !slices.Equal(sent.to, []string{"colleague@" + d}) || strings.Contains(parsed.Header.Get("To"), "Customer") || parsed.Header.Get("Cc") != "" {
		t.Fatalf("envelope %v To %q Cc %q", sent.to, parsed.Header.Get("To"), parsed.Header.Get("Cc"))
	}
	if !strings.Contains(text, "To your colleague.") {
		t.Fatalf("text: %s", text)
	}
	if got := participantEmails(t, et.owner, conv); !slices.Equal(got, []string{"colleague@" + d}) || participantStatus(t, et.owner, conv, "colleague@"+d) != "active" {
		t.Fatalf("participants %v", got)
	}
	if got := strs(et.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+contact, nil).body["emails"]); !slices.Equal(got, []string{"asker@example.net"}) {
		t.Fatalf("the contact's addresses changed: %v", got)
	}

	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO email_suppressions (workspace_id, email, reason, created_at) VALUES ($1, $2, 'bounce', now())", et.ws, "gone@"+d); err != nil {
		t.Fatal(err)
	}
	et.owner.expectProblem(http.StatusConflict, "email_undeliverable", "POST", path, map[string]any{"kind": "message", "body": "x", "to": []string{"gone@" + d}})

	et.answer(t, h, conv, "To yourself.", map[string]any{"to": []string{"asker@example.net"}, "cc": []string{}})
	if got := participantEmails(t, et.owner, conv); slices.Contains(got, "asker@example.net") {
		t.Fatalf("the contact became a participant: %v", got)
	}
}

func TestChangedToIsAQuoteRecipient(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("quote") + ".example.org"
	cust, partner := "cust@"+d, "partner@"+d
	to := func(addr string, cc ...string) map[string]any {
		return map[string]any{"to": []string{addr}, "cc": append([]string{}, cc...)}
	}
	conv := et.open(h, cust, "my private question", map[string]string{"Reply-To": "other@" + d, "Cc": partner, "Authentication-Results": dmarcPass(d)})
	et.answer(t, h, conv, "Only for the customer.", map[string]any{"cc": []string{}})
	all := []string{"my private question", "Only for the customer."}

	text, html := et.answer(t, h, conv, "First to a new person.", to("new@"+d))
	wantQuotes(t, text, html, nil, append([]string{"gmail_quote"}, all...))
	text, html = et.answer(t, h, conv, "First to the Reply-To.", to("other@"+d))
	wantQuotes(t, text, html, nil, append([]string{"gmail_quote", "First to a new person."}, all...))
	text, html = et.answer(t, h, conv, "Third person, customer in Cc.", to("third@"+d, cust))
	wantQuotes(t, text, html, nil, append([]string{"gmail_quote"}, all...))

	text, html = et.answer(t, h, conv, "Second to the new person.", to("new@"+d))
	wantQuotes(t, text, html, []string{"First to a new person."}, append([]string{"First to the Reply-To.", "Third person"}, all...))
	text, html = et.answer(t, h, conv, "Second to the Reply-To.", to("other@"+d))
	wantQuotes(t, text, html, []string{"First to the Reply-To."}, append([]string{"to a new person", "to the new person"}, all...))

	text, html = et.answer(t, h, conv, "To the partner.", to(partner))
	wantQuotes(t, text, html, []string{"my private question"}, []string{"Only for the customer.", "new person", "Reply-To"})
	text, html = et.answer(t, h, conv, "Customer again.", to(cust))
	wantQuotes(t, text, html, all, []string{"To the partner.", "new person", "to the Reply-To"})
	text, html = et.answer(t, h, conv, "With somebody new.", to(cust, "added@"+d))
	wantQuotes(t, text, html, append([]string{"Customer again."}, all...), []string{"To the partner.", "to the Reply-To"})
}

func TestReplyDraftKeepsItsTo(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("draft") + ".example.org"
	conv := et.open(h, "drafted@example.net", "Hi", nil)
	draft := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "Later.", "draft": true, "to": []string{"first@" + d}})
	id := draft.str("id")
	if draft.str("draft_to_address") != "first@"+d {
		t.Fatalf("draft: %s", draft.raw)
	}
	if r := et.owner.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"to": []string{}}); r.body["draft_to_address"] != nil {
		t.Fatalf("cleared: %s", r.raw)
	}
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/messages/"+id, map[string]any{"to": []string{"a@" + d, "b@" + d}})
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/messages/"+id, map[string]any{"to": []string{et.address}})
	at := h.clock.Now().Add(time.Hour)
	if r := et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", map[string]any{"send_at": at, "to": []string{"second@" + d}}); r.str("draft_to_address") != "second@"+d {
		t.Fatalf("scheduled: %s", r.raw)
	}
	h.clock.Advance(time.Hour)
	if err := h.srv.SendScheduled(context.Background(), h.scheduledJob(t, et.ws, id), true); err != nil {
		t.Fatal(err)
	}
	h.sendQueued(t, et.ws, id)
	if sent, _ := h.smtp.last(t); !slices.Equal(sent.to, []string{"second@" + d}) {
		t.Fatalf("scheduled send went to %v", sent.to)
	}
	if m := lastOf(messages(et.owner, conv), "message"); m["draft_to_address"] != nil || participantStatus(t, et.owner, conv, "second@"+d) != "active" {
		t.Fatalf("after the send: %v", m)
	}

	other := et.open(h, "erased@"+d, "I will be deleted", nil)
	otherContact := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+other, nil).str("contact_id")
	kept := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "x", "draft": true, "to": []string{"erased@" + d}}).str("id")
	et.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+otherContact, nil)
	et.owner.expectProblem(http.StatusConflict, "no_recipient", "POST", "/v1/messages/"+kept+"/send", nil)
}

func TestMCPReplyTo(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("mcp") + ".example.org"
	conv := et.open(h, "mcp@example.net", "Hi", map[string]string{"Reply-To": "claimed@" + d})
	et.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	cs := h.mcpSession(h.oauthToken(et.owner, et.ws, "Client", testOrigin+"/mcp", []string{"conversations:read", "conversations:write", "messages:write", "drafts:send"}))
	got, errText := callTool(t, cs, "get_conversation", map[string]any{"conversation_id": conv})
	if errText != "" || !strings.Contains(asJSON(t, got), `"reply_to":"claimed@`+d) {
		t.Fatalf("get_conversation: %v %s", got, errText)
	}
	if _, errText := callTool(t, cs, "send_reply", map[string]any{"conversation_id": conv, "body": "Sent", "to": "named@" + d}); errText != "" {
		t.Fatal(errText)
	}
	if n := h.count("SELECT count(*) FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND to_addresses = ARRAY[$2]", et.ws, "named@"+d); n != 1 {
		t.Fatal("send_reply ignored to")
	}
	if _, errText := callTool(t, cs, "send_reply", map[string]any{"conversation_id": conv, "body": "Sent", "to": et.address}); errText == "" {
		t.Fatal("send_reply to our own address went through")
	}
	if out, errText := callTool(t, cs, "draft_reply", map[string]any{"conversation_id": conv, "body": "Draft", "to": "named@" + d}); errText != "" || !strings.Contains(asJSON(t, out), `"to":"named@`+d) {
		t.Fatalf("draft_reply: %v %s", out, errText)
	}
}

func TestRetryReply(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	stranger := newEmailTeam(t, h, false)
	rcpt := unique("retry") + "@example.net"
	conv := et.open(h, rcpt, "Please answer.", nil)
	path := "/v1/conversations/" + conv + "/messages"
	res := et.owner.upload(path, map[string]string{"kind": "message", "body": "With a file.", "cc": "copied@example.org", "bcc": "hidden@example.org"}, []file{{"terms.txt", "text/plain", []byte("the terms")}})
	if res.status != http.StatusCreated {
		t.Fatalf("%d %s", res.status, res.raw)
	}
	id := res.str("id")
	retry := "/v1/messages/" + id + "/retry"
	et.owner.expectProblem(http.StatusConflict, "not_failed", "POST", retry, nil)
	h.failing(t, et.ws, id)
	first := et.mailOf(id)["message_id"]
	stranger.owner.expectProblem(http.StatusNotFound, "not_found", "POST", retry, nil)

	var wg sync.WaitGroup
	codes := make([]int, 4)
	for i := range codes {
		wg.Go(func() { codes[i] = et.owner.do("POST", retry, nil).status })
	}
	wg.Wait()
	slices.Sort(codes)
	if !slices.Equal(codes, []int{200, 409, 409, 409}) {
		t.Fatalf("four retries at once: %v", codes)
	}
	if jobs := h.count("SELECT count(*) FROM river_job WHERE kind = 'email_send' AND args->>'message_id' = $1", id); jobs != 2 {
		t.Fatalf("%d send jobs", jobs)
	}
	before := h.smtp.count()
	h.sendQueued(t, et.ws, id)
	sent, parsed := h.smtp.last(t)
	slices.Sort(sent.to)
	if h.smtp.count() != before+1 || !slices.Equal(sent.to, []string{"copied@example.org", "hidden@example.org", rcpt}) || !bytes.Contains(sent.raw, []byte("terms.txt")) {
		t.Fatalf("sent again to %v", sent.to)
	}
	if now := et.mailOf(id)["message_id"]; now == first || parsed.Header.Get("Message-ID") != "<"+now.(string)+">" {
		t.Fatalf("Message-ID %v, before %v, sent %s", now, first, parsed.Header.Get("Message-ID"))
	}
	if m := lastOf(messages(et.owner, conv), "message"); m["delivery"].(map[string]any)["state"] != "sent" {
		t.Fatalf("delivery: %v", m["delivery"])
	}
	et.owner.expectProblem(http.StatusConflict, "not_failed", "POST", retry, nil)
	note := et.owner.expect(http.StatusCreated, "POST", path, map[string]any{"kind": "note", "body": "n"}).str("id")
	et.owner.expectProblem(http.StatusConflict, "not_failed", "POST", "/v1/messages/"+note+"/retry", nil)
	et.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/messages/"+uuid.New().String()+"/retry", nil)
}

func TestRetryAfterBounce(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	rcpt := unique("gone") + "@example.net"
	conv := et.open(h, rcpt, "Q?", nil)
	id := et.post(h, conv, "A.", nil)
	h.sendQueued(t, et.ws, id)
	h.ingestFrom(et.address, "", dsnMail(et.address, et.mailOf(id)["message_id"].(string), rcpt, "5.1.1"), nil)
	et.owner.expectProblem(http.StatusConflict, "email_undeliverable", "POST", "/v1/messages/"+id+"/retry", nil)
	contact := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")
	et.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+contact, map[string]any{"clear_undeliverable": []string{rcpt}})
	if r := et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/retry", nil); r.body["delivery"].(map[string]any)["state"] != "queued" {
		t.Fatalf("%s", r.raw)
	}
}

func TestRetryAfterBounceLeavesOutTheCopies(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	signer := newSNSSigner(t, h.web)
	rcpt := unique("bounced") + "@example.net"
	conv := et.open(h, rcpt, "Q?", nil)
	contact := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")
	copies := map[string]any{"cc": []string{"copied@example.org"}, "bcc": []string{"hidden@example.org"}}
	everyone := []string{rcpt, "copied@example.org", "hidden@example.org"}
	sentTo := func() []string {
		t.Helper()
		sent, _ := h.smtp.last(t)
		return sent.to
	}

	id := et.post(h, conv, "A.", copies)
	retry := "/v1/messages/" + id + "/retry"
	h.failing(t, et.ws, id)
	et.owner.expect(http.StatusOK, "POST", retry, nil)
	h.sendQueued(t, et.ws, id)
	if got := sentTo(); !slices.Equal(got, everyone) {
		t.Fatalf("after the relay refused it, sent again to %v", got)
	}

	fixture, err := os.ReadFile("../email/testdata/ses_bounce.json")
	if err != nil {
		t.Fatal(err)
	}
	notice := &email.SNSMessage{Type: "Notification", MessageId: unique("m"), TopicArn: testSESTopic, Timestamp: time.Now().UTC().Format(time.RFC3339),
		Message: strings.NewReplacer("{{MESSAGE_ID}}", et.mailOf(id)["message_id"].(string), "{{RECIPIENT}}", rcpt).Replace(string(fixture))}
	if code := h.postSNS(signer.sign(t, notice)); code != http.StatusOK {
		t.Fatalf("bounce notice: %d", code)
	}
	et.owner.expectProblem(http.StatusConflict, "email_undeliverable", "POST", retry, nil)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+contact, map[string]any{"clear_undeliverable": []string{rcpt}})
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO email_suppressions (workspace_id, email, reason, created_at) VALUES ($1, 'copied@example.org', 'bounce', now())", et.ws); err != nil {
		t.Fatal(err)
	}

	r := et.owner.expect(http.StatusOK, "POST", retry, nil)
	if m := r.body["email"].(map[string]any); !slices.Equal(strs(m["cc"]), []string{"copied@example.org"}) || !slices.Equal(strs(m["bcc"]), []string{"hidden@example.org"}) {
		t.Fatalf("the copies are gone from the message: %s", r.raw)
	}
	h.failing(t, et.ws, id)
	et.owner.expect(http.StatusOK, "POST", retry, nil)
	h.sendQueued(t, et.ws, id)
	if got := sentTo(); !slices.Equal(got, []string{rcpt}) {
		t.Fatalf("after a bounce, sent again to %v", got)
	}
}

func TestRetryRefusals(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, true)
	conv := et.open(h, "refused@example.net", "Q?", map[string]string{"Authentication-Results": dmarcPass("example.net")})
	var auto string
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT message_id FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND auto", et.ws).Scan(&auto); err != nil {
		t.Fatal(err)
	}
	h.failing(t, et.ws, auto)
	et.owner.expectProblem(http.StatusConflict, "not_retryable", "POST", "/v1/messages/"+auto+"/retry", nil)

	id := et.post(h, conv, "A.", nil)
	h.failing(t, et.ws, id)
	key := h.client()
	key.bearer = et.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "Reader", "scopes": []string{"conversations:read"}}).str("secret")
	key.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", "/v1/messages/"+id+"/retry", nil)
	writer := h.client()
	writer.bearer = et.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "Writer", "scopes": []string{"messages:write"}}).str("secret")
	writer.expectProblem(http.StatusForbidden, "bot_sending_disabled", "POST", "/v1/messages/"+id+"/retry", nil)

	et.owner.expect(http.StatusOK, "PATCH", "/v1/channels/"+et.channel, map[string]any{"email": map[string]any{"address": et.address}})
	et.owner.expectProblem(http.StatusConflict, "email_not_configured", "POST", "/v1/messages/"+id+"/retry", nil)
}

func TestRetryForward(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	r := h.ingest(et.address, mailWithFile("fwd@example.net", et.address, "Invoice", newMessageID(), "Wrong total.", "invoice.txt", "INVOICE-CONTENT", nil), nil)
	id := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+r.str("conversation_id")+"/forward", map[string]any{"to": []string{"vendor@example.org"}}).str("id")
	h.failing(t, et.ws, id)
	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/retry", nil)
	h.sendQueued(t, et.ws, id)
	if sent, _ := h.smtp.last(t); !slices.Equal(sent.to, []string{"vendor@example.org"}) || !bytes.Contains(sent.raw, []byte("invoice.txt")) {
		t.Fatalf("forward sent again to %v", sent.to)
	}
}

func TestRetryNewMail(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	out := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/mail", map[string]any{"inbox_id": et.inbox, "to": []string{"one@example.org", "two@example.org"}, "subject": "Hello", "body": "New mail."})
	id := out.body["message"].(map[string]any)["id"].(string)
	h.failing(t, et.ws, id)
	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/retry", nil)
	h.sendQueued(t, et.ws, id)
	if sent, parsed := h.smtp.last(t); !slices.Equal(sent.to, []string{"one@example.org", "two@example.org"}) || parsed.Header.Get("Subject") != "Hello" {
		t.Fatalf("new mail sent again to %v", sent.to)
	}
}

func TestMarkdownReply(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := et.open(h, "format@example.net", "Hi", nil)
	path := "/v1/conversations/" + conv + "/messages"
	md := "Hi **Ada**, see [the guide](https://example.com/g).\nSecond line\n\n1. one\n2. two\n\n> quoted `code`\n\n<b>raw</b>"
	m := et.owner.expect(http.StatusCreated, "POST", path, map[string]any{"kind": "message", "format": "markdown", "body": md})
	html := m.str("html")
	if m.str("format") != "markdown" || !strings.Contains(html, "<strong>Ada</strong>") || !strings.Contains(html, "<ol>") || strings.Contains(html, "<b>") {
		t.Fatalf("%s", m.raw)
	}
	if want := "Hi Ada, see the guide <https://example.com/g>.\nSecond line\n\n1. one\n2. two\n\n> quoted code\n\n<b>raw</b>"; m.str("body") != want {
		t.Fatalf("plain text:\n%s\nwant\n%s", m.str("body"), want)
	}
	h.sendQueued(t, et.ws, m.str("id"))
	text, sentHTML := h.sentParts(t)
	if !strings.Contains(sentHTML, "<strong>Ada</strong>") || strings.Contains(text, "**") {
		t.Fatalf("sent:\n%s\n%s", text, sentHTML)
	}

	plain := et.owner.expect(http.StatusCreated, "POST", path, map[string]any{"kind": "message", "body": "**not** formatted"})
	if plain.body["format"] != nil || plain.body["html"] != nil || plain.str("body") != "**not** formatted" {
		t.Fatalf("plain text changed: %s", plain.raw)
	}
	for name, in := range map[string]map[string]any{
		"note":         {"kind": "note", "body": "x", "format": "markdown"},
		"with html":    {"kind": "message", "body": "x", "html": "<p>x</p>", "format": "markdown"},
		"unknown":      {"kind": "message", "body": "x", "format": "rtf"},
		"no such file": {"kind": "message", "body": "![x](attachment:0)", "format": "markdown"},
		"too deep":     {"kind": "message", "body": strings.Repeat("> ", 40) + "x", "format": "markdown"},
	} {
		if r := et.owner.do("POST", path, in); r.status != http.StatusBadRequest {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	chat := et.conversation(et.owner)
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/"+chat+"/messages", map[string]any{"kind": "message", "body": "x", "format": "markdown"})
}

func TestMarkdownPictures(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := et.open(h, "picture@example.net", "Hi", nil)
	files := []file{{"notes.txt", "text/plain", []byte("notes")}, {"shot.png", "image/png", pngPicture}}
	fields := map[string]string{"kind": "message", "format": "markdown", "body": "Look:\n\n![The button](attachment:1)\n\nThere.", "draft": "true"}
	d := et.owner.upload("/v1/conversations/"+conv+"/messages", fields, files)
	if d.status != http.StatusCreated || d.str("body") != fields["body"] {
		t.Fatalf("%d %s", d.status, d.raw)
	}
	check := func(m map[string]any) string {
		t.Helper()
		atts := m["attachments"].([]any)
		txt, pic := atts[0].(map[string]any), atts[1].(map[string]any)
		cid, _ := pic["content_id"].(string)
		if txt["inline"] == true || pic["inline"] != true || cid == "" || !strings.Contains(m["html"].(string), `src="cid:`+cid+`"`) {
			t.Fatalf("picture not in place: %v", m)
		}
		return cid
	}
	check(d.body)
	id := d.str("id")
	gone := et.owner.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "No picture."})
	if gone.body["attachments"].([]any)[1].(map[string]any)["inline"] == true {
		t.Fatalf("still inline: %s", gone.raw)
	}
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/messages/"+id, map[string]any{"body": "![x](attachment:0)"})
	check(et.owner.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": fields["body"]}).body)
	sentMsg := et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil)
	cid := check(sentMsg.body)
	if sentMsg.str("body") != "Look:\n\n[The button]\n\nThere." {
		t.Fatalf("plain text %q", sentMsg.str("body"))
	}
	h.sendQueued(t, et.ws, id)
	env, _ := sentParts(t, h)
	if len(env.Inlines) != 1 || env.Inlines[0].ContentID != cid || len(env.Attachments) != 1 || env.Attachments[0].FileName != "notes.txt" ||
		env.Root.DepthMatchFirst(func(p *enmime.Part) bool { return p.ContentType == "multipart/related" }) == nil {
		t.Fatalf("parts: %d inline, %d attached", len(env.Inlines), len(env.Attachments))
	}

	back := et.owner.upload("/v1/conversations/"+conv+"/messages", fields, files).str("id")
	if r := et.owner.expect(http.StatusOK, "PATCH", "/v1/messages/"+back, map[string]any{"format": "text"}); r.body["html"] != nil || r.body["format"] != nil || r.body["attachments"].([]any)[1].(map[string]any)["inline"] == true {
		t.Fatalf("back to text: %s", r.raw)
	}
}

func TestMarkdownNewMail(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	r := et.owner.uploadFields("/v1/conversations/mail", []formField{{"inbox_id", et.inbox}, {"to", "success@simulator.amazonses.com"}, {"subject", "Hi"}, {"format", "markdown"}, {"body", "*Hello* ![p](attachment:0)"}},
		[]file{{"p.png", "image/png", pngPicture}})
	if r.status != http.StatusCreated {
		t.Fatalf("%d %s", r.status, r.raw)
	}
	m := r.body["message"].(map[string]any)
	if m["body"] != "Hello [p]" || !strings.Contains(m["html"].(string), "<em>Hello</em>") || !strings.Contains(m["html"].(string), `src="cid:`) {
		t.Fatalf("%s", r.raw)
	}
}

func TestMailFilesTogether(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := et.open(h, "files@example.net", "Hi", nil)
	path := "/v1/conversations/" + conv + "/messages"
	grow := func(id string) {
		t.Helper()
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE attachments SET size_bytes = 21 << 20 WHERE workspace_id = $1 AND message_id = $2", et.ws, id); err != nil {
			t.Fatal(err)
		}
	}
	small := []file{{"a.txt", "text/plain", []byte("a")}}
	draft := et.owner.upload(path, map[string]string{"kind": "message", "body": "x", "draft": "true"}, small).str("id")
	grow(draft)
	et.owner.expectProblem(http.StatusRequestEntityTooLarge, "attachments_too_large", "POST", "/v1/messages/"+draft+"/send", nil)
	et.owner.expectProblem(http.StatusRequestEntityTooLarge, "attachments_too_large", "POST", "/v1/messages/"+draft+"/send", map[string]any{"send_at": h.clock.Now().Add(time.Hour)})

	sent := et.owner.upload(path, map[string]string{"kind": "message", "body": "x"}, small).str("id")
	h.failing(t, et.ws, sent)
	grow(sent)
	et.owner.expectProblem(http.StatusRequestEntityTooLarge, "attachments_too_large", "POST", "/v1/messages/"+sent+"/retry", nil)

	chat := et.conversation(et.owner)
	live := et.owner.upload("/v1/conversations/"+chat+"/messages", map[string]string{"kind": "message", "body": "x", "draft": "true"}, small).str("id")
	grow(live)
	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+live+"/send", nil)
}

func TestMailFilesTogetherWhileWriting(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.Attachments.MaxBytes = 12 << 20 })
	et := newEmailTeam(t, h, false)
	path := "/v1/conversations/" + et.open(h, "big@example.net", "Hi", nil) + "/messages"
	half := bytes.Repeat([]byte("x"), 11<<20)
	files := []file{{"a.txt", "text/plain", half}, {"b.txt", "text/plain", half}}
	for name, r := range map[string]response{
		"reply":    et.owner.upload(path, map[string]string{"kind": "message", "body": "x"}, files),
		"draft":    et.owner.upload(path, map[string]string{"kind": "message", "body": "x", "draft": "true"}, files),
		"new mail": et.owner.uploadFields("/v1/conversations/mail", []formField{{"inbox_id", et.inbox}, {"to", "success@simulator.amazonses.com"}, {"subject", "Hi"}, {"body", "x"}}, files),
	} {
		if r.status != http.StatusRequestEntityTooLarge || r.str("code") != "attachments_too_large" || !strings.Contains(r.str("detail"), "20 MiB") {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	if r := et.owner.upload(path, map[string]string{"kind": "note", "body": "x"}, files); r.status != http.StatusCreated {
		t.Fatalf("a note is not an e-mail: %d %s", r.status, r.raw)
	}
}
