package api_test

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/store"
)

func feedChangedWithin(w *wsClient, d time.Duration) int {
	n := 0
	deadline := time.After(d)
	for {
		select {
		case m := <-w.msgs:
			if m.Type == "feed.changed" {
				n++
			}
		case <-deadline:
			return n
		}
	}
}

func TestFeedChangedReachesOnlyTheMember(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	conv := tm.conversation(tm.owner)
	agent := tm.agent.dial("")
	agent.ready()
	owner := tm.owner.dial("")
	owner.ready()

	post(tm.apiKey(h), conv, map[string]any{"kind": "note", "body": "look", "mentions": []string{tm.agentID}})
	h.runNotifications(tm.ws)
	if m := agent.nextOf("feed.changed"); string(m.Data) != "{}" || m.ID != 0 {
		t.Fatalf("feed.changed %s id %d", m.Data, m.ID)
	}
	if n := feedChangedWithin(owner, 400*time.Millisecond); n != 0 {
		t.Fatalf("the author got %d feed.changed", n)
	}

	feedChangedWithin(agent, 300*time.Millisecond)
	tm.agent.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"all": true})
	if n := feedChangedWithin(agent, 500*time.Millisecond); n != 1 {
		t.Fatalf("the reader got %d feed.changed after reading", n)
	}
	if n := feedChangedWithin(owner, 300*time.Millisecond); n != 0 {
		t.Fatalf("another member got %d feed.changed after a read", n)
	}

	var stored int
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM events WHERE workspace_id = $1 AND type = 'feed.changed'", tm.ws).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if stored != 0 {
		t.Fatalf("%d feed.changed events were stored", stored)
	}
}

func TestAfterCommitSkipsRolledBackWork(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ctx := context.Background()
	var ran []string
	err := h.st.InTx(ctx, func(q *store.Queries) error {
		q.AfterCommit(func() { ran = append(ran, "rolled back") })
		return errors.New("fail")
	})
	if err == nil || len(ran) != 0 {
		t.Fatalf("err %v, ran %v", err, ran)
	}
	err = h.st.InTx(ctx, func(q *store.Queries) error {
		q.AfterCommit(func() { ran = append(ran, "outer") })
		_ = q.Savepoint(ctx, func(q *store.Queries) error {
			q.AfterCommit(func() { ran = append(ran, "undone") })
			return errors.New("fail")
		})
		return q.Savepoint(ctx, func(q *store.Queries) error {
			q.AfterCommit(func() { ran = append(ran, "kept") })
			return nil
		})
	})
	if err != nil || len(ran) != 2 || ran[0] != "outer" || ran[1] != "kept" {
		t.Fatalf("err %v, ran %v", err, ran)
	}
}

func TestFeedBroadcastDetails(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	admin, _ := bt.admin(t)
	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id + "/signoff"
	inbox := bt.get(t, id)["inbox_id"]

	sendAt := h.clock.Now().Add(48 * time.Hour).UTC().Truncate(time.Second)
	rev := bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"note": "check", "send_at": sendAt.Format(time.RFC3339)}).str("revision")
	b := broadcastFeed(admin, id)[0]["broadcast"].(map[string]any)
	if b["inbox_id"] != inbox || !sameInstant(b["send_at"], sendAt) {
		t.Fatalf("request with a time: %v", b)
	}

	bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"note": "again"})
	b = broadcastFeed(admin, id)[0]["broadcast"].(map[string]any)
	if b["inbox_id"] != inbox || b["send_at"] != nil {
		t.Fatalf("request without a time: %v", b)
	}

	bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"note": "third", "send_at": sendAt.Format(time.RFC3339)})
	rev = signoffOf(bt.owner, id)["revision"].(string)
	admin.expect(http.StatusOK, "POST", path+"/answer", approve(rev, 2))
	f := broadcastFeed(bt.owner, id)
	if len(f) != 1 || f[0]["event"] != "broadcast_approved" {
		t.Fatalf("author's feed: %v", f)
	}
	if b = f[0]["broadcast"].(map[string]any); b["inbox_id"] != inbox || !sameInstant(b["send_at"], sendAt) {
		t.Fatalf("scheduled broadcast: %v", b)
	}
}

func TestContactListOnline(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	cs.start("hello")
	idle := ct.session(h, map[string]any{})
	idle.start("hello too")
	foreign := other.session(h, map[string]any{})
	foreign.start("not yours")

	online := func() map[string]any {
		got := map[string]any{}
		for _, it := range items(ct.owner.expect(http.StatusOK, "GET", "/v1/contacts?limit=100", nil)) {
			got[it["id"].(string)] = it["online"]
		}
		return got
	}
	if got := online(); got[cs.contactID] != false || got[idle.contactID] != false {
		t.Fatalf("nobody connected: %v", got)
	}
	visitor, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	visitor.ready()
	stranger, _, err := dialContact(h, foreign.token, other.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	stranger.ready()
	got := online()
	if got[cs.contactID] != true || got[idle.contactID] != false {
		t.Fatalf("one connected: %v", got)
	}
	if _, ok := got[foreign.contactID]; ok {
		t.Fatalf("another workspace's contact listed: %v", got)
	}
	h.clock.Advance(10 * time.Minute)
	if got := online(); got[cs.contactID] != false {
		t.Fatalf("connection not seen for 10 minutes: %v", got)
	}
}

func TestFeedChangedOnSignoffWithdrawAndApproval(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	admin, _ := bt.admin(t)
	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id + "/signoff"
	sendAt := h.clock.Now().Add(48 * time.Hour).UTC().Truncate(time.Second).Format(time.RFC3339)

	reviewer := admin.dial("")
	reviewer.ready()
	bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"send_at": sendAt})
	if n := feedChangedWithin(reviewer, 500*time.Millisecond); n != 1 {
		t.Fatalf("reviewer got %d feed.changed for the request", n)
	}
	bt.owner.expect(http.StatusNoContent, "DELETE", path, nil)
	if n := feedChangedWithin(reviewer, 500*time.Millisecond); n != 1 {
		t.Fatalf("reviewer got %d feed.changed for the withdrawal", n)
	}

	bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"send_at": sendAt})
	feedChangedWithin(reviewer, 500*time.Millisecond)
	rev := signoffOf(bt.owner, id)["revision"].(string)
	admin.expect(http.StatusOK, "POST", path+"/answer", approve(rev, 2))
	if n := feedChangedWithin(reviewer, 500*time.Millisecond); n < 1 {
		t.Fatal("reviewer got no feed.changed when approving marked the request read")
	}
}
