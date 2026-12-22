package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

func hoursOff(closures ...map[string]any) map[string]any {
	return map[string]any{"enabled": false, "intervals": []any{}, "closures": append([]map[string]any{}, closures...)}
}

func weekHours(start, end string, closures ...map[string]any) map[string]any {
	var ivs []map[string]any
	for _, d := range []string{"mon", "tue", "wed", "thu", "fri"} {
		ivs = append(ivs, map[string]any{"day": d, "start": start, "end": end})
	}
	return map[string]any{"enabled": true, "intervals": ivs, "closures": append([]map[string]any{}, closures...)}
}

func closedOn(from, to string) map[string]any { return map[string]any{"from": from, "to": to} }

func closedYearly(from, to string) map[string]any {
	return map[string]any{"from": from, "to": to, "yearly": true}
}

func (ct chatTeam) hours(tz string, hours map[string]any) response {
	return ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"timezone": tz, "business_hours": hours})
}

func closuresOf(r response) []any {
	list, _ := r.body["business_hours"].(map[string]any)["closures"].([]any)
	return list
}

func TestClosuresWriteAndOlderClients(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	path := "/v1/inboxes/" + ct.chatInbox
	if got := closuresOf(ct.owner.expect(http.StatusOK, "GET", path, nil)); got == nil || len(got) != 0 {
		t.Fatalf("an inbox without closures answers %v, want []", got)
	}

	many := make([]map[string]any, 101)
	for i := range many {
		many[i] = closedOn("2027-01-01", "2027-01-01")
	}
	for _, c := range []struct {
		closures []map[string]any
		detail   string
	}{
		{[]map[string]any{closedOn("2027-01-01", "2027-01-01"), closedOn("2027-01-02", "2027-01-01")}, "closures[1].to must not be before from"},
		{[]map[string]any{closedOn("2027-01-01", "2028-01-02")}, "a closure spans at most 366 days"},
		{[]map[string]any{closedYearly("2027-01-01", "2027-02-01")}, "a yearly closure spans at most 31 days"},
		{[]map[string]any{{"from": "2027-01-01"}}, "closures[0] needs from and to"},
		{[]map[string]any{{"from": "2027-01-01", "to": "2027-01-01", "name": strings.Repeat("x", 101)}}, "closures[0].name must be at most 100 characters"},
		{many, "business_hours has more than 100 closures"},
	} {
		r := ct.owner.do("PATCH", path, map[string]any{"business_hours": hoursOff(c.closures...)})
		if r.status != http.StatusBadRequest || r.body["code"] != "validation_failed" || r.body["detail"] != c.detail {
			t.Errorf("want %q, got %d %s", c.detail, r.status, r.raw)
		}
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/inboxes", map[string]any{
		"name": "Shop", "slug": unique("shop"), "business_hours": hoursOff(closedOn("2027-01-02", "2027-01-01")),
	})
	if r := ct.owner.do("PATCH", path, map[string]any{"business_hours": hoursOff(closedOn("2027-02-29", "2027-03-01"))}); r.status != http.StatusBadRequest {
		t.Errorf("a day that does not exist: %d %s", r.status, r.raw)
	}

	longest := closedOn("2027-01-01", "2028-01-01")
	longest["name"] = "  Refit "
	r := ct.hours("UTC", hoursOff(longest, closedYearly("2027-12-24", "2028-01-23")))
	first := closuresOf(r)[0].(map[string]any)
	if first["name"] != "Refit" || first["yearly"] != false || first["from"] != "2027-01-01" || first["to"] != "2028-01-01" {
		t.Fatalf("stored closure %v", first)
	}

	older := map[string]any{"business_hours": map[string]any{"enabled": true, "intervals": []any{map[string]any{"day": "mon", "start": "09:00", "end": "17:00"}}}}
	r = ct.owner.expect(http.StatusOK, "PATCH", path, older)
	if len(closuresOf(r)) != 2 || r.body["business_hours"].(map[string]any)["enabled"] != true {
		t.Fatalf("a write without closures changed them: %s", r.raw)
	}
	if r = ct.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"name": "Renamed"}); len(closuresOf(r)) != 2 {
		t.Fatalf("a write without hours changed the closures: %s", r.raw)
	}

	site := h.client()
	site.origin = ct.origin
	public := site.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
	if got := closuresOf(public); len(got) != 2 || strings.Contains(string(public.raw), "Refit") || got[0].(map[string]any)["from"] != "2027-01-01" {
		t.Fatalf("client payload %s", public.raw)
	} else if _, ok := got[0].(map[string]any)["name"]; ok {
		t.Fatalf("client payload carries the name: %s", public.raw)
	}

	other := newTeam(t, h)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", path, map[string]any{"business_hours": hoursOff()})
	if r := ct.agent.do("PATCH", path, map[string]any{"business_hours": hoursOff()}); r.status != http.StatusForbidden {
		t.Fatalf("an agent changed the closures: %d %s", r.status, r.raw)
	}
	if got := closuresOf(ct.hours("UTC", hoursOff())); got == nil || len(got) != 0 {
		t.Fatalf("[] left %v", got)
	}
}

func TestClosedDaysCloseTheInbox(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	site := h.client()
	site.origin = ct.origin
	openAt := func(at string) bool {
		t.Helper()
		when, err := time.Parse(time.RFC3339, at)
		if err != nil {
			t.Fatal(err)
		}
		h.clock.Set(when)
		return site.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body["open_now"].(bool)
	}
	type probe struct {
		at   string
		open bool
	}
	start := h.clock.Now()
	for _, c := range []struct {
		name   string
		tz     string
		hours  map[string]any
		probes []probe
	}{
		{"whole days in the inbox's time zone, hours off", "Europe/Istanbul", hoursOff(closedOn("2027-04-23", "2027-04-24")), []probe{
			{"2027-04-22T20:59:59Z", true}, {"2027-04-22T21:00:00Z", false}, {"2027-04-24T20:59:59Z", false}, {"2027-04-24T21:00:00Z", true}, {"2028-04-23T09:00:00Z", true},
		}},
		{"over weekly hours", "UTC", weekHours("09:00", "17:00", closedOn("2027-04-23", "2027-04-23")), []probe{
			{"2027-04-22T10:00:00Z", true}, {"2027-04-23T10:00:00Z", false}, {"2027-04-24T10:00:00Z", false}, {"2027-04-26T10:00:00Z", true}, {"2027-04-26T18:00:00Z", false},
		}},
		{"yearly over New Year", "UTC", hoursOff(closedYearly("2020-12-30", "2021-01-02")), []probe{
			{"2027-12-29T12:00:00Z", true}, {"2027-12-30T12:00:00Z", false}, {"2028-01-02T12:00:00Z", false}, {"2028-01-03T12:00:00Z", true}, {"2030-12-31T12:00:00Z", false},
		}},
		{"yearly 29 February", "UTC", hoursOff(closedYearly("2024-02-29", "2024-02-29")), []probe{
			{"2027-02-28T12:00:00Z", true}, {"2027-03-01T12:00:00Z", true}, {"2028-02-28T12:00:00Z", true}, {"2028-02-29T12:00:00Z", false}, {"2028-03-01T12:00:00Z", true},
		}},
		{"yearly over the end of February, typed in a common year", "UTC", hoursOff(closedYearly("2027-02-28", "2027-03-01")), []probe{
			{"2028-02-27T12:00:00Z", true}, {"2028-02-28T12:00:00Z", false}, {"2028-02-29T12:00:00Z", false}, {"2028-03-01T12:00:00Z", false}, {"2028-03-02T12:00:00Z", true},
		}},
		{"the day the clocks change", "Europe/Berlin", hoursOff(closedOn("2027-03-28", "2027-03-28"), closedOn("2027-10-31", "2027-10-31")), []probe{
			{"2027-03-27T22:59:59Z", true}, {"2027-03-27T23:00:00Z", false}, {"2027-03-28T21:59:59Z", false}, {"2027-03-28T22:00:00Z", true},
			{"2027-10-30T21:59:59Z", true}, {"2027-10-30T22:00:00Z", false}, {"2027-10-31T22:59:59Z", false}, {"2027-10-31T23:00:00Z", true},
		}},
	} {
		h.clock.Set(start)
		ct.hours(c.tz, c.hours)
		for _, p := range c.probes {
			if got := openAt(p.at); got != p.open {
				t.Errorf("%s: open_now at %s is %v", c.name, p.at, got)
			}
		}
	}
}

func TestClosedDaysStopPresenceAssignmentAndRules(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	h.clock.Set(time.Date(2027, 4, 23, 12, 0, 0, 0, time.UTC))
	ct := newChatTeam(t, h, "live", true)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"assignment_mode": "round_robin"})
	ct.hours("UTC", hoursOff(closedOn("2027-04-23", "2027-04-23")))
	h.online(ct.ws, ct.agentID)
	cs := ct.session(h, map[string]any{})
	available := func() any {
		return cs.expect(http.StatusOK, "GET", "/client/v1/session", nil).body["inbox"].(map[string]any)["presence"].(map[string]any)["available"]
	}
	outside := func() any {
		return ct.owner.expect(http.StatusOK, "POST", "/v1/automation-rules/preview", map[string]any{
			"inbox_id": ct.chatInbox, "trigger": "conversation_created",
			"conditions": []map[string]any{{"field": "business_hours", "operator": "equals", "value": "outside"}},
		}).body["count"]
	}
	sweep := func() {
		t.Helper()
		h.heartbeat(ct.ws)
		if err := h.srv.SweepAssignWaiting(context.Background()); err != nil {
			t.Fatal(err)
		}
		h.runAssignments(ct.ws)
	}
	conv := cs.start("Anyone there?")
	h.runAssignments(ct.ws)
	sweep()
	if a := assigneeOf(ct.owner, conv); a != "" || available() != false || outside() != 1.0 {
		t.Fatalf("closed day: assignee %q, available %v, outside %v", a, available(), outside())
	}
	h.clock.Set(time.Date(2027, 4, 24, 0, 1, 0, 0, time.UTC))
	sweep()
	if a := assigneeOf(ct.owner, conv); a != ct.agentID || available() != true {
		t.Fatalf("the day after: assignee %q, available %v", a, available())
	}
	if outside() != 1.0 {
		t.Fatalf("the preview judges the moment of the trigger, outside %v", outside())
	}
}

func TestSLASkipsClosedDaysAcrossClockChanges(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name              string
		start, due, close string
		hours             func(...map[string]any) map[string]any
	}{
		{"spring, hours off", "2027-03-27T11:00:00Z", "2027-03-29T10:00:00Z", "2027-03-28", hoursOff},
		{"autumn, hours off", "2027-10-30T10:00:00Z", "2027-11-01T11:00:00Z", "2027-10-31", hoursOff},
		{"spring, weekly hours", "2027-03-26T09:00:00Z", "2027-03-31T14:00:00Z", "2027-03-29", func(cl ...map[string]any) map[string]any {
			return weekHours("10:00", "18:00", cl...)
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			h := newHarness(t)
			start, _ := time.Parse(time.RFC3339, c.start)
			due, _ := time.Parse(time.RFC3339, c.due)
			h.clock.Set(start)
			ct := newChatTeam(t, h, "live", true)
			ct.hours("Europe/Berlin", c.hours(closedOn(c.close, c.close)))
			minutes := 24 * 60
			if c.name == "spring, weekly hours" {
				minutes = 22 * 60
			}
			ct.policy(map[string]any{"name": "Day", "first_reply_minutes": minutes})
			conv := ct.session(h, map[string]any{}).start("Hello")
			near(t, "due", slaTarget(t, slaOf(t, ct.owner, conv), "first_reply")["due_at"], due)
		})
	}
}

func TestHoursChangeReclocksRunningTargets(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	t0 := time.Date(2027, 4, 22, 12, 0, 0, 0, time.UTC)
	h.clock.Set(t0)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Urgent", "priorities": []string{"urgent"}, "first_reply_minutes": 24 * 60, "warn_minutes": 0})
	ct.policy(map[string]any{"name": "Chat", "priorities": []string{"high", "normal"}, "first_reply_minutes": 24 * 60, "resolution_minutes": 60, "warn_minutes": 30})
	cs := ct.session(h, map[string]any{})
	target := func(conv, name string) map[string]any {
		t.Helper()
		return slaTarget(t, slaOf(t, ct.owner, conv), name)
	}
	set := func(conv string, body map[string]any) {
		t.Helper()
		ct.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body)
	}

	running := cs.start("Running")
	paused := cs.start("Paused")
	set(paused, map[string]any{"status": "pending"})
	met := cs.start("Met")
	reply(ct.agent, met, nil)
	dropped := cs.start("Dropped")
	set(dropped, map[string]any{"priority": "urgent"})

	h.clock.Set(t0.Add(2 * time.Hour))
	h.runSLAChecks(ct.ws)
	elsewhere := ct.conversation(ct.owner)
	set(dropped, map[string]any{"priority": "low"})
	breached := target(running, "resolution")
	if breached["breached_at"] == nil {
		t.Fatalf("resolution after two hours %v", breached)
	}
	metBefore, pausedBefore, otherBefore := target(met, "first_reply"), target(paused, "first_reply"), slaOf(t, ct.owner, elsewhere)["due_at"]
	after := lastEvent(ct.owner)

	ct.hours("UTC", hoursOff(closedOn("2027-04-23", "2027-04-23")))
	due := t0.Add(48 * time.Hour)
	near(t, "first reply after the closed day", target(running, "first_reply")["due_at"], due)
	if got := target(running, "resolution"); got["due_at"] != breached["due_at"] || got["breached_at"] != breached["breached_at"] {
		t.Fatalf("breached target moved from %v to %v", breached, got)
	}
	if got := target(met, "first_reply"); got["met_at"] != metBefore["met_at"] || got["due_at"] != nil {
		t.Fatalf("met target moved from %v to %v", metBefore, got)
	}
	if got := target(paused, "first_reply"); got["remaining_seconds"] != pausedBefore["remaining_seconds"] || got["due_at"] != nil {
		t.Fatalf("paused target moved from %v to %v", pausedBefore, got)
	}
	if got := slaOf(t, ct.owner, elsewhere)["due_at"]; got != otherBefore {
		t.Fatalf("another inbox's target moved from %v to %v", otherBefore, got)
	}
	if n := h.count("SELECT count(*) FROM conversation_sla s JOIN conversations c ON c.id = s.conversation_id WHERE c.id = $1 AND s.first_reply_due_at = $2 AND s.check_at = $2", running, due); n != 1 {
		t.Fatal("the row's check time did not follow")
	}
	var checks []time.Time
	for _, j := range h.slaChecks(ct.ws) {
		if j.args.ConversationID.String() == running && j.args.Target == "first_reply" && j.args.DueAt.Equal(due) {
			checks = append(checks, j.at.UTC())
		}
	}
	if !slices.EqualFunc(checks, []time.Time{due.Add(-30 * time.Minute), due}, time.Time.Equal) {
		t.Fatalf("checks queued at %v", checks)
	}
	var updated []any
	for _, e := range eventsOf(ct.owner, after, "conversation.updated") {
		updated = append(updated, e["conversation_id"])
	}
	if !slices.Contains(updated, any(running)) || slices.Contains(updated, any(dropped)) || slices.Contains(updated, any(elsewhere)) {
		t.Fatalf("conversation.updated for %v", updated)
	}

	after = lastEvent(ct.owner)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"business_hours": map[string]any{"enabled": false, "intervals": []any{}}})
	if got := eventsOf(ct.owner, after, "conversation.updated"); len(got) != 0 {
		t.Fatalf("a write that changes no hours sent %v", got)
	}

	h.clock.Set(t0.Add(25 * time.Hour))
	h.runSLAChecks(ct.ws)
	if got := h.slaOutcomes(running); !slices.Equal(got, []string{"resolution:breached"}) {
		t.Fatalf("the check of the old due time acted: %v", got)
	}

	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"timezone": "Pacific/Auckland"})
	near(t, "first reply in a time zone where the closed day is over", target(running, "first_reply")["due_at"], h.clock.Now().Add(12*time.Hour))
	set(dropped, map[string]any{"priority": "urgent"})
	near(t, "a target back after the change keeps the 22 hours it had", target(dropped, "first_reply")["due_at"], h.clock.Now().Add(22*time.Hour))
	set(paused, map[string]any{"status": "open"})
	near(t, "a resumed target counts on the new calendar", target(paused, "first_reply")["due_at"], h.clock.Now().Add(24*time.Hour))
}

// A conversation whose target starts between the update's first look and its lock on the inbox.
func TestHoursChangeNeverWaitsForAConversationWithTheInboxLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	h.clock.Set(time.Date(2027, 4, 22, 12, 0, 0, 0, time.UTC))
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 24 * 60, "warn_minutes": 0})
	cs := ct.session(h, map[string]any{})
	seen := cs.start("Seen at first")
	first := h.begin()
	execTx(t, first, "lock the first conversation", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", seen)
	done := behind(h, first, func() response {
		return ct.owner.do("PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"business_hours": hoursOff(closedOn("2027-04-23", "2027-04-23"))})
	})
	late := cs.start("Started meanwhile")
	writer := h.begin()
	execTx(t, writer, "lock the second conversation", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", late)
	commitTx(t, first)
	h.waitBehind(writer)
	execTx(t, writer, "share the inbox", "SELECT 1 FROM inboxes WHERE id = $1 FOR SHARE", ct.chatInbox)
	commitTx(t, writer)
	if r := <-done; r.status != http.StatusOK {
		t.Fatalf("hours: %d %s", r.status, r.raw)
	}
	for _, conv := range []string{seen, late} {
		near(t, "first reply after the closed day", slaTarget(t, slaOf(t, ct.owner, conv), "first_reply")["due_at"], h.clock.Now().Add(48*time.Hour))
	}
}
