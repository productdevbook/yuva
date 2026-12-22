package api_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"
)

type slaTeam struct {
	teamNotify
	policyID string
}

func newSLATeam(t *testing.T) slaTeam {
	t.Helper()
	tn := newTeamNotify(t)
	id := tn.owner.expect(http.StatusCreated, "POST", "/v1/sla-policies", map[string]any{
		"name": "Live", "inbox_ids": []string{tn.live}, "first_reply_minutes": 30, "warn_minutes": 5,
	}).str("id")
	return slaTeam{teamNotify: tn, policyID: id}
}

func (st slaTeam) notify(ids ...string) {
	st.h.t.Helper()
	st.owner.expect(http.StatusOK, "PATCH", "/v1/sla-policies/"+st.policyID, map[string]any{"notify_member_ids": append([]string{}, ids...)})
}

func (st slaTeam) told(after time.Duration, event string, owner, agent, mate bool) {
	st.h.t.Helper()
	st.h.clock.Advance(after)
	st.h.runSLAChecks(st.ws)
	st.h.runSLANotifications(st.ws)
	st.h.runPushes(st.ws)
	got := st.fake.take()
	for b, want := range map[*browser]bool{st.ownerB: owner, st.agentB: agent, st.mateB: mate} {
		if want {
			expectPushes(st.h.t, got, b, event)
		} else {
			expectPushes(st.h.t, got, b)
		}
	}
}

func (st slaTeam) warned(owner, agent, mate bool) {
	st.h.t.Helper()
	st.told(26*time.Minute, "sla_warning", owner, agent, mate)
}

func (st slaTeam) breached(owner, agent, mate bool) {
	st.h.t.Helper()
	st.told(5*time.Minute, "sla_breached", owner, agent, mate)
}

func slaItems(c *client, conv string) int {
	c.h.t.Helper()
	n := 0
	for _, it := range pageItems(page(c, "/v1/me/feed?event=sla_breached")) {
		if it["conversation"].(map[string]any)["id"] == conv {
			n++
		}
	}
	return n
}

func slaMailsTo(h *harness, addr string) int {
	n := 0
	for _, m := range h.mail.to(addr) {
		if strings.Contains(m.Subject, "SLA") {
			n++
		}
	}
	return n
}

func notifyMembers(c *client, policy string) []string {
	c.h.t.Helper()
	out := []string{}
	for _, v := range c.expect(http.StatusOK, "GET", "/v1/sla-policies/"+policy, nil).body["notify_member_ids"].([]any) {
		out = append(out, v.(string))
	}
	return out
}

func TestSLANotifyMemberIDs(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	mate, mateID := tm.newAgent()
	const path = "/v1/sla-policies"
	refused := func(method, path string, ids any, detail string) {
		t.Helper()
		body := map[string]any{"name": "Refused", "first_reply_minutes": 5, "notify_member_ids": ids}
		if r := tm.owner.expect(http.StatusBadRequest, method, path, body); r.str("code") != "validation_failed" || r.str("detail") != detail {
			t.Fatalf("%s %s: %s", method, path, r.raw)
		}
	}

	plain := tm.owner.expect(http.StatusCreated, "POST", path, map[string]any{"name": "Plain", "first_reply_minutes": 5})
	if fmt.Sprint(plain.body["notify_member_ids"]) != "[]" {
		t.Fatalf("a policy without a list: %s", plain.raw)
	}
	id := tm.owner.expect(http.StatusCreated, "POST", path, map[string]any{
		"name": "Listed", "first_reply_minutes": 5, "notify_member_ids": []string{tm.agentID, mateID, tm.agentID},
	}).str("id")
	both := []string{tm.agentID, mateID}
	slices.Sort(both)
	if got := notifyMembers(tm.agent, id); !slices.Equal(got, both) {
		t.Fatalf("list %v, want %v", got, both)
	}

	const notMembers = "notify_member_ids must be members of the workspace"
	refused("POST", path, []string{other.agentID}, notMembers)
	refused("PATCH", path+"/"+id, []string{tm.agentID, other.agentID}, notMembers)
	refused("PATCH", path+"/"+id, []string{uuid.New().String()}, notMembers)
	many := make([]string, 51)
	for i := range many {
		many[i] = uuid.New().String()
	}
	refused("POST", path, many, "notify_member_ids holds at most 50 members")
	refused("PATCH", path+"/"+id, many, "notify_member_ids holds at most 50 members")
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", path+"/"+id, map[string]any{"notify_member_ids": []string{other.agentID}})
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", path+"/"+id, map[string]any{"notify_member_ids": []string{tm.agentID}})

	tm.owner.expect(http.StatusOK, "PATCH", path+"/"+id, map[string]any{"name": "Renamed"})
	if got := notifyMembers(tm.owner, id); !slices.Equal(got, both) {
		t.Fatalf("an update without the list left %v", got)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/members/"+tm.agentID, nil)
	if got := notifyMembers(tm.owner, id); !slices.Equal(got, []string{mateID}) {
		t.Fatalf("a removed member stays on %v", got)
	}
	if _, err := h.srv.OperatorDeletePerson(context.Background(), personEmail(mate)); err != nil {
		t.Fatal(err)
	}
	if got := tm.owner.expect(http.StatusOK, "GET", path+"/"+id, nil); fmt.Sprint(got.body["notify_member_ids"]) != "[]" || got.body["enabled"] != true {
		t.Fatalf("after the account was deleted: %s", got.raw)
	}
}

func TestSLAUnassignedReachesGrantHolders(t *testing.T) {
	t.Parallel()
	st := newSLATeam(t)
	ownerMail, agentMail, mateMail := personEmail(st.owner), personEmail(st.agent), personEmail(st.mate)

	conv := st.quiet()
	st.warned(false, true, true)
	st.breached(false, true, true)
	st.told(time.Hour, "", false, false, false)
	if o, a, m := slaItems(st.owner, conv), slaItems(st.agent, conv), slaItems(st.mate, conv); o != 0 || a != 1 || m != 1 {
		t.Fatalf("feed items: owner %d, agent %d, mate %d", o, a, m)
	}
	if o, a, m := slaMailsTo(st.h, ownerMail), slaMailsTo(st.h, agentMail), slaMailsTo(st.h, mateMail); o != 0 || a != 1 || m != 1 {
		t.Fatalf("mails: owner %d, agent %d, mate %d", o, a, m)
	}

	empty := st.newTeamOf("Empty", nil, []string{st.live})
	teamed := st.quiet()
	st.assign(st.owner, teamed, map[string]any{"team_id": empty})
	st.warned(false, true, true)

	st.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+st.live+"/members/"+st.agentID, nil)
	st.owner.expect(http.StatusNoContent, "DELETE", "/v1/teams/"+st.billing+"/inboxes/"+st.live, nil)
	st.breached(true, false, false)
}

func TestSLAUnassignedReachesChosenMembers(t *testing.T) {
	t.Parallel()
	st := newSLATeam(t)
	st.notify(st.ownerID, st.mateID)
	st.quiet()
	st.warned(true, false, true)

	st.notify(st.mateID)
	st.breached(false, false, true)

	teamed := st.quiet()
	sales := st.newTeamOf("Sales", []string{st.agentID}, []string{st.live})
	st.assign(st.owner, teamed, map[string]any{"team_id": sales})
	st.h.runNotifications(st.ws)
	st.fake.take()
	st.warned(false, true, false)
	st.assign(st.owner, teamed, map[string]any{"team_id": nil, "assignee_id": st.ownerID})
	st.breached(true, false, false)

	st.quiet()
	_, outsider := st.newAgent()
	st.notify(outsider, st.mateID)
	st.warned(false, false, true)
	st.notify(outsider)
	st.breached(false, true, true)
}

func TestSLAUnassignedAwayAndPaused(t *testing.T) {
	t.Parallel()
	st := newSLATeam(t)
	mateMail := personEmail(st.mate)
	st.notify(st.agentID, st.mateID)
	st.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"})
	conv := st.quiet()
	st.warned(false, false, true)
	st.mate.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"notifications_paused_until": st.h.clock.Now().Add(6 * time.Hour)})
	st.breached(false, false, false)
	if a, m := slaItems(st.agent, conv), slaItems(st.mate, conv); a != 1 || m != 1 {
		t.Fatalf("feed items: agent %d, mate %d", a, m)
	}
	if n := slaMailsTo(st.h, mateMail); n != 0 {
		t.Fatalf("%d mails to a paused member", n)
	}
}
