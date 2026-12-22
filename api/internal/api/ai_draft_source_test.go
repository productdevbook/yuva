package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
)

const refundDraft = "Refunds: A refund takes five days."

// suggestion starts a chat and has the agent write a draft in it.
func (ct chatTeam) suggestion(h *harness) (cs contactSession, conv, source string) {
	h.t.Helper()
	cs = ct.session(h, map[string]any{})
	conv = cs.start("When is my refund coming?")
	h.runAIDrafts(ct.ws)
	return cs, conv, draftID(ct.owner, conv)
}

func draftFrom(c *client, conv, source, body string) string {
	c.h.t.Helper()
	r := c.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": body, "draft": true, "ai_draft_id": source})
	if r.str("ai_draft_id") != source {
		c.h.t.Fatalf("the draft lost its source: %s", r.raw)
	}
	return r.str("id")
}

// usedUp checks that the agent's draft became the reply, which m is.
func usedUp(t *testing.T, ct chatTeam, conv, source string, m map[string]any, member, body string, edited bool) {
	t.Helper()
	by := m["author"].(map[string]any)
	if m["draft"] != false || m["ai_draft"] != true || m["ai_draft_id"] != nil || m["body"] != body || by["type"] != "member" || by["member_id"] != member || by["ai"] != nil {
		t.Errorf("sent %v", m)
	}
	if n := len(aiDrafts(ct.owner, conv)); n != 0 {
		t.Errorf("%d drafts of the agent still wait", n)
	}
	run := aiRuns(ct.owner, conv)[0]
	if run["reply_message_id"] != m["id"] || run["draft_edited"] != edited || len(run["sources"].([]any)) != 1 {
		t.Errorf("run %v, want the reply %v, edited %v", run, m["id"], edited)
	}
	listed := func(id any) bool {
		return slices.ContainsFunc(messages(ct.owner, conv), func(l map[string]any) bool { return l["id"] == id })
	}
	if listed(source) || !listed(m["id"]) {
		t.Errorf("listed: the agent's draft %v, the reply %v", listed(source), listed(m["id"]))
	}
}

func TestAIDraftSourceOfOwnDraft(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	_, conv, source := ct.suggestion(h)
	_, elsewhere, another := ct.suggestion(h)
	before := lastEvent(ct.agent)
	path := "/v1/conversations/" + conv + "/messages"
	id := draftFrom(ct.agent, conv, source, "Five days.")

	if r := ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "Five days, usually."}); r.str("ai_draft_id") != source {
		t.Errorf("a save lost the source: %s", r.raw)
	}
	mine := items(ct.agent.expect(http.StatusOK, "GET", "/v1/drafts?mine=true", nil))
	if len(mine) != 1 || mine[0]["draft"].(map[string]any)["ai_draft_id"] != source {
		t.Errorf("own drafts %v", mine)
	}
	if m := messageByID(ct.agent, conv, id); m == nil || m["ai_draft_id"] != source {
		t.Errorf("in the message list: %v", m)
	}
	if ev := eventsOf(ct.agent, before, "draft.updated"); len(ev) != 1 || ev[0]["data"].(map[string]any)["ai_draft_id"] != source {
		t.Errorf("own events %v", ev)
	}
	if ev := feed(ct.owner, before); len(ev) != 0 {
		t.Errorf("another member hears of it: %v", ev)
	}
	if draftID(ct.owner, conv) != source {
		t.Error("the agent's draft stopped waiting for the others")
	}
	if r := ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"ai_draft_id": nil}); r.body["ai_draft_id"] != nil || r.str("body") != "Five days, usually." {
		t.Errorf("cleared: %s", r.raw)
	}
	if r := ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"ai_draft_id": source}); r.str("ai_draft_id") != source {
		t.Errorf("set again: %s", r.raw)
	}

	other := newChatTeam(t, h, "async", true)
	count := len(messages(ct.agent, conv))
	foreign := other.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+other.session(h, map[string]any{}).start("Hi")+"/messages",
		map[string]any{"kind": "message", "body": "x", "draft": true}).str("id")
	for name, wrong := range map[string]string{"another conversation's": another, "another workspace's": foreign, "a member's own": id, "unknown": uuid.New().String()} {
		ct.agent.expectProblem(http.StatusConflict, "ai_draft_gone", "POST", path, map[string]any{"kind": "message", "body": name, "ai_draft_id": wrong})
		ct.agent.expectProblem(http.StatusConflict, "ai_draft_gone", "POST", path, map[string]any{"kind": "message", "body": name, "draft": true, "ai_draft_id": wrong})
		ct.agent.expectProblem(http.StatusConflict, "ai_draft_gone", "PATCH", "/v1/messages/"+id, map[string]any{"body": name, "ai_draft_id": wrong})
	}
	if m := messageByID(ct.agent, conv, id); m["ai_draft_id"] != source || m["body"] != "Five days, usually." || len(messages(ct.agent, conv)) != count {
		t.Errorf("a refused source changed something: %v", m)
	}
	ct.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"kind": "note", "body": "x", "ai_draft_id": source})
	key := ct.apiKey(h)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	for _, draft := range []bool{false, true} {
		key.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"kind": "message", "body": "x", "draft": draft, "ai_draft_id": source})
	}
	keys := key.expect(http.StatusCreated, "POST", path, map[string]any{"kind": "message", "body": "x", "draft": true}).str("id")
	for _, d := range []string{keys, source} {
		ct.agent.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/messages/"+d, map[string]any{"ai_draft_id": source})
	}
	if r := ct.agent.upload(path, map[string]string{"kind": "message", "body": "x", "ai_draft_id": "x"}, nil); r.status != http.StatusBadRequest {
		t.Errorf("no id at all: %d %s", r.status, r.raw)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/messages/"+id, map[string]any{"ai_draft_id": nil})
	if draftID(ct.owner, conv) != source || draftID(ct.owner, elsewhere) != another {
		t.Error("a refused request used a draft up")
	}
}

func TestAIDraftSourceSends(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	for name, tc := range map[string]struct {
		body   string
		edited bool
	}{
		"as it is":           {refundDraft, false},
		"other line breaks":  {"Refunds:\n\nA refund takes five days.\n", false},
		"a word inside":      {"Refunds: A refund takes six days.", true},
		"with more after it": {refundDraft + " Sorry!", true},
	} {
		for _, stored := range []bool{true, false} {
			cs, conv, source := ct.suggestion(h)
			before := lastEvent(ct.owner)
			var sent response
			if stored {
				id := draftFrom(ct.agent, conv, source, tc.body)
				sent = ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil)
				if sent.str("id") != id {
					t.Errorf("%s: sent %s, want the member's draft %s", name, sent.str("id"), id)
				}
				ct.agent.expectProblem(http.StatusConflict, "not_a_draft", "POST", "/v1/messages/"+id+"/send", nil)
			} else {
				sent = ct.agent.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": tc.body, "ai_draft_id": source})
			}
			usedUp(t, ct, conv, source, sent.body, ct.agentID, tc.body, tc.edited)
			gone := eventsOf(ct.owner, before, "draft.deleted")
			if len(gone) != 1 || gone[0]["data"].(map[string]any)["id"] != source || gone[0]["data"].(map[string]any)["body"] != "" {
				t.Errorf("%s (stored %v): announced %v", name, stored, gone)
			}
			if raw := string(cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).raw); strings.Contains(raw, "ai_draft") {
				t.Errorf("%s: the customer reads %s", name, raw)
			}
			ct.owner.expectProblem(http.StatusConflict, "ai_draft_sent", "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "Again", "ai_draft_id": source})
			ct.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/messages/"+source+"/send", nil)
		}
	}
}

func TestAIDraftSourceRetriedWithFiles(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	_, conv, source := ct.suggestion(h)
	path := "/v1/conversations/" + conv + "/messages"
	fields := map[string]string{"kind": "message", "body": refundDraft, "client_id": unique("c"), "ai_draft_id": source}
	plan := []file{{"plan.txt", "text/plain", []byte("the plan")}}
	first := ct.agent.upload(path, fields, plan)
	if first.status != http.StatusCreated || len(first.body["attachments"].([]any)) != 1 {
		t.Fatalf("%d %s", first.status, first.raw)
	}
	usedUp(t, ct, conv, source, first.body, ct.agentID, refundDraft, false)
	count := len(messages(ct.owner, conv))
	again := ct.agent.upload(path, fields, plan)
	if again.status != http.StatusOK || again.str("id") != first.str("id") || again.body["ai_draft"] != true || len(messages(ct.owner, conv)) != count {
		t.Errorf("a retry: %d %s", again.status, again.raw)
	}
}

func TestAIDraftSourceTwoMembers(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	ownerID := ct.ownerMemberID(t)
	for range 4 {
		_, conv, source := ct.suggestion(h)
		type hand struct {
			c      *client
			member string
			body   string
			id     string
			sent   response
		}
		hands := []*hand{{c: ct.owner, member: ownerID, body: "The owner's words"}, {c: ct.agent, member: ct.agentID, body: "The agent's words"}}
		for _, m := range hands {
			m.id = draftFrom(m.c, conv, source, m.body)
		}
		var wg sync.WaitGroup
		for _, m := range hands {
			wg.Go(func() { m.sent = m.c.do("POST", "/v1/messages/"+m.id+"/send", nil) })
		}
		wg.Wait()
		won := slices.IndexFunc(hands, func(m *hand) bool { return m.sent.status == http.StatusOK })
		if won < 0 {
			t.Fatalf("nobody sent: %s, %s", hands[0].sent.raw, hands[1].sent.raw)
		}
		winner, loser := hands[won], hands[1-won]
		if loser.sent.status != http.StatusConflict || loser.sent.str("code") != "ai_draft_sent" {
			t.Fatalf("the second: %d %s", loser.sent.status, loser.sent.raw)
		}
		usedUp(t, ct, conv, source, winner.sent.body, winner.member, winner.body, true)
		if m := messageByID(loser.c, conv, loser.id); m == nil || m["draft"] != true || m["body"] != loser.body {
			t.Errorf("the second member's draft: %v", m)
		}
		loser.c.expect(http.StatusOK, "PATCH", "/v1/messages/"+loser.id, map[string]any{"ai_draft_id": nil})
		own := loser.c.expect(http.StatusOK, "POST", "/v1/messages/"+loser.id+"/send", nil)
		if own.body["ai_draft"] != nil || own.str("body") != loser.body || own.body["author"].(map[string]any)["member_id"] != loser.member {
			t.Errorf("sent as their own: %s", own.raw)
		}
		if run := aiRuns(ct.owner, conv)[0]; run["reply_message_id"] != winner.id {
			t.Errorf("the run went to another reply: %v", run)
		}
	}
}

func TestAIDraftSourceGone(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	for name, tc := range map[string]struct {
		code string
		act  func(cs contactSession, conv, source string)
	}{
		"discarded": {"ai_draft_gone", func(_ contactSession, _, source string) {
			ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/messages/"+source, nil)
		}},
		"replaced": {"ai_draft_gone", func(cs contactSession, conv, _ string) {
			h.clock.Advance(time.Second)
			cs.say(conv, "And the other refund?")
			h.runAIDrafts(ct.ws)
		}},
		"sent as it is": {"ai_draft_sent", func(_ contactSession, _, source string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+source+"/send", nil)
		}},
		"redacted": {"ai_draft_gone", func(_ contactSession, conv, _ string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messages(ct.owner, conv)[0]["id"].(string)+"/redact", nil)
		}},
		"moved": {"ai_draft_gone", func(_ contactSession, conv, _ string) {
			ct.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+second+"/members/"+ct.agentID, nil)
			ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
		}},
		"merged into another": {"ai_draft_gone", func(cs contactSession, conv, _ string) {
			if r := mergeInto(ct.owner, cs.start("Another refund?"), conv); r.status != http.StatusOK {
				t.Fatalf("merge %d %s", r.status, r.raw)
			}
		}},
		"split": {"ai_draft_gone", func(cs contactSession, conv, _ string) {
			h.clock.Advance(time.Second)
			cs.say(conv, "Something else")
			all := messages(ct.owner, conv)
			last := slices.IndexFunc(all, func(m map[string]any) bool { return m["body"] == "Something else" })
			ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": all[last]["id"]})
		}},
	} {
		cs, conv, source := ct.suggestion(h)
		id := draftFrom(ct.agent, conv, source, "Five days.")
		h.clock.Advance(time.Millisecond)
		tc.act(cs, conv, source)
		if r := ct.agent.do("POST", "/v1/messages/"+id+"/send", nil); r.status != http.StatusConflict || r.str("code") != tc.code {
			t.Errorf("%s: %d %s, want %s", name, r.status, r.raw, tc.code)
			continue
		}
		if r := ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "It takes five days.", "ai_draft_id": source}); r.str("ai_draft_id") != source {
			t.Errorf("%s: a save with the same source: %s", name, r.raw)
		}
		ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"ai_draft_id": nil})
		if r := ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil); r.body["ai_draft"] != nil || r.str("body") != "It takes five days." {
			t.Errorf("%s: sent as their own: %s", name, r.raw)
		}
		h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_answer'", ct.ws)
	}
}

func TestAIDraftSourceStillWaits(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	for name, act := range map[string]func(cs contactSession, conv string){
		"the customer wrote again": func(cs contactSession, conv string) { cs.say(conv, "Hello?") },
		"back from the trash": func(_ contactSession, conv string) {
			ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
			ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/restore", nil)
		},
		"another merged into it": func(cs contactSession, conv string) {
			if r := mergeInto(ct.owner, conv, cs.start("Another refund?")); r.status != http.StatusOK {
				t.Fatalf("merge %d %s", r.status, r.raw)
			}
		},
	} {
		cs, conv, source := ct.suggestion(h)
		id := draftFrom(ct.agent, conv, source, refundDraft)
		h.clock.Advance(time.Second)
		act(cs, conv)
		sent := ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil)
		if sent.body["ai_draft"] != true || len(aiDrafts(ct.owner, conv)) != 0 {
			t.Errorf("%s: %s", name, sent.raw)
		}
		h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_answer'", ct.ws)
	}
}

func TestAIDraftSourceScheduled(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	for name, tc := range map[string]struct {
		act    func(source string)
		sent   bool
		fromAI any
	}{
		"waits":     {func(string) {}, true, true},
		"discarded": {func(source string) { ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/messages/"+source, nil) }, true, nil},
		"sent":      {func(source string) { ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+source+"/send", nil) }, false, nil},
	} {
		_, conv, source := ct.suggestion(h)
		r := ct.agent.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{
			"kind": "message", "body": refundDraft, "ai_draft_id": source, "send_at": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339),
		})
		id := r.str("id")
		if r.str("ai_draft_id") != source || draftID(ct.owner, conv) != source {
			t.Fatalf("%s: scheduled %s", name, r.raw)
		}
		job := h.scheduledJob(t, ct.ws, id)
		tc.act(source)
		h.clock.Advance(time.Hour)
		if err := h.srv.SendScheduled(context.Background(), job, false); err != nil {
			t.Fatal(err)
		}
		m := messageByID(ct.agent, conv, id)
		if m == nil || m["draft"] == tc.sent || m["ai_draft"] != tc.fromAI {
			t.Errorf("%s: %v", name, m)
		}
		if _, _, sendErr := h.sendError(t, ct.ws, id); strings.Contains(sendErr, "ai_draft_sent") == tc.sent {
			t.Errorf("%s: send_error %s", name, sendErr)
		}
	}
}

// A split can move the reply that was sent from the agent's draft away from another member's draft of the same source.
func TestAIDraftSourceSentThenSplit(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	for name, send := range map[string]func(conv, source string) string{
		"as it is": func(_, source string) string {
			return ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+source+"/send", nil).str("id")
		},
		"from an own draft": func(conv, source string) string {
			return ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+draftFrom(ct.owner, conv, source, "Five days.")+"/send", nil).str("id")
		},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Hello")
		h.runAIDrafts(ct.ws)
		h.clock.Advance(time.Second)
		cs.say(conv, "When is my refund coming?")
		h.runAIDrafts(ct.ws)
		source := draftID(ct.owner, conv)
		id := ct.agent.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{
			"kind": "message", "body": refundDraft, "ai_draft_id": source, "send_at": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339),
		}).str("id")
		job := h.scheduledJob(t, ct.ws, id)
		h.clock.Advance(time.Second)
		sent := send(conv, source)
		all := messages(ct.owner, conv)
		asked := slices.IndexFunc(all, func(m map[string]any) bool { return m["body"] == "When is my refund coming?" })
		to := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": all[asked]["id"], "include_later": true}).str("id")
		if messageByID(ct.owner, to, sent) == nil || messageByID(ct.agent, conv, id) == nil {
			t.Fatalf("%s: the split did not part the reply and the scheduled draft", name)
		}
		h.clock.Advance(time.Hour)
		if err := h.srv.SendScheduled(context.Background(), job, false); err != nil {
			t.Fatal(err)
		}
		if draft, _, sendErr := h.sendError(t, ct.ws, id); !draft || !strings.Contains(sendErr, "ai_draft_sent") {
			t.Errorf("%s: draft %v, send_error %s", name, draft, sendErr)
		}
		ct.agent.expectProblem(http.StatusConflict, "ai_draft_sent", "POST", "/v1/messages/"+id+"/send", nil)
		ct.agent.expectProblem(http.StatusConflict, "ai_draft_gone", "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "x", "ai_draft_id": source})
	}
}

func TestAIDraftSourceRedaction(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	app := h.client()
	app.bearer = h.oauthToken(ct.agent, ct.ws, "Claude Code", testOrigin, []string{"conversations:read", "messages:write"})
	for _, which := range []string{"the reply", "the question"} {
		secret := "zq" + unique("secret")[7:]
		repeats(fake, secret)
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		h.runAIDrafts(ct.ws)
		source := draftID(ct.agent, conv)
		h.clock.Advance(time.Second)
		body := "You wrote " + secret + "."
		if which == "the question" {
			body = "Noted."
		}
		deleted := app.postIdempotent("/v1/conversations/"+conv+"/messages", unique("key"), map[string]any{
			"kind": "message", "body": "You wrote " + secret + ".", "draft": true, "ai_draft_id": source,
		})
		if deleted.status != http.StatusCreated {
			t.Fatalf("a draft through an app: %d %s", deleted.status, deleted.raw)
		}
		ct.agent.expect(http.StatusNoContent, "DELETE", "/v1/messages/"+deleted.str("id"), nil)
		live := draftFrom(ct.agent, conv, source, "My own words")
		id := draftFrom(ct.owner, conv, source, body)
		sent := ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil)
		if before := h.leaks(ct.ws, secret); before["events"] == 0 || before["idempotency_keys"] == 0 {
			t.Fatalf("%s: nothing to redact: %v", which, before)
		}
		target := sent.str("id")
		if which == "the question" {
			target = messages(ct.owner, conv)[0]["id"].(string)
		}
		ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+target+"/redact", nil)
		if left := h.leaks(ct.ws, secret); len(left) != 0 {
			t.Errorf("%s: left after the redaction: %v", which, left)
		}
		if m := messageByID(ct.owner, conv, id); which == "the question" && m["body"] != "Noted." {
			t.Errorf("a sent answer went with the question: %v", m)
		}
		if m := messageByID(ct.agent, conv, live); m == nil || m["draft"] != true || m["body"] != "My own words" {
			t.Errorf("%s: a member's waiting draft: %v", which, m)
		}
	}
}

func TestAIDraftSourceMail(t *testing.T) {
	t.Parallel()
	h := stepHarness(t, newStepAI())
	et := newEmailTeam(t, h, false)
	et.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+et.inbox+"/members/"+et.agentID, nil)
	et.connectAI()
	et.aiDocument(et.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(et.ws)
	et.aiMode(et.channel, "drafts")
	et.agent.expect(http.StatusOK, "PUT", "/v1/me/signatures/"+et.inbox, map[string]any{"body": "Agent of Acme"})
	for _, tc := range []struct {
		body   string
		signed bool
		stored bool
		edited bool
	}{
		{refundDraft, true, true, false},
		{refundDraft, false, true, false},
		{refundDraft, false, false, false},
		{"**Refunds**: A refund takes five days.", true, true, false},
		{"**Refunds**: A refund takes six days.", true, false, true},
	} {
		r := h.ingest(et.address, buildMail(mailOpts{from: unique("buyer") + "@example.net", to: et.address, subject: "Hello", messageID: newMessageID(), body: "When does the refund arrive?"}), nil)
		if r.status != http.StatusAccepted {
			t.Fatalf("ingest %d %v", r.status, r.body)
		}
		conv := r.str("conversation_id")
		h.runAIDrafts(et.ws)
		source := draftID(et.agent, conv)
		sent := et.agent.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{
			"kind": "message", "format": "markdown", "body": tc.body, "draft": tc.stored, "signature": tc.signed, "ai_draft_id": source,
		})
		if tc.stored {
			sent = et.agent.expect(http.StatusOK, "POST", "/v1/messages/"+sent.str("id")+"/send", nil)
		}
		if strings.Contains(sent.str("signature_html"), "Agent of Acme") != tc.signed || sent.body["ai_draft"] != true {
			t.Errorf("%+v: sent %s", tc, sent.raw)
		}
		if run := aiRuns(et.agent, conv)[0]; run["reply_message_id"] != sent.str("id") || run["draft_edited"] != tc.edited || len(aiDrafts(et.agent, conv)) != 0 {
			t.Errorf("%+v: run %v", tc, run)
		}
	}
}

// A reply written from the agent's draft is a member's reply: it ends the handling and the agent stays out.
func TestAIDraftSourceEndsHandling(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	path := func(conv string) string { return "/v1/conversations/" + conv + "/messages" }
	for name, send := range map[string]func(conv, source string){
		"at once": func(conv, source string) {
			ct.agent.expect(http.StatusCreated, "POST", path(conv), map[string]any{"kind": "message", "body": refundDraft, "ai_draft_id": source})
		},
		"stored": func(conv, source string) {
			ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+draftFrom(ct.agent, conv, source, refundDraft)+"/send", nil)
		},
		"scheduled": func(conv, source string) {
			id := ct.agent.expect(http.StatusCreated, "POST", path(conv), map[string]any{
				"kind": "message", "body": refundDraft, "ai_draft_id": source, "send_at": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339),
			}).str("id")
			job := h.scheduledJob(t, ct.ws, id)
			h.clock.Advance(time.Hour)
			ct.aiHandles(conv)
			if err := h.srv.SendScheduled(context.Background(), job, false); err != nil {
				t.Fatal(err)
			}
		},
	} {
		cs, conv, source := ct.suggestion(h)
		h.clock.Advance(time.Second)
		ct.aiHandles(conv)
		send(conv, source)
		all := messages(ct.owner, conv)
		sent := slices.IndexFunc(all, func(m map[string]any) bool { return m["body"] == refundDraft })
		if sent < 0 {
			t.Fatalf("%s: nothing was sent: %v", name, all)
		}
		usedUp(t, ct, conv, source, all[sent], ct.agentID, refundDraft, false)
		if state, _ := aiStateOf(ct.owner, conv); state != "stopped" || h.heldNotice(ct.ws) != nil {
			t.Errorf("%s: %s, held %v", name, state, h.heldNotice(ct.ws))
		}
		h.clock.Advance(5 * time.Minute)
		h.letGo(ct.ws)
		if state, _ := aiStateOf(ct.owner, conv); state != "stopped" || len(notices(ct.owner, conv)) != 0 {
			t.Errorf("%s: the sweep took it for an unanswered one: %s", name, state)
		}
		h.exec("UPDATE ai_channels SET mode = 'automatic' WHERE channel_id = $1", ct.channel)
		cs.say(conv, "Thanks, and the other refund?")
		if state, _ := aiStateOf(ct.owner, conv); state != "stopped" {
			t.Errorf("%s: the agent took the next question: %s", name, state)
		}
		h.exec("UPDATE ai_channels SET mode = 'drafts' WHERE channel_id = $1", ct.channel)
		h.dropJobs(ct.ws, "ai_answer", "notify", "auto_assign")
	}
}

// The text an automatic answer's check refused waits as a draft after the handover, and members write from it.
func TestAIDraftSourceAfterHandover(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAnsweringTeam(t, fake)
	fake.script(func(step string, _ ai.Request) (any, error) {
		if step == "check" {
			return map[string]any{"answers": true, "supported": false}, nil
		}
		return answers("It takes five days.", "1"), nil
	})
	handedOver := func() (conv, source string) {
		t.Helper()
		conv = ct.session(h, map[string]any{}).start("Refund?")
		h.clock.Advance(4 * time.Second)
		h.runAIDrafts(ct.ws)
		if state, _ := aiStateOf(ct.owner, conv); state != "handed_over" {
			t.Fatalf("state %s", state)
		}
		h.clock.Advance(time.Second)
		return conv, draftID(ct.owner, conv)
	}

	conv, source := handedOver()
	id := draftFrom(ct.agent, conv, source, "Five days, I think.")
	h.letGo(ct.ws)
	ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil)
	if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "unsure" || waitsForTeam(ct.owner, conv) || len(aiDrafts(ct.owner, conv)) != 0 {
		t.Errorf("after the reply: %s for %s, waits %v, drafts %v", state, reason, waitsForTeam(ct.owner, conv), aiDrafts(ct.owner, conv))
	}
	run := slices.IndexFunc(aiRuns(ct.owner, conv), func(r map[string]any) bool { return r["purpose"] == "answer" })
	if run < 0 || aiRuns(ct.owner, conv)[run]["reply_message_id"] != id || aiRuns(ct.owner, conv)[run]["draft_edited"] != true {
		t.Errorf("runs %v", aiRuns(ct.owner, conv))
	}

	conv, source = handedOver()
	id = draftFrom(ct.agent, conv, source, "Five days, I think.")
	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messageID(ct.owner, conv, "Refund?")+"/redact", nil)
	ct.agent.expectProblem(http.StatusConflict, "ai_draft_gone", "POST", "/v1/messages/"+id+"/send", nil)
	if messageByID(ct.agent, conv, id) == nil {
		t.Error("the redaction took the member's own draft")
	}
}

func TestAIDraftSourceSplitWhileHandled(t *testing.T) {
	t.Parallel()
	h, ct, _ := newAITeam(t, newStepAI())
	cs, conv, source := ct.suggestion(h)
	id := draftFrom(ct.agent, conv, source, "Five days.")
	h.clock.Advance(time.Second)
	cs.say(conv, "Something else")
	h.clock.Advance(time.Second)
	ct.aiHandles(conv)
	to := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": messageID(ct.owner, conv, "Something else")}).str("id")
	for _, half := range []string{conv, to} {
		if state, _ := aiStateOf(ct.owner, half); state != "stopped" || len(aiDrafts(ct.owner, half)) != 0 {
			t.Errorf("a half of the split: %s, drafts %v", state, aiDrafts(ct.owner, half))
		}
	}
	ct.agent.expectProblem(http.StatusConflict, "ai_draft_gone", "POST", "/v1/messages/"+id+"/send", nil)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"ai_draft_id": nil})
	if r := ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", nil); r.body["ai_draft"] != nil {
		t.Errorf("sent as their own: %s", r.raw)
	}
}
