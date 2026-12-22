package api_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/email"
)

type failTeam struct {
	emailTeam
	h              *harness
	fake           *fakePushService
	hooks, notes   *receiver
	ownerB, agentB *browser
	ownerID        string
}

func newFailTeam(t *testing.T) failTeam {
	t.Helper()
	h, fake := pushHarness(t)
	et := newEmailTeam(t, h, true)
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	ft := failTeam{emailTeam: et, h: h, fake: fake, hooks: newReceiver(t), notes: newReceiver(t), ownerID: memberID(et.owner)}
	ft.ownerB, ft.agentB = fake.subscribe(et.owner), fake.subscribe(et.agent)
	et.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": ft.hooks.srv.URL, "events": []string{"message.failed"}})
	et.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": ft.notes.srv.URL, "events": []string{"message.failed"}, "include_notes": true})
	return ft
}

// opened is a conversation both members have read, with nothing left to notify.
func (ft failTeam) opened(headers map[string]string) (conv, rcpt string) {
	ft.h.t.Helper()
	rcpt = unique("customer") + "@example.net"
	conv = ft.open(ft.h, rcpt, "Q?", headers)
	ft.settle(conv)
	return conv, rcpt
}

func (ft failTeam) settle(conv string) {
	ft.h.t.Helper()
	for _, c := range []*client{ft.owner, ft.agent} {
		c.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	}
	ft.run()
	ft.h.emailChecks(ft.ws)
	ft.fake.take()
	ft.h.clock.Advance(time.Second)
}

func (ft failTeam) run() {
	ft.h.t.Helper()
	for _, j := range ft.h.jobs("reply_failed_notify", ft.ws) {
		var a api.ReplyFailedArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			ft.h.t.Fatal(err)
		}
		for range 2 {
			if err := ft.h.srv.NotifyReplyFailed(context.Background(), a); err != nil {
				ft.h.t.Fatal(err)
			}
		}
		ft.h.dropJob(j.id)
	}
	ft.h.runNotifications(ft.ws)
	ft.h.runWebhooks(ft.ws)
}

func (ft failTeam) headerID(id string) string { return ft.mailOf(id)["message_id"].(string) }

func failedItems(c *client, message string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range pageItems(page(c, "/v1/me/feed?event=reply_failed")) {
		if it["message_id"] == message {
			out = append(out, it)
		}
	}
	return out
}

func (ft failTeam) expectItems(message string, owner, agent int) {
	ft.h.t.Helper()
	if o, a := failedItems(ft.owner, message), failedItems(ft.agent, message); len(o) != owner || len(a) != agent {
		ft.h.t.Fatalf("owner's items %v, agent's %v; want %d and %d", o, a, owner, agent)
	}
}

func (ft failTeam) expectHook(conv, message, reason string) {
	ft.h.t.Helper()
	got := ft.hooks.take()
	if n := len(ft.notes.take()); len(got) != 1 || n != 1 {
		ft.h.t.Fatalf("%d hooks, %d with notes", len(got), n)
	}
	d := got[0].data
	m, _ := d["message"].(map[string]any)
	if got[0].typ != "message.failed" || d["conversation_id"] != conv || d["message_id"] != message || d["reason"] != reason ||
		d["error"] == "" || m["id"] != message || m["delivery"].(map[string]any)["error"] != d["error"] {
		ft.h.t.Fatalf("hook %s", got[0].body)
	}
}

func (ft failTeam) quiet(what string) {
	ft.h.t.Helper()
	ft.run()
	if p, k, n := ft.fake.take(), ft.hooks.take(), ft.notes.take(); len(p)+len(k)+len(n) != 0 {
		ft.h.t.Fatalf("%s: pushes %v, %d and %d hooks", what, events(p), len(k), len(n))
	}
}

func TestReplyFailedSMTP(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	h, agent := ft.h, ft.agent
	mailbox := agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	if d := agent.expect(http.StatusOK, "GET", "/v1/me/notifications", nil).body["defaults"].(map[string]any)["reply_failed"].(map[string]any); d["push"] != true || d["email"] != true {
		t.Fatalf("defaults %v", d)
	}
	conv, _ := ft.opened(nil)
	ft.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ft.ownerID})
	id := post(agent, conv, map[string]any{"kind": "message", "body": "A."})
	ft.settle(conv)

	send := func(last bool) error {
		return h.srv.SendEmail(context.Background(), uuid.MustParse(ft.ws), uuid.MustParse(id), last)
	}
	setFail := func(err error) {
		h.smtp.mu.Lock()
		h.smtp.fail = err
		h.smtp.mu.Unlock()
	}
	setFail(errors.New("connection refused"))
	if err := send(false); err == nil {
		t.Fatal("a temporary failure was not returned for another attempt")
	}
	ft.quiet("an attempt that will be repeated")
	ft.expectItems(id, 0, 0)
	if err := send(true); err != nil {
		t.Fatal(err)
	}
	setFail(nil)
	ft.run()
	ft.expectHook(conv, id, "smtp")
	ft.expectItems(id, 0, 1)
	it := failedItems(agent, id)[0]
	if text, _ := it["text"].(string); !strings.Contains(text, "connection refused") || it["read"] != false || it["actor"] != nil {
		t.Fatalf("item %v", it)
	}
	got := ft.fake.take()
	expectPushes(t, got, ft.ownerB)
	p := expectPushes(t, got, ft.agentB, "reply_failed")[0].payload
	if p["url"] != "/conversations/"+conv+"?workspace_id="+ft.ws+"&message_id="+id || !strings.HasPrefix(p["body"].(string), "Your reply was not delivered: ") {
		t.Fatalf("payload %v", p)
	}

	checks := h.emailChecks(ft.ws)
	if len(checks) != 1 || checks[0].MemberID.String() != ft.agentID {
		t.Fatalf("e-mail checks %+v", checks)
	}
	before := len(h.mail.to(mailbox))
	if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next == nil {
		t.Fatalf("before the delay: next %v err %v", next, err)
	}
	h.clock.Advance(16 * time.Minute)
	for range 2 {
		if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil {
			t.Fatalf("next %v err %v", next, err)
		}
	}
	mails := h.mail.to(mailbox)[before:]
	if len(mails) != 1 || !strings.HasSuffix(mails[0].Subject, "a reply was not delivered") || !strings.Contains(mails[0].Text, "connection refused") {
		t.Fatalf("mails %+v", mails)
	}

	agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	if failedItems(agent, id)[0]["read"] != true {
		t.Fatal("reading the conversation leaves the item unread")
	}
	h.clock.Advance(time.Minute)
	agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/retry", nil)
	if it := failedItems(agent, id)[0]; it["text"] != nil {
		t.Fatalf("the error of an attempt that is over: %v", it)
	}
	h.failing(t, ft.ws, id)
	ft.run()
	ft.expectHook(conv, id, "smtp")
	expectPushes(t, ft.fake.take(), ft.agentB)
	ft.expectItems(id, 0, 1)
	if it := failedItems(agent, id)[0]; it["read"] != false || !strings.Contains(it["text"].(string), "refused") {
		t.Fatalf("after the second failure %v", it)
	}

	agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/retry", nil)
	h.sendQueued(t, ft.ws, id)
	ft.expectItems(id, 0, 0)
	ft.quiet("a message sent after all")

	late := post(agent, conv, map[string]any{"kind": "message", "body": "B."})
	ft.settle(conv)
	h.failing(t, ft.ws, late)
	agent.expect(http.StatusOK, "POST", "/v1/messages/"+late+"/retry", nil)
	h.sendQueued(t, ft.ws, late)
	ft.run()
	ft.expectItems(late, 0, 0)
	expectPushes(t, ft.fake.take(), ft.agentB)

	stranger := newTeam(t, h)
	if n := len(pageItems(page(stranger.owner, "/v1/me/feed?event=reply_failed"))); n != 0 {
		t.Fatalf("%d items in another workspace", n)
	}
}

// A merge locks the conversation and then moves its messages.
func TestReplyFailedWaitsForTheConversationFirst(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	ctx := context.Background()
	conv, _ := ft.opened(nil)
	id := post(ft.agent, conv, map[string]any{"kind": "message", "body": "A."})
	if _, err := ft.h.st.Pool.Exec(ctx, "UPDATE messages SET delivery_state = 'failed', delivery_error = 'refused' WHERE workspace_id = $1 AND id = $2", ft.ws, id); err != nil {
		t.Fatal(err)
	}
	tx, err := ft.h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ft.ws, conv); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		done <- ft.h.srv.NotifyReplyFailed(ctx, api.ReplyFailedArgs{WorkspaceID: uuid.MustParse(ft.ws), MessageID: uuid.MustParse(id), At: ft.h.clock.Now()})
	}()
	waiting := false
	for range 200 {
		if err := ft.h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !waiting {
		t.Fatal("the job does not wait for the conversation")
	}
	if _, err := tx.Exec(ctx, "SELECT 1 FROM messages WHERE workspace_id = $1 AND id = $2 FOR UPDATE NOWAIT", ft.ws, id); err != nil {
		t.Fatalf("the job holds the message while it waits for the conversation: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	ft.expectItems(id, 0, 1)
}

func TestReplyFailedBounce(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	h, agent := ft.h, ft.agent

	conv, rcpt := ft.opened(nil)
	id := post(agent, conv, map[string]any{"kind": "message", "body": "A."})
	h.sendQueued(t, ft.ws, id)
	ft.settle(conv)
	dsn := func() {
		h.ingestFrom(ft.address, "", dsnMail(ft.address, ft.headerID(id), rcpt, "5.1.1"), nil)
	}
	dsn()
	ft.run()
	ft.expectHook(conv, id, "bounce")
	ft.expectItems(id, 0, 1)
	expectPushes(t, ft.fake.take(), ft.agentB, "reply_failed")
	h.clock.Advance(time.Minute)
	dsn()
	ft.quiet("a second report of the same bounce")
	ft.expectItems(id, 0, 1)

	signer := newSNSSigner(t, h.web)
	conv, rcpt = ft.opened(nil)
	id = post(agent, conv, map[string]any{"kind": "message", "body": "A."})
	h.sendQueued(t, ft.ws, id)
	ft.settle(conv)
	fixture, err := os.ReadFile("../email/testdata/ses_bounce.json")
	if err != nil {
		t.Fatal(err)
	}
	payload := strings.NewReplacer("{{MESSAGE_ID}}", ft.headerID(id), "{{RECIPIENT}}", rcpt).Replace(string(fixture))
	for range 2 {
		note := &email.SNSMessage{Type: "Notification", MessageId: unique("m"), TopicArn: testSESTopic, Message: payload, Timestamp: h.clock.Now().UTC().Format(time.RFC3339)}
		if st := h.postSNS(signer.sign(t, note)); st != http.StatusOK {
			t.Fatalf("SES bounce: %d", st)
		}
	}
	ft.run()
	ft.expectHook(conv, id, "bounce")
	ft.expectItems(id, 0, 1)
	expectPushes(t, ft.fake.take(), ft.agentB, "reply_failed")
}

func TestReplyFailedAutomaticMailAndForwards(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	conv, _ := ft.opened(map[string]string{"Authentication-Results": dmarcPass("example.net")})
	var auto string
	if err := ft.h.st.Pool.QueryRow(context.Background(), "SELECT message_id FROM message_emails WHERE workspace_id = $1 AND direction = 'out' AND auto", ft.ws).Scan(&auto); err != nil {
		t.Fatal(err)
	}
	ft.h.failing(t, ft.ws, auto)
	ft.run()
	ft.expectHook(conv, auto, "smtp")
	ft.expectItems(auto, 0, 0)
	if p := ft.fake.take(); len(p) != 0 {
		t.Fatalf("pushes %v", events(p))
	}

	fwd := ft.agent.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/forward", map[string]any{"to": []string{"success@simulator.amazonses.com"}}).str("id")
	ft.settle(conv)
	ft.h.failing(t, ft.ws, fwd)
	ft.run()
	if a, n := ft.hooks.take(), ft.notes.take(); len(a) != 0 || len(n) != 1 || n[0].data["message_id"] != fwd {
		t.Fatalf("forward: %d hooks, %d with notes", len(a), len(n))
	}
	ft.expectItems(fwd, 0, 1)
	expectPushes(t, ft.fake.take(), ft.agentB, "reply_failed")
}

func TestReplyFailedRecipients(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	h, agent := ft.h, ft.agent
	ft.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	key := ft.apiKey(h)
	fail := func(c *client, setup map[string]any, before func(id string)) string {
		t.Helper()
		conv, _ := ft.opened(nil)
		if setup != nil {
			ft.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, setup)
		}
		id := post(c, conv, map[string]any{"kind": "message", "body": "A."})
		ft.settle(conv)
		if before != nil {
			before(id)
		}
		h.failing(t, ft.ws, id)
		ft.run()
		return id
	}

	id := fail(key, nil, nil)
	ft.expectItems(id, 1, 1)
	if it := failedItems(agent, id)[0]; it["actor"] == nil {
		t.Fatalf("no author on someone else's reply: %v", it)
	}
	got := ft.fake.take()
	expectPushes(t, got, ft.ownerB, "reply_failed")
	if p := expectPushes(t, got, ft.agentB, "reply_failed")[0].payload; !strings.HasPrefix(p["body"].(string), "A reply was not delivered: ") {
		t.Fatalf("payload %v", p)
	}

	ft.expectItems(fail(key, map[string]any{"assignee_id": ft.agentID}, nil), 0, 1)
	team := ft.owner.expect(http.StatusCreated, "POST", "/v1/teams", map[string]any{"name": "Tier 1"}).str("id")
	ft.owner.expect(http.StatusNoContent, "PUT", "/v1/teams/"+team+"/members/"+ft.agentID, nil)
	ft.owner.expect(http.StatusNoContent, "PUT", "/v1/teams/"+team+"/inboxes/"+ft.inbox, nil)
	ft.expectItems(fail(key, map[string]any{"team_id": team}, nil), 0, 1)

	conv, _ := ft.opened(nil)
	draft := post(key, conv, map[string]any{"kind": "message", "body": "A.", "draft": true})
	agent.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	ft.settle(conv)
	h.failing(t, ft.ws, draft)
	ft.run()
	ft.expectItems(draft, 0, 1)
	ft.fake.take()

	agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{"reply_failed": map[string]any{"push": false, "email": false}}})
	h.emailChecks(ft.ws)
	ft.expectItems(fail(agent, nil, nil), 0, 1)
	expectPushes(t, ft.fake.take(), ft.agentB)
	if n := len(h.emailChecks(ft.ws)); n != 0 {
		t.Fatalf("%d e-mail checks though both channels are off", n)
	}

	ft.owner.expect(http.StatusNoContent, "DELETE", "/v1/teams/"+team, nil)
	id = fail(agent, nil, func(string) {
		ft.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+ft.inbox+"/members/"+ft.agentID, nil)
	})
	got = ft.fake.take()
	expectPushes(t, got, ft.ownerB, "reply_failed")
	expectPushes(t, got, ft.agentB)
	ft.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+ft.inbox+"/members/"+ft.agentID, nil)
	ft.expectItems(id, 1, 0)
}

func TestReplyFailedPushesOncePerMessage(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	h := ft.h
	conv, rcpt := ft.opened(nil)
	id := post(ft.agent, conv, map[string]any{"kind": "message", "body": "A."})
	ft.settle(conv)
	h.failing(t, ft.ws, id)
	ft.run()
	ft.expectHook(conv, id, "smtp")
	expectPushes(t, ft.fake.take(), ft.agentB, "reply_failed")
	ft.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/retry", nil)
	h.sendQueued(t, ft.ws, id)
	ft.expectItems(id, 0, 0)
	h.clock.Advance(time.Minute)
	h.ingestFrom(ft.address, "", dsnMail(ft.address, ft.headerID(id), rcpt, "5.1.1"), nil)
	ft.run()
	ft.expectHook(conv, id, "bounce")
	ft.expectItems(id, 0, 1)
	expectPushes(t, ft.fake.take(), ft.agentB)
}

func TestReplyFailedDuringMerge(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	ctx := context.Background()
	source, _ := ft.opened(nil)
	target, _ := ft.opened(nil)
	id := post(ft.agent, source, map[string]any{"kind": "message", "body": "A."})
	ft.settle(source)
	if _, err := ft.h.st.Pool.Exec(ctx, "UPDATE messages SET delivery_state = 'failed', delivery_error = 'refused' WHERE workspace_id = $1 AND id = $2", ft.ws, id); err != nil {
		t.Fatal(err)
	}
	tx, err := ft.h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE", ft.ws, []string{source, target}); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		done <- ft.h.srv.NotifyReplyFailed(ctx, api.ReplyFailedArgs{WorkspaceID: uuid.MustParse(ft.ws), MessageID: uuid.MustParse(id), At: ft.h.clock.Now()})
	}()
	select {
	case err := <-done:
		t.Fatalf("the job did not wait for the merge: %v", err)
	case <-time.After(300 * time.Millisecond):
	}
	for _, sql := range []string{
		"UPDATE messages SET conversation_id = $3 WHERE workspace_id = $1 AND conversation_id = $2",
		"UPDATE message_emails SET conversation_id = $3 WHERE workspace_id = $1 AND conversation_id = $2",
	} {
		if _, err := tx.Exec(ctx, sql, ft.ws, source, target); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, "DELETE FROM conversations WHERE workspace_id = $1 AND id = $2", ft.ws, source); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	ft.expectItems(id, 0, 1)
	if checks := ft.h.emailChecks(ft.ws); len(checks) != 1 || checks[0].ConversationID.String() != target {
		t.Fatalf("e-mail checks %+v", checks)
	}
}

func TestReplyFailedEmailKeepsItsOwnProgress(t *testing.T) {
	t.Parallel()
	ft := newFailTeam(t)
	h, ctx := ft.h, context.Background()
	mailbox := ft.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	conv, _ := ft.opened(nil)
	ft.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ft.agentID})
	ft.settle(conv)
	if _, err := h.st.Pool.Exec(ctx, `
		WITH m AS (
			INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, author_member_id, body, delivery_state, delivery_error, delivery_updated_at, created_at)
			SELECT gen_random_uuid(), $1, $2, 'message', 'out', 'member', $3, 'A.', 'failed', 'refusal ' || n, $4::timestamptz, $4::timestamptz + n * interval '1 millisecond'
			FROM generate_series(1, 51) n
			RETURNING id, created_at)
		INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, message_id, actor, created_at, sort_at)
		SELECT gen_random_uuid(), $1, $3, 'reply_failed', $2, m.id, '', m.created_at, m.created_at FROM m`, ft.ws, conv, ft.agentID, h.clock.Now()); err != nil {
		t.Fatal(err)
	}
	h.clock.Advance(time.Second)
	key := ft.apiKey(h)
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "and?"})
	args := api.NotificationEmailArgs{WorkspaceID: uuid.MustParse(ft.ws), MemberID: uuid.MustParse(ft.agentID), ConversationID: uuid.MustParse(conv)}
	before := len(h.mail.to(mailbox))
	for range 2 {
		h.clock.Advance(2 * time.Hour)
		if next, err := h.srv.SendNotificationEmail(ctx, args); err != nil || next != nil {
			t.Fatalf("next %v err %v", next, err)
		}
	}
	mails := h.mail.to(mailbox)[before:]
	if len(mails) != 2 || !strings.Contains(mails[0].Text, "> and?") || strings.Contains(mails[0].Text, "refusal 51") ||
		!strings.Contains(mails[1].Text, "refusal 51") || strings.Contains(mails[1].Text, "> and?") {
		t.Fatalf("mails %+v", mails)
	}
}
