package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

func (h *harness) reportPath(days int, extra string) string {
	day := func(t time.Time) string { return t.UTC().Format(time.DateOnly) }
	now := h.clock.Now()
	return "/v1/ai/report?from=" + day(now.AddDate(0, 0, -days)) + "&to=" + day(now.AddDate(0, 0, 1)) + extra
}

func aiReport(c *client, days int, extra string) map[string]any {
	c.h.t.Helper()
	return c.expect(http.StatusOK, "GET", c.h.reportPath(days, extra), nil).body
}

func figures(pairs ...any) map[string]any {
	out := map[string]any{}
	for i := 0; i < len(pairs); i += 2 {
		out[pairs[i].(string)] = float64(pairs[i+1].(int))
	}
	return out
}

// aiAnswered has the agent answer the customer's last message by itself.
func (ct chatTeam) aiAnswered(conv string) {
	h := ct.owner.h
	h.t.Helper()
	h.clock.Advance(time.Second)
	h.exec(`WITH q AS (SELECT id FROM messages WHERE conversation_id = $2 AND direction = 'in' ORDER BY created_at DESC LIMIT 1),
		a AS (INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, author_ai, body, created_at)
			VALUES (gen_random_uuid(), $1, $2, 'message', 'out', 'bot', true, 'An answer', $4) RETURNING id)
		INSERT INTO ai_runs (id, workspace_id, conversation_id, message_id, reply_message_id, inbox_id, purpose, requested, mode, outcome, language,
			passage_ids, given_ids, article_ids, document_ids, team_content, model, prompt_version, input_tokens, cache_read_tokens,
			cache_write_tokens, output_tokens, cost_micros, ms, created_at)
		SELECT gen_random_uuid(), $1, $2, q.id, a.id, $3, 'answer', false, 'automatic', 'answer', 'en', '{}', '{}', '{}', '{}', false,
			'claude-haiku-5-5', 1, 0, 0, 0, 0, 0, 0, $4 FROM q, a`, ct.ws, conv, ct.chatInbox, h.clock.Now())
}

func (ct chatTeam) closes(conv string) {
	ct.owner.h.t.Helper()
	ct.owner.h.clock.Advance(time.Second)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
}

func TestAIReportClosedWithoutPerson(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "async", true)
	asks := func() (contactSession, string) {
		h.clock.Advance(time.Second)
		cs := ct.session(h, map[string]any{})
		return cs, cs.start("Refund?")
	}

	_, alone := asks()
	ct.aiAnswered(alone)
	ct.closes(alone)

	_, replied := asks()
	ct.aiAnswered(replied)
	post(ct.agent, replied, map[string]any{"kind": "message", "body": "On it."})
	ct.closes(replied)

	again, reopened := asks()
	ct.aiAnswered(reopened)
	ct.closes(reopened)

	later, late := asks()
	ct.aiAnswered(late)
	ct.closes(late)

	_, open := asks()
	ct.aiAnswered(open)

	earlier, turn := asks()
	post(ct.agent, turn, map[string]any{"kind": "message", "body": "On it."})
	ct.closes(turn)
	h.clock.Advance(time.Second)
	earlier.say(turn, "One more thing")
	ct.aiAnswered(turn)
	ct.closes(turn)

	h.clock.Advance(71 * time.Hour)
	again.say(reopened, "It did not help")
	h.clock.Advance(2 * time.Hour)
	later.say(late, "Another question")

	_, recent := asks()
	ct.aiAnswered(recent)
	ct.closes(recent)
	h.clock.Advance(71 * time.Hour)

	got := aiReport(ct.owner, 10, "")
	if got["conversations_answered"] != float64(7) || got["closed_without_person"] != float64(3) {
		t.Errorf("%v answered, %v closed without a person, want 7 and 3", got["conversations_answered"], got["closed_without_person"])
	}
	for k := range got {
		if strings.Contains(k, "resolved") {
			t.Errorf("the report calls it %s", k)
		}
	}
	h.clock.Advance(2 * time.Hour)
	if n := aiReport(ct.owner, 10, "&inbox_id="+ct.chatInbox)["closed_without_person"]; n != float64(4) {
		t.Errorf("%v closed without a person once the last has settled, want 4", n)
	}
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+alone, nil)
	if n := aiReport(ct.owner, 10, "")["closed_without_person"]; n != float64(3) {
		t.Errorf("%v with one in the trash, want 3", n)
	}
	if n := aiReport(ct.owner, 0, "")["conversations_answered"]; n != float64(0) {
		t.Errorf("%v answered today, want none", n)
	}
}

func TestAIReportDraftsAndVerdicts(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	drafted := func() (contactSession, string) {
		h.clock.Advance(time.Second)
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		h.runAIDrafts(ct.ws)
		return cs, conv
	}
	_, unchanged := drafted()
	ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+draftID(ct.agent, unchanged)+"/send", map[string]any{})
	_, edited := drafted()
	id := draftID(ct.agent, edited)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "Five days."})
	ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", map[string]any{})
	_, discarded := drafted()
	ct.agent.expect(http.StatusNoContent, "DELETE", "/v1/messages/"+draftID(ct.agent, discarded), nil)
	cs, replaced := drafted()
	h.clock.Advance(time.Second)
	cs.say(replaced, "A refund for the second order too?")
	h.runAIDrafts(ct.ws)
	if len(aiDrafts(ct.agent, replaced)) != 1 {
		t.Fatal("no new draft")
	}
	ct.agent.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+aiRuns(ct.agent, edited)[0]["id"].(string)+"/verdict", map[string]any{"verdict": "wrong"})
	ct.agent.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+aiRuns(ct.agent, unchanged)[0]["id"].(string)+"/verdict", map[string]any{"verdict": "right"})

	ct.aiAnswered(discarded)
	h.exec("UPDATE ai_runs SET purpose = 'summary' WHERE conversation_id = $1 AND purpose = 'answer'", discarded)
	ct.agent.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+aiRuns(ct.agent, discarded)[0]["id"].(string)+"/verdict", map[string]any{"verdict": "wrong"})
	if n := h.count("SELECT count(*) FROM ai_runs WHERE conversation_id = $1 AND purpose = 'summary' AND verdict = 'wrong'", discarded); n != 1 {
		t.Fatalf("%d summaries marked wrong", n)
	}

	got := aiReport(ct.agent, 1, "")
	if want := figures("sent_unchanged", 1, "sent_edited", 1, "discarded", 1); !reflect.DeepEqual(got["drafts"], want) {
		t.Errorf("drafts %v, want %v", got["drafts"], want)
	}
	if got["marked_wrong"] != float64(1) || got["conversations_answered"] != float64(0) {
		t.Errorf("%v marked wrong, %v answered by itself", got["marked_wrong"], got["conversations_answered"])
	}
}

func TestAIReportHandoversAndRatings(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "async", true)
	for _, reason := range []string{"not_in_sources", "asked", "not_in_sources"} {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		ct.aiHandles(conv)
		h.handOver(ct.ws, conv, reason, "en")
	}
	rated := func(conv, rating string) {
		h.clock.Advance(time.Second)
		h.exec("UPDATE conversations SET rating = $2, rated_at = $3 WHERE id = $1", conv, rating, h.clock.Now())
	}
	alone := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiAnswered(alone)
	ct.closes(alone)
	rated(alone, "good")

	both := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiAnswered(both)
	post(ct.agent, both, map[string]any{"kind": "message", "body": "On it."})
	ct.closes(both)
	rated(both, "bad")

	cs := ct.session(h, map[string]any{})
	second := cs.start("Refund?")
	post(ct.agent, second, map[string]any{"kind": "message", "body": "On it."})
	ct.closes(second)
	h.clock.Advance(time.Second)
	cs.say(second, "One more thing")
	ct.aiAnswered(second)
	ct.closes(second)
	rated(second, "bad")

	got := aiReport(ct.agent, 1, "")
	reasons := []any{map[string]any{"reason": "not_in_sources", "count": float64(2)}, map[string]any{"reason": "asked", "count": float64(1)}}
	if got["handed_over"] != float64(3) || !reflect.DeepEqual(got["handover_reasons"], reasons) {
		t.Errorf("%v handed over: %v", got["handed_over"], got["handover_reasons"])
	}
	want := map[string]any{"ai": figures("good", 1, "bad", 1), "team": figures("good", 0, "bad", 1)}
	if !reflect.DeepEqual(got["ratings"], want) {
		t.Errorf("ratings %v, want %v", got["ratings"], want)
	}
}

func TestAIReportAccess(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct, other := newChatTeam(t, h, "async", true), newChatTeam(t, h, "async", true)
	conv := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiAnswered(conv)
	today := h.clock.Now().UTC()
	usage := func(day time.Time, inbox any, purpose string, micros int) {
		h.exec(`INSERT INTO ai_usage_daily (workspace_id, day, inbox_id, purpose, model, calls, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_micros)
			VALUES ($1, $2, $3, $4, 'claude-haiku-5-5', 1, 0, 0, 0, 0, $5)`, ct.ws, day.Format(time.DateOnly), inbox, purpose, micros)
	}
	usage(today, ct.chatInbox, "answer", 1_000_000)
	usage(today, nil, "test", 500_000)
	usage(today.AddDate(0, 0, -1), ct.chatInbox, "summary", 250_000)
	usage(today.AddDate(0, 0, -5), ct.chatInbox, "answer", 9_000_000)

	yesterday := today.AddDate(0, 0, -1).Format(time.DateOnly)
	want := map[string]any{
		"total_usd": 1.75,
		"days":      []any{map[string]any{"day": yesterday, "cost_usd": 0.25}, map[string]any{"day": today.Format(time.DateOnly), "cost_usd": 1.5}},
		"inboxes":   []any{map[string]any{"cost_usd": 0.5}, map[string]any{"inbox_id": ct.chatInbox, "cost_usd": 1.25}},
		"purposes": []any{map[string]any{"purpose": "answer", "cost_usd": 1.0}, map[string]any{"purpose": "summary", "cost_usd": 0.25},
			map[string]any{"purpose": "test", "cost_usd": 0.5}},
	}
	if got := aiReport(ct.owner, 1, "")["cost"]; !reflect.DeepEqual(got, want) {
		t.Errorf("cost %v, want %v", got, want)
	}
	if got := aiReport(ct.owner, 1, "&inbox_id="+ct.chatInbox)["cost"].(map[string]any); got["total_usd"] != 1.25 {
		t.Errorf("cost of the inbox %v", got)
	}

	stranger, _ := ct.newAgent()
	for name, tc := range map[string]struct {
		c        *client
		answered float64
	}{"agent": {ct.agent, 1}, "key": {ct.apiKey(h), 1}, "agent without the inbox": {stranger, 0}, "another workspace": {other.owner, 0}} {
		got := aiReport(tc.c, 1, "")
		if got["conversations_answered"] != tc.answered {
			t.Errorf("%s: %v answered, want %v", name, got["conversations_answered"], tc.answered)
		}
		if _, ok := got["cost"]; ok && tc.c != other.owner {
			t.Errorf("%s sees the cost", name)
		}
	}
	if got := aiReport(other.owner, 1, "")["cost"].(map[string]any); got["total_usd"] != 0.0 {
		t.Errorf("another workspace pays %v", got)
	}

	one := h.reportPath(1, "&inbox_id="+ct.chatInbox)
	stranger.expectProblem(http.StatusNotFound, "not_found", "GET", one, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", one, nil)
	ct.scopedKey(h, "contacts:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", one, nil)
	mail := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Mail", "slug": "mail", "purpose": "mail"}).body["inbox"].(map[string]any)["id"].(string)
	ct.owner.expectProblem(http.StatusConflict, "purpose_mismatch", "GET", h.reportPath(1, "&inbox_id="+mail), nil)
	for _, query := range []string{"from=2026-12-02&to=2026-12-01", "from=2025-01-01&to=2026-12-01", "from=2026-12-01&to=2026-12-02&timezone=Mars"} {
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/ai/report?"+query, nil)
	}
}

func TestAIReportAfterAMove(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "async", true)
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	stays := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiAnswered(stays)
	conv := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiAnswered(conv)
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
	ct.closes(conv)
	ct.owner.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+aiRuns(ct.owner, conv)[0]["id"].(string)+"/verdict", map[string]any{"verdict": "wrong"})
	h.clock.Advance(73 * time.Hour)

	check := func(when, who string, c *client, extra string, answered, closed, wrong int) {
		t.Helper()
		got := aiReport(c, 10, extra)
		have := map[string]any{"answered": got["conversations_answered"], "closed": got["closed_without_person"], "wrong": got["marked_wrong"]}
		if want := figures("answered", answered, "closed", closed, "wrong", wrong); !reflect.DeepEqual(have, want) {
			t.Errorf("%s, %s: %v, want %v", when, who, have, want)
		}
	}
	check("moved", "agent of the first inbox", ct.agent, "", 1, 0, 0)
	check("moved", "agent asking for the first inbox", ct.agent, "&inbox_id="+ct.chatInbox, 1, 0, 0)
	check("moved", "owner", ct.owner, "", 2, 1, 1)
	check("moved", "owner asking for the first inbox", ct.owner, "&inbox_id="+ct.chatInbox, 1, 0, 0)
	check("moved", "owner asking for the second inbox", ct.owner, "&inbox_id="+second, 1, 1, 1)
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
	check("trashed there", "agent of the first inbox", ct.agent, "", 1, 0, 0)
}

func TestAIReportWithoutMidnight(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "async", true)
	conv := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiAnswered(conv)
	// 23:30 on September 5 in Santiago, where the clock jumps from midnight to one o'clock.
	h.exec("UPDATE ai_runs SET created_at = '2026-09-06T03:30:00Z' WHERE conversation_id = $1", conv)
	for day, want := range map[string]float64{"2026-09-05": 1, "2026-09-06": 0} {
		got := ct.owner.expect(http.StatusOK, "GET", "/v1/ai/report?timezone=America/Santiago&from="+day+"&to="+day, nil).body
		if got["conversations_answered"] != want {
			t.Errorf("%s: %v answered, want %v", day, got["conversations_answered"], want)
		}
	}
}

func TestAIReportOff(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.AI.Off = true })
	newTeam(t, h).owner.expectProblem(http.StatusNotFound, "not_found", "GET", h.reportPath(1, ""), nil)
}

func TestConversationsByAIReason(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "async", true)
	conv := map[string]string{}
	for _, reason := range []string{"asked", "not_in_sources", "limit"} {
		conv[reason] = ct.session(h, map[string]any{}).start("Refund?")
		h.exec("UPDATE conversations SET ai_state = 'handed_over', ai_since = now(), ai_reason = $2 WHERE id = $1", conv[reason], reason)
	}
	ct.session(h, map[string]any{}).start("Refund?")
	for query, want := range map[string][]string{
		"&ai_reason=not_in_sources":                     {conv["not_in_sources"]},
		"&ai_reason=asked,limit":                        {conv["asked"], conv["limit"]},
		"&ai_reason=asked&ai_reason=limit&status=open":  {conv["asked"], conv["limit"]},
		"&ai_reason=asked&ai_state=handling":            nil,
		"&ai_reason=limit&ai_state=handed_over":         {conv["limit"]},
		"&ai_reason=budget":                             nil,
		"&ai_reason=asked&inbox_id=" + ct.chatInbox:     {conv["asked"]},
		"&ai_reason=asked,not_in_sources&sort=priority": {conv["asked"], conv["not_in_sources"]},
	} {
		got := listedIDs(ct.owner, query)
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("%s: %v, want %v", query, got, want)
		}
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?ai_reason=bored", nil)
	view := ct.newView(ct.owner, map[string]any{"visibility": "personal", "name": "Unanswered",
		"filters": map[string]string{"ai_state": "handed_over", "ai_reason": "not_in_sources,asked"}})
	if view.body["count"] != float64(2) {
		t.Errorf("saved view: %s", view.raw)
	}
}

func TestAIHandoverRunsRulesBeforeAssignment(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	h.online(ct.ws, ct.agentID)
	state := func(op string, values ...string) []map[string]any {
		return []map[string]any{{"field": "ai_state", "operator": op, "values": values}}
	}
	matches := ct.rule(ct.owner, map[string]any{"name": "Urgent", "trigger": "ai_handed_over", "conditions": state("in", "handed_over"),
		"actions": []map[string]any{{"type": "set_priority", "priority": "urgent"}}})
	misses := ct.rule(ct.owner, map[string]any{"name": "Never", "trigger": "ai_handed_over", "conditions": state("not_in", "handed_over", "stopped"),
		"actions": []map[string]any{{"type": "set_priority", "priority": "low"}}})
	hands := func() string {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		ct.aiHandles(conv)
		h.dropJobs(ct.ws, "automation_run")
		h.handOver(ct.ws, conv, "asked", "en")
		return conv
	}

	conv := hands()
	runs := h.jobs("automation_run", ct.ws)
	if len(runs) != 1 || len(h.jobs("auto_assign", ct.ws)) != 0 {
		t.Fatalf("%d rule jobs, %d assignments before them", len(runs), len(h.jobs("auto_assign", ct.ws)))
	}
	var args api.AutomationRunArgs
	if err := json.Unmarshal(runs[0].args, &args); err != nil {
		t.Fatal(err)
	}
	if args.Trigger != "ai_handed_over" || args.ConversationID.String() != conv || !args.Assign {
		t.Errorf("queued %+v", args)
	}
	h.runAutomations(ct.ws)
	for rule, outcome := range map[string]string{matches: "applied", misses: "not_matched"} {
		if got := ruleRuns(ct.owner, rule); len(got) != 1 || got[0]["outcome"] != outcome {
			t.Errorf("runs %v, want one %s", got, outcome)
		}
	}
	if p := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("priority"); p != "urgent" {
		t.Errorf("priority %q", p)
	}
	if assign, _ := h.runAssignments(ct.ws); assign != 1 || assigneeOf(ct.owner, conv) != ct.agentID {
		t.Errorf("%d assignments after the rules, given to %q", assign, assigneeOf(ct.owner, conv))
	}

	ownerID := ct.owner.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	ct.rule(ct.owner, map[string]any{"name": "Give", "trigger": "ai_handed_over", "actions": []map[string]any{{"type": "assign_member", "member_id": ownerID}}})
	conv = hands()
	h.runAutomations(ct.ws)
	h.runAssignments(ct.ws)
	if got := assigneeOf(ct.owner, conv); got != ownerID {
		t.Errorf("assigned to %q, want the member the rule names", got)
	}
}

func TestAIHandoverRulesBeforeAMessageRulesPool(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	h, ct := newHandlingTeam(t, newStepAI())
	h.online(ct.ws, ct.agentID)
	ownerID := ct.owner.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	ct.rule(ct.owner, map[string]any{"name": "Pool", "trigger": "message_received", "actions": []map[string]any{{"type": "assign_pool"}}})
	ct.rule(ct.owner, map[string]any{"name": "Give", "trigger": "ai_handed_over", "actions": []map[string]any{{"type": "assign_member", "member_id": ownerID}}})
	// asks returns the queued runs of the message and of the handover it causes.
	asks := func() (conv string, message, handover api.AutomationRunArgs) {
		t.Helper()
		cs := ct.session(h, map[string]any{})
		conv = cs.start("Refund?")
		ct.aiHandles(conv)
		h.dropJobs(ct.ws, "automation_run")
		h.clock.Advance(time.Second)
		cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "A person, please", "ask_person": true})
		runs := h.jobs("automation_run", ct.ws)
		if len(runs) != 2 {
			t.Fatalf("%d rule jobs", len(runs))
		}
		for _, r := range runs {
			var a api.AutomationRunArgs
			if err := json.Unmarshal(r.args, &a); err != nil {
				t.Fatal(err)
			}
			if a.Trigger == "ai_handed_over" {
				handover = a
				continue
			}
			message = a
			if err := h.srv.RunAutomations(ctx, a); err != nil {
				t.Fatal(err)
			}
			h.dropJob(r.id)
		}
		return conv, message, handover
	}
	discard := func() {
		h.exec("UPDATE river_job SET state = 'discarded', finalized_at = now() WHERE kind = 'automation_run' AND args->>'workspace_id' = $1", ct.ws)
	}

	conv, message, _ := asks()
	pool := h.jobs("auto_assign", ct.ws)
	if len(pool) != 1 {
		t.Fatalf("%d assignments after the message's rules", len(pool))
	}
	var assign api.AutoAssignArgs
	if err := json.Unmarshal(pool[0].args, &assign); err != nil {
		t.Fatal(err)
	}
	if err := h.srv.AutoAssign(ctx, assign); err == nil || assigneeOf(ct.owner, conv) != "" {
		t.Fatalf("assigned to %q before the handover's rules, %v", assigneeOf(ct.owner, conv), err)
	}
	h.runAutomations(ct.ws)
	h.runAssignments(ct.ws)
	if got := assigneeOf(ct.owner, conv); got != ownerID {
		t.Errorf("assigned to %q, want the member the handover's rule names", got)
	}

	conv, _, _ = asks()
	discard()
	h.runAssignments(ct.ws)
	if got := assigneeOf(ct.owner, conv); got != ct.agentID {
		t.Errorf("the handover's job failed for good: assigned to %q", got)
	}
	h.dropJobs(ct.ws, "automation_run")

	conv, _, handover := asks()
	h.dropJobs(ct.ws, "auto_assign")
	discard()
	if err := h.srv.GiveUpAutomations(ctx, handover); err != nil {
		t.Fatal(err)
	}
	h.runAssignments(ct.ws)
	if got := assigneeOf(ct.owner, conv); got != ct.agentID {
		t.Errorf("only the handover's job was to assign and failed for good: assigned to %q", got)
	}
	if message.HandoverEventID == 0 {
		t.Error("the message's job does not know of the handover")
	}
}

func TestAIEventsTriggerNoRules(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAnsweringTeam(t, newStepAI())
	for _, trigger := range []string{"ai_handed_over", "status_changed"} {
		ct.rule(ct.owner, map[string]any{"name": trigger, "trigger": trigger, "actions": []map[string]any{{"type": "set_priority", "priority": "urgent"}}})
	}
	conv := ct.session(h, map[string]any{}).start("Refund?")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if c := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil); c.str("status") != "pending" {
		t.Fatalf("not answered: %s", c.raw)
	}
	if n := len(h.jobs("automation_run", ct.ws)); n != 0 {
		t.Errorf("an answer queued %d rule jobs", n)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID})
	if len(timeline(ct.owner, conv, "ai_stopped")) != 1 {
		t.Fatal("not stopped")
	}
	if n := len(h.jobs("automation_run", ct.ws)); n != 0 {
		t.Errorf("a stop queued %d rule jobs", n)
	}
}

func TestAIRuleValidation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	rule := func(op string, values ...string) map[string]any {
		return map[string]any{"name": "R", "trigger": "ai_handed_over", "actions": []map[string]any{{"type": "set_priority", "priority": "urgent"}},
			"conditions": []map[string]any{{"field": "ai_state", "operator": op, "values": values}}}
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/automation-rules", rule("in", "busy"))
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/automation-rules", rule("contains", "handling"))
	preview := rule("in", "handed_over")
	preview["inbox_id"] = tm.inbox
	delete(preview, "name")
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/automation-rules/preview", preview)
}

func TestAIHandoverWebhook(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	ct := newChatTeam(t, h, "async", true)
	before, asked := newReceiver(t), newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": before.srv.URL,
		"events": []string{"conversation.created", "conversation.updated", "message.created"}})
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": asked.srv.URL, "events": []string{"conversation.ai_handed_over"}})
	cs := ct.session(h, map[string]any{})
	conv := cs.start("First question")
	h.clock.Advance(time.Second)
	cs.say(conv, "Second question")
	ct.aiHandles(conv)
	waits := messageID(ct.owner, conv, "Second question")
	h.runWebhooks(ct.ws)
	before.take()
	asked.take()
	last := lastEvent(ct.owner)
	h.handOver(ct.ws, conv, "not_in_sources", "en")
	h.runWebhooks(ct.ws)

	hooks := asked.take()
	if len(hooks) != 1 || hooks[0].typ != "conversation.ai_handed_over" {
		t.Fatalf("%d webhooks: %v", len(hooks), hooks)
	}
	data := hooks[0].data
	c, _ := data["conversation"].(map[string]any)
	if len(data) != 3 || data["reason"] != "not_in_sources" || data["message_id"] != waits || c["id"] != conv {
		t.Errorf("payload %v", data)
	}
	today := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body
	for k := range c {
		if _, ok := today[k]; !ok {
			t.Errorf("the conversation of the webhook has %q, which the API does not show", k)
		}
	}
	old := before.take()
	if len(old) == 0 {
		t.Error("the other endpoint got nothing")
	}
	for _, hook := range old {
		if hook.typ == "conversation.ai_handed_over" {
			t.Error("an endpoint that did not ask got the new type")
		}
	}
	if n := len(eventsOf(ct.agent, last, "conversation.ai_handed_over")); n != 1 {
		t.Errorf("%d in the feed", n)
	}
	stranger, _ := ct.newAgent()
	if n := len(eventsOf(stranger, last, "conversation.ai_handed_over")); n != 0 {
		t.Errorf("%d in the feed of an agent without the inbox", n)
	}
}
