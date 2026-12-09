package api_test

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/mail"
)

func summaryTeam(t *testing.T, h *harness) team {
	t.Helper()
	ownerEmail := unique("owner") + "@yuva.test"
	ws := h.bootstrap(ownerEmail, unique("ws"))
	owner := h.client()
	owner.signIn(ownerEmail)
	agentEmail := unique("agent") + "@yuva.test"
	owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": agentEmail, "role": "agent"})
	agent := h.client()
	agent.signIn(agentEmail)
	agentID := agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	inbox := owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Support", "slug": "support"}).body["inbox"].(map[string]any)["id"].(string)
	contact := owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Zeynep Kaya", "emails": []string{"zeynep.kaya@customer.test"},
	}).str("id")
	return team{ws: ws.WorkspaceID.String(), owner: owner, agent: agent, agentID: agentID, inbox: inbox, contact: contact}
}

func TestReportSummaryMail(t *testing.T) {
	h := newHarness(t)
	h.clock.Set(time.Date(2026, 10, 7, 9, 0, 0, 0, time.UTC))
	tm := summaryTeam(t, h)
	other := summaryTeam(t, h)
	ctx := context.Background()
	billing := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+billing+"/members/"+tm.agentID, nil)
	tm.owner.expect(http.StatusOK, "PUT", "/v1/report-targets", map[string]any{"targets": []map[string]any{{"metric": "first_reply_median", "value": 3600}}})

	key := tm.apiKey(h)
	secrets := []string{"Zeynep", "Kaya", "zeynep.kaya", "customer.test", "Refund for order 4471", "card ends in 9921", "We sent the refund"}
	for _, inbox := range []string{tm.inbox, tm.inbox, billing} {
		conv := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": inbox, "contact_id": tm.contact, "subject": "Refund for order 4471"}).str("id")
		post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "Please refund, my card ends in 9921."})
		post(tm.agent, conv, map[string]any{"kind": "message", "body": "We sent the refund."})
		tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	}

	path := "/v1/me/report-subscription"
	if got := tm.agent.expect(http.StatusOK, "GET", path, nil).body; got["cadence"] != "none" || len(got["inbox_ids"].([]any)) != 0 {
		t.Fatalf("before choosing %v", got)
	}
	tm.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"time_zone": "Europe/Istanbul"})
	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", path, map[string]any{"cadence": "daily"})
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "PUT", path, map[string]any{"cadence": "weekly", "inbox_ids": []string{other.inbox}})
	sub := tm.agent.expect(http.StatusOK, "PUT", path, map[string]any{"cadence": "weekly"}).body
	if sub["cadence"] != "weekly" || sub["updated_at"] == nil || sub["last_sent_at"] != nil {
		t.Fatalf("subscription %v", sub)
	}
	if got := tm.owner.expect(http.StatusOK, "GET", path, nil).body; got["cadence"] != "none" {
		t.Fatalf("the owner sees the agent's subscription: %v", got)
	}
	k := h.client()
	k.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "r", "scopes": []string{"reports:read"}}).str("secret")
	k.expectProblem(http.StatusForbidden, "member_session_required", "GET", path, nil)
	k.expectProblem(http.StatusForbidden, "member_session_required", "POST", path+"/send", nil)

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+billing+"/members/"+tm.agentID, nil)
	agent := memberEmail(tm.agent)
	before := len(h.mail.to(agent))
	ws := uuid.MustParse(tm.ws)

	h.clock.Set(time.Date(2026, 10, 12, 4, 30, 0, 0, time.UTC))
	if _, err := h.srv.RollupReports(ctx, ws); err != nil {
		t.Fatal(err)
	}
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || len(h.mail.to(agent)) != before {
		t.Fatalf("before Monday 08:00 in the member's zone: %v", err)
	}
	h.clock.Set(time.Date(2026, 10, 12, 5, 30, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || len(h.mail.to(agent)) != before+1 {
		t.Fatalf("not sent: %v", err)
	}
	h.clock.Set(time.Date(2026, 10, 12, 6, 30, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || len(h.mail.to(agent)) != before+1 {
		t.Fatalf("the week went out more than once: %v", err)
	}
	mails := h.mail.to(agent)[before:]
	if len(mails) != 1 {
		t.Fatalf("%d summaries", len(mails))
	}
	m := mails[0]
	for _, want := range []string{"2026-10-05 to 2026-10-11", "Opened: 2", "Closed: 2", "Replies: 2", "Support: 2 opened",
		"Median first reply:", "(target 1 h), met", "/reports?workspace=" + tm.ws} {
		if !strings.Contains(m.Text, want) {
			t.Fatalf("summary lacks %q:\n%s", want, m.Text)
		}
	}
	if strings.Contains(m.Text, "Billing") || strings.Contains(m.HTML, "Billing") {
		t.Fatalf("an inbox the member lost is in the summary:\n%s", m.Text)
	}
	for _, s := range secrets {
		if strings.Contains(m.Subject+m.Text+m.HTML, s) {
			t.Fatalf("the summary holds customer content %q:\n%s", s, m.Text)
		}
	}
	if strings.Contains(m.HTML, "<img") || strings.Contains(m.HTML, "/c/") {
		t.Fatal("the summary tracks or links a conversation")
	}
	if got := tm.agent.expect(http.StatusOK, "GET", path, nil).body; got["last_sent_at"] == nil {
		t.Fatalf("last_sent_at not set: %v", got)
	}

	ownerMail := memberEmail(tm.owner)
	tm.owner.expect(http.StatusOK, "PUT", path, map[string]any{"cadence": "weekly", "inbox_ids": []string{billing}})
	tm.owner.expect(http.StatusAccepted, "POST", path+"/send", nil)
	sent := h.mail.to(ownerMail)
	last := sent[len(sent)-1]
	if !strings.Contains(last.Subject, "weekly support summary") || !strings.Contains(last.Text, "Billing: 1 opened") ||
		strings.Contains(last.Text, "Support:") || !strings.Contains(last.Text, "2026-10-05 to 2026-10-11") {
		t.Fatalf("send now:\n%s\n%s", last.Subject, last.Text)
	}
	for range 4 {
		tm.owner.expect(http.StatusAccepted, "POST", path+"/send", nil)
	}
	tm.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", path+"/send", nil)

	tm.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"locale": "tr"})
	tm.agent.expect(http.StatusAccepted, "POST", path+"/send", nil)
	if got := h.mail.to(agent); !strings.Contains(got[len(got)-1].Subject, "haftalık destek özetiniz") {
		t.Fatalf("summary not in the member's language: %q", got[len(got)-1].Subject)
	}

	if got := tm.agent.expect(http.StatusOK, "PUT", path, map[string]any{"cadence": "none"}).body; got["cadence"] != "none" || got["updated_at"] != nil {
		t.Fatalf("after stopping %v", got)
	}
	h.clock.Set(time.Date(2026, 10, 19, 6, 0, 0, 0, time.UTC))
	before = len(h.mail.to(agent))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil {
		t.Fatal(err)
	}
	if n := len(h.mail.to(agent)) - before; n != 0 {
		t.Fatalf("a stopped subscription mailed %d", n)
	}
}

func TestReportSummaryRetriesAndSkips(t *testing.T) {
	h := newHarness(t)
	h.clock.Set(time.Date(2026, 10, 7, 9, 0, 0, 0, time.UTC))
	a := summaryTeam(t, h)
	b := summaryTeam(t, h)
	ctx := context.Background()
	path := "/v1/me/report-subscription"
	for _, tm := range []team{a, b} {
		tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
		tm.agent.expect(http.StatusOK, "PUT", path, map[string]any{"cadence": "weekly"})
	}
	agentA, agentB := memberEmail(a.agent), memberEmail(b.agent)
	baseA, baseB := len(h.mail.to(agentA)), len(h.mail.to(agentB))
	sentTo := func(addr string, base int) int { return len(h.mail.to(addr)) - base }
	h.mail.failWith(func(m mail.Message) error {
		if m.To == agentA {
			return errors.New("smtp unavailable")
		}
		return nil
	})

	h.clock.Set(time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err == nil || sentTo(agentB, baseB) != 1 {
		t.Fatalf("a failing workspace stopped the others: %v, %d to B", err, sentTo(agentB, baseB))
	}
	if got := a.agent.expect(http.StatusOK, "GET", path, nil).body; got["last_sent_at"] != nil {
		t.Fatalf("the failed period counts as sent: %v", got)
	}
	h.mail.failWith(nil)
	h.clock.Set(time.Date(2026, 10, 12, 10, 0, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || sentTo(agentA, baseA) != 1 {
		t.Fatalf("the failed period was not retried: %v", err)
	}
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || sentTo(agentA, baseA) != 1 || sentTo(agentB, baseB) != 1 {
		t.Fatalf("sent again: %v", err)
	}

	a.agent.expect(http.StatusOK, "PUT", path, map[string]any{"cadence": "weekly", "inbox_ids": []string{a.inbox}})
	a.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+a.inbox+"/members/"+a.agentID, nil)
	sentAt := a.agent.expect(http.StatusOK, "GET", path, nil).body["last_sent_at"]
	h.clock.Set(time.Date(2026, 10, 19, 9, 0, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil {
		t.Fatal(err)
	}
	if sentTo(agentA, baseA) != 1 || sentTo(agentB, baseB) != 2 {
		t.Fatalf("a summary of no visible inbox went out: %d to A, %d to B", sentTo(agentA, baseA), sentTo(agentB, baseB))
	}
	if got := a.agent.expect(http.StatusOK, "GET", path, nil).body["last_sent_at"]; got != sentAt {
		t.Fatalf("a skipped period changed last_sent_at: %v, was %v", got, sentAt)
	}
	h.clock.Set(time.Date(2026, 10, 19, 10, 0, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || sentTo(agentA, baseA) != 1 {
		t.Fatalf("the skipped period went out later: %v", err)
	}
}

func TestReportSummaryWorkspaceZoneAndWeekStart(t *testing.T) {
	h := newHarness(t)
	h.clock.Set(time.Date(2026, 10, 7, 9, 0, 0, 0, time.UTC))
	tm := summaryTeam(t, h)
	ctx := context.Background()
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"timezone": "Asia/Tokyo", "week_start": "sunday"})
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	if tz := tm.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["time_zone"]; tz != nil {
		t.Fatalf("the agent has a time zone: %v", tz)
	}
	tm.agent.expect(http.StatusOK, "PUT", "/v1/me/report-subscription", map[string]any{"cadence": "weekly"})
	agent := memberEmail(tm.agent)
	before := len(h.mail.to(agent))

	h.clock.Set(time.Date(2026, 10, 10, 22, 30, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || len(h.mail.to(agent)) != before {
		t.Fatalf("before Sunday 08:00 in the workspace's zone: %v", err)
	}
	h.clock.Set(time.Date(2026, 10, 10, 23, 30, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || len(h.mail.to(agent)) != before+1 {
		t.Fatalf("not sent on Sunday 08:30 in Tokyo: %v", err)
	}
	if m := h.mail.to(agent)[before]; !strings.Contains(m.Text, "2026-10-04 to 2026-10-10") {
		t.Fatalf("not the Sunday to Saturday week:\n%s", m.Text)
	}
	h.clock.Set(time.Date(2026, 10, 11, 23, 30, 0, 0, time.UTC))
	if _, err := h.srv.SendDueReportSummaries(ctx); err != nil || len(h.mail.to(agent)) != before+1 {
		t.Fatalf("the week went out again on Monday: %v", err)
	}
}
