package api_test

import (
	"context"
	"net/http"
	"testing"
	"time"
)

func TestPersonPreferencesValidation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	now := h.clock.Now()
	for _, body := range []map[string]any{
		{"availability": "auto", "availability_until": now.Add(time.Hour)},
		{"availability_until": now.Add(time.Hour)},
		{"availability": "away", "availability_until": now.Add(30 * time.Second)},
		{"availability": "away", "availability_until": now.Add(31 * 24 * time.Hour)},
		{"time_zone": "+03:00"},
		{"notifications_paused_until": now.Add(8 * 24 * time.Hour)},
		{"notifications_paused_until": now.Add(-time.Minute)},
		{"quiet_hours": map[string]any{"days": []int{1}, "start": "22:00", "end": "08:00"}},
		{"time_zone": "UTC", "quiet_hours": map[string]any{"days": []int{1, 1}, "start": "22:00", "end": "08:00"}},
		{"time_zone": "UTC", "quiet_hours": map[string]any{"days": []int{7}, "start": "22:00", "end": "08:00"}},
		{"time_zone": "UTC", "quiet_hours": map[string]any{"days": []int{1}, "start": "22:00", "end": "22:00"}},
	} {
		tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/me", body)
	}

	until := now.Add(2 * time.Hour).UTC().Truncate(time.Second)
	r := tm.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{
		"availability": "away", "availability_until": until, "time_zone": "Europe/Istanbul",
		"notifications_paused_until": until, "quiet_hours": map[string]any{"days": []int{0, 6}, "start": "22:00", "end": "08:00"},
	})
	p := r.body["person"].(map[string]any)
	at := func(v any) time.Time {
		s, _ := v.(string)
		t, _ := time.Parse(time.RFC3339, s)
		return t
	}
	if p["availability"] != "away" || !at(p["availability_until"]).Equal(until) || p["time_zone"] != "Europe/Istanbul" ||
		!at(p["notifications_paused_until"]).Equal(until) || p["quiet_hours"].(map[string]any)["start"] != "22:00" {
		t.Fatalf("preferences: %s", r.raw)
	}
	r = tm.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "auto", "notifications_paused_until": nil, "quiet_hours": nil})
	p = r.body["person"].(map[string]any)
	if p["availability"] != "auto" || p["availability_until"] != nil || p["notifications_paused_until"] != nil || p["quiet_hours"] != nil || p["time_zone"] != "Europe/Istanbul" {
		t.Fatalf("cleared: %s", r.raw)
	}
}

func TestAwayUntilWakesAndAssignsWaiting(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+tm.inbox, map[string]any{"assignment_mode": "round_robin"})
	h.online(tm.ws, tm.agentID)
	tm.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away", "availability_until": h.clock.Now().Add(10 * time.Minute)})

	conv := tm.conversation(tm.owner)
	h.runAssignments(tm.ws)
	if a := assigneeOf(tm.owner, conv); a != "" {
		t.Fatalf("an away member got the conversation: %s", a)
	}
	ctx := context.Background()
	if err := h.srv.WakeAvailability(ctx); err != nil {
		t.Fatal(err)
	}
	if n := len(h.jobs("assign_waiting", tm.ws)); n != 0 {
		t.Fatalf("woke before the time: %d assign_waiting jobs", n)
	}

	h.clock.Advance(11 * time.Minute)
	h.heartbeat(tm.ws)
	if err := h.srv.WakeAvailability(ctx); err != nil {
		t.Fatal(err)
	}
	p := tm.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)
	if p["availability"] != "auto" || p["availability_until"] != nil {
		t.Fatalf("after the away time: %v", p)
	}
	if n := len(h.jobs("assign_waiting", tm.ws)); n != 1 {
		t.Fatalf("waking queued %d assign_waiting jobs", n)
	}
	h.runAssignments(tm.ws)
	if a := assigneeOf(tm.owner, conv); a != tm.agentID {
		t.Fatalf("the waiting conversation went to %q", a)
	}
}

func TestPausedNotificationsKeepTheFeed(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent := fake.subscribe(nt.agent)
	agentEmail := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	conv := nt.open(h, nt.live, "hello")
	h.runNotifications(nt.ws)
	fake.take()
	h.emailChecks(nt.ws)
	before := len(h.mail.to(agentEmail))

	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"notifications_paused_until": h.clock.Now().Add(time.Hour)})
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "look at this", "mentions": []string{nt.agentID}})
	h.runNotifications(nt.ws)
	if got := fake.take(); len(got) != 0 {
		t.Fatalf("a paused member got pushes: %v", events(got))
	}
	if items := pageItems(page(nt.agent, "/v1/me/feed")); len(items) != 1 || items[0]["event"] != "mentioned" {
		t.Fatalf("feed while paused: %v", items)
	}
	checks := h.emailChecks(nt.ws)
	if len(checks) != 1 {
		t.Fatalf("e-mail checks %d", len(checks))
	}
	h.clock.Advance(20 * time.Minute)
	if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil || len(h.mail.to(agentEmail)) != before {
		t.Fatalf("e-mail while paused: next %v err %v mails %d", next, err, len(h.mail.to(agentEmail))-before)
	}

	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"notifications_paused_until": nil})
	post(nt.owner, conv, map[string]any{"kind": "note", "body": "and this", "mentions": []string{nt.agentID}})
	h.runNotifications(nt.ws)
	expectPushes(t, fake.take(), agent, "mentioned")
}

func TestQuietHoursSkipPushAndDelayEmail(t *testing.T) {
	t.Parallel()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent := fake.subscribe(nt.agent)
	agentEmail := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	conv := nt.open(h, nt.live, "hello")
	h.runNotifications(nt.ws)
	fake.take()
	h.emailChecks(nt.ws)
	before := len(h.mail.to(agentEmail))

	now := h.clock.Now().UTC()
	start := now.Add(-time.Hour).Truncate(time.Minute)
	end := now.Add(3 * time.Hour).Truncate(time.Minute)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{
		"time_zone":   "UTC",
		"quiet_hours": map[string]any{"days": []int{0, 1, 2, 3, 4, 5, 6}, "start": start.Format("15:04"), "end": end.Format("15:04")},
	})
	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.agentID})
	h.runNotifications(nt.ws)
	if got := fake.take(); len(got) != 0 {
		t.Fatalf("pushes inside quiet hours: %v", events(got))
	}
	checks := h.emailChecks(nt.ws)
	if len(checks) != 1 {
		t.Fatalf("e-mail checks %d", len(checks))
	}
	h.clock.Advance(20 * time.Minute)
	ctx := context.Background()
	next, err := h.srv.SendNotificationEmail(ctx, checks[0])
	if err != nil || next == nil || !next.Equal(end) || len(h.mail.to(agentEmail)) != before {
		t.Fatalf("inside quiet hours: next %v (want %v) err %v mails %d", next, end, err, len(h.mail.to(agentEmail))-before)
	}
	h.clock.Advance(next.Sub(h.clock.Now()))
	if next, err = h.srv.SendNotificationEmail(ctx, checks[0]); err != nil || next != nil || len(h.mail.to(agentEmail)) != before+1 {
		t.Fatalf("after quiet hours: next %v err %v mails %d", next, err, len(h.mail.to(agentEmail))-before)
	}

	nt.write(h, conv, "still there?")
	h.runNotifications(nt.ws)
	expectPushes(t, fake.take(), agent, "message_in_my_conversation")
}
