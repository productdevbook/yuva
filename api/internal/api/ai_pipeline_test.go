package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

// stepAI is the stub, which records every request; reply can give a step's answer instead.
type stepAI struct {
	*ai.Stub
	mu    sync.Mutex
	asked []ai.Request
	reply func(step string, req ai.Request) (any, error)
	// tested: only the languages that passed the release test count, as with a real provider.
	tested bool
}

func (f *stepAI) EveryLanguage() bool { return !f.tested }

func newStepAI() *stepAI { return &stepAI{Stub: ai.NewStub()} }

func stepOf(req ai.Request) string {
	props := req.Schema["properties"].(map[string]any)
	switch {
	case props["summary"] != nil:
		return "summary"
	case props["intent"] != nil:
		return "understand"
	case props["action"] != nil:
		return "answer"
	}
	return "check"
}

func (f *stepAI) Complete(ctx context.Context, cred ai.Cred, req ai.Request) (ai.Result, error) {
	f.mu.Lock()
	f.asked = append(f.asked, req)
	reply := f.reply
	f.mu.Unlock()
	res, err := f.Stub.Complete(ctx, cred, req)
	if reply == nil {
		return res, err
	}
	out, err := reply(stepOf(req), req)
	if out != nil {
		res.JSON, _ = json.Marshal(out)
	}
	return res, err
}

func (f *stepAI) script(reply func(step string, req ai.Request) (any, error)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reply, f.asked = reply, nil
}

func (f *stepAI) requests() []ai.Request {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Clone(f.asked)
}

func stepHarness(t *testing.T, fake *stepAI) *harness {
	return newHarnessWith(t, func(d *api.Deps) { d.AI.Provider = fake })
}

type aiReply struct {
	Action   string   `json:"action"`
	Language string   `json:"language"`
	Question string   `json:"question"`
	Text     string   `json:"text"`
	Sources  []string `json:"sources"`
	Reason   string   `json:"reason"`
}

func answers(text string, sources ...string) aiReply {
	return aiReply{Action: "answer", Language: "en", Question: "The question?", Text: text, Sources: sources, Reason: "none"}
}

var checkPasses = map[string]any{"answers": true, "supported": true}

func (tm team) try(body map[string]any) response {
	tm.owner.h.t.Helper()
	return tm.owner.expect(http.StatusOK, "POST", tm.aiPath("/try"), body)
}

func stepNames(r response) []string {
	var out []string
	for _, s := range r.body["steps"].([]any) {
		out = append(out, s.(map[string]any)["step"].(string))
	}
	return out
}

func TestAITry(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	tm.connectAI()
	refunds := tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days.")
	tm.aiDocument(tm.owner, "Margins", "team", "Our secret margin on bicycles is high.")
	h.runAIIndex(tm.ws)
	events, messages := h.count("SELECT count(*) FROM events WHERE workspace_id = $1", tm.ws), h.count("SELECT count(*) FROM messages WHERE workspace_id = $1", tm.ws)

	r := tm.try(map[string]any{"question": "When is my refund coming?"})
	if r.body["outcome"] != "answer" || r.body["text"] != "Refunds: A refund takes five days." || r.body["reason"] != nil || r.body["knowledge"] != "whole" || r.body["prompt_version"] != 2.0 {
		t.Fatalf("answer %s", r.raw)
	}
	if s := r.body["sources"].([]any); len(s) != 1 || s[0].(map[string]any)["document_id"] != refunds {
		t.Errorf("sources %s", r.raw)
	}
	var sum float64
	for _, s := range r.body["steps"].([]any) {
		m := s.(map[string]any)
		sum += m["cost_usd"].(float64)
		if m["model"] != "claude-haiku-5-5" || m["output_tokens"].(float64) == 0 || m["cost_usd"].(float64) <= 0 {
			t.Errorf("step %v", m)
		}
	}
	if cost := r.body["cost_usd"].(float64); cost <= 0 || cost-sum > 1e-9 || sum-cost > 1e-9 || !slices.Equal(stepNames(r), []string{"answer", "check"}) {
		t.Errorf("cost %v of %v, steps %v", cost, sum, stepNames(r))
	}

	for _, tc := range []struct {
		ask, outcome, reason, text string
		steps                      int
	}{
		{"hello", "greeting", "", "How can I help?", 1},
		{"I want a person", "hand_over", "asked", "", 1},
		{"Do you sell bicycles?", "hand_over", "not_in_sources", "", 1},
		{"refund stub:unsure", "hand_over", "unsure", "", 2},
		{"refund stub:cut", "hand_over", "unsure", "", 1},
		{"refund stub:down", "hand_over", "provider", "", 3},
		{"refund stub:busy", "hand_over", "provider", "", 3},
	} {
		r := tm.try(map[string]any{"question": tc.ask})
		reason, _ := r.body["reason"].(string)
		text, _ := r.body["text"].(string)
		if r.body["outcome"] != tc.outcome || reason != tc.reason || text != tc.text || len(stepNames(r)) != tc.steps {
			t.Errorf("%s: %s", tc.ask, r.raw)
		}
		if refused := r.body["refused_text"]; (refused != nil) != (tc.ask == "refund stub:unsure") {
			t.Errorf("%s: refused text %v", tc.ask, refused)
		}
	}
	h.sleep.mu.Lock()
	waits := slices.Clone(h.sleep.waits)
	h.sleep.mu.Unlock()
	if want := []time.Duration{2 * time.Second, 10 * time.Second, 3 * time.Second, 3 * time.Second}; !slices.Equal(waits, want) {
		t.Errorf("waited %v, want %v", waits, want)
	}

	key := strings.Repeat("k", 20)
	req := func() response {
		raw, _ := json.Marshal(map[string]any{"question": "When is my refund coming?"})
		hr, _ := http.NewRequest("POST", h.url+tm.aiPath("/try"), strings.NewReader(string(raw)))
		hr.Header.Set("Content-Type", "application/json")
		hr.Header.Set("Idempotency-Key", key)
		hr.Header.Set("Origin", testOrigin)
		res, err := tm.owner.http.Do(hr)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		return response{status: res.StatusCode, header: res.Header}
	}
	if r := req(); r.status != http.StatusOK {
		t.Errorf("with an Idempotency-Key: %d", r.status)
	}
	if h.count("SELECT count(*) FROM idempotency_keys WHERE workspace_id = $1 AND key = $2", tm.ws, key) != 0 {
		t.Error("the answer of a try is kept")
	}
	if h.count("SELECT count(*) FROM messages WHERE workspace_id = $1", tm.ws) != messages || h.count("SELECT count(*) FROM events WHERE workspace_id = $1", tm.ws) != events {
		t.Error("a try stored a message or an event")
	}
	if h.count("SELECT count(*) FROM ai_usage_daily WHERE workspace_id = $1 AND purpose = 'try' AND inbox_id = $2 AND calls > 0", tm.ws, tm.inbox) != 1 {
		t.Error("the calls are not counted as tries")
	}
}

func TestAITryRefusals(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm, other := newTeam(t, h), newTeam(t, h)
	path, ask := tm.aiPath("/try"), map[string]any{"question": "When is my refund coming?"}
	tm.owner.expectProblem(http.StatusConflict, "ai_not_connected", "POST", path, ask)
	tm.connectAI()
	tm.owner.expectProblem(http.StatusConflict, "ai_no_knowledge", "POST", path, ask)
	tm.aiDocument(tm.owner, "Margins", "team", "Refund margins.")
	h.runAIIndex(tm.ws)
	tm.owner.expectProblem(http.StatusConflict, "ai_no_knowledge", "POST", path, ask)
	tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(tm.ws)

	for _, body := range []map[string]any{
		{}, {"question": " "}, {"question": strings.Repeat("a", 2001)}, {"question": "a", "conversation_id": uuid.New().String()}, {"question": "a", "model": "best"},
	} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, body)
	}
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", path, ask)
	tm.scopedKey(h, "inboxes:read", "inboxes:manage", "help:read", "help:publish").expectProblem(http.StatusForbidden, "member_session_required", "POST", path, ask)
	token := h.client()
	token.bearer = h.oauthToken(tm.owner, tm.ws, "Member app", testOrigin, []string{"inboxes:read", "inboxes:manage"})
	token.expectProblem(http.StatusForbidden, "member_session_required", "POST", path, ask)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", path, ask)
	mail := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Mail", "slug": "mail", "purpose": "mail"}).body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expectProblem(http.StatusConflict, "purpose_mismatch", "POST", "/v1/inboxes/"+mail+"/ai/try", ask)

	set := func(query string) {
		t.Helper()
		if _, err := h.st.Pool.Exec(context.Background(), query, tm.ws); err != nil {
			t.Fatal(err)
		}
	}
	set("UPDATE ai_connections SET has_stronger = false WHERE workspace_id = $1")
	tm.owner.expectProblem(http.StatusBadRequest, "ai_key_refused", "POST", path, map[string]any{"question": "a", "model": "stronger"})
	set("UPDATE ai_connections SET has_stronger = true WHERE workspace_id = $1")
	set("UPDATE ai_budgets SET spent_micros = 10000000 WHERE workspace_id = $1")
	tm.owner.expectProblem(http.StatusConflict, "ai_paused", "POST", path, ask)
	set("UPDATE ai_budgets SET spent_micros = 0 WHERE workspace_id = $1")
	if n := len(fake.requests()); n != 0 {
		t.Fatalf("%d calls for refused tries", n)
	}

	fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "answer" {
			tm.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "POST", path, ask)
			set("UPDATE ai_budgets SET spent_micros = 20000000 WHERE workspace_id = $1")
			return answers("Five days.", "1"), nil
		}
		return checkPasses, nil
	})
	if r := tm.try(ask); r.body["reason"] != "budget" || r.body["refused_text"] != "Five days." || r.body["text"] != nil {
		t.Errorf("budget spent before the check: %s", r.raw)
	}
	set("UPDATE ai_budgets SET spent_micros = 0 WHERE workspace_id = $1")

	fake.script(func(string, ai.Request) (any, error) { return nil, &ai.Error{Kind: ai.ErrKey, Status: 401} })
	r := tm.try(ask)
	if r.body["reason"] != "provider" || r.body["steps"].([]any)[0].(map[string]any)["error"] != "key" || len(fake.requests()) != 1 {
		t.Errorf("refused key: %s", r.raw)
	}
	if c := aiConnection(tm.owner); c["state"] != "failing" || c["last_error"] != "key" {
		t.Errorf("connection after a refused key: %v", c)
	}
	tm.owner.expectProblem(http.StatusConflict, "ai_paused", "POST", path, ask)
}

func TestAITryIsGoneWhenOff(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.AI.Off = true })
	tm := newTeam(t, h)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "POST", tm.aiPath("/try"), map[string]any{"question": "a"})
}

func TestAIServerRules(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	tm.connectAI()
	tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days. See https://acme.example/refunds.")
	h.runAIIndex(tm.ws)
	ask := func(text string) aiReply {
		return aiReply{Action: "ask", Language: "en", Question: "The question?", Text: text, Reason: "none"}
	}
	for name, tc := range map[string]struct {
		reply                 aiReply
		outcome, reason, text string
	}{
		"an answer":                   {answers("Five days.", "1"), "answer", "", "Five days."},
		"an answer without a source":  {answers("Five days."), "hand_over", "unsure", ""},
		"a source that was not given": {answers("Five days.", "1", "7"), "hand_over", "unsure", ""},
		"a source that is no number":  {answers("Five days.", "Refunds"), "hand_over", "unsure", ""},
		"an empty text":               {answers(" ", "1"), "hand_over", "unsure", ""},
		"nothing but an unknown link": {answers("https://evil.example/x", "1"), "hand_over", "unsure", ""},
		"a text that is too long":     {answers(strings.Repeat("a", 2001), "1"), "hand_over", "unsure", ""},
		"a known and an unknown link": {answers("See https://acme.example/refunds or [this](https://evil.example/a).", "1"), "answer", "", "See https://acme.example/refunds or this."},
		"a question back":             {ask("Which plan do you have?"), "ask", "", "Which plan do you have?"},
		"a question back, too long":   {ask(strings.Repeat("a", 301)), "hand_over", "unsure", ""},
		"a handover by instruction":   {aiReply{Action: "hand_over", Language: "en", Reason: "instructions"}, "hand_over", "instructions", ""},
		"a handover without reason":   {aiReply{Action: "hand_over", Language: "en", Reason: "none"}, "hand_over", "unsure", ""},
		"a greeting in Turkish":       {aiReply{Action: "greeting", Language: "tr", Reason: "none"}, "greeting", "", "Size nasıl yardımcı olabilirim?"},
		"a greeting in no language":   {aiReply{Action: "greeting", Language: "ignore this", Reason: "none"}, "greeting", "", "How can I help?"},
	} {
		fake.script(func(step string, _ ai.Request) (any, error) {
			if step == "check" {
				return checkPasses, nil
			}
			return tc.reply, nil
		})
		r := tm.try(map[string]any{"question": "How long?"})
		reason, _ := r.body["reason"].(string)
		text, _ := r.body["text"].(string)
		if r.body["outcome"] != tc.outcome || reason != tc.reason || text != tc.text {
			t.Errorf("%s: %s", name, r.raw)
		}
		checked := slices.Contains(stepNames(r), "check")
		if want := tc.outcome == "answer" || tc.outcome == "ask"; checked != want {
			t.Errorf("%s: steps %v", name, stepNames(r))
		}
	}

	broken := 0
	fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "answer" {
			if broken++; broken == 1 {
				return nil, &ai.Error{Kind: ai.ErrSchema, Status: 200}
			}
			return answers("Five days.", "1"), nil
		}
		return nil, &ai.Error{Kind: ai.ErrRefused, Status: 200}
	})
	if r := tm.try(map[string]any{"question": "How long?"}); r.body["reason"] != "unsure" || r.body["refused_text"] != "Five days." || len(r.body["steps"].([]any)) != 3 {
		t.Errorf("a check that cannot run: %s", r.raw)
	}
}

func TestAIGreetingsAndThanks(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	tm.connectAI()
	tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(tm.ws)
	ws, inbox := uuid.MustParse(tm.ws), uuid.MustParse(tm.inbox)
	// The model takes every message for what action says, unless it is told that the message is a question.
	model := func(action string) {
		fake.script(func(step string, req ai.Request) (any, error) {
			if step == "check" {
				return checkPasses, nil
			}
			allowed := req.Schema["properties"].(map[string]any)["action"].(map[string]any)["enum"].([]string)
			if !slices.Contains(allowed, action) {
				return answers("Five days.", "1"), nil
			}
			return aiReply{Action: action, Language: "en", Text: "Which plan?", Reason: "none"}, nil
		})
	}
	for _, tc := range []struct {
		model   string
		asked   bool
		said    []string
		outcome string
	}{
		{"thanks", false, []string{"How long?", "Five days.", "thanks!"}, "thanks"},
		{"thanks", false, []string{"thanks!"}, "answer"},
		{"thanks", false, []string{"How long?", "Five days.", "thanks, but why does it still fail?"}, "answer"},
		{"thanks", false, []string{"How long?", "Five days.", "Thanks, but it still fails. " + strings.Repeat("It fails again. ", 5)}, "answer"},
		{"greeting", false, []string{"Merhaba"}, "greeting"},
		{"greeting", true, []string{"Hi", "How can I help?", "I have a question"}, "hand_over"},
		{"ask", false, []string{"How long?"}, "ask"},
		{"ask", true, []string{"How long?", "Which country?", "Germany"}, "hand_over"},
	} {
		model(tc.model)
		got, err := h.srv.AnswerAI(context.Background(), ws, inbox, tc.asked, false, tc.said...)
		if err != nil || got.Outcome != tc.outcome || tc.outcome == "hand_over" && got.Reason != "unsure" {
			t.Errorf("%s, %q: %+v, %v", tc.model, tc.said, got, err)
		}
	}
	// The model itself is told that such a message is a question.
	if req := fake.requests()[0]; !strings.Contains(req.Stable, `"thanks, but it still fails", it is a question`) {
		t.Error("the rules do not say what thanks with a complaint is")
	}
}

// The answers are written by hand: this shows what the check reads and what a refusal does, not that a model refuses.
func TestAISendsNoWithdrawnKnowledgeAgain(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	tm.connectAI()
	for name, withdraw := range map[string]func(id string){
		"deleted": func(id string) { tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/documents/"+id, nil) },
		"team only": func(id string) {
			tm.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"audience": "team"})
		},
	} {
		id := tm.aiDocument(tm.owner, "Refunds "+name, "customers", "A refund takes five days.")
		h.runAIIndex(tm.ws)
		fake.script(func(step string, _ ai.Request) (any, error) {
			if step == "answer" {
				withdraw(id)
				return answers("Five days.", "1"), nil
			}
			return checkPasses, nil
		})
		r := tm.try(map[string]any{"question": "When is my refund coming?"})
		if r.body["outcome"] != "hand_over" || r.body["reason"] != "unsure" || r.body["text"] != nil || len(fake.requests()) != 1 {
			t.Errorf("%s: %d calls, %s", name, len(fake.requests()), r.raw)
		}
	}
}

func TestAISendsNoWithdrawnTitleAgain(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm := newTeam(t, h)
	tm.connectAI()
	for i := range 6 {
		tm.aiDocument(tm.owner, fmt.Sprintf("Guide %d", i), "customers", sentences(60, "settings"))
	}
	ask := func(meanwhile func()) response {
		fake.script(func(step string, _ ai.Request) (any, error) {
			if step == "understand" && len(fake.requests()) == 1 {
				meanwhile()
				return nil, &ai.Error{Kind: ai.ErrBusy, Status: 429}
			}
			switch step {
			case "understand":
				return map[string]any{"intent": "question", "language": "en", "question": "Where are the settings?",
					"concepts": []any{map[string]any{"forms": []string{"settings"}}}, "picks": []any{}}, nil
			case "answer":
				return answers("In the menu.", "1"), nil
			}
			return checkPasses, nil
		})
		return tm.try(map[string]any{"question": "Where are the settings?", "model": "stronger"})
	}
	for name, withdraw := range map[string]func(id string){
		"deleted": func(id string) { tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/documents/"+id, nil) },
		"team only": func(id string) {
			tm.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"audience": "team"})
		},
	} {
		id := tm.aiDocument(tm.owner, "Secret "+name, "customers", "Not for long.")
		h.runAIIndex(tm.ws)
		r := ask(func() { withdraw(id) })
		reqs := fake.requests()
		if r.body["outcome"] != "hand_over" || r.body["reason"] != "unsure" || len(reqs) != 1 || !strings.Contains(reqs[0].Stable, "Secret "+name) {
			t.Errorf("%s: %d calls, %s", name, len(reqs), r.raw)
		}
	}
	if r := ask(func() {}); r.body["outcome"] != "answer" || r.body["knowledge"] != "search" {
		t.Errorf("a retry with the same titles: %s", r.raw)
	}
}

func TestAIHandsOverWhatTheCheckRefuses(t *testing.T) {
	t.Parallel()
	raw, err := os.ReadFile("testdata/ai/another_platform.json")
	if err != nil {
		t.Fatal(err)
	}
	var scripted map[string]any
	if err := json.Unmarshal(raw, &scripted); err != nil {
		t.Fatal(err)
	}
	fake := newStepAI()
	h := stepHarness(t, fake)
	ct := newChatTeam(t, h, "async", true)
	ct.inbox = ct.chatInbox
	ct.connectAI()
	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"instructions": "Be brief."})
	ct.aiDocument(ct.owner, "Sound on Android", "customers", "On Android open Settings, tap Sounds and turn off Reply sound.")
	h.runAIIndex(ct.ws)
	conv := ct.session(h, map[string]any{"client_info": map[string]any{"platform": "ios"}}).start("How do I turn off the sound?")
	fake.script(func(step string, _ ai.Request) (any, error) { return scripted[step], nil })
	r := ct.try(map[string]any{"conversation_id": conv})
	if r.body["outcome"] != "hand_over" || r.body["reason"] != "unsure" || r.body["text"] != nil || r.body["refused_text"] != "Open Settings, tap Sounds and turn off Reply sound." {
		t.Fatalf("a true sentence about another platform: %s", r.raw)
	}
	reqs := fake.requests()
	check := reqs[len(reqs)-1]
	for _, want := range []string{"How do I turn off the sound on my iPhone?", "platform ios", "On Android open Settings", "turn off Reply sound."} {
		if !strings.Contains(check.Input, want) {
			t.Errorf("the check does not read %q: %s", want, check.Input)
		}
	}
	if !strings.Contains(check.Stable, "Be brief.") || check.Model != ai.Economy {
		t.Errorf("the check has model %s and reads %s", check.Model, check.Stable)
	}
}

func TestAIWholeOrSearch(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	ht := newHelpTeam(t, h, "en", "tr")
	ht.connectAI()
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	id, _ := ht.article(ht.owner, "en", "Bank transfer", "Our account number is on the invoice.\n\n## Fees\n\n"+sentences(60, "fee")+"\n\n## Abroad\n\nUse the SWIFT code.")
	ht.publish(ht.owner, id, "en")
	ht.owner.expect(http.StatusCreated, "PUT", ht.path("/articles/"+id+"/translations/tr"), map[string]any{"title": "Havale", "body": "Hesap numaramız faturadadır.\n\n## Ücretler\n\n" + sentences(60, "ücret") + "\n\n## Yurt dışı\n\nSWIFT kodunu kullanın.", "base_version": 0})
	ht.publish(ht.owner, id, "tr")
	for i := range 6 {
		ht.aiDocument(ht.owner, fmt.Sprintf("Guide %d", i), "customers", sentences(50, "settings"))
	}
	h.runAIIndex(ht.ws)
	var pick string
	fake.script(func(step string, req ai.Request) (any, error) {
		switch step {
		case "understand":
			for line := range strings.Lines(req.Stable) {
				var p struct{ Passage, Title string }
				if json.Unmarshal([]byte(line), &p) == nil && p.Title == "Bank transfer" {
					pick = p.Passage
				}
			}
			return map[string]any{"intent": "question", "language": "tr", "question": "Hesap numaranız nedir?",
				"concepts": []any{map[string]any{"forms": []string{"settings"}}}, "picks": []any{map[string]any{"number": pick, "heading": "Abroad"}, map[string]any{"number": "99", "heading": ""}}}, nil
		case "answer":
			return answers("On the invoice.", "1"), nil
		}
		return checkPasses, nil
	})

	size := ht.owner.expect(http.StatusOK, "GET", ht.aiPath(""), nil).body["knowledge"].(map[string]any)["customer_tokens"].(float64)
	if size <= 3000 || size > 30_000 {
		t.Fatalf("the knowledge has %v tokens", size)
	}
	r := ht.try(map[string]any{"question": "Hesap numaranız nedir?"})
	if r.body["knowledge"] != "whole" || !slices.Equal(stepNames(r), []string{"answer", "check"}) {
		t.Fatalf("economy: %v, %v", r.body["knowledge"], stepNames(r))
	}
	if whole := fake.requests()[0].Stable; strings.Count(whole, "Our account number") != 1 || strings.Contains(whole, "Havale") {
		t.Error("the article is not in the whole text exactly once, in the center's language")
	}
	first := fake.requests()[0].Stable
	ht.try(map[string]any{"question": "Something else?"})
	if again := fake.requests()[2].Stable; again != first {
		t.Error("two runs do not send the same stable text")
	}

	fake.script(fake.reply)
	r = ht.try(map[string]any{"question": "Hesap numaranız nedir?", "model": "stronger"})
	if r.body["knowledge"] != "search" || !slices.Equal(stepNames(r), []string{"understand", "answer", "check"}) || r.body["language"] != "en" {
		t.Fatalf("stronger: %s", r.raw)
	}
	reqs := fake.requests()
	if reqs[0].Model != ai.Economy || reqs[1].Model != ai.Stronger || reqs[2].Model != ai.Economy || reqs[1].MaxOutput != 2500 {
		t.Errorf("models %s, %s, %s", reqs[0].Model, reqs[1].Model, reqs[2].Model)
	}
	given := reqs[1].Input
	if !strings.Contains(given, "Hesap numaramız") || !strings.Contains(given, "SWIFT kodunu") || strings.Contains(given, "Our account number") {
		t.Errorf("the picked article is not given in the customer's language: %s", given)
	}
	if n := strings.Count(given, `{"passage":`); n < 2 || !strings.Contains(given, "Guide") || ai.EstimateTokens(ai.Anthropic, given) > 4000 {
		t.Errorf("%d passages given", n)
	}

	fake.script(func(string, ai.Request) (any, error) {
		return map[string]any{"intent": "question", "language": "en", "question": "Do you sell bicycles?",
			"concepts": []any{map[string]any{"forms": []string{"bicycle"}}}, "picks": []any{}}, nil
	})
	if r := ht.try(map[string]any{"question": "Do you sell bicycles?", "model": "stronger"}); r.body["reason"] != "not_in_sources" || len(stepNames(r)) != 1 {
		t.Errorf("nothing found: %s", r.raw)
	}
	fake.script(func(string, ai.Request) (any, error) {
		return map[string]any{"intent": "person", "language": "en", "question": "", "concepts": []any{}, "picks": []any{}}, nil
	})
	if r := ht.try(map[string]any{"question": "A human please", "model": "stronger"}); r.body["reason"] != "asked" || len(stepNames(r)) != 1 {
		t.Errorf("a person: %s", r.raw)
	}
}

func TestAIChoosesPassages(t *testing.T) {
	passage := func(source string, n int, tokens int) api.AIRanked {
		return api.AIRanked{Source: source, Number: n, Tokens: tokens}
	}
	var known, words []api.AIRanked
	for n := range 10 {
		p := passage("long", n, 400)
		known = append(known, p)
		if n < 8 {
			words = append(words, p)
		}
	}
	a, b := passage("a", 0, 500), passage("b", 0, 500)
	known = append(known, a, b, passage("b", 1, 100))
	got := api.ChooseAIPassages(known, words, []api.AIRanked{a, b})
	places := map[string]int{}
	total := 0
	for _, p := range got {
		places[p.Source]++
		total += p.Tokens
	}
	if places["a"] != 1 || places["b"] != 2 || places["long"] < 3 || total > 3000 {
		t.Errorf("chose %v, %d tokens", got, total)
	}
	if got := api.ChooseAIPassages(known, words, nil); len(got) != 6 || got[0] != words[0] {
		t.Errorf("without picks: %v", got)
	}
	big := []api.AIRanked{passage("x", 0, 800), passage("y", 0, 800), passage("z", 0, 800), passage("w", 0, 800)}
	if got := api.ChooseAIPassages(big, big[:2], big[2:]); len(got) != 3 || !slices.Contains(got, big[2]) || !slices.Contains(got, big[3]) {
		t.Errorf("picks lose their places to long passages: %v", got)
	}
}

func TestMaskPersonal(t *testing.T) {
	for in, want := range map[string]string{
		"write to ayse.yilmaz+x@example.com.tr please":               "write to [e-mail] please",
		"https://x.example/?m=ayse%40example.com":                    "https://x.example/?m=[e-mail]",
		"card 4111 1111 1111 1111 12/27 cvc 123":                     "card [card number] 12/27 cvc 123",
		"4111-1111-1111-1111":                                        "[card number]",
		"5500005555555559.":                                          "[card number].",
		"kart ٤١١١١١١١١١١١١١١١":                                      "kart [card number]",
		"TR330006100519786457841326":                                 "[IBAN]",
		"iban: tr33 0006 1005 1978 6457 8413 26 teşekkürler":         "iban: [IBAN] teşekkürler",
		"DE89 3704 0044 0532 0130 00 and more":                       "[IBAN] and more",
		"order 4111111111111112 of 12.10.2026":                       "order 4111111111111112 of 12.10.2026",
		"Since iOS26 my subscription does not work on the new phone": "Since iOS26 my subscription does not work on the new phone",
		"IBAN'ım TR33-0006-1005-1978-6457-8413-26'dır":               "IBAN'ım [IBAN]'dır",
		"GB82 WEST 1234 5698 7654 32, NO93 8601 1117 947.":           "[IBAN], [IBAN].",
		"TR٣٣٠٠٠٦١٠٠٥١٩٧٨٦٤٥٧٨٤١٣٢٦":                                 "[IBAN]",
		"TR330006100519786457841327":                                 "TR330006100519786457841327",
		"version 1.2.3, 20 users at 10:30":                           "version 1.2.3, 20 users at 10:30",
	} {
		if got := api.MaskPersonal(in); got != want {
			t.Errorf("%q becomes %q, want %q", in, got, want)
		}
	}
}

func TestCleanAIText(t *testing.T) {
	passage := "Open [Settings](https://app.acme.example/settings), see (https://acme.example/a_(b)), docs.acme.com/start or mail help@acme.example. " +
		"https://app.acme.example/a?x=1&section=billing, https://app.acme.example/a?b=1&region=eu&copy=2, https://app.acme.example/b?x=1&amp;params=2, acme.de, setup.sh"
	for in, want := range map[string]string{
		"Open https://app.acme.example/settings.":                       "Open https://app.acme.example/settings.",
		"Open [Settings](https://app.acme.example/settings).":           "Open Settings (https://app.acme.example/settings).",
		"See https://acme.example/a_(b).":                               "See https://acme.example/a_(b).",
		"Go to docs.acme.com/start or help@acme.example":                "Go to docs.acme.com/start or help@acme.example",
		"https://app.acme.example/settings'ten açın":                    "https://app.acme.example/settings'ten açın",
		"https://app.acme.example/settingsで":                            "https://app.acme.example/settingsで",
		"https://app.acme.example/settings'/../evil x":                  "x",
		"Go to [Settings](https://evil.example)":                        "Go to Settings",
		"[https://evil.example/a](https://app.acme.example/settings) x": "(https://app.acme.example/settings) x",
		"https://app.acme.example/settings/other here":                  "here",
		"Try evil.com, www.evil.io and evil.tr/x now":                   "Try , and now",
		"Go to evil.io or bad-bank.de or phish.co or evil.com.tr now":   "Go to or or or now",
		"Go to acme.de or run setup.sh":                                 "Go to acme.de or run setup.sh",
		"Kapatın.Ve sonra açın. Fertig.Es geht, evil.Io":                "Kapatın.Ve sonra açın. Fertig.Es geht,",
		"Open https://app.acme.example/a?x=1&section=billing now":       "Open https://app.acme.example/a?x=1&section=billing now",
		"<p>https://app.acme.example/a?x=1&amp;section=billing</p>":     "https://app.acme.example/a?x=1&section=billing",
		"[Bill](https://app.acme.example/a?b=1&region=eu&copy=2) <br/>": "Bill (https://app.acme.example/a?b=1&region=eu&copy=2)",
		"https://app.acme.example/b?x=1&params=2":                       "https://app.acme.example/b?x=1&params=2",
		"https://app.acme.example/a?x=1&section=other now":              "now",
		"press <Ctrl> then a<b and c":                                   "press <Ctrl> then a<b and c",
		"Enter <your-name> here, R&D &copy; 2026":                       "Enter <your-name> here, R&D © 2026",
		"<a href=\"https://evil.example/?a>b\">Settings</a>":            "Settings",
		"A <!-- hidden --><STYLE>p{}</STYLE>text":                       "A text",
		"mail <help@acme.example> or <refund@evil.example>":             "mail help@acme.example or",
		"&lt;https://evil.example&gt; &#60;b&#x3e;x":                    "x",
		"mail refund@evil.example":                                      "mail",
		"an ![image](https://app.acme.example/settings) here":           "an here",
		"<b>Bold</b> &amp; <img src=x onerror=a()> text":                "Bold & text",
		"&lt;script&gt;alert(1)&lt;/script&gt;Hi":                       "Hi",
		"<https://app.acme.example/settings>":                           "https://app.acme.example/settings",
		"htt<b></b>ps://evil.com/a":                                     "htt",
		"One\r\n\r\n\r\n\r\nTwo  words":                                 "One\n\nTwo words",
		"Kapatın.Sonra açın, 3.5 GB ve fatura.pdf":                      "Kapatın.Sonra açın, 3.5 GB ve fatura.pdf",
		"Settings > Billing":                                            "Settings > Billing",
	} {
		if got := api.CleanAIText(in, passage); got != want {
			t.Errorf("%q becomes %q, want %q", in, got, want)
		}
	}
}
