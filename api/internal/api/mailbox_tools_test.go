package api_test

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/email"
)

func filesMail(from, to string, parts ...string) []byte {
	var b strings.Builder
	fmt.Fprintf(&b, "From: %s\nTo: %s\nSubject: Files\nMessage-ID: <%s>\nMIME-Version: 1.0\nContent-Type: multipart/mixed; boundary=m\n\n--m\nContent-Type: text/plain\n\nSee the files.\n", from, to, newMessageID())
	for _, p := range parts {
		b.WriteString("--m\n" + p + "\n")
	}
	b.WriteString("--m--\n")
	return []byte(strings.ReplaceAll(b.String(), "\n", "\r\n"))
}

func filePart(name, ct, body string) string {
	return fmt.Sprintf("Content-Type: %s; name=%q\nContent-Disposition: attachment; filename=%q\n\n%s", ct, name, name, body)
}

func (h *harness) deliver(to string, raw []byte) (conversation, message string) {
	h.t.Helper()
	h.clock.Advance(time.Second)
	r := h.ingest(to, raw, nil)
	if r.status != http.StatusAccepted || r.str("status") != "stored" {
		h.t.Fatalf("ingest: %d %v", r.status, r.body)
	}
	return r.str("conversation_id"), r.str("message_id")
}

func storedMessage(c *client, conv, id string) map[string]any {
	c.h.t.Helper()
	for _, m := range messages(c, conv) {
		if m["id"] == id {
			return m
		}
	}
	c.h.t.Fatalf("no message %s", id)
	return nil
}

func emailOf(m map[string]any) map[string]any { e, _ := m["email"].(map[string]any); return e }

func TestSkippedAttachments(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.Attachments.Types = []string{"text/plain", "text/calendar", "image/*"} })
	et := newEmailTeam(t, h, false)

	ics := "BEGIN:VCALENDAR\nEND:VCALENDAR"
	conv, msg := h.deliver(et.address, filesMail(sender(), et.address,
		filePart("notes.txt", "text/plain", "kept"),
		filePart("big.txt", "text/plain", strings.Repeat("a", testAttachmentMaxBytes+1)),
		filePart("app.exe", "application/x-msdownload", "MZ binary"),
		filePart("invite.ics", "application/ics", ics),
		filePart("fake.png", "image/png", "not a picture"),
	))
	m := storedMessage(et.owner, conv, msg)
	var kept []string
	for _, a := range m["attachments"].([]any) {
		f := a.(map[string]any)
		kept = append(kept, f["filename"].(string)+" "+f["content_type"].(string))
	}
	if got := strings.Join(kept, ", "); got != "notes.txt text/plain, invite.ics text/calendar" {
		t.Fatalf("kept: %s", got)
	}
	want := fmt.Sprintf(`[{"filename":"big.txt","reason":"too_large","size":%d},{"filename":"app.exe","reason":"type","size":9},{"filename":"fake.png","reason":"type","size":13}]`, testAttachmentMaxBytes+1)
	if got, _ := json.Marshal(emailOf(m)["skipped_attachments"]); string(got) != want {
		t.Fatalf("skipped: %s\nwant %s", got, want)
	}
	if n := h.count("SELECT count(*) FROM events WHERE workspace_id = $1 AND type = 'message.created' AND payload->'email'->'skipped_attachments'->0->>'filename' = 'big.txt'", et.ws); n != 1 {
		t.Fatalf("%d message.created events name the skipped file", n)
	}

	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+msg+"/redact", nil)
	if got := emailOf(storedMessage(et.owner, conv, msg))["skipped_attachments"]; got != nil {
		t.Fatalf("skipped files after redaction: %v", got)
	}
	if n := h.count("SELECT count(*) FROM events WHERE workspace_id = $1 AND payload::text LIKE '%big.txt%'", et.ws); n != 0 {
		t.Fatalf("%d events still name the skipped file", n)
	}

	many := make([]string, 53)
	for i := range many {
		many[i] = filePart(fmt.Sprintf("f%d.txt", i), "text/plain", "x")
	}
	conv, msg = h.deliver(et.address, filesMail(sender(), et.address, many...))
	m = storedMessage(et.owner, conv, msg)
	skipped := emailOf(m)["skipped_attachments"].([]any)
	if len(m["attachments"].([]any)) != 50 || len(skipped) != 3 || skipped[0].(map[string]any)["reason"] != "too_many" || skipped[0].(map[string]any)["filename"] != "f50.txt" {
		t.Fatalf("over 50 files: %d kept, skipped %v", len(m["attachments"].([]any)), skipped)
	}

	conv, msg = h.deliver(et.address, filesMail(sender(), et.address, filePart("notes.txt", "text/plain", "kept")))
	if _, ok := emailOf(storedMessage(et.owner, conv, msg))["skipped_attachments"]; ok {
		t.Fatal("skipped_attachments on a mail whose files were all kept")
	}
}

type oneClickServer struct {
	*httptest.Server
	mu     sync.Mutex
	status int
	got    []string
	hold   chan struct{}
}

func newOneClickServer(t *testing.T) *oneClickServer {
	s := &oneClickServer{status: http.StatusOK}
	s.Server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		s.mu.Lock()
		s.got = append(s.got, r.Method+" "+r.URL.RequestURI()+" "+r.Header.Get("Content-Type")+" "+string(body))
		status, hold := s.status, s.hold
		s.mu.Unlock()
		if hold != nil {
			<-hold
		}
		if status == http.StatusFound {
			w.Header().Set("Location", "/elsewhere")
		}
		w.WriteHeader(status)
	}))
	t.Cleanup(s.Close)
	return s
}

func (s *oneClickServer) answer(status int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.status = status
}

func (s *oneClickServer) requests() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.got...)
}

func (s *oneClickServer) trust(d *api.Deps) {
	d.Webhooks.RootCAs = x509.NewCertPool()
	d.Webhooks.RootCAs.AddCert(s.Certificate())
}

func newsletter(to, list string, pass bool) []byte {
	headers := map[string]string{"List-Unsubscribe": list, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}
	if pass {
		headers["Authentication-Results"] = passHeader
	}
	return buildMail(mailOpts{from: sender(), to: to, subject: unique("News"), messageID: newMessageID(), body: "News", headers: headers})
}

func TestUnsubscribeFromMessage(t *testing.T) {
	t.Parallel()
	site := newOneClickServer(t)
	tr := newTriage(t, func(d *api.Deps) { site.trust(d); d.Webhooks.AllowPrivate = true })
	h, o := tr.h, tr.et.owner
	_, desk := tr.mailChannel()
	link := "<mailto:off@example.net>, <" + site.URL + "/u?t=1>"
	path := func(id string) string { return "/v1/messages/" + id + "/unsubscribe" }

	conv, msg := h.deliver(desk, newsletter(desk, link, true))
	if u, _ := json.Marshal(emailOf(storedMessage(o, conv, msg))["unsubscribe"]); string(u) != `{"mailto":"mailto:off@example.net","one_click":true,"url":"`+site.URL+`/u?t=1"}` {
		t.Fatalf("unsubscribe: %s", u)
	}

	tr.et.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "POST", path(msg), nil)
	grant := h.client()
	grant.bearer = h.oauthToken(o, tr.et.ws, "App", testOrigin, []string{"conversations:read", "conversations:write", "messages:write"})
	grant.expectProblem(http.StatusForbidden, "member_session_required", "POST", path(msg), nil)
	newTeam(t, h).owner.expectProblem(http.StatusNotFound, "not_found", "POST", path(msg), nil)
	outsider, _ := tr.et.newAgent()
	outsider.expectProblem(http.StatusNotFound, "not_found", "POST", path(msg), nil)
	o.expectProblem(http.StatusNotFound, "not_found", "POST", path(uuid.New().String()), nil)

	for name, raw := range map[string][]byte{
		"dmarc not passed": newsletter(desk, link, false),
		"http":             newsletter(desk, "<http"+strings.TrimPrefix(site.URL, "https")+"/u>", true),
		"mailto only":      newsletter(desk, "<mailto:off@example.net>", true),
		"no list":          buildMail(mailOpts{from: sender(), to: desk, subject: "Hi", messageID: newMessageID(), body: "x", headers: map[string]string{"Authentication-Results": passHeader}}),
	} {
		c, m := h.deliver(desk, raw)
		if u, _ := emailOf(storedMessage(o, c, m))["unsubscribe"].(map[string]any); (name == "no list") != (u == nil) || u["one_click"] == true {
			t.Fatalf("%s: %v", name, u)
		}
		o.expectProblem(http.StatusConflict, "not_unsubscribable", "POST", path(m), nil)
	}
	_, support := h.deliver(tr.et.address, newsletter(tr.et.address, link, true))
	o.expectProblem(http.StatusConflict, "not_unsubscribable", "POST", path(support), nil)
	if got := site.requests(); len(got) != 0 {
		t.Fatalf("refused requests reached the site: %v", got)
	}

	for _, status := range []int{http.StatusInternalServerError, http.StatusFound} {
		site.answer(status)
		o.expectProblem(http.StatusBadGateway, "unsubscribe_failed", "POST", path(msg), nil)
		h.clock.Advance(time.Minute)
	}
	if got := site.requests(); len(got) != 2 {
		t.Fatalf("a redirect was followed: %v", got)
	}
	if m := storedMessage(o, conv, msg); emailOf(m)["unsubscribe"].(map[string]any)["unsubscribed_at"] != nil || len(messages(o, conv)) != 1 {
		t.Fatalf("a failed request was recorded: %v", messages(o, conv))
	}

	site.answer(http.StatusAccepted)
	r := o.expect(http.StatusOK, "POST", path(msg), nil)
	if got := site.requests(); len(got) != 3 || got[2] != "POST /u?t=1 application/x-www-form-urlencoded List-Unsubscribe=One-Click" {
		t.Fatalf("one-click request: %q", got)
	}
	if emailOf(r.body)["unsubscribe"].(map[string]any)["unsubscribed_at"] == nil {
		t.Fatalf("answer: %s", r.raw)
	}
	ev := lastOf(messages(o, conv), "event")
	if e, _ := ev["event"].(map[string]any); e["type"] != "unsubscribed" || e["message_id"] != msg || ev["author"].(map[string]any)["type"] != "member" {
		t.Fatalf("timeline event: %v", ev)
	}
	h.clock.Advance(time.Minute)
	o.expectProblem(http.StatusConflict, "already_unsubscribed", "POST", path(msg), nil)

	pm := tr.et.personalMailbox(h)
	_, private := h.deliver(pm.address, newsletter(pm.address, link, true))
	delegate, delegateID := tr.et.newAgent()
	pm.owner.expect(http.StatusOK, "PUT", "/v1/inboxes/"+pm.inbox+"/delegates/"+delegateID, map[string]any{"access": "read"})
	delegate.expectProblem(http.StatusForbidden, "forbidden", "POST", path(private), nil)
	o.expectProblem(http.StatusNotFound, "not_found", "POST", path(private), nil)
	if n := len(site.requests()); n != 3 {
		t.Fatalf("%d requests after refusals", n)
	}
	pm.owner.expect(http.StatusOK, "POST", path(private), nil)
}

func TestUnsubscribeTwiceAtOnceSendsOne(t *testing.T) {
	t.Parallel()
	site := newOneClickServer(t)
	site.hold = make(chan struct{})
	tr := newTriage(t, func(d *api.Deps) { site.trust(d); d.Webhooks.AllowPrivate = true })
	_, desk := tr.mailChannel()
	_, msg := tr.h.deliver(desk, newsletter(desk, "<"+site.URL+"/u>", true))
	first := make(chan int)
	go func() { first <- tr.et.owner.do("POST", "/v1/messages/"+msg+"/unsubscribe", nil).status }()
	for len(site.requests()) == 0 {
		time.Sleep(5 * time.Millisecond)
	}
	tr.et.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", "/v1/messages/"+msg+"/unsubscribe", nil)
	close(site.hold)
	if st := <-first; st != http.StatusOK || len(site.requests()) != 1 {
		t.Fatalf("first click: %d, %v", st, site.requests())
	}
}

func TestUnsubscribeRefusesPrivateAddresses(t *testing.T) {
	t.Parallel()
	site := newOneClickServer(t)
	tr := newTriage(t, site.trust)
	_, desk := tr.mailChannel()
	for _, u := range []string{site.URL + "/u", "https://localhost" + site.URL[strings.LastIndex(site.URL, ":"):] + "/u", "https://169.254.169.254/latest"} {
		_, msg := tr.h.deliver(desk, newsletter(desk, "<"+u+">", true))
		tr.et.owner.expectProblem(http.StatusBadGateway, "unsubscribe_failed", "POST", "/v1/messages/"+msg+"/unsubscribe", nil)
	}
	if got := site.requests(); len(got) != 0 {
		t.Fatalf("a private address was reached: %v", got)
	}
}

type awayBox struct {
	t  *testing.T
	h  *harness
	et emailTeam
	personalMailbox
}

func newAwayBox(t *testing.T) awayBox {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	return awayBox{t, h, et, et.personalMailbox(h)}
}

func (b awayBox) path() string { return "/v1/inboxes/" + b.inbox + "/out-of-office" }

func (b awayBox) away(from, until time.Duration, extra map[string]any) map[string]any {
	now := b.h.clock.Now()
	body := map[string]any{"enabled": true, "starts_at": now.Add(from), "ends_at": now.Add(until), "body": "I am away until Monday."}
	for k, v := range extra {
		body[k] = v
	}
	return body
}

func (b awayBox) set(body map[string]any) response {
	b.t.Helper()
	return b.owner.expect(http.StatusOK, "PUT", b.path(), body)
}

// mail delivers one mail and returns its conversation and the out-of-office answers stored for it.
func (b awayBox) mail(from string, headers map[string]string, to ...string) (string, []map[string]any) {
	b.t.Helper()
	if _, ok := headers["Authentication-Results"]; !ok {
		h := map[string]string{"Authentication-Results": passHeader}
		for k, v := range headers {
			h[k] = v
		}
		headers = h
	}
	named := b.address
	if len(to) > 0 {
		named = to[0]
	}
	before := b.h.count("SELECT count(*) FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND auto", b.et.ws)
	conv, _ := b.h.deliver(b.address, buildMail(mailOpts{from: from, to: named, subject: "Lunch", messageID: newMessageID(), body: "Are you there?", headers: headers}))
	var out []map[string]any
	if b.h.count("SELECT count(*) FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND auto", b.et.ws) > before {
		out = append(out, lastOf(messages(b.owner, conv), "message"))
	}
	return conv, out
}

func (b awayBox) expectAnswer(want bool, what string, from string, headers map[string]string, to ...string) {
	b.t.Helper()
	if _, got := b.mail(from, headers, to...); (len(got) == 1) != want {
		b.t.Fatalf("%s: answered %v, want %v", what, len(got) == 1, want)
	}
}

func TestOutOfOfficeSettings(t *testing.T) {
	t.Parallel()
	b := newAwayBox(t)
	if r := b.owner.expect(http.StatusOK, "GET", b.path(), nil); string(r.raw) != `{"body":"","enabled":false}`+"\n" {
		t.Fatalf("never set: %s", r.raw)
	}
	for what, body := range map[string]map[string]any{
		"no dates":       {"enabled": true, "body": "x"},
		"ends first":     b.away(time.Hour, 0, nil),
		"already over":   b.away(-2*time.Hour, -time.Hour, nil),
		"empty body":     b.away(0, time.Hour, map[string]any{"body": " "}),
		"long body":      b.away(0, time.Hour, map[string]any{"body": strings.Repeat("a", 5001)}),
		"long subject":   b.away(0, time.Hour, map[string]any{"subject": strings.Repeat("a", 201)}),
		"dates required": {"enabled": false, "body": ""},
	} {
		if r := b.owner.do("PUT", b.path(), body); r.status != http.StatusBadRequest || r.str("code") != "validation_failed" {
			t.Errorf("%s: %d %s", what, r.status, r.raw)
		}
	}

	ws := b.owner.dial("")
	ws.ready()
	r := b.set(b.away(0, 48*time.Hour, map[string]any{"subject": "Away\r\nBcc: x@example.com"}))
	if r.str("subject") != "Away Bcc: x@example.com" || r.body["enabled"] != true || r.str("updated_at") == "" {
		t.Fatalf("set: %s", r.raw)
	}
	ws.nextOf("inbox.updated")

	box := func(c *client) map[string]any {
		return c.expect(http.StatusOK, "GET", "/v1/inboxes/"+b.inbox, nil).body["mailbox"].(map[string]any)
	}
	reader, readerID := b.et.newAgent()
	helper, helperID := b.et.newAgent()
	b.owner.expect(http.StatusOK, "PUT", "/v1/inboxes/"+b.inbox+"/delegates/"+readerID, map[string]any{"access": "read"})
	b.owner.expect(http.StatusOK, "PUT", "/v1/inboxes/"+b.inbox+"/delegates/"+helperID, map[string]any{"access": "send"})
	for _, c := range []*client{b.owner, reader, helper} {
		if a, _ := box(c)["out_of_office"].(map[string]any); a["starts_at"] == nil || a["ends_at"] == nil {
			t.Fatalf("the mailbox does not show the absence: %v", box(c))
		}
		c.expect(http.StatusOK, "GET", b.path(), nil)
	}
	if a := box(b.et.owner)["out_of_office"]; a != nil {
		t.Fatalf("a manager sees the absence: %v", a)
	}
	reader.expectProblem(http.StatusForbidden, "forbidden", "PUT", b.path(), b.away(0, time.Hour, nil))
	helper.expect(http.StatusOK, "PUT", b.path(), b.away(0, 48*time.Hour, map[string]any{"body": "Set by a delegate."}))
	agent, _ := b.et.newAgent()
	for _, c := range []*client{b.et.owner, agent, newTeam(t, b.h).owner} {
		c.expectProblem(http.StatusNotFound, "not_found", "GET", b.path(), nil)
		c.expectProblem(http.StatusNotFound, "not_found", "PUT", b.path(), b.away(0, time.Hour, nil))
	}
	key := b.et.apiKey(b.h)
	key.expectProblem(http.StatusForbidden, "member_session_required", "GET", b.path(), nil)
	key.expectProblem(http.StatusForbidden, "member_session_required", "PUT", b.path(), b.away(0, time.Hour, nil))
	b.et.owner.expectProblem(http.StatusConflict, "personal_mailbox", "PUT", "/v1/inboxes/"+b.et.inbox+"/out-of-office", b.away(0, time.Hour, nil))

	b.h.clock.Advance(72 * time.Hour)
	if a := box(b.owner)["out_of_office"]; a != nil {
		t.Fatalf("an absence that ended still shows: %v", a)
	}
	b.set(b.away(0, time.Hour, map[string]any{"enabled": false, "body": ""}))

	b.set(b.away(0, time.Hour, nil))
	_, heir := b.et.newAgent()
	b.et.owner.expect(http.StatusNoContent, "DELETE", "/v1/members/"+b.ownerID, map[string]any{"mailboxes": []map[string]any{{"inbox_id": b.inbox, "action": "hand_over", "to_member_id": heir}}})
	if n := b.h.count("SELECT count(*) FROM mailbox_out_of_office WHERE workspace_id = $1", b.et.ws); n != 0 {
		t.Fatal("the new owner inherited the absence")
	}
}

func TestOutOfOfficeAnswersOncePerAbsence(t *testing.T) {
	t.Parallel()
	b := newAwayBox(t)
	ada := sender()
	b.expectAnswer(false, "no message set", ada, nil)
	b.set(b.away(time.Hour, 48*time.Hour, nil))
	b.expectAnswer(false, "before it starts", ada, nil)

	b.h.clock.Advance(2 * time.Hour)
	conv, got := b.mail(ada, nil)
	if len(got) != 1 || got[0]["body"] != "I am away until Monday." || got[0]["author"].(map[string]any)["type"] != "system" {
		t.Fatalf("answer: %v", got)
	}
	b.h.sendQueued(t, b.et.ws, got[0]["id"].(string))
	sent, m := b.h.smtp.last(t)
	in := ""
	if err := b.h.st.Pool.QueryRow(context.Background(), "SELECT header_message_id FROM message_emails WHERE conversation_id = $1 AND direction = 'in' ORDER BY created_at DESC LIMIT 1", conv).Scan(&in); err != nil {
		t.Fatal(err)
	}
	if strings.Join(sent.to, ",") != ada || m.Header.Get("Auto-Submitted") != "auto-replied" || m.Header.Get("Subject") != "Re: Lunch" ||
		m.Header.Get("In-Reply-To") != email.FormatID(in) || m.Header.Get("Cc") != "" || !strings.Contains(m.Header.Get("From"), b.address) {
		t.Fatalf("sent to %v: %v", sent.to, m.Header)
	}

	b.expectAnswer(false, "again in the same absence", ada, nil)
	b.expectAnswer(true, "another sender", sender(), nil)
	start := b.h.clock.Now().Add(-time.Hour)
	b.set(b.away(0, 24*time.Hour, map[string]any{"enabled": false}))
	b.expectAnswer(false, "turned off", sender(), nil)
	b.set(b.away(0, 96*time.Hour, map[string]any{"starts_at": start, "body": "Still away.", "subject": "Away"}))
	b.expectAnswer(false, "the same absence edited", ada, nil)
	if _, got := b.mail(sender(), nil); len(got) != 1 || got[0]["body"] != "Still away." || emailOf(got[0])["subject"] != "Away" {
		t.Fatalf("edited answer: %v", got)
	}

	b.h.clock.Advance(97 * time.Hour)
	b.expectAnswer(false, "after it ended", sender(), nil)
	b.set(b.away(0, 24*time.Hour, nil))
	b.expectAnswer(true, "the next absence", ada, nil)
}

func TestOutOfOfficeNeverAnswers(t *testing.T) {
	t.Parallel()
	b := newAwayBox(t)
	b.set(b.away(-time.Hour, 48*time.Hour, nil))
	for what, headers := range map[string]map[string]string{
		"dmarc fail":      {"Authentication-Results": failHeader},
		"no dmarc":        {"Authentication-Results": "other.example; dmarc=pass"},
		"auto reply":      {"Auto-Submitted": "auto-replied"},
		"bulk":            {"Precedence": "bulk"},
		"list":            {"List-Id": "<dev.example.net>"},
		"discussion list": {"List-Post": "<mailto:dev@example.net>"},
		"newsletter":      {"List-Unsubscribe": "<https://example.net/u>"},
		"suppressed auto": {"X-Auto-Response-Suppress": "OOF"},
	} {
		b.expectAnswer(false, what, sender(), headers)
	}
	b.expectAnswer(false, "machine sender", unique("no-reply+")+"@example.net", nil)
	b.expectAnswer(false, "the mailbox is not named", sender(), nil, "everyone@example.net")
	b.expectAnswer(true, "a tagged address", sender(), nil, strings.Replace(b.address, "@", "+shop@", 1))
	b.expectAnswer(true, "named in Cc", sender(), map[string]string{"Cc": "Me <" + strings.ToUpper(b.address) + ">"}, "someone@example.net")

	spammer := sender()
	conv, _ := b.mail(spammer, map[string]string{"Auto-Submitted": "auto-generated"})
	b.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"spam": true})
	b.expectAnswer(false, "a sender marked as spam", spammer, nil)

	bounced := sender()
	if _, err := b.h.st.Pool.Exec(context.Background(), "INSERT INTO email_suppressions (workspace_id, email, reason, created_at) VALUES ($1, $2, 'bounce', now())", b.et.ws, bounced); err != nil {
		t.Fatal(err)
	}
	b.expectAnswer(false, "an address that bounced", bounced, nil)

	if n := b.h.count("SELECT count(*) FROM out_of_office_replies WHERE workspace_id = $1", b.et.ws); n != 2 {
		t.Fatalf("%d claims, want only the answered senders'", n)
	}
	if _, err := b.h.st.Pool.Exec(context.Background(), "UPDATE inboxes SET owner_member_id = NULL WHERE id = $1", b.inbox); err != nil {
		t.Fatal(err)
	}
	b.h.deliver(b.address, buildMail(mailOpts{from: sender(), to: b.address, subject: "Lunch", messageID: newMessageID(), body: "x", headers: map[string]string{"Authentication-Results": passHeader}}))
	if n := b.h.count("SELECT count(*) FROM out_of_office_replies WHERE workspace_id = $1", b.et.ws); n != 2 {
		t.Fatal("a mailbox without an owner answered")
	}
}

// Someone copied on another contact's conversation is answered themselves, never the contact.
func TestOutOfOfficeAnswersTheSender(t *testing.T) {
	t.Parallel()
	b := newAwayBox(t)
	ada, grace := sender(), unique("grace")+"@example.net"
	root := newMessageID()
	conv, _ := b.h.deliver(b.address, buildMail(mailOpts{from: ada, to: b.address, subject: "Lunch", messageID: root, body: "x",
		headers: map[string]string{"Cc": grace, "Authentication-Results": passHeader}}))
	b.set(b.away(-time.Hour, 48*time.Hour, nil))
	joined, got := b.mail(grace, map[string]string{"In-Reply-To": email.FormatID(root)})
	if joined != conv || len(got) != 1 {
		t.Fatalf("joined %v, answers %v", joined == conv, got)
	}
	b.h.sendQueued(t, b.et.ws, got[0]["id"].(string))
	sent, m := b.h.smtp.last(t)
	if strings.Join(sent.to, ",") != grace || strings.Contains(string(sent.raw), ada) || m.Header.Get("Cc") != "" {
		t.Fatalf("sent to %v: %v", sent.to, m.Header)
	}
}

// The answer to a forward belongs to a thread for members only, so nothing answers it by itself.
func TestOutOfOfficeLeavesForwardsAlone(t *testing.T) {
	t.Parallel()
	b := newAwayBox(t)
	vendor := unique("vendor") + "@example.net"
	conv, _ := b.h.deliver(b.address, buildMail(mailOpts{from: sender(), to: b.address, subject: "Lunch", messageID: newMessageID(), body: "x",
		headers: map[string]string{"Authentication-Results": passHeader}}))
	fwd := b.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/forward", map[string]any{"to": []string{vendor}, "note": "Can you check?"})
	b.set(b.away(-time.Hour, 48*time.Hour, nil))
	joined, got := b.mail(vendor, map[string]string{"In-Reply-To": email.FormatID(emailOf(fwd.body)["message_id"].(string))})
	if joined != conv || len(got) != 0 {
		t.Fatalf("joined %v, answers %v", joined == conv, got)
	}
}

func TestOutOfOfficeAnswersOnceAfterAMerge(t *testing.T) {
	t.Parallel()
	b := newAwayBox(t)
	b.et.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+b.ownerID, map[string]any{"role": "admin"})
	b.set(b.away(-time.Hour, 48*time.Hour, nil))
	contactOf := func(conv string) string {
		return b.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")
	}
	lastAnswer := func(contact string) (at time.Time) {
		if err := b.h.st.Pool.QueryRow(context.Background(), "SELECT sent_at FROM out_of_office_replies WHERE workspace_id = $1 AND contact_id = $2", b.et.ws, contact).Scan(&at); err != nil {
			t.Fatal(err)
		}
		return at
	}
	merge := func(keep, from string) {
		b.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+keep+"/merge", map[string]any{"source_id": from})
	}

	ada, work, home := sender(), sender(), sender()
	conv, _ := b.mail(ada, nil)
	first := contactOf(conv)
	conv, _ = b.mail(work, nil)
	second := contactOf(conv)
	late := lastAnswer(second)
	if !late.After(lastAnswer(first)) {
		t.Fatal("the second sender was not answered later")
	}
	merge(first, second)
	if got := lastAnswer(first); !got.Equal(late) {
		t.Fatalf("kept %s, want the later answer %s", got, late)
	}
	b.expectAnswer(false, "the merged contact's address", work, nil)

	conv, _ = b.mail(home, nil)
	third := contactOf(conv)
	late = lastAnswer(third)
	merge(third, first)
	if got := lastAnswer(third); !got.Equal(late) {
		t.Fatalf("an earlier answer replaced the later one: %s, want %s", got, late)
	}

	fresh := b.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Ada"}).str("id")
	merge(fresh, third)
	if got := lastAnswer(fresh); !got.Equal(late) {
		t.Fatalf("moved answer %s, want %s", got, late)
	}
	b.expectAnswer(false, "a contact that was never answered itself", ada, nil)
}

func TestVisitorMergeKeepsTheOutOfOfficeAnswer(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	known := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"})})
	visitor := ct.session(h, map[string]any{})
	visitor.start("hello")
	at := h.clock.Now().Truncate(time.Microsecond)
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO out_of_office_replies (workspace_id, contact_id, inbox_id, sent_at) VALUES ($1, $2, $3, $4), ($1, $5, $3, $6)",
		ct.ws, visitor.contactID, ct.chatInbox, at, known.contactID, at.Add(-time.Hour)); err != nil {
		t.Fatal(err)
	}
	merged := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": visitor.visitor})
	if merged.contactID != known.contactID {
		t.Fatal("the visitor was not merged")
	}
	if n := h.count("SELECT count(*) FROM out_of_office_replies WHERE workspace_id = $1 AND contact_id = $2 AND sent_at = $3", ct.ws, known.contactID, at); n != 1 {
		t.Fatal("the later answer did not move to the contact that stays")
	}
}
