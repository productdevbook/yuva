package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

type ratingNotify struct {
	chatTeam
	h              *harness
	fake           *fakePushService
	cs             contactSession
	ownerB, agentB *browser
}

func newRatingNotify(t *testing.T) ratingNotify {
	t.Helper()
	h, fake := pushHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"ask_for_rating": true})
	return ratingNotify{chatTeam: ct, h: h, fake: fake, cs: ct.session(h, map[string]any{}), ownerB: fake.subscribe(ct.owner), agentB: fake.subscribe(ct.agent)}
}

// closed is a conversation both members have read, answered by the given ones in turn and closed.
func (rn ratingNotify) closed(assignee any, replies ...*client) string {
	rn.h.t.Helper()
	conv := rn.cs.start("my order is late")
	for _, c := range replies {
		rn.h.clock.Advance(time.Second)
		post(c, conv, map[string]any{"kind": "message", "body": "on its way"})
	}
	rn.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": assignee})
	rn.close(conv)
	return conv
}

func (rn ratingNotify) close(conv string) {
	rn.h.t.Helper()
	rn.h.clock.Advance(time.Second)
	rn.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	for _, c := range []*client{rn.owner, rn.agent} {
		c.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	}
	rn.h.runNotifications(rn.ws)
	rn.h.emailChecks(rn.ws)
	rn.fake.take()
	rn.h.clock.Advance(time.Second)
}

func (rn ratingNotify) rate(conv, rating, comment string) {
	rn.h.t.Helper()
	rn.cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/rating", map[string]any{"rating": rating, "comment": comment})
}

func (rn ratingNotify) run(conv string, owner, agent int) []pushDelivery {
	rn.h.t.Helper()
	rn.h.runNotifications(rn.ws)
	got := rn.fake.take()
	for _, x := range []struct {
		who  string
		c    *client
		b    *browser
		want int
	}{{"owner", rn.owner, rn.ownerB, owner}, {"agent", rn.agent, rn.agentB, agent}} {
		var want []string
		if x.want > 0 {
			want = []string{"rated_bad"}
		}
		expectPushes(rn.h.t, got, x.b, want...)
		if items := ratedItems(x.c, conv); len(items) != x.want {
			rn.h.t.Fatalf("%s has items %v, want %d", x.who, items, x.want)
		}
	}
	return got
}

func ratedItems(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range pageItems(page(c, "/v1/me/feed?event=rated_bad")) {
		if it["conversation"].(map[string]any)["id"] == conv {
			out = append(out, it)
		}
	}
	return out
}

func TestRatedBadRecipients(t *testing.T) {
	t.Parallel()
	rn := newRatingNotify(t)
	other := newChatTeam(t, rn.h, "live", true)
	if d := rn.agent.expect(http.StatusOK, "GET", "/v1/me/notifications", nil).body["defaults"].(map[string]any)["rated_bad"].(map[string]any); d["push"] != true || d["email"] != true {
		t.Fatalf("defaults %v", d)
	}

	mine := rn.closed(rn.agentID, rn.owner)
	rn.rate(mine, "bad", "nobody helped")
	got := rn.run(mine, 0, 1)
	if p := rn.fake.to(got, rn.agentB)[0].payload; p["body"] != "nobody helped" || p["conversation_id"] != mine {
		t.Fatalf("payload %v", p)
	}
	if it := ratedItems(rn.agent, mine)[0]; it["text"] != "nobody helped" || it["read"] != false || it["message_id"] == nil || it["actor"] != nil {
		t.Fatalf("item %v", it)
	}
	if n := len(pageItems(page(other.owner, "/v1/me/feed?event=rated_bad"))); n != 0 {
		t.Fatalf("another workspace has %d items", n)
	}

	good := rn.closed(rn.agentID, rn.agent)
	rn.rate(good, "good", "")
	if jobs := rn.h.jobs("notify", rn.ws); len(jobs) != 0 {
		t.Fatalf("%d notify jobs for a good rating", len(jobs))
	}
	rn.run(good, 0, 0)

	replied := rn.closed(nil, rn.owner, rn.agent)
	post(rn.owner, replied, map[string]any{"kind": "note", "body": "a note is no reply"})
	rn.rate(replied, "bad", "")
	got = rn.run(replied, 0, 1)
	if p := rn.fake.to(got, rn.agentB)[0].payload; p["body"] != "Rated bad" {
		t.Fatalf("payload without a comment %v", p)
	}
	if it := ratedItems(rn.agent, replied)[0]; it["text"] != nil {
		t.Fatalf("item without a comment %v", it)
	}

	drafted := rn.cs.start("a bot answers")
	rn.h.clock.Advance(time.Second)
	post(rn.owner, drafted, map[string]any{"kind": "message", "body": "hello"})
	rn.h.clock.Advance(time.Second)
	key := rn.apiKey(rn.h)
	draft := post(key, drafted, map[string]any{"kind": "message", "body": "a draft", "draft": true})
	rn.agent.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	rn.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+drafted, map[string]any{"assignee_id": nil})
	rn.close(drafted)
	rn.rate(drafted, "bad", "")
	rn.run(drafted, 0, 1)

	nobody := rn.closed(nil)
	rn.rate(nobody, "bad", "no answer at all")
	rn.run(nobody, 0, 0)

	rn.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"})
	away := rn.closed(rn.agentID, rn.agent)
	rn.rate(away, "bad", "")
	rn.run(away, 0, 1)

	left := rn.closed(nil, rn.owner, rn.agent)
	rn.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+rn.chatInbox+"/members/"+rn.agentID, nil)
	rn.rate(left, "bad", "")
	rn.run(left, 0, 0)
}

func TestRatedBadAgain(t *testing.T) {
	t.Parallel()
	rn := newRatingNotify(t)
	conv := rn.closed(rn.agentID, rn.agent)
	rate := "/client/v1/conversations/" + conv + "/rating"
	rn.rate(conv, "bad", "first")
	rn.run(conv, 0, 1)
	rn.cs.expectProblem(http.StatusConflict, "already_rated", "POST", rate, map[string]any{"rating": "bad", "comment": "same close"})
	if jobs := rn.h.jobs("notify", rn.ws); len(jobs) != 0 {
		t.Fatalf("%d notify jobs for a refused rating", len(jobs))
	}

	again := func(comment string) {
		t.Helper()
		rn.h.clock.Advance(time.Second)
		rn.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "open"})
		rn.h.clock.Advance(time.Second)
		rn.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
		rn.h.clock.Advance(time.Second)
		rn.rate(conv, "bad", comment)
	}
	expectTexts := func(want ...string) {
		t.Helper()
		var got []string
		for _, it := range ratedItems(rn.agent, conv) {
			got = append(got, it["text"].(string))
		}
		if !slices.Equal(got, want) {
			t.Fatalf("items %v, want %v", got, want)
		}
	}
	again("second")
	rn.run(conv, 0, 1)
	expectTexts("second")

	again("third")
	again("fourth")
	if p := rn.fake.to(rn.run(conv, 0, 1), rn.agentB)[0].payload; p["body"] != "fourth" {
		t.Fatalf("payload %v", p)
	}
	expectTexts("fourth")

	rn.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	again("fifth")
	rn.h.runNotifications(rn.ws)
	expectPushes(t, rn.fake.take(), rn.agentB, "rated_bad")
	expectTexts("fifth", "fourth")
}

// A merge and a split lock the conversation and then move its feed items.
func TestRatedBadWaitsForTheConversationFirst(t *testing.T) {
	t.Parallel()
	rn := newRatingNotify(t)
	ctx := context.Background()
	conv := rn.closed(rn.agentID, rn.agent)
	rn.rate(conv, "bad", "first")
	rn.run(conv, 0, 1)
	for _, status := range []string{"open", "closed"} {
		rn.h.clock.Advance(time.Second)
		rn.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": status})
	}
	rn.h.clock.Advance(time.Second)
	rn.rate(conv, "bad", "second")
	jobs := rn.h.jobs("notify", rn.ws)
	if len(jobs) != 1 {
		t.Fatalf("%d notify jobs", len(jobs))
	}
	var args api.NotifyArgs
	if err := json.Unmarshal(jobs[0].args, &args); err != nil {
		t.Fatal(err)
	}
	tx, err := rn.h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = $2 FOR UPDATE", rn.ws, conv); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- rn.h.srv.Notify(ctx, args) }()
	waiting := false
	for range 200 {
		if err := rn.h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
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
	if _, err := tx.Exec(ctx, "SELECT 1 FROM member_feed WHERE workspace_id = $1 AND conversation_id = $2 FOR UPDATE NOWAIT", rn.ws, conv); err != nil {
		t.Fatalf("the job holds the earlier item while it waits for the conversation: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if items := ratedItems(rn.agent, conv); len(items) != 1 || items[0]["text"] != "second" {
		t.Fatalf("items %v", items)
	}
}

func TestLateRatingJobLeavesTheNewerRatingAlone(t *testing.T) {
	t.Parallel()
	rn := newRatingNotify(t)
	conv := rn.closed(rn.agentID, rn.agent)
	rn.rate(conv, "bad", "first")
	jobs := rn.h.jobs("notify", rn.ws)
	if len(jobs) != 1 {
		t.Fatalf("%d notify jobs", len(jobs))
	}
	var args api.NotifyArgs
	if err := json.Unmarshal(jobs[0].args, &args); err != nil {
		t.Fatal(err)
	}
	tx := rn.h.begin()
	execTx(t, tx, "hold the conversation", "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = $2 FOR UPDATE", rn.ws, conv)
	done := make(chan error, 1)
	go func() { done <- rn.h.srv.Notify(context.Background(), args) }()
	rn.h.waitBehind(tx)
	execTx(t, tx, "rate it again", "UPDATE conversations SET rated_at = rated_at + interval '1 minute' WHERE workspace_id = $1 AND id = $2", rn.ws, conv)
	commitTx(t, tx)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	rn.run(conv, 0, 0)
}

func TestRatedBadEmail(t *testing.T) {
	t.Parallel()
	rn := newRatingNotify(t)
	email := rn.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	conv := rn.closed(rn.agentID, rn.agent)
	rn.rate(conv, "bad", "nobody helped")
	rn.run(conv, 0, 1)
	checks := rn.h.emailChecks(rn.ws)
	if len(checks) != 1 || checks[0].MemberID.String() != rn.agentID {
		t.Fatalf("e-mail checks %+v", checks)
	}
	rn.h.clock.Advance(16 * time.Minute)
	if next, err := rn.h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil {
		t.Fatalf("next %v err %v", next, err)
	}
	mails := rn.h.mail.to(email)
	if m := mails[len(mails)-1]; !strings.Contains(m.Subject, "a conversation was rated bad") || !strings.Contains(m.Text, "> nobody helped") {
		t.Fatalf("mail %q %q", m.Subject, m.Text)
	}
}
