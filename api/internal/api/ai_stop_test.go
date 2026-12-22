package api_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

// A call is refused before the sum reaches its limit. Conversations that come after that are the team's from the start.
func TestAIStopLeavesNewConversationsToTheTeam(t *testing.T) {
	t.Parallel()
	h := stepHarness(t, newStepAI())
	h.clock.Set(time.Date(2027, 3, 30, 12, 0, 0, 0, time.UTC))
	ct := newChatTeam(t, h, "async", true)
	ct.inbox = ct.chatInbox
	ct.connectAI()
	ct.aiDocument(ct.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(ct.ws)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"assignment_mode": "round_robin"})
	ct.aiMode(ct.channel, "automatic")

	budget := 10
	raise := func() {
		budget++
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": budget})
	}
	spend := func(column string, micros int) {
		h.exec(fmt.Sprintf("UPDATE ai_budgets SET %s = $2 WHERE workspace_id = $1", column), ct.ws, micros)
	}
	month := func() { spend("spent_micros", budget*1_000_000-1) }
	day := func() { spend("day_customer_micros", budget*200_000-1) }
	answered := func(when string) contactSession {
		t.Helper()
		cs := ct.session(h, map[string]any{})
		if agentOf(cs.body["inbox"])["now"] != true {
			t.Errorf("%s: the widget says that the team answers", when)
		}
		conv := cs.start("Refund?")
		h.clock.Advance(4 * time.Second)
		h.runAIDrafts(ct.ws)
		if n := len(aiSaid(ct.owner, conv)); n != 1 {
			t.Fatalf("%s: %d answers", when, n)
		}
		h.clock.Advance(time.Second)
		h.dropJobs(ct.ws, "notify", "auto_assign", "ai_answer", "ai_let_go", "ai_summary")
		cs.body["conversation"] = conv
		return cs
	}
	for _, tc := range []struct {
		name  string
		stop  func()
		again func()
		draft int
	}{
		{"the share, until the next day", day, func() { h.clock.Advance(24 * time.Hour) }, http.StatusAccepted},
		{"the share, until the budget is raised", day, raise, http.StatusAccepted},
		{"the month, until the budget is raised", month, raise, http.StatusConflict},
		{"the month, until the next one", month, func() { h.clock.Set(time.Date(2027, 4, 1, 0, 0, 1, 0, time.UTC)) }, http.StatusConflict},
	} {
		cs := answered(tc.name)
		handled := cs.body["conversation"].(string)
		tc.stop()
		cs.say(handled, "And the other refund?")
		h.clock.Advance(4 * time.Second)
		h.runAIDrafts(ct.ws)
		if state, reason := aiStateOf(ct.owner, handled); state != "handed_over" || reason != "budget" || len(notices(ct.owner, handled)) != 1 {
			t.Errorf("%s: the running conversation is %s for %s", tc.name, state, reason)
		}
		h.dropJobs(ct.ws, "notify", "auto_assign", "ai_answer", "ai_let_go", "ai_summary")

		next := ct.session(h, map[string]any{})
		if agentOf(next.body["inbox"])["now"] != false {
			t.Errorf("%s: the widget says that the agent answers", tc.name)
		}
		conv := next.start("Where is it?")
		if state, reason := aiStateOf(ct.owner, conv); state != "" {
			t.Errorf("%s: a new conversation is %s for %s", tc.name, state, reason)
		}
		if n := len(h.jobs("ai_answer", ct.ws)); n != 0 || len(notices(ct.owner, conv)) != 0 {
			t.Errorf("%s: a new conversation has %d jobs to answer and notices %q", tc.name, n, notices(ct.owner, conv))
		}
		if all, over := h.toldOf(ct.ws, messageID(ct.owner, conv, "Where is it?")); all != 1 || over != 0 || len(h.jobs("auto_assign", ct.ws)) != 1 {
			t.Errorf("%s: %d notifications, %d of a handover, %d jobs look for a member", tc.name, all, over, len(h.jobs("auto_assign", ct.ws)))
		}
		ct.owner.expect(tc.draft, "POST", "/v1/conversations/"+conv+"/ai-draft", nil)
		h.dropJobs(ct.ws, "ai_draft")

		ct.aiMode(ct.channel, "drafts")
		quiet := ct.session(h, map[string]any{}).start("Refund?")
		if n := len(h.jobs("ai_answer", ct.ws)); n != 0 {
			t.Errorf("%s: %d jobs to draft", tc.name, n)
		}
		if n := len(aiRuns(ct.owner, quiet)); n != 0 {
			t.Errorf("%s: %d runs for a draft", tc.name, n)
		}
		ct.aiMode(ct.channel, "automatic")
		h.dropJobs(ct.ws, "notify", "auto_assign", "ai_let_go")

		tc.again()
		answered(tc.name + " is over")
	}
}
