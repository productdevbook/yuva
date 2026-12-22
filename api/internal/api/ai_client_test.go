package api_test

import (
	"encoding/json"
	"maps"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

func agentOf(inbox any) map[string]any {
	a, _ := inbox.(map[string]any)["ai"].(map[string]any)
	return a
}

func dataOf(t *testing.T, m wsMessage) map[string]any {
	t.Helper()
	var data map[string]any
	if err := json.Unmarshal(m.Data, &data); err != nil {
		t.Fatal(err)
	}
	return data
}

func TestClientInboxShowsAgent(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.AI.Provider, d.RealtimeHeartbeat = newStepAI(), 100*time.Millisecond })
	ct := newChatTeam(t, h, "async", true)
	ct.inbox = ct.chatInbox
	ct.connectAI()
	ct.aiDocument(ct.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(ct.ws)
	ct.aiMode(ct.channel, "drafts")
	cs := ct.session(h, map[string]any{})
	if got := agentOf(cs.body["inbox"]); got != nil {
		t.Fatalf("drafts show the customer %v", got)
	}
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	defer ws.close()
	ws.ready()
	today := h.clock.Now().UTC()
	failing := "UPDATE ai_connections SET state = 'failing', failing_since = now(), last_error = 'key', last_error_at = now() WHERE workspace_id = $1"
	for _, step := range []struct {
		name string
		do   func()
		want map[string]any
	}{
		{"automatic", func() { ct.aiMode(ct.channel, "automatic") }, map[string]any{"name": "AI agent", "now": true, "ask_consent": false}},
		{"its settings", func() {
			ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"name": "Robin", "ask_consent": true, "privacy_url": "https://example.com/privacy"})
		}, map[string]any{"name": "Robin", "now": true, "ask_consent": true, "privacy_url": "https://example.com/privacy"}},
		{"only when closed", func() {
			ct.owner.expect(http.StatusOK, "PUT", "/v1/channels/"+ct.channel+"/ai", map[string]any{"mode": "off", "closed_mode": "automatic"})
		}, map[string]any{"name": "Robin", "now": false, "ask_consent": true, "privacy_url": "https://example.com/privacy"}},
		{"closed", func() {
			ct.hours("UTC", hoursOff(closedOn(today.Format(time.DateOnly), today.AddDate(0, 0, 2).Format(time.DateOnly))))
		}, map[string]any{"name": "Robin", "now": true, "ask_consent": true, "privacy_url": "https://example.com/privacy"}},
		{"budget spent", func() {
			h.exec(`INSERT INTO ai_budgets (workspace_id, month, spent_micros, day, day_customer_micros) VALUES ($1, $2, 10000000, $3, 0)
				ON CONFLICT (workspace_id, month) DO UPDATE SET spent_micros = 10000000`, ct.ws, time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC), today)
		}, map[string]any{"name": "Robin", "now": false, "ask_consent": true, "privacy_url": "https://example.com/privacy"}},
		{"key refused", func() { h.exec(failing, ct.ws) }, nil},
	} {
		step.do()
		if got := agentOf(dataOf(t, ws.nextOf("inbox.updated"))); !maps.Equal(got, step.want) {
			t.Errorf("%s: the frame has %v, want %v", step.name, got, step.want)
		}
		if got := agentOf(cs.expect(http.StatusOK, "GET", "/client/v1/session", nil).body["inbox"]); !maps.Equal(got, step.want) {
			t.Errorf("%s: the session has %v, want %v", step.name, got, step.want)
		}
		c := h.client()
		c.origin = ct.origin
		if got := agentOf(c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body); !maps.Equal(got, step.want) {
			t.Errorf("%s: the channel has %v, want %v", step.name, got, step.want)
		}
	}
	other := newChatTeam(t, h, "async", true)
	if got := agentOf(other.session(h, map[string]any{}).body["inbox"]); got != nil {
		t.Errorf("another workspace shows %v", got)
	}
}

func TestClientReadsWhoAnswers(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAnsweringTeam(t, newStepAI())
	cs := ct.session(h, map[string]any{})
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	defer ws.close()
	ws.ready()
	made := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "When is my refund coming?"})
	conv := made.body["conversation"].(map[string]any)["id"].(string)
	if made.body["conversation"].(map[string]any)["ai_handling"] != true {
		t.Errorf("the new conversation %s", made.raw)
	}
	var seen strings.Builder
	frame := func(typ string) map[string]any {
		t.Helper()
		m := ws.nextOf(typ)
		seen.Write(m.Data)
		return dataOf(t, m)
	}
	if got := frame("conversation.updated"); got["ai_handling"] != true {
		t.Errorf("the claim came as %v", got)
	}
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if by := frame("typing")["author"].(map[string]any); by["ai"] != true || by["name"] != "AI agent" {
		t.Errorf("typing by %v", by)
	}
	if m := frame("message.created"); m["author"].(map[string]any)["ai"] != true || m["author"].(map[string]any)["type"] != "bot" {
		t.Errorf("the answer came from %v", m["author"])
	}
	if got := frame("conversation.updated"); got["status"] != "pending" || got["ai_handling"] != true {
		t.Errorf("after the answer %v", got)
	}

	h.clock.Advance(time.Second)
	cs.say(conv, "I want a person")
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "asked" {
		t.Fatalf("%s for %s", state, reason)
	}
	for {
		if got := frame("conversation.updated"); got["ai_handling"] == false {
			break
		}
	}
	ct.say(ct.agent, conv, "A person here")
	one := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv, nil)
	list := cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil)
	if one.body["ai_handling"] != false || list.body["items"].([]any)[0].(map[string]any)["ai_handling"] != false {
		t.Errorf("handed over, still %s", one.raw)
	}
	all := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil)
	byAI := 0
	for _, it := range all.body["items"].([]any) {
		by := it.(map[string]any)["author"].(map[string]any)
		if by["ai"] == true {
			byAI++
		}
		if by["ai"] != nil && by["type"] != "bot" {
			t.Errorf("author %v", by)
		}
	}
	if byAI != 1 {
		t.Errorf("%d messages by the agent: %s", byAI, all.raw)
	}
	for _, private := range []string{"reason", "asked", "source", "document", "cost", "consent"} {
		if text := seen.String() + string(one.raw) + string(list.raw) + string(all.raw); strings.Contains(text, private) {
			t.Errorf("the client API shows %q: %s", private, text)
		}
	}
}

func TestClientAsksForPerson(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	asks := map[string]any{"body": "I'd like to talk to a person.", "ask_person": true}
	handed := func(name, conv string) {
		t.Helper()
		if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "asked" {
			t.Errorf("%s: %s for %s", name, state, reason)
		}
		if n := h.count("SELECT count(*) FROM river_job WHERE kind = 'ai_answer' AND args->>'conversation_id' = $1", conv); n != 0 || len(fake.requests()) != 0 {
			t.Errorf("%s: %d jobs to answer, %d calls", name, n, len(fake.requests()))
		}
		if len(notices(ct.owner, conv)) != 1 || h.heldNotice(ct.ws) == nil || len(h.jobs("notify", ct.ws)) != 1 || len(h.jobs("auto_assign", ct.ws)) != 1 {
			t.Errorf("%s: notices %q, %d notifications, %d jobs look for a member", name, notices(ct.owner, conv), len(h.jobs("notify", ct.ws)), len(h.jobs("auto_assign", ct.ws)))
		}
		h.dropJobs(ct.ws, "notify", "auto_assign", "ai_summary")
	}
	begin := func(cs contactSession, body map[string]any) string {
		t.Helper()
		return cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", body).body["conversation"].(map[string]any)["id"].(string)
	}
	reset := func() {
		h.dropJobs(ct.ws, "notify", "auto_assign", "ai_summary", "ai_answer")
		fake.script(nil)
	}

	cs := ct.session(h, map[string]any{})
	reset()
	handed("a new conversation", begin(cs, asks))
	r := cs.upload("/client/v1/conversations", map[string]string{"body": "A person, please", "ask_person": "true"}, nil)
	if r.status != http.StatusCreated {
		t.Fatalf("multipart %d %s", r.status, r.raw)
	}
	handed("a new conversation, multipart", r.body["conversation"].(map[string]any)["id"].(string))

	for name, ask := range map[string]func(conv string) response{
		"while handling": func(conv string) response {
			return cs.do("POST", "/client/v1/conversations/"+conv+"/messages", asks)
		},
		"while handling, multipart": func(conv string) response {
			return cs.upload("/client/v1/conversations/"+conv+"/messages", map[string]string{"body": "A person, please", "ask_person": "true"}, nil)
		},
	} {
		conv := cs.start("When is my refund coming?")
		h.clock.Advance(4 * time.Second)
		h.runAIDrafts(ct.ws)
		h.clock.Advance(time.Second)
		reset()
		if r := ask(conv); r.status != http.StatusCreated {
			t.Fatalf("%s: %d %s", name, r.status, r.raw)
		}
		handed(name, conv)
		cs.say(conv, "Still there?")
		if n := len(h.jobs("ai_answer", ct.ws)); n != 0 {
			t.Errorf("%s: the agent takes the conversation again", name)
		}
	}

	conv := cs.start("When is my refund coming?")
	reset()
	if r := cs.do("POST", "/client/v1/conversations/"+conv+"/messages", asks); r.status != http.StatusCreated {
		t.Fatalf("%d %s", r.status, r.raw)
	}
	handed("while the answer is due", conv)

	for _, name := range []string{"ask_person", "ai_consent"} {
		for _, value := range []string{"maybe", "1", "t", "TRUE", ""} {
			for _, path := range []string{"/client/v1/conversations", "/client/v1/conversations/" + conv + "/messages"} {
				if r := cs.upload(path, map[string]string{"body": "x", name: value}, nil); r.status != http.StatusBadRequest || !strings.Contains(string(r.raw), name) {
					t.Errorf("%s=%s: %d %s", name, value, r.status, r.raw)
				}
			}
		}
	}

	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"ask_consent": true})
	reset()
	handed("without a consent", begin(cs, asks))
	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"ask_consent": false})

	for _, mode := range []string{"off", "drafts"} {
		ct.aiMode(ct.channel, mode)
		reset()
		conv := begin(cs, asks)
		if state, _ := aiStateOf(ct.owner, conv); state != "" || len(notices(ct.owner, conv)) != 0 || len(h.jobs("notify", ct.ws)) != 1 || h.heldNotice(ct.ws) != nil {
			t.Errorf("%s: %q, %d notifications", mode, state, len(h.jobs("notify", ct.ws)))
		}
	}
}

func TestClientAgreesToAgent(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	ct.owner.expect(http.StatusOK, "PATCH", ct.aiPath(""), map[string]any{"ask_consent": true})
	agreed := func(conv string) *time.Time {
		t.Helper()
		var when *time.Time
		if err := h.st.Pool.QueryRow(t.Context(), "SELECT ai_consent_at FROM conversations WHERE id = $1", conv).Scan(&when); err != nil {
			t.Fatal(err)
		}
		return when
	}
	cs := ct.session(h, map[string]any{})
	conv := cs.start("When is my refund coming?")
	if state, _ := aiStateOf(ct.owner, conv); state != "" || len(h.jobs("ai_answer", ct.ws)) != 0 || len(h.jobs("notify", ct.ws)) != 1 || agreed(conv) != nil {
		t.Errorf("without a consent: %q, %d jobs, %d notifications", state, len(h.jobs("ai_answer", ct.ws)), len(h.jobs("notify", ct.ws)))
	}
	fake.script(func(string, ai.Request) (any, error) { return checkPasses, nil })
	ct.owner.expectProblem(http.StatusConflict, "ai_consent_missing", "POST", "/v1/conversations/"+conv+"/ai-draft", nil)
	ct.owner.expectProblem(http.StatusConflict, "ai_consent_missing", "POST", ct.aiPath("/try"), map[string]any{"conversation_id": conv})
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "A person", "ask_person": true})
	h.runSummaries(ct.ws)
	if n := len(fake.requests()); n != 0 {
		t.Fatalf("%d calls before the customer agreed", n)
	}

	fake.script(nil)
	conv = cs.start("When is my refund coming?")
	h.clock.Advance(time.Second)
	first := h.clock.Now()
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "Is the refund on its way?", "ai_consent": true})
	if at := agreed(conv); at == nil || at.Sub(first).Abs() > time.Second {
		t.Fatalf("agreed at %v, want %v", at, first)
	}
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if len(aiSaid(ct.owner, conv)) != 1 {
		t.Error("no answer once the customer agreed")
	}
	h.clock.Advance(time.Hour)
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "And the refund for the helmet?", "ai_consent": true})
	if at := agreed(conv); at == nil || at.Sub(first).Abs() > time.Second {
		t.Errorf("a second consent moved the time to %v", at)
	}

	started := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Refund?", "ai_consent": true}).body["conversation"].(map[string]any)
	form := cs.upload("/client/v1/conversations", map[string]string{"body": "Refund?", "ai_consent": "true"}, nil).body["conversation"].(map[string]any)
	for name, c := range map[string]map[string]any{"json": started, "multipart": form} {
		if agreed(c["id"].(string)) == nil || c["ai_handling"] != true {
			t.Errorf("%s: %v", name, c)
		}
	}
	denied := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Refund?", "ai_consent": false}).body["conversation"].(map[string]any)
	if agreed(denied["id"].(string)) != nil || denied["ai_handling"] != false {
		t.Errorf("a refusal: %v", denied)
	}

	ct.aiMode(ct.channel, "off")
	off := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Refund?", "ai_consent": true, "ask_person": true}).body["conversation"].(map[string]any)
	if agreed(off["id"].(string)) != nil || off["ai_handling"] != false {
		t.Errorf("with the agent off: %v", off)
	}
}
