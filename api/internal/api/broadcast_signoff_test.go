package api_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

func (bt broadcastTeam) admin(t *testing.T) (*client, string) {
	t.Helper()
	email := unique("admin") + "@example.com"
	bt.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": email, "role": "admin"})
	c := bt.h.client()
	c.signIn(email)
	return c, c.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
}

func signoffOf(c *client, id string) map[string]any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/signoff", nil).body
}

func approve(revision string, recipients int) map[string]any {
	return map[string]any{"decision": "approve", "revision": revision, "confirm_recipients": recipients}
}

// broadcastFeed is c's feed items about broadcast id, newest first.
func broadcastFeed(c *client, id string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range items(c.expect(http.StatusOK, "GET", "/v1/me/feed?limit=100", nil)) {
		if b, ok := it["broadcast"].(map[string]any); ok && b["id"] == id {
			out = append(out, it)
		}
	}
	return out
}

func sameInstant(v any, want time.Time) bool {
	s, _ := v.(string)
	got, err := time.Parse(time.RFC3339Nano, s)
	return err == nil && got.Equal(want)
}

func feedRows(t *testing.T, h *harness, ws, id string) int {
	t.Helper()
	var n int
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM member_feed WHERE workspace_id = $1 AND broadcast_id = $2", ws, id).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestBroadcastSignoffApproveSchedules(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	admin, adminID := bt.admin(t)
	ownerID := bt.ownerMemberID(t)
	id := bt.draft(t, map[string]any{"click_tracking": true})
	path := "/v1/broadcasts/" + id + "/signoff"

	none := signoffOf(bt.owner, id)
	if none["state"] != "none" || none["required"] != false || none["can_answer"] != false || len(none["eligible"].([]any)) != 1 ||
		none["eligible"].([]any)[0].(map[string]any)["id"] != adminID {
		t.Fatalf("sign-off before a request: %v", none)
	}
	sendAt := h.clock.Now().Add(48 * time.Hour).UTC().Truncate(time.Second)
	req := bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"note": "  Please check the offer  ", "send_at": sendAt.Format(time.RFC3339)}).body
	rev, _ := req["revision"].(string)
	if req["state"] != "requested" || req["note"] != "Please check the offer" || req["stale"] != false || req["can_answer"] != false || len(rev) != 16 ||
		req["requested_by"].(map[string]any)["member_id"] != ownerID || !sameInstant(req["send_at"], sendAt) {
		t.Fatalf("request: %v", req)
	}
	if s := bt.get(t, id)["signoff"].(map[string]any); s["state"] != "requested" || s["stale"] != false {
		t.Fatalf("broadcast's sign-off: %v", s)
	}
	if page := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts?signoff=requested", nil).body; len(page["items"].([]any)) != 1 || page["signoff_requested"] != float64(1) {
		t.Fatalf("awaiting approval tab: %v", page)
	}
	feed := broadcastFeed(admin, id)
	if len(feed) != 1 || feed[0]["event"] != "broadcast_approval_requested" || feed[0]["text"] != "Please check the offer" || feed[0]["actor"] == "" ||
		feed[0]["read"] != false || feed[0]["broadcast"].(map[string]any)["name"] != "October news" {
		t.Fatalf("reviewer's feed: %v", feed)
	}
	if got := signoffOf(admin, id); got["can_answer"] != true || got["revision"] != rev {
		t.Fatalf("reviewer's view: %v", got)
	}

	answer := path + "/answer"
	bt.owner.expectProblem(http.StatusConflict, "signoff_own_request", "POST", answer, approve(rev, 2))
	bt.scopedKey(h, "broadcasts:read", "broadcasts:send").expectProblem(http.StatusForbidden, "member_session_required", "POST", answer, approve(rev, 2))
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", answer, approve(rev, 2))
	admin.expectProblem(http.StatusConflict, "audience_changed", "POST", answer, approve(rev, 3))
	admin.expectProblem(http.StatusBadRequest, "validation_failed", "POST", answer, map[string]any{"decision": "approve", "revision": rev})
	stale := admin.expect(http.StatusConflict, "POST", answer, approve("0000000000000000", 2))
	if stale.str("code") != "changed_since_review" || stale.str("revision") != rev {
		t.Fatalf("stale revision: %s", stale.raw)
	}
	if b := bt.get(t, id); b["state"] != "draft" || b["signoff"].(map[string]any)["state"] != "requested" {
		t.Fatalf("a refused answer changed the draft: %v", b)
	}

	b := admin.expect(http.StatusOK, "POST", answer, approve(rev, 2)).body
	if b["state"] != "scheduled" || b["scheduled_by"] != adminID || !sameInstant(b["scheduled_at"], sendAt) || b["design_version"] == nil || b["signoff"] != nil {
		t.Fatalf("approved: %v", b)
	}
	if jobs := startJobs(t, h, bt.ws, id); len(jobs) != 1 || !jobs[0].at.Equal(sendAt) {
		t.Fatalf("start jobs: %+v", jobs)
	}
	var links int
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM broadcast_links WHERE workspace_id = $1 AND broadcast_id = $2", bt.ws, id).Scan(&links); err != nil {
		t.Fatal(err)
	}
	if links == 0 {
		t.Fatal("approving froze no links")
	}
	if got := signoffOf(bt.owner, id); got["state"] != "none" {
		t.Fatalf("sign-off after approval: %v", got)
	}
	if f := broadcastFeed(admin, id); len(f) != 1 || f[0]["read"] != true {
		t.Fatalf("reviewer's request after approval: %v", f)
	}
	if f := broadcastFeed(bt.owner, id); len(f) != 1 || f[0]["event"] != "broadcast_approved" || f[0]["actor"] == "" || f[0]["text"] != nil {
		t.Fatalf("author's feed: %v", f)
	}
	if got := strings.Join(kindsOf(broadcastActivityOf(t, bt.owner, id)), ","); got != "scheduled,signoff_approved,signoff_requested,created" {
		t.Fatalf("activity: %s", got)
	}
	var audits int
	if err := h.st.Pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND target_id = $2
		AND action IN ('broadcast.signoff_requested', 'broadcast.signoff_approved')`, bt.ws, id).Scan(&audits); err != nil {
		t.Fatal(err)
	}
	if audits != 2 {
		t.Fatalf("%d sign-off audit entries", audits)
	}
	admin.expectProblem(http.StatusConflict, "signoff_not_requested", "POST", answer, approve(rev, 2))
	bt.owner.expectProblem(http.StatusConflict, "not_draft", "POST", path, nil)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/unschedule", nil)
	if got := signoffOf(bt.owner, id); got["state"] != "none" {
		t.Fatalf("sign-off after unscheduling: %v", got)
	}

	outsider := newTeam(t, h)
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path, nil)
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "POST", path, nil)
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", path, nil)
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "POST", answer, approve(rev, 2))
}

func TestBroadcastSignoffChangesAndStale(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	admin, _ := bt.admin(t)
	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id + "/signoff"
	answer := path + "/answer"

	rev := bt.owner.expect(http.StatusOK, "POST", path, nil).str("revision")
	admin.expectProblem(http.StatusBadRequest, "validation_failed", "POST", answer, map[string]any{"decision": "request_changes", "revision": rev})
	back := admin.expect(http.StatusOK, "POST", answer, map[string]any{"decision": "request_changes", "revision": rev, "comment": "Fix the subject"}).body
	if back["state"] != "draft" || back["signoff"].(map[string]any)["state"] != "changes_requested" {
		t.Fatalf("changes requested: %v", back)
	}
	if f := broadcastFeed(bt.owner, id); len(f) != 1 || f[0]["event"] != "broadcast_changes_requested" || f[0]["text"] != "Fix the subject" {
		t.Fatalf("author's feed: %v", f)
	}
	if f := broadcastFeed(admin, id); len(f) != 1 || f[0]["read"] != true {
		t.Fatalf("reviewer's request after the answer: %v", f)
	}
	if s := signoffOf(bt.owner, id); s["state"] != "changes_requested" || s["comment"] != "Fix the subject" || s["can_answer"] != false {
		t.Fatalf("sign-off sent back: %v", s)
	}
	admin.expectProblem(http.StatusConflict, "signoff_not_requested", "POST", answer, approve(rev, 1))

	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"subject": "A better subject"})
	if s := bt.get(t, id)["signoff"].(map[string]any); s["stale"] != true {
		t.Fatalf("edited draft not stale: %v", s)
	}
	again := bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"note": "Fixed"}).body
	ch := again["changes_since"].(map[string]any)
	diff := ch["items"].([]any)
	if again["state"] != "requested" || again["stale"] != false || len(diff) != 1 || diff[0].(map[string]any)["field"] != "subject" ||
		diff[0].(map[string]any)["after"] != "A better subject" || ch["by"].(map[string]any)["kind"] != "member" {
		t.Fatalf("asked again: %v", again)
	}
	if f := broadcastFeed(admin, id); len(f) != 2 || f[0]["read"] != false || f[0]["text"] != "Fixed" {
		t.Fatalf("reviewer told again: %v", f)
	}

	seen := signoffOf(admin, id)["revision"].(string)
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"preheader": "Changed after the request"})
	r := admin.expect(http.StatusConflict, "POST", answer, approve(seen, 1))
	now := signoffOf(admin, id)
	if r.str("code") != "changed_since_review" || r.str("revision") != now["revision"] || now["stale"] != true {
		t.Fatalf("edit after the reviewer looked: %s %v", r.raw, now)
	}
	bt.owner.expect(http.StatusOK, "PUT", "/v1/email-designs/"+bt.design, map[string]any{"name": "News", "document": designDoc(
		map[string]any{"id": "h1", "type": "heading", "level": 1, "text": "Changed design"},
	), "base_version": 1})
	r = admin.expect(http.StatusConflict, "POST", answer, approve(now["revision"].(string), 1))
	if r.str("code") != "changed_since_review" || r.str("revision") == now["revision"] {
		t.Fatalf("design edit after the reviewer looked: %s", r.raw)
	}
	b := admin.expect(http.StatusOK, "POST", answer, approve(r.str("revision"), 1)).body
	if b["state"] != "scheduled" || b["design_version"] != float64(2) {
		t.Fatalf("approved: %v", b)
	}
}

func TestBroadcastSignoffRace(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	admin, _ := bt.admin(t)
	for i := range 6 {
		id := bt.draft(t, map[string]any{"subject": "Reviewed subject"})
		rev := bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/signoff", nil).str("revision")
		var ok sync.WaitGroup
		var approved, edited response
		ok.Add(2)
		go func() {
			defer ok.Done()
			approved = admin.do("POST", "/v1/broadcasts/"+id+"/signoff/answer", approve(rev, 1))
		}()
		go func() {
			defer ok.Done()
			edited = bt.owner.do("PATCH", "/v1/broadcasts/"+id, map[string]any{"subject": fmt.Sprintf("Edited %d", i)})
		}()
		ok.Wait()
		b := bt.get(t, id)
		switch {
		case approved.status == http.StatusOK:
			if b["state"] != "scheduled" || b["subject"] != "Reviewed subject" || edited.status != http.StatusConflict {
				t.Fatalf("approved, then the edit went through: %d %s; broadcast %v", edited.status, edited.raw, b)
			}
		case approved.status == http.StatusConflict:
			if b["state"] != "draft" || edited.status != http.StatusOK || (approved.str("code") != "changed_since_review" && approved.str("code") != "broadcast_changed") {
				t.Fatalf("refused approval: %s; edit %d; broadcast %v", approved.raw, edited.status, b)
			}
		default:
			t.Fatalf("approval: %d %s", approved.status, approved.raw)
		}
	}
}

func TestBroadcastSignoffPolicy(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	on := map[string]any{"broadcasts_require_signoff": true}
	bt.owner.expectProblem(http.StatusConflict, "signoff_needs_two_managers", "PATCH", "/v1/workspace", on)
	admin, adminID := bt.admin(t)
	bt.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "PATCH", "/v1/workspace", on)
	off := map[string]any{"broadcasts_require_signoff": false}
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/workspace", on)
	if w := bt.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", on).body; w["broadcasts"].(map[string]any)["require_signoff"] != true {
		t.Fatalf("policy: %v", w)
	}
	var audits int
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'workspace.broadcasts_signoff_policy_changed'", bt.ws).Scan(&audits); err != nil {
		t.Fatal(err)
	}
	if audits != 1 {
		t.Fatalf("%d policy audit entries", audits)
	}
	admin.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/workspace", off)

	id := bt.draft(t, nil)
	bt.owner.expectProblem(http.StatusConflict, "signoff_required", "POST", "/v1/broadcasts/"+id+"/schedule", nil)
	review := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/review", nil).body
	var item map[string]any
	for _, it := range review["items"].([]any) {
		if it.(map[string]any)["key"] == "signoff" {
			item = it.(map[string]any)
		}
	}
	if item == nil || item["status"] != "blocking" || review["ready"] != false {
		t.Fatalf("review under the policy: %v", review)
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"broadcasts_by_keys": true})
	key := bt.scopedKey(h, "broadcasts:read", "broadcasts:write", "broadcasts:send")
	key.expectProblem(http.StatusConflict, "signoff_required", "POST", "/v1/broadcasts/"+id+"/schedule", nil)

	asked := key.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/signoff", map[string]any{"note": "From the backend"}).body
	if asked["requested_by"].(map[string]any)["kind"] != "api_key" || asked["required"] != true || len(asked["eligible"].([]any)) != 1 ||
		asked["eligible"].([]any)[0].(map[string]any)["id"] != adminID {
		t.Fatalf("key's request: %v", asked)
	}
	if f := broadcastFeed(admin, id); len(f) != 1 || f[0]["event"] != "broadcast_approval_requested" {
		t.Fatalf("admin asked: %v", f)
	}
	if f := broadcastFeed(bt.owner, id); len(f) != 0 {
		t.Fatalf("the key's creator asked to answer its own request: %v", f)
	}
	if s := signoffOf(bt.owner, id); s["can_answer"] != false {
		t.Fatalf("the key's creator may answer: %v", s)
	}
	bt.owner.expectProblem(http.StatusConflict, "signoff_own_request", "POST", "/v1/broadcasts/"+id+"/signoff/answer", approve(asked["revision"].(string), 1))
	key.expectProblem(http.StatusForbidden, "member_session_required", "POST", "/v1/broadcasts/"+id+"/signoff/answer", approve(asked["revision"].(string), 1))
	b := admin.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/signoff/answer", approve(asked["revision"].(string), 1)).body
	if b["state"] != "scheduled" || b["scheduled_by"] != adminID {
		t.Fatalf("approved under the policy: %v", b)
	}
	bt.owner.expectProblem(http.StatusConflict, "signoff_required", "PATCH", "/v1/broadcasts/"+id, map[string]any{"pace": map[string]any{"per_hour": 10}})
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/unschedule", nil)
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"subject": "Changed after approval"})
	bt.owner.expectProblem(http.StatusConflict, "signoff_required", "POST", "/v1/broadcasts/"+id+"/schedule", nil)
	key.expectProblem(http.StatusConflict, "signoff_required", "POST", "/v1/broadcasts/"+id+"/schedule", nil)

	trig := bt.triggered(t, "marketing", 60, nil)
	bt.owner.expectProblem(http.StatusBadRequest, "signoff_not_for_triggered", "POST", "/v1/broadcasts/"+trig+"/signoff", nil)
	for _, it := range bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+trig+"/review", nil).body["items"].([]any) {
		if it.(map[string]any)["key"] == "signoff" {
			t.Fatalf("a triggered e-mail's review lists the sign-off: %v", it)
		}
	}
	if s := signoffOf(bt.owner, trig); s["required"] != false {
		t.Fatalf("triggered sign-off: %v", s)
	}
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+trig+"/schedule", nil)

	bt.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", off)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/schedule", nil)
	admin.expect(http.StatusOK, "PATCH", "/v1/workspace", on)
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'workspace.broadcasts_signoff_policy_changed'", bt.ws).Scan(&audits); err != nil {
		t.Fatal(err)
	}
	if audits != 3 {
		t.Fatalf("%d policy audit entries after off and on", audits)
	}
}

func unreadIn(c *client) float64 {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["unread"].(float64)
}

func TestBroadcastSignoffAnswers(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	admin, adminID := bt.admin(t)

	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id + "/signoff"
	sendAt := h.clock.Now().Add(48*time.Hour + 123456789*time.Nanosecond).UTC()
	rev := bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"send_at": sendAt.Format(time.RFC3339Nano)}).str("revision")
	if n := unreadIn(admin); n != 1 {
		t.Fatalf("workspace switcher counts %v unread for a sign-off request", n)
	}
	if s := signoffOf(admin, id); s["stale"] != false || s["revision"] != rev || !sameInstant(s["send_at"], sendAt.Truncate(time.Second)) {
		t.Fatalf("a send_at with nanoseconds: %v", s)
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+adminID, map[string]any{"role": "agent"})
	if n := unreadIn(admin); n != 0 {
		t.Fatalf("an agent without the inbox counts %v unread", n)
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+adminID, map[string]any{"role": "admin"})
	if b := admin.expect(http.StatusOK, "POST", path+"/answer", approve(rev, 1)).body; b["state"] != "scheduled" || !sameInstant(b["scheduled_at"], sendAt.Truncate(time.Second)) {
		t.Fatalf("approved with nanoseconds: %v", b)
	}

	id = bt.draft(t, nil)
	path = "/v1/broadcasts/" + id + "/signoff"
	for _, comment := range []string{"First", "Second"} {
		rev = bt.owner.expect(http.StatusOK, "POST", path, nil).str("revision")
		admin.expect(http.StatusOK, "POST", path+"/answer", map[string]any{"decision": "request_changes", "revision": rev, "comment": comment})
	}
	if f := broadcastFeed(bt.owner, id); len(f) != 1 || f[0]["text"] != "Second" || f[0]["read"] != false {
		t.Fatalf("author's feed after two change requests: %v", f)
	}

	rev = bt.owner.expect(http.StatusOK, "POST", path, nil).str("revision")
	past := map[string]any{"decision": "approve", "revision": rev, "confirm_recipients": 1, "send_at": h.clock.Now().Add(-time.Minute).Format(time.RFC3339)}
	admin.expectProblem(http.StatusConflict, "send_at_passed", "POST", path+"/answer", past)
	delete(past, "send_at")
	past["send_at_local"] = "2020-01-01T09:00"
	admin.expectProblem(http.StatusConflict, "send_at_passed", "POST", path+"/answer", past)
	if b := bt.get(t, id); b["state"] != "draft" || b["signoff"].(map[string]any)["state"] != "requested" {
		t.Fatalf("a past send time changed the draft: %v", b)
	}
	if b := admin.expect(http.StatusOK, "POST", path+"/answer", approve(rev, 1)).body; b["state"] != "scheduled" {
		t.Fatalf("approved now: %v", b)
	}
	if f := broadcastFeed(bt.owner, id); len(f) != 1 || f[0]["event"] != "broadcast_approved" {
		t.Fatalf("author's feed after approval: %v", f)
	}
}

func TestBroadcastSignoffWithdrawAndVisibility(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	admin, adminID := bt.admin(t)
	admin2, admin2ID := bt.admin(t)
	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id + "/signoff"

	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"reviewer_id": bt.agentID})
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"reviewer_id": bt.ownerMemberID(t)})
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"send_at": h.clock.Now().Add(-time.Hour).Format(time.RFC3339)})
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"send_at": h.clock.Now().Add(91 * 24 * time.Hour).Format(time.RFC3339)})
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", path, nil)

	named := bt.owner.expect(http.StatusOK, "POST", path, map[string]any{"reviewer_id": adminID}).body
	if named["reviewer"].(map[string]any)["id"] != adminID || len(broadcastFeed(admin, id)) != 1 || len(broadcastFeed(admin2, id)) != 0 {
		t.Fatalf("named reviewer: %v", named)
	}
	bt.owner.expect(http.StatusOK, "POST", path, nil)
	if len(broadcastFeed(admin, id)) != 1 || len(broadcastFeed(admin2, id)) != 1 || len(broadcastFeed(bt.agent, id)) != 0 {
		t.Fatal("every manager but the requester is asked, once")
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+admin2ID, map[string]any{"role": "agent"})
	if len(broadcastFeed(admin2, id)) != 0 {
		t.Fatal("an agent without the inbox sees the request")
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+admin2ID, map[string]any{"role": "admin"})

	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "DELETE", path, nil)
	admin.expect(http.StatusNoContent, "DELETE", path, nil)
	if len(broadcastFeed(admin, id)) != 0 || len(broadcastFeed(admin2, id)) != 0 {
		t.Fatal("withdrawing left the unread requests")
	}
	if s := signoffOf(bt.owner, id); s["state"] != "none" {
		t.Fatalf("withdrawn: %v", s)
	}
	admin.expectProblem(http.StatusConflict, "signoff_not_requested", "DELETE", path, nil)

	key := bt.scopedKey(h, "broadcasts:read", "broadcasts:write")
	key.expect(http.StatusOK, "POST", path, nil)
	other := bt.scopedKey(h, "broadcasts:read", "broadcasts:write")
	other.expectProblem(http.StatusForbidden, "forbidden", "DELETE", path, nil)
	key.expect(http.StatusNoContent, "DELETE", path, nil)

	bt.owner.expect(http.StatusOK, "POST", path, nil)
	bt.schedule(t, id)
	if s := signoffOf(bt.owner, id); s["state"] != "none" {
		t.Fatalf("scheduling left the sign-off: %v", s)
	}
	if f := broadcastFeed(admin, id); len(f) != 1 || f[0]["read"] != true {
		t.Fatalf("scheduling left the request unread: %v", f)
	}
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/unschedule", nil)

	for range 16 {
		bt.owner.expect(http.StatusOK, "POST", path, nil)
	}
	bt.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", path, nil)

	if feedRows(t, h, bt.ws, id) == 0 {
		t.Fatal("no feed rows before deleting")
	}
	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/broadcasts/"+id, nil)
	var signoffs int
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM broadcast_signoffs WHERE workspace_id = $1 AND broadcast_id = $2", bt.ws, id).Scan(&signoffs); err != nil {
		t.Fatal(err)
	}
	if n := feedRows(t, h, bt.ws, id); n != 0 || signoffs != 0 {
		t.Fatalf("deleting the broadcast left %d feed rows and %d sign-offs", n, signoffs)
	}

	mine := bt.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "My mail", "slug": unique("mine"), "owner_member_id": bt.ownerMemberID(t)}).body["inbox"].(map[string]any)["id"].(string)
	personal := bt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts", map[string]any{"inbox_id": mine, "name": "Private"}).str("id")
	bt.owner.expectProblem(http.StatusConflict, "personal_mailbox", "POST", "/v1/broadcasts/"+personal+"/signoff", nil)
}
