package api_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/textproto"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/mail"
)

var (
	signInRefused    = &email.PermanentError{Err: &email.AccountError{Err: &textproto.Error{Code: 535, Msg: "5.7.8 credentials invalid"}}}
	noConnection     = &email.AccountError{Err: errors.New("dial tcp 192.0.2.1:587: connection refused")}
	recipientRefused = &email.PermanentError{Err: &textproto.Error{Code: 550, Msg: "5.1.1 no such user"}}
)

type channelSender struct {
	h       *harness
	c       *client
	ws      string
	inbox   string
	channel string
	conv    string
}

// try queues a mail and makes one attempt that ends with err, after moving the clock.
func (s channelSender) try(after time.Duration, err error) string {
	s.h.t.Helper()
	id := s.c.expect(http.StatusCreated, "POST", "/v1/conversations/"+s.conv+"/messages", map[string]any{"kind": "message", "body": unique("reply")}).str("id")
	s.again(id, after, err)
	return id
}

func (s channelSender) again(message string, after time.Duration, fail error) {
	s.h.t.Helper()
	s.h.clock.Advance(after)
	s.h.smtp.mu.Lock()
	s.h.smtp.fail = fail
	s.h.smtp.mu.Unlock()
	err := s.h.srv.SendEmail(context.Background(), uuid.MustParse(s.ws), uuid.MustParse(message), false)
	if wantRetry := fail != nil && !email.IsPermanent(fail); (err != nil) != wantRetry {
		s.h.t.Fatalf("attempt ending in %v returned %v", fail, err)
	}
}

func (s channelSender) breakIt() {
	s.h.t.Helper()
	s.try(0, signInRefused)
	s.try(10*time.Minute, signInRefused)
	s.try(10*time.Minute, signInRefused)
	s.want("failing")
}

func sendingOf(c *client, channel string) map[string]any {
	c.h.t.Helper()
	v, ok := c.expect(http.StatusOK, "GET", "/v1/channels/"+channel, nil).body["sending"].(map[string]any)
	if !ok {
		c.h.t.Fatal("the channel has no sending state")
	}
	return v
}

func (s channelSender) want(state string) map[string]any {
	s.h.t.Helper()
	v := sendingOf(s.c, s.channel)
	if v["state"] != state {
		s.h.t.Fatalf("sending %v, want %s", v, state)
	}
	if has := v["failing_since"] != nil && v["last_error"] != nil && v["last_error_at"] != nil; has != (state == "failing") || len(v) != map[bool]int{true: 4, false: 1}[has] {
		s.h.t.Fatalf("sending fields: %v", v)
	}
	return v
}

func (s channelSender) updates() int {
	return s.h.count("SELECT count(*) FROM events WHERE workspace_id = $1 AND inbox_id = $2 AND type = 'inbox.updated'", s.ws, s.inbox)
}

func (h *harness) runHealthMails(ws string) int {
	h.t.Helper()
	n := 0
	for _, j := range h.jobs("channel_failing", ws) {
		var a api.ChannelFailingArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if err := h.srv.NotifyChannelFailing(context.Background(), a); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
		n++
	}
	for _, j := range h.jobs("webhook_disabled", ws) {
		var a api.WebhookDisabledArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if err := h.srv.NotifyWebhookDisabled(context.Background(), a); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
		n++
	}
	return n
}

func (h *harness) mailsWith(addr, text string) []mail.Message {
	var out []mail.Message
	for _, m := range h.mail.to(addr) {
		if strings.Contains(m.Text, text) {
			out = append(out, m)
		}
	}
	return out
}

func newSender(t *testing.T, h *harness) (emailTeam, channelSender) {
	t.Helper()
	et := newEmailTeam(t, h, false)
	return et, channelSender{h: h, c: et.owner, ws: et.ws, inbox: et.inbox, channel: et.channel, conv: et.open(h, unique("person")+"@example.net", "Hi", nil)}
}

func newAdmin(tm team) *client {
	tm.owner.h.t.Helper()
	addr := unique("admin") + "@example.com"
	tm.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": addr, "role": "admin"})
	c := tm.owner.h.client()
	c.signIn(addr)
	return c
}

func smtpBody(address, password string) map[string]any {
	return map[string]any{"email": map[string]any{"address": address, "display_name": "Acme Support", "smtp": map[string]any{
		"host": "smtp.example.com", "port": 2525, "username": "mailer", "password": password, "tls": "starttls",
	}}}
}

func TestChannelFailsAfterThreeAccountFailures(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	_, s := newSender(t, h)
	s.want("ok")
	events := s.updates()

	s.try(0, signInRefused)
	s.try(20*time.Minute, signInRefused)
	s.want("ok")
	s.try(time.Minute, nil)
	started := h.clock.Now()
	id := s.try(0, noConnection)
	s.again(id, 5*time.Minute, noConnection)
	s.again(id, 5*time.Minute, noConnection)
	s.want("ok")
	for range 3 {
		s.try(5*time.Minute, recipientRefused)
	}
	s.want("ok")
	if n := s.updates() - events; n != 0 || len(h.jobs("channel_failing", s.ws)) != 0 {
		t.Fatalf("%d inbox.updated and %d mails before the channel fails", n, len(h.jobs("channel_failing", s.ws)))
	}

	s.again(id, 0, noConnection)
	v := s.want("failing")
	since, err := time.Parse(time.RFC3339, v["failing_since"].(string))
	if err != nil || since.Sub(started).Abs() > time.Millisecond || !strings.Contains(v["last_error"].(string), "connection refused") {
		t.Fatalf("failing: %v, started %v", v, started)
	}
	s.try(time.Minute, signInRefused)
	if v := s.want("failing"); !strings.Contains(v["last_error"].(string), "credentials invalid") {
		t.Fatalf("the last error stayed: %v", v)
	}
	if n := s.updates() - events; n != 1 || len(h.jobs("channel_failing", s.ws)) != 1 {
		t.Fatalf("%d inbox.updated and %d mails when it fails", n, len(h.jobs("channel_failing", s.ws)))
	}

	s.again(id, time.Minute, nil)
	s.want("ok")
	if n := s.updates() - events; n != 2 {
		t.Fatalf("%d inbox.updated after it recovered", n)
	}
	h.runHealthMails(s.ws)
	if n := len(h.mailsWith(personEmail(s.c), "/channels/"+s.channel)); n != 0 {
		t.Fatalf("%d mails about a channel that recovered first", n)
	}
}

func TestChannelFailingEndsWithNewSMTPAccount(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et, s := newSender(t, h)
	path := "/v1/channels/" + s.channel
	s.breakIt()
	events := s.updates()

	s.c.expect(http.StatusOK, "PATCH", path, map[string]any{"name": "Renamed"})
	s.c.expect(http.StatusOK, "PATCH", path, smtpBody(et.address, "smtp-secret"))
	s.want("failing")
	if n := s.updates() - events; n != 0 {
		t.Fatalf("%d inbox.updated without a change", n)
	}
	out := s.c.expect(http.StatusOK, "PATCH", path, smtpBody(et.address, "new-secret"))
	if v := out.body["sending"].(map[string]any); v["state"] != "ok" {
		t.Fatalf("after a new password: %s", out.raw)
	}
	if n := s.updates() - events; n != 1 {
		t.Fatalf("%d inbox.updated after a new password", n)
	}
	s.try(0, signInRefused)
	s.try(10*time.Minute, signInRefused)
	s.want("ok")
}

type slowSender struct {
	started, release chan struct{}
	err              error
}

func (s *slowSender) Send(context.Context, email.SMTPConfig, string, []string, []byte) error {
	s.started <- struct{}{}
	<-s.release
	return s.err
}

func TestFailureOfTheOldSMTPAccountIsIgnored(t *testing.T) {
	t.Parallel()
	slow := &slowSender{started: make(chan struct{}), release: make(chan struct{}), err: signInRefused}
	h := newHarnessWith(t, func(d *api.Deps) { d.EmailSender = slow })
	et, s := newSender(t, h)
	id := s.c.expect(http.StatusCreated, "POST", "/v1/conversations/"+s.conv+"/messages", map[string]any{"kind": "message", "body": "late"}).str("id")
	done := make(chan error, 1)
	go func() { done <- h.srv.SendEmail(context.Background(), uuid.MustParse(s.ws), uuid.MustParse(id), false) }()
	<-slow.started
	s.c.expect(http.StatusOK, "PATCH", "/v1/channels/"+s.channel, smtpBody(et.address, "new-secret"))
	close(slow.release)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if n := h.count("SELECT send_failures FROM email_channels WHERE channel_id = $1", s.channel); n != 0 {
		t.Fatalf("%d failures counted against the new account", n)
	}
}

func TestDeliveredMailClearsAFailureDuringItsSend(t *testing.T) {
	t.Parallel()
	slow := &slowSender{started: make(chan struct{}), release: make(chan struct{})}
	h := newHarnessWith(t, func(d *api.Deps) { d.EmailSender = slow })
	_, s := newSender(t, h)
	id := s.c.expect(http.StatusCreated, "POST", "/v1/conversations/"+s.conv+"/messages", map[string]any{"kind": "message", "body": "on its way"}).str("id")
	done := make(chan error, 1)
	go func() { done <- h.srv.SendEmail(context.Background(), uuid.MustParse(s.ws), uuid.MustParse(id), false) }()
	<-slow.started
	if _, err := h.st.Pool.Exec(context.Background(), `UPDATE email_channels SET send_failures = 1, failing_since = now(), last_send_error = 'refused',
		last_send_error_at = now() WHERE workspace_id = $1 AND channel_id = $2`, s.ws, s.channel); err != nil {
		t.Fatal(err)
	}
	close(slow.release)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if n := h.count("SELECT send_failures FROM email_channels WHERE channel_id = $1", s.channel); n != 0 {
		t.Fatalf("%d failures left after a delivered mail", n)
	}
}

func TestLateFailingMailLeavesTheNextIncidentAlone(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et, s := newSender(t, h)
	s.breakIt()
	tx := h.begin()
	execTx(t, tx, "hold the channel", "SELECT 1 FROM email_channels WHERE workspace_id = $1 AND channel_id = $2 FOR UPDATE", s.ws, s.channel)
	done := make(chan error, 1)
	go func() {
		done <- h.srv.NotifyChannelFailing(context.Background(), api.ChannelFailingArgs{WorkspaceID: uuid.MustParse(s.ws), ChannelID: uuid.MustParse(s.channel)})
	}()
	h.waitBehind(tx)
	execTx(t, tx, "start another incident", `UPDATE email_channels SET send_failures = 1, failing_since = failing_since + interval '1 hour',
		last_send_error_at = failing_since + interval '1 hour' WHERE workspace_id = $1 AND channel_id = $2`, s.ws, s.channel)
	commitTx(t, tx)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if n := len(h.mailsWith(personEmail(et.owner), "/channels/"+s.channel)); n != 0 {
		t.Fatalf("%d mails about an incident that ended", n)
	}
	if n := h.count("SELECT count(*) FROM email_channels WHERE channel_id = $1 AND failing_notified_at IS NOT NULL", s.channel); n != 0 {
		t.Fatal("the next incident counts as told")
	}
}

func TestChannelFailingMail(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et, s := newSender(t, h)
	admin := newAdmin(et.team)
	admin.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"locale": "tr"})
	reader, _ := et.newAgent(et.inbox)
	outsider, _ := et.newAgent()
	other := newTeam(t, h)
	link := testOrigin + "/settings/inboxes/" + s.inbox + "/channels/" + s.channel + "?workspace=" + s.ws

	s.breakIt()
	if n := h.runHealthMails(s.ws); n != 1 {
		t.Fatalf("%d mail jobs", n)
	}
	s.try(time.Hour, signInRefused)
	if err := h.srv.NotifyChannelFailing(context.Background(), api.ChannelFailingArgs{WorkspaceID: uuid.MustParse(s.ws), ChannelID: uuid.MustParse(s.channel)}); err != nil {
		t.Fatal(err)
	}
	got := h.mailsWith(personEmail(et.owner), link)
	if len(got) != 1 || got[0].Subject != et.address+" cannot send mail" || !strings.Contains(got[0].Text, "credentials invalid") {
		t.Fatalf("owner's mails: %v", got)
	}
	if got := h.mailsWith(personEmail(admin), link); len(got) != 1 || !strings.Contains(got[0].Subject, "gönderemiyor") {
		t.Fatalf("admin's mails: %v", got)
	}
	for _, c := range []*client{reader, outsider, other.owner} {
		if n := len(h.mailsWith(personEmail(c), link)); n != 0 {
			t.Fatalf("%d mails to someone who manages nothing here", n)
		}
	}

	if v := sendingOf(reader, s.channel); v["state"] != "failing" {
		t.Fatalf("an agent of the inbox: %v", v)
	}
	outsider.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/channels/"+s.channel, nil)
	outsider.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/inboxes/"+s.inbox+"/channels", nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/channels/"+s.channel, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/inboxes/"+s.inbox+"/channels", nil)

	s.try(time.Minute, nil)
	s.breakIt()
	h.runHealthMails(s.ws)
	if got := h.mailsWith(personEmail(et.owner), link); len(got) != 2 {
		t.Fatalf("%d mails after a second incident", len(got))
	}
}

func TestChannelFailureHidesTheCustomersAddress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et, s := newSender(t, h)
	refused := func(sender string) error {
		return &email.PermanentError{Err: &email.AccountError{Err: &textproto.Error{Code: 554, Msg: "Message rejected: Email address is not verified. " +
			"The following identities failed the check in region EU-WEST-1: Jane.Customer@example.net, " + sender}}}
	}
	sender := strings.ToUpper(et.address[:1]) + et.address[1:]
	s.try(0, refused(sender))
	s.try(10*time.Minute, refused(sender))
	s.try(10*time.Minute, refused(sender))
	last := s.want("failing")["last_error"].(string)
	if strings.Contains(strings.ToLower(last), "jane.customer") || !strings.Contains(last, "EU-WEST-1: *@example.net, "+sender) {
		t.Fatalf("last_error %q", last)
	}
	if n := h.count("SELECT count(*) FROM email_channels WHERE workspace_id = $1 AND last_send_error ILIKE '%jane.customer%'", s.ws); n != 0 {
		t.Fatal("the customer's address was stored")
	}
	h.runHealthMails(s.ws)
	got := h.mailsWith(personEmail(et.owner), "/channels/"+s.channel)
	if len(got) != 1 || strings.Contains(strings.ToLower(got[0].Text+got[0].HTML), "jane.customer") || !strings.Contains(got[0].Text, "*@example.net, "+sender) {
		t.Fatalf("owner's mails: %v", got)
	}
}

func TestFailingPersonalMailboxIsItsOwnersAlone(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	owner, ownerID := tm.newAgent()
	created := owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Private mail", "slug": unique("private"), "owner_member_id": ownerID})
	inbox := created.body["inbox"].(map[string]any)["id"].(string)
	address := unique("me") + "@example.com"
	body := smtpBody(address, "smtp-secret")
	body["kind"], body["name"] = "email", "My mail"
	channel := owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+inbox+"/channels", body).str("id")
	conv := h.ingest(address, buildMail(mailOpts{from: unique("person") + "@example.net", to: address, subject: "Hi", messageID: newMessageID(), body: "Hello"}), nil).str("conversation_id")
	s := channelSender{h: h, c: owner, ws: tm.ws, inbox: inbox, channel: channel, conv: conv}

	s.breakIt()
	h.runHealthMails(tm.ws)
	if n := len(h.mailsWith(personEmail(owner), channel)); n != 1 {
		t.Fatalf("%d mails to the mailbox's owner", n)
	}
	if n := len(h.mailsWith(personEmail(tm.owner), channel)); n != 0 {
		t.Fatalf("%d mails to the workspace's owner", n)
	}
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/channels/"+channel, nil)
}

func TestChannelFailingWithoutServerMailer(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et, s := newSender(t, h)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	bare := newHarnessWith(t, func(d *api.Deps) {
		d.Mailer, d.Secrets, d.Now, d.EmailSender = mail.Log{Log: log}, h.secrets, h.clock.Now, h.smtp
	})
	s.breakIt()
	if err := bare.srv.NotifyChannelFailing(context.Background(), api.ChannelFailingArgs{WorkspaceID: uuid.MustParse(s.ws), ChannelID: uuid.MustParse(s.channel)}); err != nil {
		t.Fatal(err)
	}
	s.want("failing")
	if n := len(h.mailsWith(personEmail(et.owner), s.channel)); n != 0 {
		t.Fatalf("%d mails", n)
	}
}

func TestDisabledWebhookIsReported(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	tm := newTeam(t, h)
	admin := newAdmin(tm)
	admin.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"locale": "de"})
	other := newTeam(t, h)
	rcv := newReceiver(t)
	secretPath := "/hook/" + unique("token")
	id := tm.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL + secretPath, "events": []string{"conversation.created"}}).
		body["endpoint"].(map[string]any)["id"].(string)
	path := "/v1/webhooks/" + id
	link := testOrigin + "/settings/webhooks/" + id + "?workspace=" + tm.ws
	mails := func(c *client) []mail.Message { return h.mailsWith(personEmail(c), link) }

	rcv.setStatus(http.StatusGone)
	tm.conversation(tm.owner)
	tm.conversation(tm.owner)
	h.runWebhooks(tm.ws)
	e := oneAudit(t, auditLog(t, tm.owner, ""), "webhook.disabled")
	if d := detailsOf(e); actorOf(e)["kind"] != "system" || targetOf(e)["id"] != id || d["host"] != "127.0.0.1" || d["reason"] != "The endpoint answered 410 Gone." || len(d) != 2 {
		t.Fatalf("audit entry: %v", e)
	}
	if n := h.runHealthMails(tm.ws); n != 1 {
		t.Fatalf("%d mail jobs", n)
	}
	if got := mails(tm.owner); len(got) != 1 || got[0].Subject != "The webhook to 127.0.0.1 was disabled" || !strings.Contains(got[0].Text, "410 Gone") {
		t.Fatalf("owner's mails: %v", got)
	}
	if got := mails(admin); len(got) != 1 || !strings.Contains(got[0].Subject, "deaktiviert") {
		t.Fatalf("admin's mails: %v", got)
	}
	if len(mails(tm.agent)) != 0 || len(mails(other.owner)) != 0 {
		t.Fatal("someone else was told")
	}
	if len(auditOf(auditLog(t, other.owner, ""), "webhook.disabled")) != 0 {
		t.Fatal("another workspace's audit log has it")
	}

	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"enabled": false})
	h.runHealthMails(tm.ws)
	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"enabled": true})
	rcv.srv.Close()
	tm.conversation(tm.owner)
	h.runWebhooks(tm.ws)
	h.clock.Advance(25 * time.Hour)
	tm.conversation(tm.owner)
	h.runWebhooks(tm.ws)
	all := auditOf(auditLog(t, tm.owner, ""), "webhook.disabled")
	if len(all) != 2 {
		t.Fatalf("%d webhook.disabled entries", len(all))
	}
	reason, _ := detailsOf(all[0])["reason"].(string)
	ep := tm.owner.expect(http.StatusOK, "GET", path, nil)
	h.runHealthMails(tm.ws)
	got := mails(tm.owner)
	if len(got) != 2 || !strings.HasPrefix(reason, "Every attempt since ") {
		t.Fatalf("%d mails, reason %q", len(got), reason)
	}
	for _, text := range []string{reason, ep.str("disabled_reason"), got[1].Text} {
		if strings.Contains(text, secretPath) || !strings.Contains(text, "connection refused") {
			t.Fatalf("reason: %s", text)
		}
	}
	if slices.ContainsFunc(h.mail.to(personEmail(tm.agent)), func(m mail.Message) bool { return strings.Contains(m.Text, id) }) {
		t.Fatal("the agent was told")
	}
}

func TestLateDisabledMailLeavesTheNextDisableAlone(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	tm := newTeam(t, h)
	rcv := newReceiver(t)
	rcv.setStatus(http.StatusGone)
	id := tm.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"conversation.created"}}).
		body["endpoint"].(map[string]any)["id"].(string)
	tm.conversation(tm.owner)
	h.runWebhooks(tm.ws)
	tx := h.begin()
	execTx(t, tx, "hold the endpoint", "SELECT 1 FROM webhook_endpoints WHERE workspace_id = $1 AND id = $2 FOR UPDATE", tm.ws, id)
	done := make(chan error, 1)
	go func() {
		done <- h.srv.NotifyWebhookDisabled(context.Background(), api.WebhookDisabledArgs{WorkspaceID: uuid.MustParse(tm.ws), EndpointID: uuid.MustParse(id)})
	}()
	h.waitBehind(tx)
	execTx(t, tx, "disable it again", "UPDATE webhook_endpoints SET disabled_at = disabled_at + interval '1 hour' WHERE workspace_id = $1 AND id = $2", tm.ws, id)
	commitTx(t, tx)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if n := len(h.mailsWith(personEmail(tm.owner), id)); n != 0 {
		t.Fatalf("%d mails about the earlier disable", n)
	}
	h.runHealthMails(tm.ws)
	if n := len(h.mailsWith(personEmail(tm.owner), id)); n != 1 {
		t.Fatalf("%d mails about the later disable", n)
	}
}

func TestEnabledAgainBeforeTheMailTellsNobody(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	tm := newTeam(t, h)
	rcv := newReceiver(t)
	rcv.setStatus(http.StatusGone)
	id := tm.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"conversation.created"}}).
		body["endpoint"].(map[string]any)["id"].(string)
	tm.conversation(tm.owner)
	h.runWebhooks(tm.ws)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/webhooks/"+id, map[string]any{"enabled": true})
	h.runHealthMails(tm.ws)
	if n := len(h.mailsWith(personEmail(tm.owner), id)); n != 0 {
		t.Fatalf("%d mails about an endpoint that is enabled", n)
	}
}
