package api_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestAnalyticsRealtimeGoalsAndOpenChats(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	ctx := context.Background()
	h.clock.Set(time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	id, key := createProperty(tm.owner, map[string]any{"name": "Live", "domains": []string{"example.com"}, "inbox_id": tm.inbox})
	plain, _ := createProperty(tm.owner, map[string]any{"name": "Plain", "domains": []string{"example.com"}})

	goal := func(body map[string]any) string {
		return tm.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+id+"/goals", body).str("id")
	}
	pricing := goal(map[string]any{"name": "Pricing", "kind": "pageview", "path_pattern": "/pricing"})
	pro := goal(map[string]any{"name": "Pro signup", "kind": "event", "event_name": "Signup", "prop_key": "plan", "prop_value": "pro"})
	signup := goal(map[string]any{"name": "Signed up", "kind": "event", "event_name": "Signup"})
	goal(map[string]any{"name": "Never", "kind": "pageview", "path_pattern": "/never"})
	for i := 1; i <= 9; i++ {
		goal(map[string]any{"name": fmt.Sprintf("Z%d", i), "kind": "pageview", "path_pattern": "/pricing"})
	}

	h.clock.Advance(time.Minute)
	send(h, key, "203.0.113.9", uaMac, view("/pricing"))
	send(h, key, "203.0.113.9", uaMac, event("Signup", "/pricing", map[string]any{"plan": "pro"}, nil))
	h.clock.Advance(40 * time.Minute)
	for _, s := range []struct {
		ip, ua string
		ev     map[string]any
	}{
		{"203.0.113.1", uaMac, view("/pricing")},
		{"203.0.113.1", uaMac, event("Signup", "/pricing", map[string]any{"plan": "pro"}, nil)},
		{"203.0.113.1", uaMac, event("Signup", "/pricing", map[string]any{"plan": "pro"}, nil)},
		{"203.0.113.2", uaWindows, view("/pricing")},
		{"203.0.113.2", uaWindows, event("Signup", "/pricing", map[string]any{"plan": "free"}, nil)},
		{"203.0.113.3", uaPixel, view("/pricing")},
		{"203.0.113.3", uaPixel, event("Signup", "/pricing", map[string]any{"plan": "pro"}, nil)},
	} {
		h.clock.Advance(time.Minute)
		send(h, key, s.ip, s.ua, s.ev)
	}
	h.flushAnalytics()
	if _, err := h.st.Pool.Exec(ctx, "UPDATE analytics_visits SET bot = true WHERE workspace_id = $1 AND property_id = $2 AND device = 2", tm.ws, id); err != nil {
		t.Fatal(err)
	}

	ownerID := tm.owner.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	otherInbox := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Other", "slug": "other"}).body["inbox"].(map[string]any)["id"].(string)
	conv := func(ws, inbox, contact, extra string) {
		t.Helper()
		if _, err := h.st.Pool.Exec(ctx, `INSERT INTO conversations (id, workspace_id, inbox_id, contact_id, channel_kind, last_activity_at, created_at, updated_at)
			VALUES (gen_random_uuid(), $1, $2, $3, 'chat', now(), now(), now())`, ws, inbox, contact); err != nil {
			t.Fatal(err)
		}
		if extra != "" {
			if _, err := h.st.Pool.Exec(ctx, `UPDATE conversations SET `+extra+` WHERE id = (SELECT id FROM conversations WHERE workspace_id = $1 ORDER BY created_at DESC, ctid DESC LIMIT 1)`, ws); err != nil {
				t.Fatal(err)
			}
		}
	}
	for _, extra := range []string{"", "", "channel_kind = 'email'", "status = 'closed'", "status = 'snoozed', snooze_until = now() + interval '1 day'", "status = 'pending'", "spam = true",
		"trashed_at = now()", "kind = 'feedback', feedback = '{}'", "draft_of = '" + ownerID + "'"} {
		conv(tm.ws, tm.inbox, tm.contact, extra)
	}
	conv(tm.ws, otherInbox, tm.contact, "")
	conv(other.ws, other.inbox, other.contact, "")

	rt := tm.owner.expect(http.StatusOK, "GET", "/v1/analytics/properties/"+id+"/realtime", nil)
	if rt.body["open_chats"] != 2.0 {
		t.Fatalf("open chats %s", rt.raw)
	}
	if rt.body["visitors"] != 2.0 || rt.body["goal_conversions"] != 25.0 {
		t.Fatalf("goal conversions %s", rt.raw)
	}
	var got []string
	for _, g := range rt.body["goals"].([]any) {
		m := g.(map[string]any)
		got = append(got, fmt.Sprintf("%s:%v/%v", m["name"], m["conversions"], m["visitors"]))
	}
	if strings.Join(got, " ") != "Signed up:3/2 Pricing:2/2 Pro signup:2/1 Z1:2/2 Z2:2/2 Z3:2/2 Z4:2/2 Z5:2/2 Z6:2/2 Z7:2/2" {
		t.Fatalf("goals %s", rt.raw)
	}
	first := rt.body["goals"].([]any)[0].(map[string]any)
	if first["goal_id"] != signup || rt.body["goals"].([]any)[1].(map[string]any)["goal_id"] != pricing || rt.body["goals"].([]any)[2].(map[string]any)["goal_id"] != pro {
		t.Fatalf("goal ids %s", rt.raw)
	}

	none := tm.owner.expect(http.StatusOK, "GET", "/v1/analytics/properties/"+plain+"/realtime", nil)
	for _, f := range []string{"open_chats", "goals", "goal_conversions"} {
		if _, ok := none.body[f]; ok {
			t.Fatalf("a property without an inbox or goals has %s: %s", f, none.raw)
		}
	}
	quiet, _ := createProperty(tm.owner, map[string]any{"name": "Quiet", "domains": []string{"example.com"}})
	tm.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+quiet+"/goals", map[string]any{"name": "Pricing", "kind": "pageview", "path_pattern": "/pricing"})
	q := tm.owner.expect(http.StatusOK, "GET", "/v1/analytics/properties/"+quiet+"/realtime", nil)
	if !strings.Contains(string(q.raw), `"goals":[]`) || q.body["goal_conversions"] != 0.0 {
		t.Fatalf("goals none completed %s", q.raw)
	}

	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/analytics/properties/"+id+"/realtime", nil)
	outside := h.client()
	outside.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "outside", "inbox_ids": []string{otherInbox}, "scopes": []string{"analytics:read"}}).str("secret")
	outside.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/analytics/properties/"+id+"/realtime", nil)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	if r := tm.agent.expect(http.StatusOK, "GET", "/v1/analytics/properties/"+id+"/realtime", nil); r.body["open_chats"] != 2.0 {
		t.Fatalf("a member of the inbox %s", r.raw)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/analytics/properties/"+id+"/realtime", nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/analytics/properties/"+id+"/realtime", nil)

	share := tm.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+id+"/shares", map[string]any{"name": "Live", "views": []string{"realtime"}})
	base := "/client/v1/analytics-shares/" + share.str("token")
	anyone := h.client()
	shared := anyone.expect(http.StatusOK, "GET", base+"/realtime", nil)
	for _, f := range []string{"open_chats", "goals", "goal_conversions"} {
		if _, ok := shared.body[f]; ok {
			t.Fatalf("a link without the goals view has %s: %s", f, shared.raw)
		}
	}
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/analytics/properties/"+id+"/shares/"+share.body["share"].(map[string]any)["id"].(string), map[string]any{"views": []string{"realtime", "goals"}})
	shared = anyone.expect(http.StatusOK, "GET", base+"/realtime", nil)
	if _, ok := shared.body["open_chats"]; ok || shared.body["goal_conversions"] != 25.0 || len(shared.body["goals"].([]any)) != 10 {
		t.Fatalf("a link with the goals view %s", shared.raw)
	}

	reader := tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "live", "scopes": []string{"analytics:read"}}).str("secret")
	out, errText := callTool(t, h.mcpSession(reader), "analytics_realtime", map[string]any{"property_id": id})
	if errText != "" || out["open_chats"] != 2.0 || out["goal_conversions"] != 25.0 || len(out["goals"].([]any)) != 10 ||
		out["goals"].([]any)[0].(map[string]any)["name"] != "Signed up" {
		t.Fatalf("analytics_realtime %v %s", out, errText)
	}

	if _, err := h.st.Pool.Exec(ctx, `UPDATE conversations SET status = 'closed' WHERE workspace_id = $1 AND inbox_id = $2 AND status = 'open'
		AND channel_kind = 'chat' AND kind = 'conversation' AND NOT spam AND trashed_at IS NULL AND draft_of IS NULL
		AND id = (SELECT id FROM conversations WHERE workspace_id = $1 AND inbox_id = $2 AND status = 'open' AND channel_kind = 'chat' AND kind = 'conversation'
			AND NOT spam AND trashed_at IS NULL AND draft_of IS NULL LIMIT 1)`, tm.ws, tm.inbox); err != nil {
		t.Fatal(err)
	}
	if r := tm.owner.expect(http.StatusOK, "GET", "/v1/analytics/properties/"+id+"/realtime", nil); r.body["open_chats"] != 2.0 {
		t.Fatalf("open chats are cached for ten seconds: %s", r.raw)
	}
	h.clock.Advance(11 * time.Second)
	if r := tm.owner.expect(http.StatusOK, "GET", "/v1/analytics/properties/"+id+"/realtime", nil); r.body["open_chats"] != 1.0 {
		t.Fatalf("a closed chat still counts: %s", r.raw)
	}
}
