package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

const (
	aiMailGreeting = "Thanks, we got your message."
	aiMailFooter   = "\n\nWritten by an AI agent. Reply that you want a person and the team will answer."
)

type aiMailTeam struct {
	emailTeam
	h    *harness
	fake *stepAI
}

// newAIMailTeam is a team with a greeting whose e-mail channel answers customers by itself.
func newAIMailTeam(t *testing.T) aiMailTeam {
	t.Helper()
	fake := newStepAI()
	h := stepHarness(t, fake)
	et := aiMailTeam{newEmailTeam(t, h, true), h, fake}
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	et.connectAI()
	et.aiDocument(et.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(et.ws)
	et.aiMode(et.channel, "automatic")
	h.dropJobs(et.ws, "ai_let_go")
	return et
}

func aiCustomer() string { return "success+" + unique("buyer") + "@simulator.amazonses.com" }

type aiMail struct {
	from, to, body string
	// follows is the Message-ID of the mail it answers.
	follows string
	// dmarc is the result the receiver wrote; "-" writes none.
	dmarc   string
	headers map[string]string
}

// write delivers a mail and returns its conversation and Message-ID.
func (et aiMailTeam) write(m aiMail) (conv, id string) {
	et.h.t.Helper()
	headers := map[string]string{}
	switch m.dmarc {
	case "":
		headers["Authentication-Results"] = dmarcPass("simulator.amazonses.com")
	case "-":
	default:
		headers["Authentication-Results"] = testAuthservID + "; dmarc=" + m.dmarc + " header.from=simulator.amazonses.com"
	}
	if m.follows != "" {
		headers["In-Reply-To"], headers["References"] = "<"+m.follows+">", "<"+m.follows+">"
	}
	for k, v := range m.headers {
		headers[k] = v
	}
	if m.to == "" {
		m.to = et.address
	}
	et.h.clock.Advance(time.Second)
	id = newMessageID()
	r := et.h.ingest(et.address, buildMail(mailOpts{from: m.from, to: m.to, subject: "Refund", messageID: id, body: m.body, headers: headers}), nil)
	if r.status != http.StatusAccepted {
		et.h.t.Fatalf("ingest %d %v", r.status, r.body)
	}
	return r.str("conversation_id"), id
}

// told counts the notifications of the customer's last message, and how many of them are of the agent's leaving.
func (et aiMailTeam) told(conv string) (all, over int) {
	et.h.t.Helper()
	ms := inOrder(et.owner, conv)
	for i := len(ms) - 1; i >= 0; i-- {
		if ms[i]["direction"] == "in" {
			return et.h.toldOf(et.ws, ms[i]["id"].(string))
		}
	}
	et.h.t.Fatal("no message of the customer")
	return 0, 0
}

// work runs the jobs of the agent until none is left, a while after the mail came.
func (et aiMailTeam) work() {
	et.h.t.Helper()
	et.h.clock.Advance(4 * time.Second)
	for range 5 {
		if et.h.runAIDrafts(et.ws) == 0 {
			et.greet()
			return
		}
	}
	et.h.t.Fatal("the agent does not come to an end")
}

// greet sends the greetings that waited, twice, as a job whose end was not recorded runs again.
func (et aiMailTeam) greet() {
	et.h.t.Helper()
	for _, j := range et.h.jobs("ai_greeting", et.ws) {
		var a api.AIGreetingArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			et.h.t.Fatal(err)
		}
		for range 2 {
			if err := et.h.srv.GreetForAI(context.Background(), a); err != nil {
				et.h.t.Fatal(err)
			}
		}
		et.h.dropJob(j.id)
	}
}

func (et aiMailTeam) greeted(conv string) int {
	et.h.t.Helper()
	return et.h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND author_type = 'system' AND rule IS NULL AND body = $2", conv, aiMailGreeting)
}

func (et aiMailTeam) want(what, conv, state, reason string, said, drafts, greetings int) {
	et.h.t.Helper()
	gotState, gotReason := aiStateOf(et.owner, conv)
	if gotState != state || gotReason != reason {
		et.h.t.Errorf("%s: %q for %q, want %q for %q", what, gotState, gotReason, state, reason)
	}
	if got := aiSaid(et.owner, conv); len(got) != said {
		et.h.t.Errorf("%s: %d answers, want %d: %q", what, len(got), said, got)
	}
	if got := aiDrafts(et.owner, conv); len(got) != drafts {
		et.h.t.Errorf("%s: %d drafts, want %d", what, len(got), drafts)
	}
	n := 0
	for _, text := range notices(et.owner, conv) {
		if text == aiMailGreeting {
			n++
		}
	}
	if n != greetings {
		et.h.t.Errorf("%s: %d greetings, want %d", what, n, greetings)
	}
}

func TestAIMailAnswer(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?\n\nOn Mon, 1 Dec 2025 at 10:00, Shop <shop@example.net> wrote:\n> OLD-QUOTED-TEXT"})
	et.want("before the answer", conv, "handling", "", 0, 0, 0)
	et.work()
	et.want("a proven mail", conv, "handling", "", 1, 0, 0)
	if all, _ := et.told(conv); all != 0 {
		t.Errorf("%d notifications of an answered mail", all)
	}
	if strings.Contains(prompts(et.fake), "OLD-QUOTED-TEXT") {
		t.Error("the quoted history is in a prompt")
	}
	text := aiSaid(et.owner, conv)[0]
	if !strings.HasPrefix(text, "I'm the AI agent of ") || !strings.Contains(text, "A refund takes five days.") || !strings.HasSuffix(text, aiMailFooter) {
		t.Errorf("the answer reads %q", text)
	}
	if got := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("status"); got != "pending" {
		t.Errorf("status %s after the answer", got)
	}

	all := inOrder(et.owner, conv)
	i := slices.IndexFunc(all, func(m map[string]any) bool { return m["kind"] == "message" && m["direction"] == "out" })
	et.h.sendQueued(t, et.ws, all[i]["id"].(string))
	sent, header := et.h.smtp.last(t)
	for key, want := range map[string]string{"Auto-Submitted": "auto-replied", "In-Reply-To": "<" + id + ">", "References": "<" + id + ">", "Cc": ""} {
		if got := header.Header.Get(key); got != want {
			t.Errorf("%s: %q, want %q", key, got, want)
		}
	}
	if !slices.Equal(sent.to, []string{from}) {
		t.Errorf("sent to %v", sent.to)
	}

	stranger := newTeam(t, et.h)
	stranger.owner.expect(http.StatusNotFound, "PUT", "/v1/channels/"+et.channel+"/ai", map[string]any{"mode": "automatic"})
	stranger.owner.expect(http.StatusNotFound, "GET", "/v1/conversations/"+conv, nil)
}

func TestAIMailUnclearIsADraft(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	other := aiCustomer()
	for name, tc := range map[string]struct {
		mail      aiMail
		drafts    int
		greetings int
	}{
		"no DMARC result":            {aiMail{dmarc: "-"}, 1, 0},
		"DMARC none":                 {aiMail{dmarc: "none"}, 1, 0},
		"another receiver's result":  {aiMail{dmarc: "-", headers: map[string]string{"Authentication-Results": "mx.example.org; dmarc=pass header.from=simulator.amazonses.com"}}, 1, 0},
		"a second person in To":      {aiMail{to: et.address + ", " + other}, 1, 1},
		"a second person in Cc":      {aiMail{headers: map[string]string{"Cc": other}}, 1, 1},
		"another address like ours":  {aiMail{headers: map[string]string{"Cc": "sales-" + et.address}}, 1, 1},
		"a Cc that names nobody":     {aiMail{headers: map[string]string{"Cc": "friends:;"}}, 1, 1},
		"a Cc that cannot be read":   {aiMail{headers: map[string]string{"Cc": "<<" + other}}, 1, 1},
		"the channel only in Bcc":    {aiMail{to: other}, 1, 1},
		"answers wanted elsewhere":   {aiMail{headers: map[string]string{"Reply-To": other}}, 1, 1},
		"a mailing list":             {aiMail{headers: map[string]string{"List-Help": "<https://lists.example.net/help>"}}, 1, 1},
		"one-click unsubscribe only": {aiMail{headers: map[string]string{"List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}}, 1, 1},
		"a list by its id":           {aiMail{headers: map[string]string{"List-Id": "<news.example.net>"}}, 0, 0},
		"an automatic mail":          {aiMail{headers: map[string]string{"Auto-Submitted": "auto-replied"}}, 0, 0},
		"bulk mail":                  {aiMail{headers: map[string]string{"Precedence": "bulk"}}, 0, 0},
		"an address of a program":    {aiMail{from: unique("no-reply") + "@simulator.amazonses.com"}, 0, 1},
		"a sender copied themselves": {aiMail{}, 0, 0},
	} {
		m := tc.mail
		m.body = "When does the refund arrive?"
		if m.from == "" {
			m.from = aiCustomer()
		}
		if name == "a sender copied themselves" {
			m.headers = map[string]string{"Cc": m.from, "Reply-To": m.from}
			conv, _ := et.write(m)
			et.work()
			et.want(name, conv, "handling", "", 1, 0, 0)
			continue
		}
		conv, _ := et.write(m)
		et.work()
		et.want(name, conv, "", "", 0, tc.drafts, tc.greetings)
	}

	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?", dmarc: "none"})
	et.work()
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": et.agentID})
	et.write(aiMail{from: from, follows: id, body: "And how long does the refund take?"})
	et.work()
	et.want("a mail in an assigned conversation", conv, "", "", 0, 1, 0)
}

func TestAIMailUnprovenAfterAnAnswer(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	for name, later := range map[string]aiMail{
		"no DMARC result": {dmarc: "none"},
		"a second person": {headers: map[string]string{"Cc": aiCustomer()}},
	} {
		from := aiCustomer()
		conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
		et.work()
		et.h.clock.Advance(2 * time.Hour)
		later.from, later.follows, later.body = from, id, "Is the refund late?"
		et.write(later)
		et.work()
		et.want(name, conv, "handed_over", "unsure", 1, 1, 0)
		if _, over := et.told(conv); over != 1 {
			t.Errorf("%s: %d notifications of the handover", name, over)
		}
	}

	from := aiCustomer()
	conv, _ := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.work()
	et.h.clock.Advance(2 * time.Hour)
	key := et.h.client()
	key.bearer = apiKey(et.owner, "server", "conversations:write", "messages:write")
	post(key, conv, map[string]any{"kind": "message", "direction": "in", "body": "Is the refund late?"})
	et.work()
	et.want("a message a key wrote", conv, "handed_over", "unsure", 1, 1, 0)
}

func TestAIMailLimits(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.work()
	et.want("the first", conv, "handling", "", 1, 0, 0)
	other, _ := et.write(aiMail{from: from, body: "Another refund question"})
	et.work()
	et.want("another conversation within the hour", other, "", "", 0, 1, 1)
	et.write(aiMail{from: from, follows: id, body: "And the second refund?"})
	et.work()
	et.want("the second mail within the hour", conv, "handed_over", "limit", 1, 1, 0)

	from = aiCustomer()
	conv, id = et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.work()
	for n := 2; n <= 3; n++ {
		et.h.clock.Advance(61 * time.Minute)
		et.write(aiMail{from: from, follows: id, body: "How long does a refund take?"})
		et.work()
		et.want(fmt.Sprintf("answer %d", n), conv, "handling", "", n, 0, 0)
	}
	et.h.clock.Advance(61 * time.Minute)
	et.write(aiMail{from: from, follows: id, body: "How long does a refund take?"})
	et.work()
	et.want("the fourth", conv, "handed_over", "limit", 3, 1, 0)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	et.h.clock.Advance(61 * time.Minute)
	again, _ := et.write(aiMail{from: from, follows: id, body: "How long does a refund take?"})
	et.work()
	if again == conv {
		et.want("after a close", conv, "", "", 3, 1, 0)
	}
}

func TestAIMailChannelLimit(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	for range 121 {
		et.write(aiMail{from: aiCustomer(), body: "Refund?"})
	}
	if n := len(et.h.jobs("ai_answer", et.ws)); n != 120 {
		t.Errorf("%d answers of one address in an hour", n)
	}
	et.h.dropJobs(et.ws, "ai_answer")
	et.h.clock.Advance(2 * time.Hour)
	for _, mode := range []string{"automatic", "drafts"} {
		et.aiMode(et.channel, mode)
		et.owner.expect(http.StatusOK, "PATCH", et.aiPath(""), map[string]any{"ask_consent": true})
		conv, _ := et.write(aiMail{from: aiCustomer(), body: "Refund?"})
		if n := len(et.h.jobs("ai_answer", et.ws)); n != 0 {
			t.Errorf("%s: %d runs without consent", mode, n)
		}
		et.want("without consent", conv, "", "", 0, 0, 1)
	}
}

func TestAIMailAndRules(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	canned := et.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "ack", "title": "Ack", "body": "We got it."}).str("id")
	reply := []map[string]any{{"type": "send_reply", "canned_reply_id": canned}}
	ack := et.rule(et.owner, map[string]any{"name": "Ack", "trigger": "message_received", "actions": reply})
	enable := func(rule string, on bool) {
		et.owner.expect(http.StatusOK, "PATCH", "/v1/automation-rules/"+rule, map[string]any{"enabled": on})
	}
	refused := func(what, rule, conv string) {
		t.Helper()
		if r := ruleRuns(et.owner, rule)[0]; r["conversation_id"] != conv || r["error"] != "auto_reply" || !strings.Contains(r["detail"].(string), "AI agent") {
			t.Errorf("%s: %v", what, r)
		}
	}

	conv, _ := et.write(aiMail{from: aiCustomer(), body: "When does the refund arrive?"})
	et.h.runAutomations(et.ws)
	et.work()
	et.want("a mail a rule answered", conv, "handed_over", "limit", 0, 1, 0)
	if n := len(byRule(messages(et.owner, conv), "message")); n != 1 {
		t.Errorf("%d replies of the rule", n)
	}

	enable(ack, false)
	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.work()
	enable(ack, true)
	et.h.clock.Advance(10 * time.Minute)
	et.write(aiMail{from: from, follows: id, body: "And the refund of June?"})
	et.h.runAutomations(et.ws)
	et.work()
	refused("a rule within the hour of an answer", ack, conv)
	et.want("the answer before it", conv, "handed_over", "limit", 1, 1, 0)

	enable(ack, false)
	over := et.rule(et.owner, map[string]any{"name": "Over", "trigger": "ai_handed_over", "actions": reply})
	conv, _ = et.write(aiMail{from: aiCustomer(), body: "A person please"})
	et.work()
	et.h.runAutomations(et.ws)
	et.want("a greeting at the handover", conv, "handed_over", "asked", 0, 0, 1)
	refused("a rule after that greeting", over, conv)
}

func TestAIMailGreetingWaits(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	for name, tc := range map[string]struct {
		body, state, reason string
		drafts, greetings   int
	}{
		"a person":          {"A person please", "handed_over", "asked", 0, 1},
		"not known":         {"Do you sell bicycles?", "handed_over", "not_in_sources", 0, 1},
		"the check refuses": {"refund stub:unsure", "handed_over", "unsure", 1, 1},
		"a greeting":        {"hello", "stopped", "", 0, 1},
	} {
		conv, _ := et.write(aiMail{from: aiCustomer(), body: tc.body})
		et.want(name+", at once", conv, "handling", "", 0, 0, 0)
		et.work()
		et.want(name, conv, tc.state, tc.reason, 0, tc.drafts, tc.greetings)
		if _, over := et.told(conv); over != 1 {
			t.Errorf("%s: the team was told %d times", name, over)
		}
		et.h.letGo(et.ws)
		et.greet()
		et.want(name+", later", conv, tc.state, tc.reason, 0, tc.drafts, tc.greetings)
	}

	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.work()
	et.h.clock.Advance(2 * time.Hour)
	et.write(aiMail{from: from, follows: id, body: "thanks"})
	et.work()
	et.want("thanks", conv, "stopped", "", 1, 0, 0)
	if _, over := et.told(conv); over != 1 {
		t.Errorf("thanks: the team was told %d times", over)
	}

	late, _ := et.write(aiMail{from: aiCustomer(), body: "When does the refund arrive?"})
	job := et.h.jobs("ai_answer", et.ws)[0]
	et.h.dropJob(job.id)
	et.h.clock.Advance(4 * time.Minute)
	et.h.letGo(et.ws)
	et.greet()
	et.want("past the deadline", late, "handed_over", "provider", 0, 0, 1)
	et.h.answerCustomer(job.args)
	et.want("a job that comes later", late, "handed_over", "provider", 0, 1, 1)
}

func TestAIMailAsksNothingBack(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	et.fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "check" {
			return checkPasses, nil
		}
		r := answers("Which refund do you mean?", "1")
		r.Action = "ask"
		return r, nil
	})
	conv, _ := et.write(aiMail{from: aiCustomer(), body: "When does it arrive?"})
	et.work()
	et.want("a question back", conv, "handed_over", "unsure", 0, 1, 1)
}

func TestAIMailIsSentOnce(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	together := func(args ...[]byte) {
		var both, done sync.WaitGroup
		both.Add(len(args))
		et.fake.script(func(step string, _ ai.Request) (any, error) {
			if step == "check" {
				return checkPasses, nil
			}
			both.Done()
			both.Wait()
			return answers("It takes five days.", "1"), nil
		})
		for _, a := range args {
			done.Go(func() { et.h.answerCustomer(a) })
		}
		done.Wait()
		et.fake.script(nil)
	}
	take := func() []byte {
		job := et.h.jobs("ai_answer", et.ws)[0]
		et.h.dropJob(job.id)
		return job.args
	}

	conv, _ := et.write(aiMail{from: aiCustomer(), body: "When does the refund arrive?"})
	job := take()
	together(job, job)
	et.want("two workers", conv, "handling", "", 1, 0, 0)
	et.h.answerCustomer(job)
	et.want("the job again", conv, "handling", "", 1, 0, 0)
	if n := et.h.count("SELECT count(*) FROM message_emails WHERE conversation_id = $1 AND direction = 'out'", conv); n != 1 {
		t.Errorf("%d mails", n)
	}

	from := aiCustomer()
	one, _ := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	first := take()
	two, _ := et.write(aiMail{from: from, body: "How long does a refund take?"})
	together(first, take())
	et.work()
	if n := len(aiSaid(et.owner, one)) + len(aiSaid(et.owner, two)); n != 1 {
		t.Errorf("%d answers in two conversations of one customer", n)
	}
	if n := len(aiDrafts(et.owner, one)) + len(aiDrafts(et.owner, two)); n != 1 {
		t.Errorf("%d drafts in two conversations of one customer", n)
	}
}

func TestAIMailGreetingHoweverItEnds(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	change := func(body map[string]any) func(conv, from, id string) {
		return func(conv, _, _ string) {
			et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body)
		}
	}
	for name, tc := range map[string]struct {
		ends      func(conv, from, id string)
		greetings int
	}{
		"assigned": {change(map[string]any{"assignee_id": et.agentID}), 1},
		"snoozed":  {change(map[string]any{"status": "snoozed", "snooze_until": et.h.clock.Now().Add(24 * time.Hour)}), 1},
		"closed":   {change(map[string]any{"status": "closed"}), 1},
		"trashed": {func(conv, _, _ string) {
			if r := et.owner.do("POST", "/v1/conversations/"+conv+"/trash", nil); r.status >= 300 {
				t.Fatalf("trash: %d %s", r.status, r.raw)
			}
		}, 1},
		"spam": {change(map[string]any{"spam": true}), 0},
		"answered by a member": {func(conv, _, _ string) {
			post(et.owner, conv, map[string]any{"kind": "message", "body": "Five days."})
		}, 0},
		"assigned, then answered": {func(conv, from, id string) {
			change(map[string]any{"assignee_id": et.agentID})(conv, from, id)
			post(et.owner, conv, map[string]any{"kind": "message", "body": "Five days."})
		}, 0},
		"a second mail without DMARC": {func(_, from, id string) {
			et.write(aiMail{from: from, follows: id, body: "And in June?", dmarc: "none"})
		}, 1},
		"an automatic mail, then the deadline": {func(_, from, id string) {
			et.write(aiMail{from: from, follows: id, body: "I am away.", headers: map[string]string{"Auto-Submitted": "auto-replied"}})
			et.h.dropJobs(et.ws, "ai_answer")
			et.h.clock.Advance(4 * time.Minute)
			et.h.letGo(et.ws)
		}, 1},
	} {
		from := aiCustomer()
		conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
		tc.ends(conv, from, id)
		et.h.dropJobs(et.ws, "ai_answer")
		et.greet()
		if n := et.greeted(conv); n != tc.greetings {
			t.Errorf("%s: %d greetings, want %d", name, n, tc.greetings)
		}
	}

	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.write(aiMail{from: from, follows: id, body: "And in June?"})
	all := inOrder(et.owner, conv)
	split := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": all[slices.IndexFunc(all, func(m map[string]any) bool { return m["direction"] == "in" })]["id"]}).str("id")
	et.greet()
	if first, rest := et.greeted(split), et.greeted(conv); first != 1 || rest != 0 {
		t.Errorf("split: %d greetings with the first mail, %d with the second", first, rest)
	}

	from = aiCustomer()
	source, _ := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	target, _ := et.write(aiMail{from: from, body: "And in June?"})
	et.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{source}})
	et.greet()
	if n := et.greeted(target); n != 1 {
		t.Errorf("merged: %d greetings", n)
	}
	et.h.dropJobs(et.ws, "ai_answer")

	et.rule(et.owner, map[string]any{"name": "Route", "trigger": "conversation_created", "actions": []map[string]any{{"type": "assign_member", "member_id": et.agentID}}})
	conv, _ = et.write(aiMail{from: aiCustomer(), body: "When does the refund arrive?"})
	et.h.runAutomations(et.ws)
	et.work()
	et.want("a rule assigned it", conv, "stopped", "", 0, 0, 1)
}

// The usage row comes before the greeting's row, as when mail comes in.
func TestAIMailGreetingLockOrder(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	et := newAIMailTeam(t)
	conv, _ := et.write(aiMail{from: aiCustomer(), body: "When does the refund arrive?"})
	et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": et.agentID})
	var a api.AIGreetingArgs
	if err := json.Unmarshal(et.h.jobs("ai_greeting", et.ws)[0].args, &a); err != nil {
		t.Fatal(err)
	}

	tx, err := et.h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "UPDATE usage_counters SET messages = messages WHERE workspace_id = $1", et.ws); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- et.h.srv.GreetForAI(ctx, a) }()
	for waiting, end := false, time.Now().Add(5*time.Second); !waiting; time.Sleep(10 * time.Millisecond) {
		if err := et.h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if time.Now().After(end) {
			t.Fatal("the greeting did not wait for the usage row")
		}
	}
	if _, err := tx.Exec(ctx, "SET LOCAL lock_timeout = '2s'"); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO email_auto_replies (workspace_id, channel_id, contact_id, sent_at)
		SELECT workspace_id, channel_id, contact_id, $2::timestamptz FROM conversations WHERE id = $1`, conv, et.h.clock.Now()); err != nil {
		t.Fatalf("the greeting took its row first: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if n := et.greeted(conv); n != 0 {
		t.Errorf("%d greetings of a contact who had one", n)
	}
}

func TestAIMailAnswersTheClaimedMail(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	from := aiCustomer()
	conv, id := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.write(aiMail{from: from, follows: id, body: "Do you sell bicycles?", headers: map[string]string{"Auto-Submitted": "auto-replied"}})
	et.work()
	et.want("an automatic mail after the question", conv, "handling", "", 1, 0, 0)
	if strings.Contains(prompts(et.fake), "bicycles") {
		t.Error("the automatic mail is in a prompt")
	}
}

func TestAIReadsAllOrHandsOver(t *testing.T) {
	t.Parallel()
	long := "When does the refund arrive?\n" + strings.Repeat("I waited for it a long time.\n", 80) + "And do you sell bicycles?"
	et := newAIMailTeam(t)
	conv, _ := et.write(aiMail{from: aiCustomer(), body: long})
	et.work()
	et.want("a long mail", conv, "handed_over", "unsure", 0, 0, 1)

	h, ct, _ := newAnsweringTeam(t, newStepAI())
	chat := ct.session(h, map[string]any{}).start(long)
	h.clock.Advance(4 * time.Second)
	h.runAIDrafts(ct.ws)
	if state, reason := aiStateOf(ct.owner, chat); state != "handed_over" || reason != "unsure" || len(aiSaid(ct.owner, chat)) != 0 {
		t.Errorf("a long chat message: %q for %q, said %q", state, reason, aiSaid(ct.owner, chat))
	}
}

func TestAIMailContactLimitWithRules(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	canned := et.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "ack", "title": "Ack", "body": "We got it."}).str("id")
	ack := et.rule(et.owner, map[string]any{"name": "Ack", "trigger": "message_received", "enabled": false, "actions": []map[string]any{{"type": "send_reply", "canned_reply_id": canned}}})
	enable := func(on bool) {
		et.owner.expect(http.StatusOK, "PATCH", "/v1/automation-rules/"+ack, map[string]any{"enabled": on})
	}
	replies := func(what, conv string, want int, detail string) {
		t.Helper()
		et.h.runAutomations(et.ws)
		if n := len(byRule(messages(et.owner, conv), "message")); n != want {
			t.Errorf("%s: %d replies of the rule, want %d", what, n, want)
		}
		r := ruleRuns(et.owner, ack)[0]
		if got, _ := r["detail"].(string); r["conversation_id"] != conv || !strings.Contains(got, detail) {
			t.Errorf("%s: %v", what, r)
		}
	}

	from := aiCustomer()
	greeted, _ := et.write(aiMail{from: from, body: "A person please"})
	et.work()
	et.want("the greeting is spent", greeted, "handed_over", "asked", 0, 0, 1)
	answered, _ := et.write(aiMail{from: from, body: "When does the refund arrive?"})
	et.work()
	et.want("the answer", answered, "handling", "", 1, 0, 0)
	et.h.dropJobs(et.ws, "automation_run")
	enable(true)
	other, _ := et.write(aiMail{from: from, body: "Another refund question"})
	replies("an answer in another conversation", other, 0, "to this contact")
	et.h.clock.Advance(61 * time.Minute)
	later, _ := et.write(aiMail{from: from, body: "One more refund question"})
	replies("an hour later", later, 1, "")
	last, _ := et.write(aiMail{from: from, body: "And another refund question"})
	replies("a rule's reply in another conversation", last, 0, "to this contact")
	et.h.dropJobs(et.ws, "ai_answer")

	et.aiMode(et.channel, "drafts")
	from = aiCustomer()
	for _, what := range []string{"the first where the agent only drafts", "the second"} {
		conv, _ := et.write(aiMail{from: from, body: "When does the refund arrive?"})
		replies(what, conv, 1, "")
	}
}

func TestAIMailGreetingAndStatusRule(t *testing.T) {
	t.Parallel()
	et := newAIMailTeam(t)
	canned := et.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "ack", "title": "Ack", "body": "We got it."}).str("id")
	rule := et.rule(et.owner, map[string]any{"name": "Status", "trigger": "status_changed", "actions": []map[string]any{{"type": "send_reply", "canned_reply_id": canned}}})
	for status, answered := range map[string]bool{"pending": false, "closed": false, "snoozed": true} {
		conv, _ := et.write(aiMail{from: aiCustomer(), body: "A person please"})
		et.work()
		et.want(status, conv, "handed_over", "asked", 0, 0, 1)
		want := 0
		if answered {
			post(et.owner, conv, map[string]any{"kind": "message", "body": "Five days."})
			want = 1
		}
		et.h.dropJobs(et.ws, "automation_run")
		body := map[string]any{"status": status}
		if status == "snoozed" {
			body["snooze_until"] = et.h.clock.Now().Add(24 * time.Hour)
		}
		et.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body)
		et.h.runAutomations(et.ws)
		if r := ruleRuns(et.owner, rule); len(r) == 0 || r[0]["conversation_id"] != conv {
			t.Errorf("%s: the rule did not run: %v", status, r)
		}
		if n := len(byRule(messages(et.owner, conv), "message")); n != want {
			t.Errorf("%s: %d replies of the rule, want %d", status, n, want)
		}
	}
}
