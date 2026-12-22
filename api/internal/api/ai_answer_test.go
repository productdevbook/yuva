package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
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
	for _, mode := range []string{"automatic", "on", ""} {
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", path, map[string]any{"mode": mode})
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", path, map[string]any{"mode": "off", "closed_mode": "automatic"})
	ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PUT", path, drafts)
	ct.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "PUT", path, drafts)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PUT", path, drafts)

	doc := ct.aiDocument(ct.owner, "Refunds", "team", "A refund takes five days.")
	h.runAIIndex(ct.ws)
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
