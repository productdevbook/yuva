package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/store"
)

// runAIDrafts runs the queued jobs of the agent and says how many there were.
func (h *harness) runAIDrafts(ws string) int {
	h.t.Helper()
	n := 0
	for _, j := range h.jobs("ai_answer", ws) {
		h.answerCustomer(j.args)
		h.dropJob(j.id)
		n++
	}
	for _, j := range h.jobs("ai_draft", ws) {
		var a api.AIDraftArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if err := h.srv.DraftForMember(context.Background(), a); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
		n++
	}
	return n
}

func (h *harness) answerCustomer(args []byte) {
	h.t.Helper()
	var a api.AIAnswerArgs
	if err := json.Unmarshal(args, &a); err != nil {
		h.t.Fatal(err)
	}
	if err := h.srv.AnswerCustomer(context.Background(), a); err != nil {
		h.t.Error(err)
	}
}

func (tm team) aiMode(channel, mode string) {
	tm.owner.h.t.Helper()
	tm.owner.expect(http.StatusOK, "PUT", "/v1/channels/"+channel+"/ai", map[string]any{"mode": mode})
}

func aiDrafts(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	return items(c.expect(http.StatusOK, "GET", "/v1/drafts?author=ai&conversation_id="+conv, nil))
}

func aiRuns(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	return items(c.expect(http.StatusOK, "GET", "/v1/conversations/"+conv+"/ai-runs", nil))
}

// newAITeam is a chat team whose agent drafts from one document on refunds.
func newAITeam(t *testing.T, fake *stepAI) (*harness, chatTeam, string) {
	t.Helper()
	h := stepHarness(t, fake)
	ct := newChatTeam(t, h, "async", true)
	ct.inbox = ct.chatInbox
	ct.connectAI()
	doc := ct.aiDocument(ct.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(ct.ws)
	ct.aiMode(ct.channel, "drafts")
	return h, ct, doc
}

func TestAIDraftForWaitingQuestion(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	ct := newChatTeam(t, h, "async", true)
	other := newTeam(t, h)
	ct.inbox = ct.chatInbox
	path := "/v1/channels/" + ct.channel + "/ai"
	drafts := map[string]any{"mode": "drafts"}
	ct.owner.expectProblem(http.StatusConflict, "ai_not_connected", "PUT", path, drafts)
	ct.connectAI()
	for _, mode := range []string{"on", ""} {
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", path, map[string]any{"mode": mode})
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", path, map[string]any{"mode": "off", "closed_mode": "on"})
	ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PUT", path, drafts)
	ct.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "PUT", path, drafts)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PUT", path, drafts)

	doc := ct.aiDocument(ct.owner, "Refunds", "team", "A refund takes five days.")
	h.runAIIndex(ct.ws)
	for _, body := range []map[string]any{{"mode": "automatic"}, {"mode": "drafts", "closed_mode": "automatic"}} {
		ct.owner.expectProblem(http.StatusConflict, "ai_no_knowledge", "PUT", path, body)
		ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PUT", path, body)
		ct.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "PUT", path, body)
	}
	before := lastEvent(ct.owner)
	if r := ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "drafts", "closed_mode": "off"}); r.str("mode") != "drafts" || r.str("closed_mode") != "off" {
		t.Fatalf("mode %s", r.raw)
	}
	if r := ct.owner.expect(http.StatusOK, "PUT", path, drafts); r.str("mode") != "drafts" || r.body["closed_mode"] != nil {
		t.Fatalf("mode %s", r.raw)
	}
	var channel map[string]any
	for _, c := range ct.agent.expect(http.StatusOK, "GET", ct.aiPath(""), nil).body["channels"].([]any) {
		if m := c.(map[string]any); m["channel_id"] == ct.channel {
			channel = m
		}
	}
	if channel == nil || channel["mode"] != "drafts" {
		t.Errorf("channels %v", channel)
	}
	if n := h.count("SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'ai.mode_changed' AND target_id = $2", ct.ws, ct.channel); n != 2 {
		t.Errorf("%d audit entries", n)
	}

	cs := ct.session(h, map[string]any{})
	conv := cs.start("When is my refund coming?")
	if n := h.count("SELECT count(*) FROM river_job WHERE kind = 'ai_answer' AND queue = 'ai' AND state = 'scheduled' AND scheduled_at > $2 AND args->>'workspace_id' = $1", ct.ws, h.clock.Now().Add(3*time.Second)); n != 1 {
		t.Fatalf("%d jobs four seconds away", n)
	}
	fake.script(nil)
	h.runAIDrafts(ct.ws)
	if len(fake.requests()) != 1 {
		t.Errorf("%d calls, want one: a draft is not checked", len(fake.requests()))
	}
	got := aiDrafts(ct.agent, conv)
	if len(got) != 1 {
		t.Fatalf("%d drafts", len(got))
	}
	draft := got[0]["draft"].(map[string]any)
	author := draft["author"].(map[string]any)
	if draft["body"] != "Refunds: A refund takes five days." || author["type"] != "bot" || author["ai"] != true || author["name"] != "AI agent" || author["api_key_id"] != nil || draft["ai_draft"] != nil {
		t.Fatalf("draft %v", draft)
	}
	for kind, want := range map[string]int{"bot": 1, "member": 0, "assistant": 0} {
		if n := len(items(ct.owner.expect(http.StatusOK, "GET", "/v1/drafts?author="+kind, nil))); n != want {
			t.Errorf("%d drafts of %s", n, kind)
		}
	}
	if len(eventsOf(ct.owner, before, "draft.created")) != 1 {
		t.Error("no draft.created")
	}
	if raw := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).raw; strings.Contains(string(raw), "five days") {
		t.Errorf("the customer sees the draft: %s", raw)
	}

	runs := aiRuns(ct.agent, conv)
	if len(runs) != 1 {
		t.Fatalf("%d runs", len(runs))
	}
	run := runs[0]
	source := run["sources"].([]any)[0].(map[string]any)
	if run["outcome"] != "answer" || run["reason"] != nil || run["reply_message_id"] != draft["id"] || run["uses_team_content"] != true || run["cost_usd"] != nil ||
		source["document_id"] != doc || source["title"] != "Refunds" || run["requested_by_member_id"] != nil || run["draft_edited"] != false {
		t.Errorf("run %v", run)
	}
	if cost, _ := aiRuns(ct.owner, conv)[0]["cost_usd"].(float64); cost <= 0 {
		t.Error("the owner sees no cost")
	}
	noHelp := aiRuns(ct.scopedKey(h, "conversations:read"), conv)[0]["sources"].([]any)[0].(map[string]any)
	if noHelp["title"] != nil || noHelp["document_id"] != doc {
		t.Errorf("a key without help:read gets %v", noHelp)
	}
	id := run["id"].(string)
	ct.agent.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", "/v1/ai/runs/"+id+"/verdict", map[string]any{"verdict": "fine"})
	if r := ct.agent.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+id+"/verdict", map[string]any{"verdict": "wrong"}); r.str("verdict") != "wrong" || r.str("verdict_by_member_id") != ct.agentID {
		t.Errorf("verdict %s", r.raw)
	}
	ct.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "PUT", "/v1/ai/runs/"+id+"/verdict", map[string]any{"verdict": "right"})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PUT", "/v1/ai/runs/"+id+"/verdict", map[string]any{"verdict": "right"})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+conv+"/ai-runs", nil)

	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+draft["id"].(string), map[string]any{"body": "It takes five days."})
	if aiRuns(ct.agent, conv)[0]["draft_edited"] != true {
		t.Error("the edit is not on the run")
	}
	ct.apiKey(h).expect(http.StatusForbidden, "POST", "/v1/messages/"+draft["id"].(string)+"/send", nil)
	sent := ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+draft["id"].(string)+"/send", nil)
	by := sent.body["author"].(map[string]any)
	if by["type"] != "member" || by["member_id"] != ct.agentID || by["ai"] != nil || sent.body["ai_draft"] != true || sent.body["draft"] != false {
		t.Errorf("sent %s", sent.raw)
	}
	raw := string(cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).raw)
	if !strings.Contains(raw, "It takes five days.") || strings.Contains(raw, "ai_draft") {
		t.Errorf("the customer reads %s", raw)
	}
	if aiRuns(ct.agent, conv)[0]["reply_message_id"] != draft["id"] {
		t.Error("the run lost its reply")
	}

	cs.say(conv, "And my second refund?")
	h.runAIDrafts(ct.ws)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	second := aiDrafts(ct.agent, conv)[0]["draft"].(map[string]any)["id"].(string)
	sent = ct.apiKey(h).expect(http.StatusOK, "POST", "/v1/messages/"+second+"/send", nil)
	if by := sent.body["author"].(map[string]any); by["type"] != "bot" || by["api_key_id"] == nil || by["ai"] != nil || sent.body["ai_draft"] != true {
		t.Errorf("sent by a key %s", sent.raw)
	}
}

func TestAIDraftJoinsQuickMessages(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Hello, a refund question")
	h.clock.Advance(time.Millisecond)
	cs.say(conv, "I sent the bicycle back")
	h.clock.Advance(time.Millisecond)
	cs.say(conv, "When does the refund arrive?")
	fake.script(nil)
	if n := h.runAIDrafts(ct.ws); n != 3 {
		t.Fatalf("%d jobs", n)
	}
	if len(fake.requests()) != 1 || len(aiDrafts(ct.agent, conv)) != 1 || len(aiRuns(ct.agent, conv)) != 1 {
		t.Fatalf("%d calls, %d drafts, %d runs", len(fake.requests()), len(aiDrafts(ct.agent, conv)), len(aiRuns(ct.agent, conv)))
	}
	if p := prompts(fake); !strings.Contains(p, "bicycle") || !strings.Contains(p, "When does") {
		t.Errorf("the prompt misses a message: %s", p)
	}

	shot := cs.start("My refund shows this")
	h.clock.Advance(time.Millisecond)
	if r := cs.upload("/client/v1/conversations/"+shot+"/messages", map[string]string{"client_id": unique("c")}, []file{{name: "screen.png", contentType: "image/png", data: pngOf(200)}}); r.status != http.StatusCreated {
		t.Fatalf("upload %d %s", r.status, r.raw)
	}
	fake.script(nil)
	if n := h.runAIDrafts(ct.ws); n != 1 {
		t.Fatalf("%d jobs for a question and a file", n)
	}
	if len(aiDrafts(ct.agent, shot)) != 1 || !strings.Contains(prompts(fake), "screen") && !strings.Contains(prompts(fake), "file") {
		t.Errorf("no draft after a screenshot, or the prompt says nothing of it: %s", prompts(fake))
	}

	h.clock.Advance(time.Millisecond)
	cs.say(conv, "stub:unsure hello")
	fake.script(func(string, ai.Request) (any, error) {
		return aiReply{Action: "hand_over", Language: "en", Question: "?", Sources: []string{}, Reason: "needs_person"}, nil
	})
	h.runAIDrafts(ct.ws)
	if runs := aiRuns(ct.agent, conv); len(aiDrafts(ct.agent, conv)) != 0 || runs[0]["outcome"] != "hand_over" || runs[0]["reason"] != "needs_person" || runs[1]["reply_message_id"] != nil {
		t.Errorf("a newer message left the older draft: %v", runs)
	}
}

func TestAIDraftSilent(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := h.st.Pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	nothing := func(name, conv string, wantJobs int) {
		t.Helper()
		if n := len(h.jobs("ai_answer", ct.ws)); n != wantJobs {
			t.Errorf("%s: %d jobs, want %d", name, n, wantJobs)
		}
		fake.script(nil)
		h.runAIDrafts(ct.ws)
		if n := len(fake.requests()); n != 0 {
			t.Errorf("%s: %d calls", name, n)
		}
		if n := h.count("SELECT count(*) FROM ai_runs WHERE conversation_id = $1", conv); n != 0 {
			t.Errorf("%s: %d runs", name, n)
		}
		if n := h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND author_ai", conv); n != 0 {
			t.Errorf("%s: %d drafts", name, n)
		}
	}
	conn := func(sql string) { exec("UPDATE ai_connections SET "+sql+" WHERE workspace_id = $1", ct.ws) }
	budget := func(sql string) { exec("UPDATE ai_budgets SET "+sql+" WHERE workspace_id = $1", ct.ws) }
	seed := ct.session(h, map[string]any{}).start("A refund, please")
	h.runAIDrafts(ct.ws)
	if len(aiDrafts(ct.owner, seed)) != 1 {
		t.Fatal("no draft to begin with")
	}
	type state struct{ set, undo func(conv, contact string) }
	for name, st := range map[string]state{
		"mode": {func(_, _ string) { ct.aiMode(ct.channel, "off") }, func(_, _ string) { ct.aiMode(ct.channel, "drafts") }},
		"closed hours": {func(_, _ string) {
			ct.owner.expect(http.StatusOK, "PUT", "/v1/channels/"+ct.channel+"/ai", map[string]any{"mode": "drafts", "closed_mode": "off"})
			ct.hours("UTC", map[string]any{"enabled": true, "intervals": []any{}})
		}, func(_, _ string) { ct.aiMode(ct.channel, "drafts") }},
		"consent": {func(_, _ string) { exec("UPDATE ai_inboxes SET ask_consent = true WHERE workspace_id = $1", ct.ws) }, func(_, _ string) { exec("UPDATE ai_inboxes SET ask_consent = false WHERE workspace_id = $1", ct.ws) }},
		"failing": {func(_, _ string) {
			conn("state = 'failing', failing_since = now(), last_error = 'key', last_error_at = now()")
		}, func(_, _ string) { conn("state = 'ok', failing_since = NULL") }},
		"budget":      {func(_, _ string) { budget("spent_micros = 10000000") }, func(_, _ string) { budget("spent_micros = 0") }},
		"daily share": {func(_, _ string) { budget("day_customer_micros = 2000000") }, func(_, _ string) { budget("day_customer_micros = 0") }},
		"blocked": {func(_, contact string) { exec("UPDATE contacts SET blocked = true WHERE id = $1", contact) },
			func(_, contact string) { exec("UPDATE contacts SET blocked = false WHERE id = $1", contact) }},
		"spam":    {func(conv, _ string) { exec("UPDATE conversations SET spam = true WHERE id = $1", conv) }, nil},
		"trashed": {func(conv, _ string) { exec("UPDATE conversations SET trashed_at = now() WHERE id = $1", conv) }, nil},
		"feedback": {func(conv, _ string) {
			exec("UPDATE conversations SET kind = 'feedback', feedback = '{}' WHERE id = $1", conv)
		}, nil},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Where is the refund?")
		st.set(conv, cs.contactID)
		nothing(name+" before the call", conv, 1)
		// What stops a claimed message stops the claim too.
		if name != "blocked" && name != "trashed" {
			cs.say(conv, "Hello, the refund?")
			nothing(name+" at the claim", conv, 0)
		}
		if st.undo != nil {
			st.undo(conv, cs.contactID)
		}
	}

	replied := ct.session(h, map[string]any{}).start("Refund?")
	h.clock.Advance(time.Millisecond)
	ct.say(ct.agent, replied, "Tomorrow")
	nothing("a member replied", replied, 1)
	closed := ct.session(h, map[string]any{}).start("Refund?")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+closed, map[string]any{"status": "closed"})
	nothing("closed", closed, 1)
	cs := ct.session(h, map[string]any{})
	r := cs.upload("/client/v1/conversations", map[string]string{"client_id": unique("c")}, []file{{name: "a.png", contentType: "image/png", data: pngOf(200)}})
	if r.status != http.StatusCreated {
		t.Fatalf("a file alone: %d %s", r.status, r.raw)
	}
	nothing("a file alone", r.body["conversation"].(map[string]any)["id"].(string), 0)

	given := ct.session(h, map[string]any{}).start("Refund?")
	args := h.jobs("ai_answer", ct.ws)[0].args
	h.runAIDrafts(ct.ws)
	fake.script(nil)
	h.answerCustomer(args)
	if len(fake.requests()) != 0 || len(aiDrafts(ct.owner, given)) != 1 || len(aiRuns(ct.owner, given)) != 1 {
		t.Error("a job run again after its commit called or stored again")
	}
}

func TestAIDraftMail(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	et := newEmailTeam(t, h, true)
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	et.connectAI()
	et.aiDocument(et.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(et.ws)
	et.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", "/v1/channels/"+et.channel+"/ai", map[string]any{"mode": "automatic"})
	et.aiMode(et.channel, "drafts")
	mail := func(from, body string, headers map[string]string) string {
		t.Helper()
		r := h.ingest(et.address, buildMail(mailOpts{from: from, to: et.address, subject: "Hello", messageID: newMessageID(), body: body, headers: headers}), nil)
		if r.status != http.StatusAccepted {
			t.Fatalf("ingest %d %v", r.status, r.body)
		}
		return r.str("conversation_id")
	}
	conv := mail("buyer@example.net", "When does the refund arrive?", nil)
	h.runAIDrafts(et.ws)
	drafts := aiDrafts(et.agent, conv)
	if len(drafts) != 1 {
		t.Fatalf("%d drafts for a mail", len(drafts))
	}
	et.agent.expect(http.StatusOK, "PUT", "/v1/me/signatures/"+et.inbox, map[string]any{"body": "Agent of Acme"})
	sent := et.agent.expect(http.StatusOK, "POST", "/v1/messages/"+drafts[0]["draft"].(map[string]any)["id"].(string)+"/send", nil)
	if by := sent.body["author"].(map[string]any); by["member_id"] != et.agentID || !strings.Contains(fmt.Sprint(sent.body["signature_html"]), "Agent of Acme") {
		t.Errorf("the member's mail %s", sent.raw)
	}

	auto := mail("robot@example.net", "The refund list of today", map[string]string{"Auto-Submitted": "auto-generated"})
	if n := h.runAIDrafts(et.ws); n != 0 || len(aiDrafts(et.agent, auto)) != 0 {
		t.Errorf("automatic mail queued %d jobs", n)
	}
	for i := range 121 {
		mail(fmt.Sprintf("many%d@example.net", i), "Refund?", nil)
	}
	if n := len(h.jobs("ai_answer", et.ws)); n != 119 {
		t.Errorf("%d answers of one address in an hour, want 119 after the first", n)
	}
}

func TestAIDraftLimits(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := h.st.Pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	who := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "name": "Zeynep"})})
	conv := who.start("Refund 0?")
	fake.script(nil)
	for i := range 31 {
		if i > 0 {
			h.clock.Advance(2 * time.Second)
			who.say(conv, fmt.Sprintf("Refund %d?", i))
		}
		h.runAIDrafts(ct.ws)
	}
	if n := h.count("SELECT count(*) FROM ai_runs WHERE conversation_id = $1", conv); n != 30 || len(fake.requests()) != 30 {
		t.Errorf("%d runs and %d calls of one contact in a day", n, len(fake.requests()))
	}
	h.clock.Advance(25 * time.Hour)
	who = ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "name": "Zeynep"})})
	who.say(conv, "Refund tomorrow?")
	h.runAIDrafts(ct.ws)
	if n := h.count("SELECT count(*) FROM ai_runs WHERE conversation_id = $1", conv); n != 31 {
		t.Errorf("%d runs after a day", n)
	}

	visitor := ct.session(h, map[string]any{})
	for i := range 62 {
		if i == 31 {
			h.clock.Advance(90 * time.Second)
		}
		visitor.start("Refund?")
	}
	if n := len(h.jobs("ai_answer", ct.ws)); n != 60 {
		t.Errorf("%d answers for one network in an hour", n)
	}
	exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1", ct.ws)
	who.start("Refund?")
	if n := len(h.jobs("ai_answer", ct.ws)); n != 1 {
		t.Errorf("a signed-in customer is counted with the network: %d", n)
	}
}

func TestAIDraftWhileWriting(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, doc := newAITeam(t, fake)
	during := func(conv string, act func(call int)) {
		t.Helper()
		calls := 0
		fake.script(func(string, ai.Request) (any, error) {
			calls++
			act(calls)
			return answers("It takes five days.", "1"), nil
		})
		for _, j := range h.jobs("ai_answer", ct.ws)[:1] {
			h.answerCustomer(j.args)
			h.dropJob(j.id)
		}
	}
	for name, act := range map[string]func(cs contactSession, conv string){
		"a member replies":  func(_ contactSession, conv string) { ct.say(ct.agent, conv, "Tomorrow") },
		"a message arrives": func(cs contactSession, conv string) { cs.say(conv, "Hello?") },
		"the mode changes":  func(_ contactSession, _ string) { ct.aiMode(ct.channel, "off") },
		"it is redacted": func(_ contactSession, conv string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messages(ct.owner, conv)[0]["id"].(string)+"/redact", nil)
		},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		h.clock.Advance(time.Millisecond)
		during(conv, func(int) { act(cs, conv) })
		if len(fake.requests()) != 1 || len(aiDrafts(ct.owner, conv)) != 0 || len(aiRuns(ct.owner, conv)) != 0 {
			t.Errorf("%s: %d calls, %d drafts, %d runs", name, len(fake.requests()), len(aiDrafts(ct.owner, conv)), len(aiRuns(ct.owner, conv)))
		}
		ct.aiMode(ct.channel, "drafts")
		if _, err := h.st.Pool.Exec(context.Background(), "DELETE FROM river_job WHERE args->>'workspace_id' = $1", ct.ws); err != nil {
			t.Fatal(err)
		}
	}

	change := func(i int) {
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+doc, map[string]any{"body": fmt.Sprintf("A refund takes %d days.", i)})
		h.runAIIndex(ct.ws)
	}
	once := ct.session(h, map[string]any{}).start("Refund?")
	during(once, func(call int) {
		if call == 1 {
			change(6)
		}
	})
	if n := len(fake.requests()); n != 2 || len(aiDrafts(ct.owner, once)) != 1 || !strings.Contains(prompts(fake), "takes 6 days") {
		t.Errorf("knowledge changed once: %d calls, %d drafts", n, len(aiDrafts(ct.owner, once)))
	}
	twice := ct.session(h, map[string]any{}).start("Refund?")
	during(twice, func(call int) { change(10 + call) })
	if runs := aiRuns(ct.owner, twice); len(fake.requests()) != 2 || len(aiDrafts(ct.owner, twice)) != 0 || len(runs) != 1 || runs[0]["outcome"] != "hand_over" || runs[0]["reason"] != "unsure" {
		t.Errorf("knowledge changed twice: %v", runs)
	}
	narrowed := ct.session(h, map[string]any{}).start("Refund?")
	during(narrowed, func(call int) {
		if call == 1 {
			ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+doc, map[string]any{"audience": "team"})
		}
	})
	if runs := aiRuns(ct.owner, narrowed); len(fake.requests()) != 2 || len(runs) != 1 || runs[0]["uses_team_content"] != true {
		t.Errorf("the audience changed: %d calls, %v", len(fake.requests()), runs)
	}

	same := ct.session(h, map[string]any{}).start("Refund?")
	job := h.jobs("ai_answer", ct.ws)[0]
	h.dropJob(job.id)
	var both sync.WaitGroup
	both.Add(2)
	fake.script(func(string, ai.Request) (any, error) {
		both.Done()
		both.Wait()
		return answers("It takes five days.", "1"), nil
	})
	var done sync.WaitGroup
	for range 2 {
		done.Go(func() { h.answerCustomer(job.args) })
	}
	done.Wait()
	if len(aiDrafts(ct.owner, same)) != 1 || len(aiRuns(ct.owner, same)) != 1 {
		t.Errorf("a job run twice at once: %d drafts, %d runs", len(aiDrafts(ct.owner, same)), len(aiRuns(ct.owner, same)))
	}

	failed := ct.session(h, map[string]any{}).start("Refund?")
	fake.script(func(string, ai.Request) (any, error) { return nil, &ai.Error{Kind: ai.ErrKey} })
	h.runAIDrafts(ct.ws)
	if runs := aiRuns(ct.owner, failed); len(runs) != 1 || runs[0]["reason"] != "provider" {
		t.Errorf("a refused key: %v", runs)
	}
	ct.owner.expectProblem(http.StatusConflict, "ai_paused", "POST", "/v1/conversations/"+failed+"/ai-draft", nil)
}

func TestAIDraftOfWithdrawnSource(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	path := "/v1/ai/documents/"
	draft := func() (string, string) {
		t.Helper()
		conv := ct.session(h, map[string]any{}).start("Refund?")
		h.runAIDrafts(ct.ws)
		d := aiDrafts(ct.owner, conv)
		if len(d) != 1 {
			t.Fatalf("%d drafts", len(d))
		}
		return conv, d[0]["draft"].(map[string]any)["id"].(string)
	}
	for name, withdraw := range map[string]func(doc string){
		"deleted": func(doc string) { ct.owner.expect(http.StatusNoContent, "DELETE", path+doc, nil) },
		"team only": func(doc string) {
			ct.owner.expect(http.StatusOK, "PATCH", path+doc, map[string]any{"audience": "team"})
		},
	} {
		doc := ct.aiDocument(ct.owner, "More on "+name, "customers", "Another text.")
		h.runAIIndex(ct.ws)
		plain, _ := draft()
		edited, id := draft()
		ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "Edited by hand"})
		before := lastEvent(ct.owner)
		withdraw(doc)
		if len(aiDrafts(ct.owner, plain)) != 0 || len(aiDrafts(ct.owner, edited)) != 1 || aiRuns(ct.owner, edited)[0]["source_withdrawn"] != true {
			t.Errorf("%s: plain %v, edited %v", name, aiDrafts(ct.owner, plain), aiRuns(ct.owner, edited))
		}
		gone := eventsOf(ct.owner, before, "draft.deleted")
		if len(gone) != 1 || gone[0]["data"].(map[string]any)["body"] != "" || len(eventsOf(ct.owner, before, "draft.updated")) != 1 {
			t.Errorf("%s: events %v", name, gone)
		}
	}

	ht := helpTeam{team: ct.team, h: h, center: ct.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{"inbox_id": ct.inbox, "name": "Help", "slug": unique("help"), "locales": []string{"en"}, "default_locale": "en"}).str("id")}
	article, _ := ht.article(ht.owner, "en", "Shipping", "Shipping takes a day.")
	ht.publish(ht.owner, article, "en")
	h.runAIIndex(ct.ws)
	conv, _ := draft()
	ht.owner.expect(http.StatusOK, "PATCH", ht.path("/articles/"+article), map[string]any{"visibility": "internal"})
	if len(aiDrafts(ct.owner, conv)) != 0 {
		t.Error("an article turned team-only left its draft")
	}
	article, _ = ht.article(ht.owner, "en", "Returns", "Returns are free.")
	ht.publish(ht.owner, article, "en")
	h.runAIIndex(ct.ws)
	conv, _ = draft()
	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"use_help_center": false})
	if len(aiDrafts(ct.owner, conv)) != 0 {
		t.Error("turning the help center off left a draft written from it")
	}
}

func TestAIDraftOnRequest(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, doc := newAITeam(t, fake)
	other := newTeam(t, h)
	ct.aiMode(ct.channel, "off")
	conv := ct.session(h, map[string]any{}).start("When is my refund coming?")
	if n := len(h.jobs("ai_answer", ct.ws)); n != 0 {
		t.Fatalf("%d jobs with the agent off", n)
	}
	path := "/v1/conversations/" + conv + "/ai-draft"
	run := ct.agent.expect(http.StatusAccepted, "POST", path, nil).str("run_id")
	if again := ct.owner.expect(http.StatusAccepted, "POST", path, nil).str("run_id"); again != run || len(h.jobs("ai_draft", ct.ws)) != 1 {
		t.Errorf("a second request made run %s and %d jobs", again, len(h.jobs("ai_draft", ct.ws)))
	}
	args := h.jobs("ai_draft", ct.ws)[0].args
	h.runAIDrafts(ct.ws)
	runs := aiRuns(ct.agent, conv)
	if len(runs) != 1 || runs[0]["id"] != run || runs[0]["requested_by_member_id"] != ct.agentID || len(aiDrafts(ct.agent, conv)) != 1 {
		t.Fatalf("runs %v", runs)
	}
	var a api.AIDraftArgs
	if err := json.Unmarshal(args, &a); err != nil {
		t.Fatal(err)
	}
	if err := h.srv.DraftForMember(context.Background(), a); err != nil || len(aiDrafts(ct.agent, conv)) != 1 || len(aiRuns(ct.agent, conv)) != 1 {
		t.Errorf("the job run twice: %v", err)
	}
	next := ct.agent.expect(http.StatusAccepted, "POST", path, nil).str("run_id")
	h.runAIDrafts(ct.ws)
	if next == run || len(aiDrafts(ct.agent, conv)) != 1 || len(aiRuns(ct.agent, conv)) != 2 {
		t.Errorf("a new request: run %s, %d drafts", next, len(aiDrafts(ct.agent, conv)))
	}

	joined := ct.session(h, map[string]any{})
	late := joined.start("Refund?")
	ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+late+"/ai-draft", nil)
	h.clock.Advance(time.Millisecond)
	calls := 0
	fake.script(func(string, ai.Request) (any, error) {
		if calls++; calls == 1 {
			joined.say(late, "For the bicycle")
		}
		return answers("It takes five days.", "1"), nil
	})
	h.runAIDrafts(ct.ws)
	if calls != 2 || !strings.Contains(prompts(fake), "bicycle") || len(aiDrafts(ct.agent, late)) != 1 || aiRuns(ct.agent, late)[0]["message_id"] != messages(ct.agent, late)[1]["id"] {
		t.Errorf("a message during a member's run: %d calls, runs %v", calls, aiRuns(ct.agent, late))
	}
	fake.script(nil)

	ct.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "POST", path, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", path, nil)
	empty := ct.conversation(ct.owner)
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/conversations/"+empty+"/ai-draft", nil)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+aiDrafts(ct.agent, conv)[0]["draft"].(map[string]any)["id"].(string), map[string]any{"body": "Mine now"})
	ct.agent.expectProblem(http.StatusConflict, "ai_draft_edited", "POST", path, nil)

	// The member's access is read when the draft is written, not when it is asked for.
	left := ct.session(h, map[string]any{}).start("Refund?")
	ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+left+"/ai-draft", nil)
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+ct.inbox+"/members/"+ct.agentID, nil)
	fake.script(nil)
	h.runAIDrafts(ct.ws)
	if len(fake.requests()) != 0 || len(aiRuns(ct.owner, left)) != 0 {
		t.Error("a member who lost the inbox still got a draft")
	}

	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"ask_consent": true})
	ct.owner.expectProblem(http.StatusConflict, "ai_consent_missing", "POST", "/v1/conversations/"+left+"/ai-draft", nil)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE conversations SET ai_consent_at = now() WHERE id = $1", left); err != nil {
		t.Fatal(err)
	}
	ct.owner.expect(http.StatusAccepted, "POST", "/v1/conversations/"+left+"/ai-draft", nil)
	h.runAIDrafts(ct.ws)
	if len(aiDrafts(ct.owner, left)) != 1 {
		t.Error("no draft with a consent")
	}
	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"ask_consent": false})
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 1})
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE ai_budgets SET spent_micros = 1000000 WHERE workspace_id = $1", ct.ws); err != nil {
		t.Fatal(err)
	}
	ct.owner.expectProblem(http.StatusConflict, "ai_paused", "POST", "/v1/conversations/"+left+"/ai-draft", nil)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE ai_budgets SET spent_micros = 0 WHERE workspace_id = $1", ct.ws); err != nil {
		t.Fatal(err)
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/documents/"+doc, nil)
	ct.owner.expectProblem(http.StatusConflict, "ai_no_knowledge", "POST", "/v1/conversations/"+left+"/ai-draft", nil)
	ct.aiMode(ct.channel, "drafts")
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/connection", nil)
	ct.owner.expectProblem(http.StatusConflict, "ai_not_connected", "POST", "/v1/conversations/"+left+"/ai-draft", nil)
	if n := h.count("SELECT count(*) FROM ai_channels WHERE workspace_id = $1 AND mode <> 'off'", ct.ws); n != 0 {
		t.Error("the channel stays on without a provider")
	}
}

func TestAIDraftAfterRules(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	canned := ct.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "hello", "title": "Hello", "body": "We got your message."}).str("id")
	ct.rule(ct.owner, map[string]any{"name": "Greet", "trigger": "message_received", "actions": []map[string]any{{"type": "send_reply", "canned_reply_id": canned}}})
	conv := ct.session(h, map[string]any{}).start("Refund?")
	if n := len(h.jobs("ai_answer", ct.ws)); n != 0 {
		t.Fatalf("%d answers queued before the rules ran", n)
	}
	h.clock.Advance(time.Second)
	h.runAutomations(ct.ws)
	if n := h.runAIDrafts(ct.ws); n != 1 {
		t.Fatalf("%d answers after the rules", n)
	}
	if len(aiDrafts(ct.owner, conv)) != 1 {
		t.Error("a rule's greeting kept the draft away")
	}
}

// Not parallel: the clean-up takes the old runs of every workspace, and the clock is a year ahead.
func TestAIRunsAreKeptThirteenMonths(t *testing.T) {
	h, ct, _ := newAITeam(t, newStepAI())
	conv := ct.session(h, map[string]any{}).start("Refund?")
	h.runAIDrafts(ct.ws)
	ct.agent.expect(http.StatusNoContent, "DELETE", "/v1/messages/"+draftID(ct.owner, conv), nil)
	h.clock.Advance(time.Second)
	kept := ct.session(h, map[string]any{}).start("Refund?")
	h.runAIDrafts(ct.ws)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+draftID(ct.owner, kept), map[string]any{"body": "Edited"})
	runs := func(conv string) int {
		return h.count("SELECT count(*) FROM ai_runs WHERE conversation_id = $1", conv)
	}
	for _, tc := range []struct{ days, want int }{{380, 1}, {20, 0}} {
		h.clock.Advance(time.Duration(tc.days) * 24 * time.Hour)
		if err := h.srv.CleanAIRuns(context.Background()); err != nil {
			t.Fatal(err)
		}
		if n := runs(conv); n != tc.want {
			t.Errorf("%d runs after %d more days, want %d", n, tc.days, tc.want)
		}
		if h.count("SELECT count(*) FROM ai_runs WHERE conversation_id = $1 AND draft_edited_at IS NOT NULL", kept) != 1 {
			t.Errorf("after %d more days nothing says that the waiting draft was edited", tc.days)
		}
	}
	h.exec("UPDATE messages SET draft = false WHERE conversation_id = $1 AND draft", kept)
	if err := h.srv.CleanAIRuns(context.Background()); err != nil {
		t.Fatal(err)
	}
	if n := runs(kept); n != 0 {
		t.Errorf("%d runs after the draft was sent", n)
	}
	if n := h.count("SELECT count(*) FROM ai_usage_daily WHERE workspace_id = $1 AND purpose = 'draft'", ct.ws); n == 0 {
		t.Error("the daily totals went with the runs")
	}
}

func TestAIVerdictWhileConversationMoves(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	h, ct, _ := newAITeam(t, newStepAI())
	conv := ct.session(h, map[string]any{}).start("Refund?")
	h.runAIDrafts(ct.ws)
	run := aiRuns(ct.agent, conv)[0]["id"].(string)
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)

	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "UPDATE conversations SET inbox_id = $2 WHERE id = $1", conv, second); err != nil {
		t.Fatal(err)
	}
	done := make(chan response, 1)
	go func() {
		done <- ct.agent.do("PUT", "/v1/ai/runs/"+run+"/verdict", map[string]any{"verdict": "wrong"})
	}()
	for waiting, end := false, time.Now().Add(5*time.Second); !waiting; time.Sleep(10 * time.Millisecond) {
		if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if time.Now().After(end) {
			t.Fatal("the verdict did not wait for the conversation")
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusNotFound {
		t.Errorf("%d %s", r.status, r.raw)
	}
	if n := h.count("SELECT count(*) FROM ai_runs WHERE id = $1 AND verdict IS NOT NULL", run); n != 0 {
		t.Error("a verdict on a run of an inbox the member does not see")
	}
}

func TestAIModeOfPersonalMailbox(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	pm := ct.personalMailbox(h)
	var channel string
	if err := h.st.Pool.QueryRow(context.Background(), "SELECT id FROM channels WHERE inbox_id = $1", pm.inbox).Scan(&channel); err != nil {
		t.Fatal(err)
	}
	pm.owner.expect(http.StatusForbidden, "PUT", "/v1/channels/"+channel+"/ai", map[string]any{"mode": "drafts"})
	ct.owner.expect(http.StatusNotFound, "PUT", "/v1/channels/"+channel+"/ai", map[string]any{"mode": "drafts"})
}

// newAnsweringTeam is an AI team whose chat channel answers customers by itself, in an inbox with automatic assignment.
func newAnsweringTeam(t *testing.T, fake *stepAI) (*harness, chatTeam, string) {
	t.Helper()
	h, ct, doc := newAITeam(t, fake)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"assignment_mode": "round_robin"})
	ct.aiMode(ct.channel, "automatic")
	h.dropJobs(ct.ws, "ai_let_go")
	return h, ct, doc
}

func (h *harness) dropJobs(ws string, kinds ...string) {
	h.t.Helper()
	for _, kind := range kinds {
		for _, j := range h.jobs(kind, ws) {
			h.dropJob(j.id)
		}
	}
}

// aiSaid are the texts of the agent the customer got.
func aiSaid(c *client, conv string) []string {
	c.h.t.Helper()
	var out []string
	for _, m := range inOrder(c, conv) {
		if m["kind"] == "message" && m["draft"] != true && m["author"].(map[string]any)["ai"] == true {
			out = append(out, m["body"].(string))
		}
	}
	return out
}

// inOrder are the messages of a conversation, oldest first.
func inOrder(c *client, conv string) []map[string]any {
	c.h.t.Helper()
	ms := messages(c, conv)
	slices.SortStableFunc(ms, func(a, b map[string]any) int { return at(c.h.t, a["created_at"]).Compare(at(c.h.t, b["created_at"])) })
	return ms
}

func at(t *testing.T, v any) time.Time {
	t.Helper()
	when, err := time.Parse(time.RFC3339Nano, v.(string))
	if err != nil {
		t.Fatal(err)
	}
	return when
}

// toldOf counts the notifications of a message, and how many of them are of a handover.
func (h *harness) toldOf(ws, message string) (all, handovers int) {
	h.t.Helper()
	for _, j := range h.jobs("notify", ws) {
		var a api.NotifyArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if a.MessageID.String() == message {
			all++
			if a.Handover {
				handovers++
			}
		}
	}
	return all, handovers
}

func TestAIAnswers(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	ct.policy(map[string]any{"name": "Everyone", "first_reply_minutes": 30})
	ct.rule(ct.owner, map[string]any{"name": "Mark", "trigger": "status_changed", "actions": []map[string]any{{"type": "set_priority", "priority": "high"}}})
	inbox := ct.owner.expect(http.StatusOK, "GET", "/v1/inboxes/"+ct.chatInbox, nil).str("name")
	first := "I'm the AI agent of " + inbox + ". You can ask for a person at any time.\n\n"
	before := lastEvent(ct.owner)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("When is my refund coming?")
	asked := messageID(ct.owner, conv, "When is my refund coming?")

	changed := eventsOf(ct.owner, before, "conversation.updated")
	if len(changed) == 0 {
		t.Fatal("the claim was not announced")
	}
	if state, _ := changed[len(changed)-1]["data"].(map[string]any)["ai"].(map[string]any); state["state"] != "handling" {
		t.Errorf("the claim announced %v", state)
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE id = $1 AND ai_deadline BETWEEN $2 AND $3", conv, h.clock.Now().Add(3*time.Minute-time.Second), h.clock.Now().Add(3*time.Minute+time.Second)); n != 1 {
		t.Error("no deadline three minutes away")
	}
	if all, _ := h.toldOf(ct.ws, asked); all != 0 || len(h.jobs("auto_assign", ct.ws)) != 0 {
		t.Errorf("%d notifications, %d jobs look for a member", all, len(h.jobs("auto_assign", ct.ws)))
	}
	jobs := h.jobs("ai_answer", ct.ws)
	if len(jobs) != 1 {
		t.Fatalf("%d jobs", len(jobs))
	}
	h.clock.Advance(4 * time.Second)
	fake.script(nil)
	h.runAIDrafts(ct.ws)
	if len(fake.requests()) != 2 {
		t.Errorf("%d calls, want the answer and its check", len(fake.requests()))
	}
	if got := aiSaid(ct.owner, conv); len(got) != 1 || got[0] != first+"Refunds: A refund takes five days." {
		t.Fatalf("said %q", got)
	}
	run := aiRuns(ct.owner, conv)
	if len(run) != 1 || run[0]["purpose"] != "answer" || run[0]["outcome"] != "answer" || run[0]["reply_message_id"] == nil {
		t.Errorf("runs %v", run)
	}
	got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
	if state, _ := aiStateOf(ct.owner, conv); state != "handling" || got.str("status") != "pending" || got.body["assignee_id"] != nil {
		t.Errorf("%s and %s", state, got.str("status"))
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE id = $1 AND ai_deadline IS NULL", conv); n != 1 || waitsForTeam(ct.owner, conv) {
		t.Error("something is still due")
	}
	if target := slaTarget(t, got.body["sla"].(map[string]any), "first_reply"); target["state"] != "met" {
		t.Errorf("the SLA clock %v", target)
	}
	if n := h.count("SELECT count(*) FROM river_job WHERE kind = 'automation_run' AND args->>'conversation_id' = $1", conv); n != 0 {
		t.Errorf("the agent's change of the status queued %d rule runs", n)
	}
	pending, err := h.st.ListPendingReplies(context.Background(), store.ListPendingRepliesParams{WorkspaceID: uuid.MustParse(ct.ws), ConversationID: uuid.MustParse(conv)})
	if err != nil || len(pending) != 1 || len(h.jobs("chat_continuity", ct.ws)) != 1 {
		t.Errorf("%d answers to mail to a customer who left, %d checks, %v", len(pending), len(h.jobs("chat_continuity", ct.ws)), err)
	}

	fake.script(nil)
	h.answerCustomer(jobs[0].args)
	if len(fake.requests()) != 0 || len(aiSaid(ct.owner, conv)) != 1 || len(aiRuns(ct.owner, conv)) != 1 || len(notices(ct.owner, conv)) != 0 {
		t.Error("a job run again after its commit did something")
	}

	h.dropJobs(ct.ws, "notify", "automation_run")
	for _, text := range []string{"And for a bicycle?", "When is that refund coming?"} {
		h.clock.Advance(time.Second)
		cs.say(conv, text)
	}
	if got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("status"); got != "open" {
		t.Errorf("%s after the customer wrote", got)
	}
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if got := aiSaid(ct.owner, conv); len(got) != 2 || strings.Contains(got[1], "AI agent") {
		t.Errorf("two quick messages got %q", got)
	}
	if all, _ := h.toldOf(ct.ws, messageID(ct.owner, conv, "When is that refund coming?")); all != 0 {
		t.Error("the team was told")
	}

	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID})
	h.clock.Advance(time.Second)
	cs.say(conv, "A refund for the helmet?")
	h.dropJobs(ct.ws, "automation_run")
	h.runAIDrafts(ct.ws)
	if len(aiSaid(ct.owner, conv)) != 2 || len(aiDrafts(ct.owner, conv)) != 0 {
		t.Error("the agent went on after a member took over")
	}
}

func TestAIAnswersWithFixedLines(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	cs := ct.session(h, map[string]any{})
	say := func(conv, text string) {
		t.Helper()
		h.clock.Advance(time.Second)
		cs.say(conv, text)
		h.clock.Advance(4 * time.Second)
		h.runAIDrafts(ct.ws)
	}
	conv := cs.start("hello")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if got := aiSaid(ct.owner, conv); len(got) != 1 || !strings.HasPrefix(got[0], "I'm the AI agent of ") || !strings.HasSuffix(got[0], "\n\nHow can I help?") {
		t.Fatalf("a greeting got %q", got)
	}
	say(conv, "When is my refund coming?")
	say(conv, "thanks")
	if got := aiSaid(ct.owner, conv); len(got) != 3 || !strings.HasPrefix(got[2], "You're welcome.") {
		t.Fatalf("thanks got %q", got)
	}
	h.dropJobs(ct.ws, "notify", "auto_assign")
	say(conv, "thanks")
	var id string
	for _, m := range inOrder(ct.owner, conv) {
		if m["body"] == "thanks" {
			id = m["id"].(string)
		}
	}
	if state, _ := aiStateOf(ct.owner, conv); state != "stopped" || len(aiSaid(ct.owner, conv)) != 3 || len(notices(ct.owner, conv)) != 0 {
		t.Errorf("a second thanks: %s, said %q", state, aiSaid(ct.owner, conv))
	}
	if all, over := h.toldOf(ct.ws, id); all != 1 || over != 1 || len(h.jobs("auto_assign", ct.ws)) != 1 {
		t.Errorf("a second thanks: %d notifications, %d jobs look for a member", all, len(h.jobs("auto_assign", ct.ws)))
	}

	twice := cs.start("hello")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	say(twice, "hello")
	if state, reason := aiStateOf(ct.owner, twice); state != "handed_over" || reason != "unsure" {
		t.Errorf("a second greeting: %s for %s", state, reason)
	}

	fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "check" {
			return checkPasses, nil
		}
		r := answers("Beş gün sürer.", "1")
		r.Language = "tr"
		return r, nil
	})
	turkish := cs.start("İadem ne zaman gelir?")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if got := aiSaid(ct.owner, turkish); len(got) != 1 || !strings.HasPrefix(got[0], "Ben ") || !strings.HasSuffix(got[0], "\n\nBeş gün sürer.") {
		t.Errorf("in Turkish %q", got)
	}
}

func TestAIAnswerStops(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, doc := newAnsweringTeam(t, fake)
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	patch := func(c *client, body map[string]any) func(contactSession, string) {
		return func(_ contactSession, conv string) {
			c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body)
		}
	}
	for _, tc := range []struct {
		name          string
		act           func(cs contactSession, conv string)
		state, reason string
		calls         int
	}{
		{"a member replies", func(_ contactSession, conv string) { ct.say(ct.agent, conv, "Tomorrow") }, "stopped", "", 1},
		{"it is assigned", patch(ct.owner, map[string]any{"assignee_id": ct.agentID}), "stopped", "", 1},
		{"it is taken over", patch(ct.agent, map[string]any{"assignee_id": ct.agentID}), "stopped", "", 1},
		{"it is spam", patch(ct.owner, map[string]any{"spam": true}), "stopped", "", 1},
		{"it is closed", patch(ct.owner, map[string]any{"status": "closed"}), "", "", 1},
		{"it is moved", func(_ contactSession, conv string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
		}, "stopped", "", 1},
		{"it is trashed", func(_ contactSession, conv string) {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
		}, "stopped", "", 1},
		{"it is redacted", func(_ contactSession, conv string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messages(ct.owner, conv)[0]["id"].(string)+"/redact", nil)
		}, "handed_over", "unsure", 1},
		{"the mode changes", func(_ contactSession, _ string) { ct.aiMode(ct.channel, "drafts") }, "handed_over", "turned_off", 1},
		{"a message arrives", func(cs contactSession, conv string) { cs.say(conv, "When is the refund coming?") }, "handling", "", 1},
		{"the source is withdrawn", func(_ contactSession, _ string) {
			ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/documents/"+doc, nil)
		}, "handed_over", "not_in_sources", 1},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		asked := messages(ct.owner, conv)[0]["id"].(string)
		h.dropJobs(ct.ws, "notify")
		h.clock.Advance(4 * time.Second)
		calls := 0
		fake.script(func(step string, _ ai.Request) (any, error) {
			if calls++; calls == 1 {
				tc.act(cs, conv)
			}
			if step == "check" {
				return checkPasses, nil
			}
			return answers("It takes five days.", "1"), nil
		})
		jobs := h.jobs("ai_answer", ct.ws)
		h.dropJob(jobs[0].id)
		h.answerCustomer(jobs[0].args)
		if calls != tc.calls {
			t.Errorf("%s: %d calls", tc.name, calls)
		}
		if n := h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND author_ai AND kind = 'message' AND NOT draft", conv); n != 0 {
			t.Errorf("%s: %d texts", tc.name, n)
		}
		if n := h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND author_ai AND draft", conv); (n == 1) != (tc.name == "the mode changes") {
			t.Errorf("%s: %d drafts", tc.name, n)
		}
		if n := h.count("SELECT count(*) FROM conversations WHERE id = $1 AND coalesce(ai_state, '') = $2 AND coalesce(ai_reason, '') = $3", conv, tc.state, tc.reason); n != 1 {
			t.Errorf("%s: not %q for %q", tc.name, tc.state, tc.reason)
		}
		if _, over := h.toldOf(ct.ws, asked); (over == 1) != (tc.state == "handed_over" || strings.HasSuffix(tc.name, "assigned") || strings.HasSuffix(tc.name, "taken over") || strings.HasSuffix(tc.name, "moved")) {
			t.Errorf("%s: %d notifications of the handover", tc.name, over)
		}
		if tc.name == "a message arrives" {
			fake.script(nil)
			h.clock.Advance(4 * time.Second)
			h.runAIDrafts(ct.ws)
			if n := len(aiSaid(ct.owner, conv)); n != 1 {
				t.Errorf("%s: %d answers to both", tc.name, n)
			}
		}
		if tc.name == "the mode changes" {
			ct.aiMode(ct.channel, "automatic")
		}
		h.dropJobs(ct.ws, "ai_answer", "ai_let_go")
	}
}

// What allowed the answer changes while the model writes it (call 1) or while it is checked (call 2).
func TestAIAnswerIsAllowedAgain(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	fake.tested = true
	h, ct, _ := newAnsweringTeam(t, fake)
	languages := func(on bool) func() {
		return func() { ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"other_languages": on}) }
	}
	languages(true)()
	keys := 0
	replace := func() {
		keys++
		ct.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(fmt.Sprintf("sk-ant-api03-another-%d-ABCD", keys)))
	}
	spend := func() {
		h.exec("UPDATE ai_budgets SET spent_micros = spent_micros + 20000000 WHERE workspace_id = $1", ct.ws)
	}
	refund := func() {
		h.exec("UPDATE ai_budgets SET spent_micros = 0, day_customer_micros = 0 WHERE workspace_id = $1", ct.ws)
	}
	consent := func(on bool) func() {
		return func() { ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"ask_consent": on}) }
	}
	mode := func(mode string) func() { return func() { ct.aiMode(ct.channel, mode) } }
	for _, tc := range []struct {
		name, reason string
		call         int
		act, undo    func()
	}{
		{"the key is replaced", "provider", 1, replace, nil},
		{"the key is replaced", "provider", 2, replace, nil},
		{"other languages go off", "language", 1, languages(false), languages(true)},
		{"other languages go off", "language", 2, languages(false), languages(true)},
		{"the budget is spent", "budget", 1, spend, refund},
		{"the budget is spent", "budget", 2, spend, refund},
		{"a consent is needed", "turned_off", 1, consent(true), consent(false)},
		{"a consent is needed", "turned_off", 2, consent(true), consent(false)},
		{"the mode changes", "turned_off", 2, mode("drafts"), mode("automatic")},
	} {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		asked := messageID(ct.owner, conv, "Refund?")
		h.clock.Advance(4 * time.Second)
		calls := 0
		fake.script(func(step string, _ ai.Request) (any, error) {
			if calls++; calls == tc.call {
				tc.act()
			}
			if step == "check" {
				return checkPasses, nil
			}
			return answers("It takes five days.", "1"), nil
		})
		h.runAIDrafts(ct.ws)
		state, reason := aiStateOf(ct.owner, conv)
		if state != "handed_over" || reason != tc.reason || calls != tc.call || len(aiSaid(ct.owner, conv)) != 0 {
			t.Errorf("%s in call %d: %s for %s, %d calls, said %q", tc.name, tc.call, state, reason, calls, aiSaid(ct.owner, conv))
		}
		if drafts := aiDrafts(ct.owner, conv); len(drafts) != 1 || drafts[0]["draft"].(map[string]any)["body"] != "It takes five days." {
			t.Errorf("%s in call %d: drafts %v", tc.name, tc.call, drafts)
		}
		if _, over := h.toldOf(ct.ws, asked); over != 1 {
			t.Errorf("%s in call %d: %d notifications of the handover", tc.name, tc.call, over)
		}
		if tc.undo != nil {
			tc.undo()
		}
		h.dropJobs(ct.ws, "ai_let_go", "ai_summary")
	}
	conv := ct.session(h, map[string]any{}).start("When is my refund coming?")
	h.clock.Advance(4 * time.Second)
	fake.script(nil)
	h.runAIDrafts(ct.ws)
	if len(aiSaid(ct.owner, conv)) != 1 {
		t.Error("no answer once all of it is allowed again")
	}
}

// apiConversation is a new conversation without a message in an API channel of the chat's inbox.
func (ct chatTeam) apiConversation(key *client, channel string) string {
	return key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": ct.chatInbox, "contact_id": ct.contact, "channel_id": channel}).str("id")
}

func TestAPIMessageReopens(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAnsweringTeam(t, newStepAI())
	channel := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "api", "name": "Server"}).str("id")
	ct.aiMode(channel, "automatic")
	key := ct.apiKey(h)
	asks := func(more map[string]any) map[string]any {
		body := map[string]any{"kind": "message", "direction": "in", "body": "When is my refund coming?"}
		for k, v := range more {
			body[k] = v
		}
		return body
	}
	for name, set := range map[string]map[string]any{
		"closed": {"status": "closed"}, "pending": {"status": "pending"}, "snoozed": {"status": "snoozed", "snooze_until": h.clock.Now().Add(24 * time.Hour)},
	} {
		conv := ct.apiConversation(key, channel)
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, set)
		h.dropJobs(ct.ws, "notify", "ai_answer")

		post(key, conv, asks(map[string]any{"reopen": false}))
		got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
		if state, _ := aiStateOf(ct.owner, conv); got.str("status") != name || state != "" || len(h.jobs("ai_answer", ct.ws)) != 0 {
			t.Errorf("history in a %s conversation: %s, %q", name, got.str("status"), state)
		}

		changes := len(timeline(ct.owner, conv, "status_changed"))
		post(key, conv, asks(nil))
		got = ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
		if state, _ := aiStateOf(ct.owner, conv); got.str("status") != "open" || got.body["snooze_until"] != nil || state != "handling" {
			t.Errorf("a question in a %s conversation: %s, %q", name, got.str("status"), state)
		}
		if n := len(timeline(ct.owner, conv, "status_changed")); n != changes+1 {
			t.Errorf("a question in a %s conversation: %d changes of the status, want %d", name, n, changes+1)
		}
		h.handOver(ct.ws, conv, "unsure", "en")
		if h.heldNotice(ct.ws) == nil || !waitsForTeam(ct.owner, conv) {
			t.Errorf("a handover of a %s conversation told nobody", name)
		}
	}
	conv := ct.apiConversation(key, channel)
	for name, body := range map[string]map[string]any{
		"an answer": {"kind": "message", "direction": "out", "draft": true, "body": "x", "reopen": false},
		"a note":    {"kind": "note", "body": "x", "reopen": false},
	} {
		if r := key.do("POST", "/v1/conversations/"+conv+"/messages", body); r.status != http.StatusBadRequest {
			t.Errorf("reopen with %s: %d %s", name, r.status, r.raw)
		}
	}
	if r := key.upload("/v1/conversations/"+conv+"/messages", map[string]string{"kind": "message", "direction": "in", "body": "x", "reopen": "0"}, nil); r.status != http.StatusBadRequest {
		t.Errorf("reopen=0 in a form: %d %s", r.status, r.raw)
	}
}

func (ct chatTeam) aiModes() (string, bool) {
	ct.owner.h.t.Helper()
	got := ct.owner.expect(http.StatusOK, "GET", ct.aiPath(""), nil).body
	for _, c := range got["channels"].([]any) {
		if m := c.(map[string]any); m["channel_id"] == ct.channel {
			return fmt.Sprintf("%v/%v", m["mode"], m["closed_mode"]), got["other_languages"].(bool)
		}
	}
	return "", false
}

func TestAIModesSeenBefore(t *testing.T) {
	t.Parallel()
	_, ct, _ := newAITeam(t, newStepAI())
	path := "/v1/channels/" + ct.channel + "/ai"
	drafts, off := map[string]any{"mode": "drafts"}, map[string]any{"mode": "off"}
	for _, seen := range []map[string]any{off, {"mode": "automatic"}, {"mode": "drafts", "closed_mode": "off"}} {
		ct.owner.expectProblem(http.StatusConflict, "ai_mode_changed", "PUT", path, map[string]any{"mode": "automatic", "seen": seen, "other_languages": true})
	}
	if modes, others := ct.aiModes(); modes != "drafts/<nil>" || others {
		t.Errorf("a refused change left %s, other languages %v", modes, others)
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", path, map[string]any{"mode": "off", "seen": map[string]any{"mode": "on"}})
	ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "drafts", "closed_mode": "automatic", "seen": drafts})
	ct.owner.expectProblem(http.StatusConflict, "ai_mode_changed", "PUT", path, map[string]any{"mode": "off", "seen": drafts})
	ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "off", "seen": map[string]any{"mode": "drafts", "closed_mode": "automatic"}})
	ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "drafts", "seen": map[string]any{"mode": "off", "closed_mode": "off"}})
	ct.owner.expect(http.StatusOK, "PUT", path, off)
	if modes, others := ct.aiModes(); modes != "off/<nil>" || others {
		t.Errorf("%s, other languages %v", modes, others)
	}
}

func TestAIModesWithOtherLanguages(t *testing.T) {
	t.Parallel()
	h, ct, doc := newAITeam(t, newStepAI())
	path := "/v1/channels/" + ct.channel + "/ai"
	recorded := func() int {
		return h.count("SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'ai.settings_changed' AND target_id = $2", ct.ws, ct.chatInbox)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+doc, map[string]any{"audience": "team"})
	h.runAIIndex(ct.ws)
	before := recorded()
	ct.owner.expectProblem(http.StatusConflict, "ai_no_knowledge", "PUT", path, map[string]any{"mode": "automatic", "other_languages": true})
	if modes, others := ct.aiModes(); modes != "drafts/<nil>" || others || recorded() != before {
		t.Errorf("a refused activation left %s, other languages %v", modes, others)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+doc, map[string]any{"audience": "customers", "base_version": ct.documentVersion(doc)})
	h.runAIIndex(ct.ws)
	ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "automatic", "other_languages": true})
	if modes, others := ct.aiModes(); modes != "automatic/<nil>" || !others || recorded() != before+1 {
		t.Errorf("turned on: %s, other languages %v, %d entries", modes, others, recorded()-before)
	}
	ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "drafts"})
	if _, others := ct.aiModes(); !others {
		t.Error("a change without the field took other languages back")
	}
	ct.owner.expect(http.StatusOK, "PUT", path, map[string]any{"mode": "drafts", "other_languages": false})
	if modes, others := ct.aiModes(); modes != "drafts/<nil>" || others {
		t.Errorf("%s, other languages %v", modes, others)
	}
}

func TestAPIMessageKeepsTheStatus(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	channel := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "api", "name": "Server"}).str("id")
	key := ct.apiKey(h)
	write := func(conv string, reopen any) {
		body := map[string]any{"kind": "message", "direction": "in", "body": "Refund?"}
		if reopen != nil {
			body["reopen"] = reopen
		}
		post(key, conv, body)
	}
	for _, mode := range []string{"", "off", "drafts"} {
		if mode != "" {
			ct.aiMode(channel, mode)
		}
		for name, set := range map[string]map[string]any{
			"closed": {"status": "closed"}, "pending": {"status": "pending"}, "snoozed": {"status": "snoozed", "snooze_until": h.clock.Now().Add(24 * time.Hour)},
		} {
			conv := ct.apiConversation(key, channel)
			ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, set)
			changes := len(timeline(ct.owner, conv, "status_changed"))
			for _, tc := range []struct {
				reopen any
				status string
			}{{nil, name}, {false, name}, {true, "open"}} {
				write(conv, tc.reopen)
				if got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("status"); got != tc.status {
					t.Errorf("mode %q, reopen %v in a %s conversation: %s", mode, tc.reopen, name, got)
				}
			}
			if n := len(timeline(ct.owner, conv, "status_changed")); n != changes+1 {
				t.Errorf("mode %q: %d changes of a %s conversation, want 1", mode, n-changes, name)
			}
		}
	}
	conv := ct.apiConversation(key, channel)
	if r := key.do("POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "x", "reopen": true}); r.status != http.StatusBadRequest {
		t.Errorf("a note with reopen: %d %s", r.status, r.raw)
	}
}

func TestAIDoesNotAnswerHistory(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	channel := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "api", "name": "Server"}).str("id")
	key := ct.apiKey(h)
	write := func(conv, text string, history bool) {
		body := map[string]any{"kind": "message", "direction": "in", "body": text}
		if history {
			body["reopen"] = false
		}
		post(key, conv, body)
		h.clock.Advance(time.Second)
	}
	fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "check" {
			return checkPasses, nil
		}
		return answers("It takes five days.", "1"), nil
	})
	for _, mode := range []string{"automatic", "drafts"} {
		ct.aiMode(channel, mode)
		conv := ct.apiConversation(key, channel)
		write(conv, "When is my refund coming?", false)
		write(conv, "Do you sell helmets?", true)
		h.clock.Advance(4 * time.Second)
		before := len(fake.requests())
		h.runAIDrafts(ct.ws)
		if n := len(fake.requests()); n == before {
			t.Errorf("%s: the question was not answered", mode)
		}
		if said := prompts(fake); !strings.Contains(said, "When is my refund coming?") || strings.Contains(said, "helmets") {
			t.Errorf("%s: the model was asked %s", mode, said)
		}
		if n := len(aiSaid(ct.owner, conv)) + len(aiDrafts(ct.owner, conv)); n != 1 {
			t.Errorf("%s: %d texts", mode, n)
		}
	}

	ct.aiMode(channel, "automatic")
	conv := ct.apiConversation(key, channel)
	write(conv, "When is my refund coming?", false)
	write(conv, "Do you sell helmets?", true)
	h.dropJobs(ct.ws, "notify", "ai_answer")
	h.handOver(ct.ws, conv, "unsure", "en")
	if held := h.heldNotice(ct.ws); held == nil || held.MessageID.String() != messageID(ct.owner, conv, "When is my refund coming?") {
		t.Errorf("the handover tells of %v", held)
	}
}

func TestAIComesBeforeAssignment(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAnsweringTeam(t, newStepAI())
	channel := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "api", "name": "Server"}).str("id")
	ct.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+ct.chatInbox+"/members/"+ct.agentID, nil)
	h.online(ct.ws, ct.agentID)
	key := ct.apiKey(h)
	asks := map[string]any{"kind": "message", "direction": "in", "body": "Refund?"}

	ct.aiMode(channel, "automatic")
	conv := ct.apiConversation(key, channel)
	h.runAssignments(ct.ws)
	if a := assigneeOf(ct.owner, conv); a != "" {
		t.Fatalf("assigned to %q before the customer wrote", a)
	}
	post(key, conv, asks)
	h.runAssignments(ct.ws)
	if state, _ := aiStateOf(ct.owner, conv); state != "handling" || assigneeOf(ct.owner, conv) != "" {
		t.Errorf("the agent did not take the message: %q, assigned to %q", state, assigneeOf(ct.owner, conv))
	}

	for _, mode := range []string{"off", "drafts"} {
		ct.aiMode(channel, "automatic")
		late := ct.apiConversation(key, channel)
		post(key, late, map[string]any{"kind": "message", "direction": "in", "body": "An old question", "reopen": false})
		ct.aiMode(channel, mode)
		h.runAssignments(ct.ws)
		if a := assigneeOf(ct.owner, late); a != "" {
			t.Errorf("%s: assigned to %q before the customer wrote", mode, a)
		}
		post(key, late, asks)
		h.runAssignments(ct.ws)
		if a := assigneeOf(ct.owner, late); a != ct.agentID {
			t.Errorf("%s: a message the agent leaves alone went to %q", mode, a)
		}
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+late, map[string]any{"assignee_id": nil})
		post(key, late, asks)
		h.runAssignments(ct.ws)
		if a := assigneeOf(ct.owner, late); a != "" {
			t.Errorf("%s: unassigned by hand, then assigned to %q", mode, a)
		}
		at := ct.apiConversation(key, channel)
		h.runAssignments(ct.ws)
		if a := assigneeOf(ct.owner, at); a != ct.agentID {
			t.Errorf("%s: a new conversation went to %q", mode, a)
		}
	}
}

func TestAIAnswerHandsOver(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	refuses := func(check func() (any, error)) func(string, ai.Request) (any, error) {
		return func(step string, _ ai.Request) (any, error) {
			if step == "check" {
				return check()
			}
			return answers("It takes ten days.", "1"), nil
		}
	}
	for _, tc := range []struct {
		name, reason string
		reply        func(string, ai.Request) (any, error)
		draft        bool
	}{
		{"the model hands over", "needs_person", func(string, ai.Request) (any, error) {
			return aiReply{Action: "hand_over", Language: "en", Question: "?", Sources: []string{}, Reason: "needs_person"}, nil
		}, false},
		{"the check refuses", "unsure", refuses(func() (any, error) { return map[string]any{"answers": true, "supported": false}, nil }), true},
		{"the check fails", "unsure", refuses(func() (any, error) { return nil, &ai.Error{Kind: ai.ErrDown} }), true},
		{"the check refuses a question", "unsure", func(step string, _ ai.Request) (any, error) {
			if step == "check" {
				return map[string]any{"answers": false, "supported": true}, nil
			}
			return aiReply{Action: "ask", Language: "en", Question: "?", Text: "Which order?", Sources: []string{}, Reason: "none"}, nil
		}, true},
		{"the provider is down", "provider", func(string, ai.Request) (any, error) { return nil, &ai.Error{Kind: ai.ErrDown} }, false},
	} {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		h.dropJobs(ct.ws, "notify", "auto_assign")
		h.clock.Advance(4 * time.Second)
		fake.script(tc.reply)
		h.runAIDrafts(ct.ws)
		if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != tc.reason {
			t.Errorf("%s: %s for %s", tc.name, state, reason)
		}
		if len(aiSaid(ct.owner, conv)) != 0 || len(notices(ct.owner, conv)) != 1 || h.heldNotice(ct.ws) == nil || len(h.jobs("auto_assign", ct.ws)) != 1 {
			t.Errorf("%s: said %q and %q", tc.name, aiSaid(ct.owner, conv), notices(ct.owner, conv))
		}
		drafts, runs := aiDrafts(ct.owner, conv), aiRuns(ct.owner, conv)
		if (len(drafts) == 1) != tc.draft || len(runs) != 1 || runs[0]["outcome"] != "hand_over" || (runs[0]["reply_message_id"] != nil) != tc.draft {
			t.Errorf("%s: drafts %v, runs %v", tc.name, drafts, runs)
		}
	}
	fake.script(nil)

	for _, tc := range []struct {
		reason string
		set    func(cs contactSession, conv string)
		undo   string
	}{
		{"attachment", nil, ""},
		{"limit", func(_ contactSession, conv string) {
			h.exec(`INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, author_ai, body, created_at)
				SELECT gen_random_uuid(), $1, $2, 'message', 'out', 'bot', true, 'An answer', $3 FROM generate_series(1, 9)`, ct.ws, conv, h.clock.Now())
		}, ""},
		{"budget", func(contactSession, string) {
			h.exec("UPDATE ai_budgets SET spent_micros = 10000000 WHERE workspace_id = $1", ct.ws)
		}, "UPDATE ai_budgets SET spent_micros = 0 WHERE workspace_id = $1"},
		{"provider", func(contactSession, string) {
			h.exec("UPDATE ai_connections SET state = 'failing', failing_since = now(), last_error = 'key', last_error_at = now() WHERE workspace_id = $1", ct.ws)
		}, "UPDATE ai_connections SET state = 'ok', failing_since = NULL WHERE workspace_id = $1"},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		h.clock.Advance(4 * time.Second)
		h.runAIDrafts(ct.ws)
		if len(aiSaid(ct.owner, conv)) != 1 {
			t.Fatalf("%s: no answer to begin with", tc.reason)
		}
		h.clock.Advance(time.Second)
		h.dropJobs(ct.ws, "notify", "auto_assign")
		if tc.set != nil {
			tc.set(cs, conv)
			h.clock.Advance(time.Second)
			cs.say(conv, "And the other refund?")
		} else if r := cs.upload("/client/v1/conversations/"+conv+"/messages", map[string]string{"client_id": unique("c")}, []file{{name: "a.png", contentType: "image/png", data: pngOf(200)}}); r.status != http.StatusCreated {
			t.Fatalf("upload %d %s", r.status, r.raw)
		}
		if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != tc.reason {
			t.Errorf("%s: %s for %s", tc.reason, state, reason)
		}
		if h.heldNotice(ct.ws) == nil || len(h.jobs("notify", ct.ws)) != 1 || len(h.jobs("auto_assign", ct.ws)) != 1 || len(h.jobs("ai_answer", ct.ws)) != 0 || len(notices(ct.owner, conv)) != 1 {
			t.Errorf("%s: %d notifications, %d jobs to answer, notices %q", tc.reason, len(h.jobs("notify", ct.ws)), len(h.jobs("ai_answer", ct.ws)), notices(ct.owner, conv))
		}
		if tc.undo != "" {
			h.exec(tc.undo, ct.ws)
		}
	}

	late := ct.session(h, map[string]any{}).start("Refund?")
	h.clock.Advance(3*time.Minute + time.Second)
	fake.script(nil)
	h.runAIDrafts(ct.ws)
	if state, reason := aiStateOf(ct.owner, late); state != "handed_over" || reason != "provider" || len(fake.requests()) != 0 {
		t.Errorf("past the deadline: %s for %s, %d calls", state, reason, len(fake.requests()))
	}
}

func TestAIAnswersInReleasedLanguages(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	fake.tested = true
	h, ct, _ := newAnsweringTeam(t, fake)
	conv := ct.session(h, map[string]any{}).start("When is my refund coming?")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "language" || len(aiDrafts(ct.owner, conv)) != 1 || len(aiSaid(ct.owner, conv)) != 0 {
		t.Errorf("a language not tested: %s for %s, %d drafts, said %q", state, reason, len(aiDrafts(ct.owner, conv)), aiSaid(ct.owner, conv))
	}
	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"other_languages": true})
	conv = ct.session(h, map[string]any{}).start("When is my refund coming?")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if len(aiSaid(ct.owner, conv)) != 1 {
		t.Error("no answer though the team ticked other languages")
	}
}

func TestAIAnswerNamesPublicArticles(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	ht := helpTeam{team: ct.team, h: h, center: ct.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{"inbox_id": ct.inbox, "name": "Help", "slug": unique("help"), "locales": []string{"en"}, "default_locale": "en"}).str("id")}
	ht.owner.expect(http.StatusOK, "PATCH", "/v1/help-centers/"+ht.center, map[string]any{"published": true})
	article, _ := ht.article(ht.owner, "en", "Money back", "Send the bicycle back first.")
	ht.publish(ht.owner, article, "en")
	h.runAIIndex(ct.ws)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Refund?")
	h.clock.Advance(4 * time.Second)
	fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "check" {
			return checkPasses, nil
		}
		return answers("Five days.", "1", "2"), nil
	})
	h.runAIDrafts(ct.ws)
	raw := string(cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).raw)
	if !strings.Contains(raw, "Five days.") || !strings.Contains(raw, "Money back") || strings.Contains(raw, "Refunds") || strings.Contains(raw, "document") {
		t.Errorf("the customer reads %s", raw)
	}
	run := aiRuns(ct.owner, conv)[0]
	if n := len(run["sources"].([]any)); n != 2 {
		t.Errorf("the team reads %d sources", n)
	}
	for _, m := range messages(ct.owner, conv) {
		if m["author"].(map[string]any)["ai"] != true || m["kind"] != "message" {
			continue
		}
		if cards, _ := m["cards"].([]any); len(cards) != 1 || cards[0].(map[string]any)["article_id"] != article {
			t.Errorf("cards %v", m["cards"])
		}
	}
}

func TestAIAnswerShowsTyping(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAnsweringTeam(t, newStepAI())
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Refund?")
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	for _, want := range []string{`"typing":true`, `"typing":false`} {
		if m := ws.nextOf("typing"); !strings.Contains(string(m.Data), want) || !strings.Contains(string(m.Data), `"type":"bot"`) || !strings.Contains(string(m.Data), `"AI agent"`) || !strings.Contains(string(m.Data), conv) {
			t.Errorf("want %s, got %s", want, m.Data)
		}
	}
}

func TestConversationsByAIState(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "async", true)
	cs := ct.session(h, map[string]any{})
	conv := map[string]string{}
	for _, state := range []string{"handling", "handed_over", "stopped", "none"} {
		conv[state] = cs.start("Refund?")
		if state != "none" {
			h.exec("UPDATE conversations SET ai_state = $2, ai_since = now(), ai_reason = CASE WHEN $2 = 'handed_over' THEN 'asked' END WHERE id = $1", conv[state], state)
		}
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv["stopped"], map[string]any{"priority": "high"})
	list := func(c *client, query string) []string {
		var got []string
		for _, it := range items(c.expect(http.StatusOK, "GET", "/v1/conversations?limit=100&"+query, nil)) {
			got = append(got, it["id"].(string))
		}
		slices.Sort(got)
		return got
	}
	for query, want := range map[string][]string{
		"ai_state=handling":                          {conv["handling"]},
		"ai_state=handling,handed_over":              {conv["handling"], conv["handed_over"]},
		"ai_state=handed_over&ai_state=stopped":      {conv["handed_over"], conv["stopped"]},
		"ai_state=handed_over,stopped&priority=high": {conv["stopped"]},
		"ai_state=handling&status=closed":            nil,
		"ai_state=handling&inbox_id=" + ct.chatInbox: {conv["handling"]},
		"ai_state=handling,stopped&sort=priority":    {conv["handling"], conv["stopped"]},
	} {
		slices.Sort(want)
		if got := list(ct.owner, query); !slices.Equal(got, want) {
			t.Errorf("%s: %v, want %v", query, got, want)
		}
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?ai_state=busy", nil)
	if got := list(newTeam(t, h).owner, "ai_state=handling,handed_over,stopped"); len(got) != 0 {
		t.Errorf("another workspace lists %v", got)
	}
}

func TestAIMeasuredCost(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	conv := ct.session(h, map[string]any{}).start("Refund?")
	runs := func(n int, purpose, outcome, model string, micros int) {
		h.exec(`WITH m AS (INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, author_ai, body, created_at)
				SELECT gen_random_uuid(), $1, $2, 'message', 'out', 'bot', true, 'An answer', now() FROM generate_series(1, $8::int) RETURNING id)
			INSERT INTO ai_runs (id, workspace_id, conversation_id, message_id, inbox_id, purpose, requested, mode, outcome, reason, language,
				passage_ids, given_ids, article_ids, document_ids, team_content, model, prompt_version, input_tokens, cache_read_tokens,
				cache_write_tokens, output_tokens, cost_micros, ms, created_at)
			SELECT gen_random_uuid(), $1, $2, m.id, $3, $4, false, 'automatic', $5, CASE WHEN $5 = 'hand_over' THEN 'unsure' END, 'en', '{}', '{}', '{}', '{}', false, $6, 1, 0, 0, 0, 0,
				$7::bigint + (m.i % 2) * 2, 0, now() FROM (SELECT id, row_number() OVER () AS i FROM m) m`, ct.ws, conv, ct.chatInbox, purpose, outcome, model, micros, n)
	}
	measured := func(c *client) []any {
		t.Helper()
		got, ok := c.expect(http.StatusOK, "GET", ct.aiPath(""), nil).body["measured"].([]any)
		if !ok {
			t.Fatal("measured is absent")
		}
		return got
	}
	runs(49, "answer", "answer", "claude-haiku-5-5", 999)
	runs(60, "answer", "hand_over", "claude-haiku-5-5", 9)
	runs(60, "draft", "answer", "claude-haiku-5-5", 9)
	if got := measured(ct.owner); len(got) != 0 {
		t.Fatalf("49 answers: %v", got)
	}
	runs(1, "answer", "answer", "claude-haiku-5-5", 947)
	runs(50, "answer", "answer", "claude-sonnet-5-6", 15_999)
	got := measured(ct.owner)
	if len(got) != 2 {
		t.Fatalf("measured %v", got)
	}
	economy, stronger := got[0].(map[string]any), got[1].(map[string]any)
	if economy["model"] != "claude-haiku-5-5" || economy["answers"] != float64(50) || math.Abs(economy["average_cost_usd"].(float64)-0.000999) > 1e-9 {
		t.Errorf("economy %v", economy)
	}
	if stronger["model"] != "claude-sonnet-5-6" || stronger["answers"] != float64(50) || math.Abs(stronger["average_cost_usd"].(float64)-0.016) > 1e-9 {
		t.Errorf("stronger %v", stronger)
	}
	ct.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+ct.chatInbox+"/members/"+ct.agentID, nil)
	for name, c := range map[string]*client{"an agent": ct.agent, "an API key": ct.apiKey(h)} {
		if got := c.expect(http.StatusOK, "GET", ct.aiPath(""), nil).body; got["measured"] != nil {
			t.Errorf("%s reads %v", name, got["measured"])
		}
	}
}
