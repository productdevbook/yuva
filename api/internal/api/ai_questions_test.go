package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

// runAIQuestions works the queued runs of saved questions to their end, as the job queue would.
func (h *harness) runAIQuestions(ws string) int {
	h.t.Helper()
	n := 0
	for _, j := range h.jobs("ai_questions", ws) {
		var a api.AIQuestionsArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		for {
			err := h.srv.AnswerAIQuestion(context.Background(), a)
			if s, ok := errors.AsType[*river.JobSnoozeError](err); ok && s.Duration == 0 {
				n++
				continue
			}
			if err != nil {
				h.t.Fatal(err)
			}
			break
		}
		h.dropJob(j.id)
	}
	return n
}

func (tm team) question(body map[string]any) response {
	tm.owner.h.t.Helper()
	// Apart in time, so the order of the list is known.
	tm.owner.h.clock.Advance(time.Millisecond)
	return tm.owner.expect(http.StatusCreated, "POST", tm.aiPath("/questions"), body)
}

func (tm team) savedQuestion(id string) map[string]any {
	tm.owner.h.t.Helper()
	return tm.owner.expect(http.StatusOK, "GET", "/v1/ai/questions/"+id, nil).body
}

// ask starts a run at its estimate and works it to its end.
func (tm team) ask() {
	h := tm.owner.h
	h.t.Helper()
	est := tm.owner.expect(http.StatusOK, "GET", tm.aiPath("/questions/run"), nil)
	tm.owner.expect(http.StatusAccepted, "POST", tm.aiPath("/questions/run"), map[string]any{"confirm_cost_usd": est.body["estimated_cost_usd"]})
	h.runAIQuestions(tm.ws)
}

func lastRun(q map[string]any) map[string]any {
	m, _ := q["last"].(map[string]any)
	return m
}

func previousRun(q map[string]any) map[string]any {
	m, _ := q["previous"].(map[string]any)
	return m
}

func TestAIQuestions(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	path := tm.aiPath("/questions")
	typed := map[string]any{"question": "When is my refund coming?", "expect": "answer"}

	for _, bad := range []map[string]any{
		{"expect": "answer"},
		{"question": " ", "expect": "answer"},
		{"question": strings.Repeat("a", 2001), "expect": "answer"},
		{"question": "Refund?", "expect": "maybe"},
		{"question": "Refund?", "expect": "answer", "locale": "not a tag"},
		{"question": "Refund?", "expect": "answer", "document_ids": []string{other.inbox}},
		{"question": "Refund?", "expect": "hand_over", "article_ids": []string{other.inbox}},
		{"expect": "answer", "conversation_id": tm.inbox, "run_id": tm.inbox},
	} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, bad)
	}
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", path, typed)
	tm.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "POST", path, typed)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", path, typed)

	plain := tm.question(typed)
	id := plain.str("id")
	if plain.str("locale") != "en" || plain.body["waiting"] != false || plain.body["last"] != nil || plain.body["message_id"] != nil || plain.str("created_by_member_id") == "" {
		t.Errorf("question %s", plain.raw)
	}
	tm.owner.expectProblem(http.StatusConflict, "ai_not_connected", "GET", path+"/run", nil)
	tm.connectAI()
	tm.owner.expectProblem(http.StatusConflict, "ai_no_knowledge", "GET", path+"/run", nil)
	refunds := tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days.")
	bikes := tm.aiDocument(tm.owner, "Bicycles", "customers", "Bicycles have two wheels.")
	h.runAIIndex(tm.ws)
	person := tm.question(map[string]any{"question": "I want a person", "expect": "hand_over"}).str("id")
	wrongSource := tm.question(map[string]any{"question": "And the refund?", "expect": "answer", "document_ids": []string{bikes, bikes}}).str("id")

	est := tm.owner.expect(http.StatusOK, "GET", path+"/run", nil)
	cost, _ := est.body["estimated_cost_usd"].(float64)
	if est.body["questions"] != 3.0 || est.body["waiting"] != 0.0 || cost <= 0 || est.body["model"] != "claude-haiku-5-5" {
		t.Fatalf("estimate %s", est.raw)
	}
	start := map[string]any{"confirm_cost_usd": cost}
	tm.owner.expectProblem(http.StatusConflict, "confirm_cost_mismatch", "POST", path+"/run", map[string]any{"confirm_cost_usd": cost / 2})
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", path+"/run", nil)
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", path+"/run", start)
	tm.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "POST", path+"/run", start)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", path+"/run", start)
	if r := tm.owner.expect(http.StatusAccepted, "POST", path+"/run", start); r.body["waiting"] != 3.0 {
		t.Errorf("run %s", r.raw)
	}
	if tm.savedQuestion(id)["waiting"] != true {
		t.Error("the question does not wait")
	}
	tm.owner.expect(http.StatusAccepted, "POST", path+"/run", start)
	if n := len(h.jobs("ai_questions", tm.ws)); n != 1 {
		t.Fatalf("%d jobs, want one: a second run may not start", n)
	}
	if n := h.runAIQuestions(tm.ws); n != 3 {
		t.Errorf("%d questions answered", n)
	}

	got := tm.savedQuestion(id)
	last := lastRun(got)
	if got["waiting"] != false || last["outcome"] != "answer" || last["text"] != "Refunds: A refund takes five days." || last["as_expected"] != true ||
		last["source_as_expected"] != nil || last["cost_usd"].(float64) <= 0 || last["model"] != "claude-haiku-5-5" || last["verdict"] != nil || got["previous"] != nil {
		t.Errorf("last %v", got)
	}
	if s := last["sources"].([]any)[0].(map[string]any); s["document_id"] != refunds || s["title"] != "Refunds" {
		t.Errorf("sources %v", s)
	}
	if l := lastRun(tm.savedQuestion(person)); l["outcome"] != "hand_over" || l["reason"] != "asked" || l["as_expected"] != true || l["text"] != nil {
		t.Errorf("handover %v", l)
	}
	if l := lastRun(tm.savedQuestion(wrongSource)); l["as_expected"] != true || l["source_as_expected"] != false {
		t.Errorf("another source %v", l)
	}
	if n := h.count("SELECT count(*) FROM ai_usage_daily WHERE workspace_id = $1 AND purpose = 'question' AND cost_micros > 0", tm.ws); n != 1 {
		t.Errorf("%d rows of usage", n)
	}
	if n := h.count("SELECT count(*) FROM ai_budgets WHERE workspace_id = $1 AND spent_micros > 0 AND day_customer_micros = 0", tm.ws); n != 1 {
		t.Error("the run is not in the budget, or is in the customers' share")
	}

	one := "/v1/ai/questions/" + id
	ranAt := last["ran_at"]
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", one, map[string]any{"verdict": "right"})
	tm.owner.expectProblem(http.StatusConflict, "ai_question_answered_again", "PATCH", one, map[string]any{"verdict": "right", "ran_at": "2020-01-01T00:00:00Z"})
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", one, map[string]any{"verdict": "right", "ran_at": ranAt})
	if r := tm.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"verdict": "right", "ran_at": ranAt}); lastRun(r.body)["verdict"] != "right" || lastRun(r.body)["verdict_by_member_id"] == nil {
		t.Errorf("verdict %s", r.raw)
	}
	noText := lastRun(tm.savedQuestion(person))["ran_at"]
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/ai/questions/"+person, map[string]any{"verdict": "right", "ran_at": noText})
	if r := tm.owner.expect(http.StatusOK, "PATCH", "/v1/ai/questions/"+wrongSource, map[string]any{"document_ids": []string{refunds}}); lastRun(r.body)["source_as_expected"] != true {
		t.Errorf("the rule does not follow the expected source: %s", r.raw)
	}
	if r := tm.owner.expect(http.StatusOK, "PATCH", "/v1/ai/questions/"+wrongSource, map[string]any{"expect": "hand_over"}); lastRun(r.body)["as_expected"] != false || len(r.body["expected_sources"].([]any)) != 0 {
		t.Errorf("the rule does not follow what is expected: %s", r.raw)
	}

	tm.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+refunds, map[string]any{"body": "A refund takes nine days."})
	h.runAIIndex(tm.ws)
	h.clock.Advance(time.Second)
	tm.ask()
	got = tm.savedQuestion(id)
	last, previous := lastRun(got), previousRun(got)
	if last["text"] != "Refunds: A refund takes nine days." || last["verdict"] != nil || previous["text"] != "Refunds: A refund takes five days." || previous["verdict"] != "right" || previous["ran_at"] != ranAt {
		t.Errorf("after the second run %v", got)
	}

	agent := tm.agent.expect(http.StatusOK, "GET", path, nil)
	for _, q := range items(agent) {
		if lastRun(q)["cost_usd"] != nil {
			t.Error("an agent sees the cost")
		}
	}
	page := tm.scopedKey(h, "inboxes:read", "help:read").expect(http.StatusOK, "GET", path+"?limit=2", nil)
	if len(items(page)) != 2 || items(page)[0]["id"] != wrongSource || page.str("next_cursor") == "" {
		t.Errorf("page %s", page.raw)
	}
	if rest := tm.owner.expect(http.StatusOK, "GET", path+"?limit=2&cursor="+page.str("next_cursor"), nil); len(items(rest)) != 1 || items(rest)[0]["id"] != id {
		t.Errorf("second page %s", rest.raw)
	}
	for _, scope := range []string{"inboxes:read", "help:read"} {
		tm.scopedKey(h, scope).expect(http.StatusForbidden, "GET", path, nil)
		tm.scopedKey(h, scope).expect(http.StatusForbidden, "GET", one, nil)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path, nil)
	for _, method := range []string{"GET", "DELETE"} {
		other.owner.expectProblem(http.StatusNotFound, "not_found", method, one, nil)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", one, map[string]any{"question": "Mine?"})

	if r := tm.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"question": "How long does a refund take?"}); r.body["last"] != nil || r.body["previous"] != nil {
		t.Errorf("results of another question %s", r.raw)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", one, nil)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", one, nil)

	h.exec(`INSERT INTO ai_questions (id, workspace_id, inbox_id, question, locale, expect, expected_article_ids, expected_document_ids, read_message_ids, created_at, updated_at)
		SELECT gen_random_uuid(), $1, $2, 'Refund?', 'en', 'answer', '{}', '{}', '{}', now(), now() FROM generate_series(1, 198)`, tm.ws, tm.inbox)
	tm.owner.expectProblem(http.StatusConflict, "limit_reached", "POST", path, typed)
}

func TestAIQuestionRunStops(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	tm.connectAI()
	tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(tm.ws)
	first := tm.question(map[string]any{"question": "When is my refund coming?", "expect": "answer"}).str("id")
	h.clock.Advance(time.Second)
	second := tm.question(map[string]any{"question": "How long is a refund?", "expect": "answer"}).str("id")
	tm.ask()
	before := lastRun(tm.savedQuestion(second))["ran_at"]

	h.clock.Advance(time.Second)
	calls := 0
	fake.script(func(step string, _ ai.Request) (any, error) {
		if calls++; calls > 2 {
			return nil, &ai.Error{Kind: ai.ErrModel, Status: 404}
		}
		return nil, nil
	})
	tm.ask()
	a, b := tm.savedQuestion(first), tm.savedQuestion(second)
	if a["run_error"] != nil || previousRun(a) == nil {
		t.Errorf("the answered one %v", a)
	}
	if b["run_error"] != "provider" || b["waiting"] != false || lastRun(b)["ran_at"] != before || previousRun(b) != nil {
		t.Errorf("the one left %v", b)
	}

	h.exec("UPDATE ai_connections SET state = 'ok', failing_since = NULL WHERE workspace_id = $1", tm.ws)
	fake.script(nil)
	est := tm.owner.expect(http.StatusOK, "GET", tm.aiPath("/questions/run"), nil).body["estimated_cost_usd"]
	tm.owner.expect(http.StatusAccepted, "POST", tm.aiPath("/questions/run"), map[string]any{"confirm_cost_usd": est})
	h.exec("UPDATE ai_budgets SET spent_micros = 1000000000000 WHERE workspace_id = $1", tm.ws)
	h.runAIQuestions(tm.ws)
	if b = tm.savedQuestion(second); b["run_error"] != "budget" || lastRun(b)["ran_at"] != before {
		t.Errorf("without budget %v", b)
	}
	tm.owner.expectProblem(http.StatusConflict, "ai_paused", "POST", tm.aiPath("/questions/run"), map[string]any{"confirm_cost_usd": est})
}

func TestAIQuestionsFromConversations(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	path := ct.aiPath("/questions")
	secret := "zq" + unique("secret")[7:]
	cs := ct.session(h, map[string]any{})
	conv := cs.start("My number is " + secret)
	h.runAIDrafts(ct.ws)
	h.clock.Advance(time.Second)
	cs.say(conv, "Send the refund for "+secret+" to jane@customer.example please")
	h.runAIDrafts(ct.ws)
	msgs := messages(ct.owner, conv)
	var earlier, asked string
	for _, m := range msgs {
		switch body, _ := m["body"].(string); {
		case strings.HasPrefix(body, "My number"):
			earlier = m["id"].(string)
		case strings.HasPrefix(body, "Send the refund"):
			asked = m["id"].(string)
		}
	}

	raw, _ := json.Marshal(map[string]any{"conversation_id": conv, "expect": "answer"})
	req, _ := http.NewRequest("POST", h.url+path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", unique("question"))
	req.Header.Set("Origin", testOrigin)
	res, err := ct.owner.http.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	made := response{status: res.StatusCode}
	made.raw, _ = io.ReadAll(res.Body)
	_ = json.Unmarshal(made.raw, &made.body)
	if made.status != http.StatusCreated {
		t.Fatalf("%d %s", made.status, made.raw)
	}
	fromLast := made.str("id")
	if made.str("question") != "Send the refund for "+secret+" to [e-mail] please" || made.str("message_id") != asked || made.str("conversation_id") != conv {
		t.Errorf("from the conversation %s", made.raw)
	}
	written := ct.question(map[string]any{"conversation_id": conv, "question": "Refund for " + secret + " to jane@customer.example?", "expect": "answer"})
	if written.str("question") != "Refund for "+secret+" to [e-mail]?" {
		t.Errorf("written %s", written.raw)
	}

	run := aiRuns(ct.owner, conv)[0]["id"].(string)
	fromRun := map[string]any{"run_id": run, "expect": "answer"}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, fromRun)
	ct.owner.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+run+"/verdict", map[string]any{"verdict": "wrong"})
	if r := ct.question(fromRun); r.str("message_id") != asked {
		t.Errorf("from the run %s", r.raw)
	}
	other := newTeam(t, h)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", other.aiPath("/questions"), map[string]any{"conversation_id": conv, "expect": "answer"})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", other.aiPath("/questions"), fromRun)

	ct.ask()
	if lastRun(ct.savedQuestion(fromLast)) == nil {
		t.Fatal("not answered")
	}

	h.exec("UPDATE ai_inboxes SET ask_consent = true WHERE workspace_id = $1", ct.ws)
	ct.owner.expectProblem(http.StatusConflict, "ai_consent_missing", "POST", path, map[string]any{"conversation_id": conv, "expect": "answer"})
	fake.script(nil)
	h.clock.Advance(time.Second)
	ct.ask()
	if q := ct.savedQuestion(fromLast); q["run_error"] != "unavailable" || previousRun(q) != nil || len(fake.requests()) != 0 {
		t.Errorf("without consent %v, %d calls", q, len(fake.requests()))
	}
	h.exec("UPDATE ai_inboxes SET ask_consent = false WHERE workspace_id = $1", ct.ws)

	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+earlier+"/redact", nil)
	ct.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/ai/questions/"+written.str("id"), nil)
	ct.savedQuestion(fromLast)

	h.clock.Advance(time.Second)
	est := ct.owner.expect(http.StatusOK, "GET", path+"/run", nil).body["estimated_cost_usd"]
	ct.owner.expect(http.StatusAccepted, "POST", path+"/run", map[string]any{"confirm_cost_usd": est})
	redacted := false
	fake.script(func(_ string, req ai.Request) (any, error) {
		if redacted && strings.Contains(req.Input, secret) {
			t.Error("the redacted text was sent again")
		}
		if !redacted {
			redacted = true
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+asked+"/redact", nil)
		}
		return answers("You wrote "+secret+".", "1"), nil
	})
	h.runAIQuestions(ct.ws)
	if n := h.count("SELECT count(*) FROM ai_questions WHERE workspace_id = $1", ct.ws); n != 0 || !redacted {
		t.Errorf("%d questions after the redaction", n)
	}
	if l := h.leaks(ct.ws, secret); len(l) != 0 {
		t.Errorf("leaks %v", l)
	}

	fake.script(nil)
	moved := ct.session(h, map[string]any{}).start("A refund that moves")
	gone := ct.session(h, map[string]any{}).start("A refund that goes")
	ct.question(map[string]any{"conversation_id": moved, "expect": "answer"})
	ct.question(map[string]any{"conversation_id": gone, "expect": "answer"})
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+moved+"/move", map[string]any{"inbox_id": second})
	h.exec("DELETE FROM conversations WHERE id = $1", gone)
	if n := h.count("SELECT count(*) FROM ai_questions WHERE workspace_id = $1", ct.ws); n != 0 {
		t.Errorf("%d questions after a move and a deletion", n)
	}
}

// The text a member saw is stored only against the message it came from, never against another one of the conversation.
func TestAIQuestionOfTheMessageShown(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	path := ct.aiPath("/questions")
	secret := "zq" + unique("secret")[7:]
	cs := ct.session(h, map[string]any{})
	conv := cs.start("When is my refund coming?")
	h.clock.Advance(time.Second)
	cs.say(conv, "My number is "+secret)
	h.runAIDrafts(ct.ws)
	h.clock.Advance(time.Second)
	reply(ct.owner, conv, nil)
	first, shown := messageID(ct.owner, conv, "When is my refund coming?"), messageID(ct.owner, conv, "My number is "+secret)
	run := aiRuns(ct.owner, conv)[0]["id"].(string)
	ct.owner.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+run+"/verdict", map[string]any{"verdict": "wrong"})

	if q := ct.question(map[string]any{"conversation_id": conv, "message_id": first, "expect": "answer"}); q.str("message_id") != first || q.str("question") != "When is my refund coming?" {
		t.Errorf("from an earlier message %s", q.raw)
	}
	for _, bad := range []map[string]any{
		{"message_id": first, "question": "Refund?", "expect": "answer"},
		{"message_id": first, "run_id": run, "expect": "answer"},
		{"message_id": messageID(ct.owner, conv, "On it."), "conversation_id": conv, "expect": "answer"},
	} {
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, bad)
	}
	other := cs.start("Another conversation")
	ct.owner.expectProblem(http.StatusConflict, "ai_question_source_gone", "POST", path, map[string]any{"conversation_id": other, "message_id": first, "expect": "answer"})

	edited := map[string]any{"conversation_id": conv, "message_id": shown, "question": "Is " + secret + " my number?", "expect": "answer"}
	ct.question(edited)
	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+shown+"/redact", nil)
	ct.owner.expectProblem(http.StatusConflict, "ai_question_source_gone", "POST", path, edited)
	ct.owner.expectProblem(http.StatusConflict, "ai_question_source_gone", "POST", path, map[string]any{"run_id": run, "question": "Is " + secret + " my number?", "expect": "answer"})
	if n := h.count("SELECT count(*) FROM ai_questions WHERE workspace_id = $1 AND question LIKE '%' || $2 || '%'", ct.ws, secret); n != 0 {
		t.Errorf("%d questions hold the redacted text", n)
	}
}

// A question that repeats a message which a split took to another conversation is asked only while both may be read.
func TestAIQuestionOfTwoConversations(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("My number is 4711")
	h.clock.Advance(time.Second)
	cs.say(conv, "Refund please")
	id := ct.question(map[string]any{"conversation_id": conv, "question": "Refund for 4711?", "expect": "answer"}).str("id")
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": messageID(ct.owner, conv, "Refund please")})

	h.clock.Advance(time.Second)
	ct.ask()
	if lastRun(ct.savedQuestion(id)) == nil {
		t.Fatal("not answered while both conversations are there")
	}
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
	fake.script(nil)
	h.clock.Advance(time.Second)
	ct.ask()
	if q := ct.savedQuestion(id); q["run_error"] != "unavailable" || previousRun(q) != nil || len(fake.requests()) != 0 {
		t.Errorf("with a source in the trash %v, %d calls", q, len(fake.requests()))
	}
}

func TestAIQuestionChangedAroundARun(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	path := ct.aiPath("/questions/run")
	id := ct.question(map[string]any{"question": "Refund?", "expect": "answer"}).str("id")
	other := ct.question(map[string]any{"question": "How long is a refund?", "expect": "answer"}).str("id")
	start := map[string]any{"confirm_cost_usd": ct.owner.expect(http.StatusOK, "GET", path, nil).body["estimated_cost_usd"]}
	long := strings.TrimSpace(strings.Repeat("refund ", 280))

	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "UPDATE ai_questions SET question = $2 WHERE id = $1", id, long); err != nil {
		t.Fatal(err)
	}
	done := make(chan response, 1)
	go func() { done <- ct.owner.do("POST", path, start) }()
	for waiting, end := false, time.Now().Add(5*time.Second); !waiting; time.Sleep(10 * time.Millisecond) {
		if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if time.Now().After(end) {
			t.Fatal("the run did not wait for the edit")
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusConflict || r.str("code") != "confirm_cost_mismatch" {
		t.Errorf("a longer text at the old estimate: %d %s", r.status, r.raw)
	}

	h.exec("UPDATE ai_questions SET question = 'Refund?' WHERE id = $1", id)
	ct.owner.expect(http.StatusAccepted, "POST", path, start)
	if r := ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/questions/"+id, map[string]any{"question": long}); r.body["waiting"] != false {
		t.Errorf("a changed question still waits: %s", r.raw)
	}
	h.runAIQuestions(ct.ws)
	if lastRun(ct.savedQuestion(id)) != nil || lastRun(ct.savedQuestion(other)) == nil {
		t.Error("the run asked the changed question or not the other")
	}
}

func TestAIQuestionsAfterASplit(t *testing.T) {
	h, ct, _ := newAITeam(t, newStepAI())
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	for _, tc := range []struct {
		name string
		then func(conv, earlier string)
	}{
		{"redaction", func(_, earlier string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+earlier+"/redact", nil)
		}},
		{"move", func(conv, _ string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
		}},
		{"permanent deletion", func(conv, _ string) {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
			ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/delete", map[string]any{"ids": []string{conv}})
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			secret := "zq" + unique("secret")[7:]
			cs := ct.session(h, map[string]any{})
			conv := cs.start("My number is " + secret)
			h.clock.Advance(time.Second)
			cs.say(conv, "Refund please")
			var earlier, asked string
			for _, m := range messages(ct.owner, conv) {
				switch body, _ := m["body"].(string); {
				case strings.HasPrefix(body, "My number"):
					earlier = m["id"].(string)
				case strings.HasPrefix(body, "Refund"):
					asked = m["id"].(string)
				}
			}
			id := ct.question(map[string]any{"conversation_id": conv, "question": "Refund for " + secret + "?", "expect": "answer"}).str("id")
			ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": asked})
			ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/questions/"+id, map[string]any{"question": "A refund for " + secret + "?"})

			tc.then(conv, earlier)
			ct.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/ai/questions/"+id, nil)
			if n := h.count("SELECT count(*) FROM ai_questions WHERE workspace_id = $1 AND question LIKE '%' || $2 || '%'", ct.ws, secret); n != 0 {
				t.Errorf("%d questions still hold the text", n)
			}
		})
	}

	cs := ct.session(h, map[string]any{})
	source := cs.start("My number is 7")
	h.clock.Advance(time.Second)
	target := cs.start("Hello")
	id := ct.question(map[string]any{"conversation_id": source, "question": "Refund for 7?", "expect": "answer"}).str("id")
	if r := mergeInto(ct.owner, target, source); r.status != http.StatusOK {
		t.Fatalf("merge %d %s", r.status, r.raw)
	}
	if q := ct.savedQuestion(id); q["conversation_id"] != target {
		t.Errorf("after a merge %v", q)
	}
}
