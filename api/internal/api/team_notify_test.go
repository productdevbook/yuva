package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

type teamNotify struct {
	notifyTeam
	h                     *harness
	fake                  *fakePushService
	mate                  *client
	mateID, billing       string
	ownerB, agentB, mateB *browser
}

// newTeamNotify has a Billing team of the agent and a mate, who sees the live inbox only through it.
func newTeamNotify(t *testing.T) teamNotify {
	t.Helper()
	h, fake := pushHarness(t)
	nt := newNotifyTeam(t, h)
	mate, mateID := nt.newAgent()
	tn := teamNotify{notifyTeam: nt, h: h, fake: fake, mate: mate, mateID: mateID}
	tn.billing = nt.newTeamOf("Billing", []string{nt.agentID, mateID}, []string{nt.live})
	tn.ownerB, tn.agentB, tn.mateB = fake.subscribe(nt.owner), fake.subscribe(nt.agent), fake.subscribe(mate)
	return tn
}

func (tn teamNotify) quiet() string {
	tn.h.t.Helper()
	conv := tn.quietConversation(tn.h, tn.fake)
	tn.mate.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	tn.h.clock.Advance(time.Second)
	return conv
}

func (tn teamNotify) assign(c *client, conv string, body map[string]any) {
	tn.h.t.Helper()
	c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body)
}

func (tn teamNotify) run(owner, agent, mate []string) []pushDelivery {
	tn.h.t.Helper()
	tn.h.runNotifications(tn.ws)
	got := tn.fake.take()
	expectPushes(tn.h.t, got, tn.ownerB, owner...)
	expectPushes(tn.h.t, got, tn.agentB, agent...)
	expectPushes(tn.h.t, got, tn.mateB, mate...)
	return got
}

func (tn teamNotify) items(conv string, owner, agent, mate int) {
	tn.h.t.Helper()
	for who, c := range map[string]struct {
		c    *client
		want int
	}{"owner": {tn.owner, owner}, "agent": {tn.agent, agent}, "mate": {tn.mate, mate}} {
		if got := teamItems(c.c, conv); len(got) != c.want {
			tn.h.t.Fatalf("%s has items %v, want %d", who, got, c.want)
		}
	}
}

func teamItems(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range pageItems(page(c, "/v1/me/feed?event=assigned_to_my_team")) {
		if it["conversation"].(map[string]any)["id"] == conv {
			out = append(out, it)
		}
	}
	return out
}

func teamEvents(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, m := range messages(c, conv) {
		if ev, _ := m["event"].(map[string]any); ev["type"] == "team_assigned" {
			out = append(out, ev)
		}
	}
	return out
}

var (
	toTeam     = []string{"assigned_to_my_team"}
	unassigned = []string{"message_in_unassigned_conversation"}
)

func TestTeamAssignedByMember(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	other := newNotifyTeam(t, tn.h)
	tn.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Olivia"})
	conv := tn.quiet()
	path := "/v1/conversations/" + conv
	theirs := other.newTeamOf("Theirs", nil, []string{other.live})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", path, map[string]any{"team_id": theirs})
	tn.owner.expectProblem(http.StatusUnprocessableEntity, "team_access", "PATCH", path, map[string]any{"team_id": theirs})

	tn.assign(tn.owner, conv, map[string]any{"team_id": tn.billing})
	got := tn.run(nil, toTeam, toTeam)
	if p := tn.fake.to(got, tn.agentB)[0].payload; p["body"] != "Assigned to Billing" || p["conversation_id"] != conv {
		t.Fatalf("payload %v", p)
	}
	tn.items(conv, 0, 1, 1)
	if it := teamItems(tn.agent, conv)[0]; it["actor"] != "Olivia" || it["read"] != false || it["message_id"] == nil {
		t.Fatalf("item %v", it)
	}
	if n := len(tn.h.emailChecks(tn.ws)); n != 0 {
		t.Fatalf("%d e-mail checks though e-mail is off by default", n)
	}

	tn.assign(tn.owner, conv, map[string]any{"team_id": tn.billing, "priority": "high"})
	tn.assign(tn.agent, conv, map[string]any{"team_id": nil})
	tn.run(nil, nil, nil)
	tn.assign(tn.agent, conv, map[string]any{"team_id": tn.billing})
	tn.run(nil, nil, toTeam)
	tn.items(conv, 0, 1, 2)
	sales := tn.newTeamOf("Sales", []string{tn.ownerID}, []string{tn.live})
	tn.assign(tn.agent, conv, map[string]any{"team_id": sales})
	tn.run(toTeam, nil, nil)

	evs := teamEvents(tn.owner, conv)
	want := [][2]any{{tn.billing, nil}, {nil, tn.billing}, {tn.billing, nil}, {sales, tn.billing}}
	if len(evs) != len(want) {
		t.Fatalf("events %v", evs)
	}
	for i, w := range want {
		if evs[i]["team_id"] != w[0] || evs[i]["previous_team_id"] != w[1] {
			t.Fatalf("event %d is %v, want %v", i, evs[i], w)
		}
	}

	tn.assign(tn.owner, conv, map[string]any{"team_id": tn.billing, "assignee_id": tn.agentID})
	tn.run(nil, []string{"assigned_to_me"}, nil)
	taken := tn.quiet()
	tn.assign(tn.owner, taken, map[string]any{"team_id": tn.billing})
	tn.assign(tn.agent, taken, map[string]any{"assignee_id": tn.agentID})
	tn.run(nil, nil, nil)
	tn.items(taken, 0, 0, 0)
}

func TestTeamHearsLaterMessages(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	for _, c := range []*client{tn.agent, tn.mate} {
		c.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{
			"events": map[string]any{"message_in_unassigned_conversation": map[string]any{"push": true, "email": false}},
		})
	}
	conv := tn.quiet()
	tn.write(tn.h, conv, "nobody has it")
	tn.run(unassigned, unassigned, unassigned)
	tn.assign(tn.key, conv, map[string]any{"team_id": tn.billing})
	tn.run(nil, toTeam, toTeam)
	tn.write(tn.h, conv, "the team has it")
	tn.run(nil, unassigned, unassigned)

	follow(tn.owner, conv)
	follow(tn.agent, conv)
	tn.write(tn.h, conv, "followed")
	followed := []string{"followed_activity"}
	tn.run(followed, followed, unassigned)

	empty := tn.newTeamOf("Empty", nil, []string{tn.live})
	alone := tn.quiet()
	tn.assign(tn.owner, alone, map[string]any{"team_id": empty})
	tn.run(nil, nil, nil)
	tn.items(alone, 0, 0, 0)
	tn.write(tn.h, alone, "anyone?")
	tn.run(unassigned, unassigned, unassigned)

	tn.assign(tn.owner, alone, map[string]any{"team_id": tn.billing, "assignee_id": tn.agentID})
	tn.run(nil, []string{"assigned_to_me"}, nil)
	tn.write(tn.h, alone, "assigned")
	tn.run(nil, []string{"message_in_my_conversation"}, nil)
}

func TestTeamHearsLaterMessagesByDefault(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	off := map[string]any{"events": map[string]any{"message_in_unassigned_conversation": map[string]any{"push": false, "email": false}}}
	on := map[string]any{"events": map[string]any{"message_in_unassigned_conversation": map[string]any{"push": true, "email": false}}}
	conv := tn.quiet()
	tn.write(tn.h, conv, "nobody has it")
	tn.run(unassigned, nil, nil)
	tn.assign(tn.key, conv, map[string]any{"team_id": tn.billing})
	tn.run(nil, toTeam, toTeam)
	tn.write(tn.h, conv, "the team has it")
	tn.run(nil, unassigned, unassigned)

	tn.agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", off)
	tn.mate.expect(http.StatusOK, "PUT", "/v1/me/notifications/inboxes/"+tn.live, off)
	tn.write(tn.h, conv, "both turned it off")
	tn.run(nil, nil, nil)
	tn.agent.expect(http.StatusOK, "PUT", "/v1/me/notifications/inboxes/"+tn.live, on)
	tn.write(tn.h, conv, "the agent wants it from this inbox")
	tn.run(nil, unassigned, nil)

	empty := tn.newTeamOf("Empty", nil, []string{tn.live})
	alone := tn.quiet()
	tn.agent.expect(http.StatusNoContent, "DELETE", "/v1/me/notifications/inboxes/"+tn.live, nil)
	tn.mate.expect(http.StatusNoContent, "DELETE", "/v1/me/notifications/inboxes/"+tn.live, nil)
	tn.assign(tn.owner, alone, map[string]any{"team_id": empty})
	tn.write(tn.h, alone, "anyone?")
	tn.run(unassigned, nil, nil)
}

func TestTeamAssignedAway(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	conv := tn.quiet()
	tn.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"})
	tn.assign(tn.owner, conv, map[string]any{"team_id": tn.billing})
	tn.run(nil, nil, toTeam)
	tn.items(conv, 0, 1, 1)
	tn.mate.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"})
	tn.write(tn.h, conv, "the whole team is away")
	tn.run(nil, nil, nil)
}

func TestTeamAssignedInBulk(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	a, b := tn.quiet(), tn.quiet()
	tn.assign(tn.owner, b, map[string]any{"assignee_id": tn.ownerID})
	tn.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{a, b}, "team_id": tn.billing})
	tn.run(nil, toTeam, toTeam)
	tn.items(a, 0, 1, 1)
	tn.items(b, 0, 0, 0)
	if len(teamEvents(tn.owner, a)) != 1 || len(teamEvents(tn.owner, b)) != 1 {
		t.Fatalf("events %v and %v", teamEvents(tn.owner, a), teamEvents(tn.owner, b))
	}
}

func TestTeamAssignedByRule(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	tn.rule(tn.owner, map[string]any{"name": "To billing", "trigger": "conversation_created",
		"actions": []map[string]any{{"type": "assign_team", "team_id": tn.billing}}})
	create := func() string {
		t.Helper()
		conv := tn.key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tn.live, "contact_id": tn.contact}).str("id")
		tn.h.runAutomations(tn.ws)
		return conv
	}

	conv := create()
	jobs := tn.h.jobs("notify", tn.ws)
	if len(jobs) != 1 {
		t.Fatalf("%d notify jobs", len(jobs))
	}
	var at time.Time
	if err := tn.h.st.Pool.QueryRow(context.Background(), "SELECT scheduled_at FROM river_job WHERE id = $1", jobs[0].id).Scan(&at); err != nil {
		t.Fatal(err)
	}
	if d := at.Sub(tn.h.clock.Now()); d < 9*time.Second || d > 11*time.Second {
		t.Fatalf("the team hears of a rule's assignment after %s", d)
	}
	tn.run(nil, toTeam, toTeam)
	tn.items(conv, 0, 1, 1)
	if it := teamItems(tn.agent, conv)[0]; it["actor"] != nil {
		t.Fatalf("actor of a rule's assignment: %v", it)
	}

	tn.owner.expect(http.StatusOK, "PATCH", "/v1/teams/"+tn.billing, map[string]any{"assignment_mode": "round_robin"})
	waiting := create()
	tn.h.runAssignments(tn.ws)
	tn.run(nil, toTeam, toTeam)
	tn.items(waiting, 0, 1, 1)

	tn.h.online(tn.ws, tn.agentID)
	picked := create()
	if n, _ := tn.h.runAssignments(tn.ws); n != 1 || assigneeOf(tn.owner, picked) != tn.agentID {
		t.Fatalf("%d automatic assignments, assignee %q", n, assigneeOf(tn.owner, picked))
	}
	tn.run(nil, []string{"assigned_to_me"}, nil)
	tn.items(picked, 0, 0, 0)
	if len(teamEvents(tn.owner, picked)) != 1 {
		t.Fatalf("events %v", teamEvents(tn.owner, picked))
	}
}

func TestTeamAssignedSettings(t *testing.T) {
	t.Parallel()
	tn := newTeamNotify(t)
	h := tn.h
	email := tn.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	r := tn.agent.expect(http.StatusOK, "GET", "/v1/me/notifications", nil)
	if d := r.body["defaults"].(map[string]any)["assigned_to_my_team"].(map[string]any); d["push"] != true || d["email"] != false {
		t.Fatalf("defaults %v", d)
	}
	tn.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Olivia"})
	tn.agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{"assigned_to_my_team": map[string]any{"push": false, "email": false}}})
	tn.agent.expect(http.StatusOK, "PUT", "/v1/me/notifications/inboxes/"+tn.live, map[string]any{"events": map[string]any{"assigned_to_my_team": map[string]any{"push": false, "email": true}}})

	mails := func(before func(conv string)) []string {
		t.Helper()
		conv := tn.quiet()
		h.emailChecks(tn.ws)
		h.clock.Advance(time.Second)
		tn.assign(tn.owner, conv, map[string]any{"team_id": tn.billing})
		tn.run(nil, nil, toTeam)
		tn.items(conv, 0, 1, 1)
		checks := h.emailChecks(tn.ws)
		if len(checks) != 1 || checks[0].MemberID.String() != tn.agentID {
			t.Fatalf("e-mail checks %+v", checks)
		}
		before(conv)
		sent := len(h.mail.to(email))
		h.clock.Advance(16 * time.Minute)
		if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil {
			t.Fatalf("next %v err %v", next, err)
		}
		var out []string
		for _, m := range h.mail.to(email)[sent:] {
			out = append(out, m.Text)
		}
		return out
	}
	if got := mails(func(string) {}); len(got) != 1 || !strings.Contains(got[0], "Olivia assigned a conversation in Live to Billing") {
		t.Fatalf("mails %q", got)
	}
	if got := mails(func(conv string) { tn.assign(tn.mate, conv, map[string]any{"assignee_id": tn.mateID}) }); len(got) != 0 {
		t.Fatalf("mails about a conversation somebody took: %q", got)
	}
}
