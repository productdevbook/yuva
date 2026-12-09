package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

func broadcastActivityOf(t *testing.T, c *client, id string) []map[string]any {
	t.Helper()
	var out []map[string]any
	cursor := ""
	for {
		r := c.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/activity?limit=3"+cursor, nil)
		for _, it := range r.body["items"].([]any) {
			out = append(out, it.(map[string]any))
		}
		next := r.str("next_cursor")
		if next == "" {
			return out
		}
		cursor = "&cursor=" + next
	}
}

func kindsOf(items []map[string]any) []string {
	var out []string
	for _, it := range items {
		out = append(out, it["kind"].(string))
	}
	return out
}

func TestBroadcastActivityRecordsEachAction(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	ownerID := bt.ownerMemberID(t)
	bt.subscribeMany(t, "a-bad", 12)
	bt.subscribeMany(t, "b-good", 250)
	bs.refuse = func(to string) error {
		if strings.HasPrefix(to, "a-bad") {
			return badMailbox(to)
		}
		return nil
	}
	id := bt.draft(t, nil)
	before := bt.get(t, id)["updated_at"]
	bt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts/"+id+"/comments", map[string]any{"body": "  Looks good to me  "})
	if after := bt.get(t, id)["updated_at"]; after != before {
		t.Fatalf("a comment changed updated_at: %v -> %v", before, after)
	}
	bt.owner.expect(http.StatusAccepted, "POST", "/v1/broadcasts/"+id+"/test", nil)
	scheduleAt(bt, id, h.clock.Now().Add(24*time.Hour))
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/unschedule", nil)
	bt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts/"+id+"/comments", map[string]any{"body": "ready"})
	bt.schedule(t, id)
	bt.run(t)
	if b := bt.get(t, id); b["state"] != "paused" || b["pause_reason"] != "bounce_rate" {
		t.Fatalf("not paused by the bounce rate: %v", b)
	}
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/resume", nil)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/pause", nil)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/cancel", nil)

	items := broadcastActivityOf(t, bt.owner, id)
	want := []string{"cancelled", "paused", "resumed", "paused", "scheduled", "comment", "unscheduled", "scheduled", "test_sent", "comment", "created"}
	if got := kindsOf(items); strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("activity kinds:\n got %v\nwant %v", got, want)
	}
	seen := map[string]bool{}
	for i, it := range items {
		if seen[it["id"].(string)] {
			t.Fatalf("item %d repeats across pages: %v", i, it)
		}
		seen[it["id"].(string)] = true
		actor := it["actor"].(map[string]any)
		if i == 3 {
			d := it["detail"].(map[string]any)
			if actor["kind"] != "system" || actor["member_id"] != nil || d["reason"] != "bounce_rate" || d["detail"] == "" {
				t.Fatalf("automatic pause: %v", it)
			}
			continue
		}
		if actor["kind"] != "member" || actor["member_id"] != ownerID || actor["name"] == nil {
			t.Fatalf("item %d (%s) actor: %v", i, it["kind"], actor)
		}
	}
	if d := items[1]["detail"].(map[string]any); d["reason"] != "member" {
		t.Fatalf("member pause detail: %v", items[1])
	}
	if d := items[4]["detail"].(map[string]any); d["recipients"] != float64(262) || d["send_at"] == nil {
		t.Fatalf("scheduled detail: %v", items[4])
	}
	if d := items[8]["detail"].(map[string]any); len(d["member_ids"].([]any)) != 1 || d["member_ids"].([]any)[0] != ownerID {
		t.Fatalf("test detail: %v", items[8])
	}
	if items[9]["body"] != "Looks good to me" || items[10]["id"] != id {
		t.Fatalf("first comment or created entry: %v %v", items[9], items[10])
	}
}

func TestBroadcastCommentRules(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id + "/comments"

	byOwner := bt.owner.expect(http.StatusCreated, "POST", path, map[string]any{"body": "owner says"}).str("id")
	key := bt.scopedKey(h, "broadcasts:read", "broadcasts:write")
	byKey := key.expect(http.StatusCreated, "POST", path, map[string]any{"body": "key says"})
	if a := byKey.body["actor"].(map[string]any); a["kind"] != "api_key" || a["api_key_id"] == nil {
		t.Fatalf("key comment actor: %v", byKey.body)
	}
	byOwner2 := bt.owner.expect(http.StatusCreated, "POST", path, map[string]any{"body": "to be removed by a bot"}).str("id")
	other := bt.scopedKey(h, "broadcasts:read", "broadcasts:write")
	other.expect(http.StatusNoContent, "DELETE", path+"/"+byOwner2, nil)
	readOnly := bt.scopedKey(h, "broadcasts:read")
	readOnly.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", path, map[string]any{"body": "x"})
	readOnly.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/activity", nil)

	bt.agent.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/activity", nil)
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", path, map[string]any{"body": "agent says"})
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "DELETE", path+"/"+byOwner, nil)
	stranger, _ := bt.newAgent(bt.inbox)
	stranger.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/broadcasts/"+id+"/activity", nil)
	stranger.expectProblem(http.StatusNotFound, "not_found", "POST", path, map[string]any{"body": "x"})

	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"body": "   "})
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"body": strings.Repeat("a", 2001)})

	key.expect(http.StatusNoContent, "DELETE", path+"/"+byKey.str("id"), nil)
	byKey2 := key.expect(http.StatusCreated, "POST", path, map[string]any{"body": "again"}).str("id")
	bt.owner.expect(http.StatusNoContent, "DELETE", path+"/"+byKey2, nil)
	bt.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", path+"/"+byKey2, nil)

	bt.owner.expect(http.StatusAccepted, "POST", "/v1/broadcasts/"+id+"/test", nil)
	var testID string
	for _, it := range broadcastActivityOf(t, bt.owner, id) {
		if it["kind"] == "test_sent" {
			testID = it["id"].(string)
		}
	}
	bt.owner.expectProblem(http.StatusConflict, "not_a_comment", "DELETE", path+"/"+testID, nil)
	bt.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", path+"/"+id, nil)

	outsider := newTeam(t, h)
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/broadcasts/"+id+"/activity", nil)
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "POST", path, map[string]any{"body": "x"})
	outsider.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", path+"/"+byOwner, nil)

	for i := 0; i < 28; i++ {
		key.expect(http.StatusCreated, "POST", path, map[string]any{"body": "spam"})
	}
	key.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", path, map[string]any{"body": "one too many"})
	bt.owner.expect(http.StatusCreated, "POST", path, map[string]any{"body": "owners count apart"})

	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/broadcasts/"+id, nil)
	var left int
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM broadcast_activity WHERE workspace_id = $1 AND broadcast_id = $2", bt.ws, id).Scan(&left); err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Fatalf("%d activity rows left after the broadcast was deleted", left)
	}
}
