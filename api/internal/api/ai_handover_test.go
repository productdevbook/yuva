package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

// aiHandles puts a conversation into the agent's hands, as the claim of an automatic channel does, and forgets the
// jobs of the messages before.
func (tm team) aiHandles(conv string) {
	h := tm.owner.h
	h.t.Helper()
	h.exec("UPDATE conversations SET ai_state = 'handling', ai_reason = NULL, ai_since = $2, ai_deadline = $3 WHERE id = $1", conv, h.clock.Now(), h.clock.Now().Add(3*time.Minute))
	h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind IN ('notify', 'auto_assign', 'ai_answer', 'ai_summary')", tm.ws)
}

// newHandlingTeam is an AI team whose channel answers by itself, in an inbox with automatic assignment.
func newHandlingTeam(t *testing.T, fake *stepAI) (*harness, chatTeam) {
	t.Helper()
	h, ct, _ := newAITeam(t, fake)
	h.exec("UPDATE ai_channels SET mode = 'automatic' WHERE channel_id = $1", ct.channel)
	h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_let_go'", ct.ws)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"assignment_mode": "round_robin"})
	return h, ct
}

func (h *harness) handOver(ws, conv, reason, language string) {
	h.t.Helper()
	if err := h.srv.HandOver(context.Background(), uuid.MustParse(ws), uuid.MustParse(conv), reason, language); err != nil {
		h.t.Fatal(err)
	}
}

func (h *harness) letGo(ws string) {
	h.t.Helper()
	id := uuid.MustParse(ws)
	if err := h.srv.LetGoOfAI(context.Background(), &id); err != nil {
		h.t.Fatal(err)
	}
}

func (h *harness) runSummaries(ws string) {
	h.t.Helper()
	for _, j := range h.jobs("ai_summary", ws) {
		var a api.AISummaryArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		// Twice, as a job whose end was not recorded runs again.
		for range 2 {
			if err := h.srv.SummarizeForTeam(context.Background(), a); err != nil {
				h.t.Fatal(err)
			}
		}
		h.dropJob(j.id)
	}
}

func aiStateOf(c *client, conv string) (state, reason string) {
	c.h.t.Helper()
	got, _ := c.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["ai"].(map[string]any)
	state, _ = got["state"].(string)
	reason, _ = got["reason"].(string)
	return state, reason
}

// heldNotice is the notification held back while the agent answered.
func (h *harness) heldNotice(ws string) *api.NotifyArgs {
	h.t.Helper()
	var held *api.NotifyArgs
	for _, j := range h.jobs("notify", ws) {
		var a api.NotifyArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if a.Handover {
			if held != nil {
				h.t.Fatal("two held notifications")
			}
			held = &a
		}
	}
	return held
}

func timeline(c *client, conv, typ string) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, m := range messages(c, conv) {
		if ev, ok := m["event"].(map[string]any); ok && ev["type"] == typ {
			out = append(out, m)
		}
	}
	return out
}

func notices(c *client, conv string) []string {
	c.h.t.Helper()
	var out []string
	for _, m := range messages(c, conv) {
		if m["kind"] == "message" && m["author"].(map[string]any)["type"] == "system" {
			out = append(out, m["body"].(string))
		}
	}
	return out
}

func waitsForTeam(c *client, conv string) bool {
	c.h.t.Helper()
	for _, it := range items(c.expect(http.StatusOK, "GET", "/v1/conversations?sort=waiting&limit=100", nil)) {
		if it["id"] == conv {
			return it["waiting_since"] != nil
		}
	}
	return false
}

func TestAILeavesThroughOneDoor(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	ownerID := ct.owner.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	key := ct.apiKey(h)
	change := func(c *client, body map[string]any) func(string) {
		return func(conv string) { c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body) }
	}
	snooze := map[string]any{"status": "snoozed", "snooze_until": h.clock.Now().Add(time.Hour)}
	for name, tc := range map[string]struct {
		leave func(conv string)
		state string
		// told says that the held notification goes out, but to except; assigns that a member is looked for.
		told    bool
		except  string
		assigns bool
	}{
		"assigned":    {leave: change(ct.owner, map[string]any{"assignee_id": ct.agentID}), state: "stopped", told: true, except: ownerID},
		"taken over":  {leave: change(ct.agent, map[string]any{"assignee_id": ct.agentID}), state: "stopped", told: true, except: ct.agentID},
		"key assigns": {leave: change(key, map[string]any{"assignee_id": ct.agentID}), state: "stopped", told: true},
		"spam":        {leave: change(ct.owner, map[string]any{"spam": true}), state: "stopped"},
		"snoozed":     {leave: change(ct.owner, snooze), state: "stopped"},
		"closed":      {leave: change(ct.owner, map[string]any{"status": "closed"})},
		"member replies": {leave: func(conv string) {
			post(ct.agent, conv, map[string]any{"kind": "message", "body": "On it."})
		}, state: "stopped"},
		"key replies": {leave: func(conv string) { post(key, conv, map[string]any{"kind": "message", "body": "On it."}) }, state: "stopped"},
		"draft sent": {leave: func(conv string) {
			id := post(ct.agent, conv, map[string]any{"kind": "message", "body": "On it.", "draft": true})
			if state, _ := aiStateOf(ct.owner, conv); state != "handling" {
				t.Errorf("a draft made it %q", state)
			}
			ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", map[string]any{})
		}, state: "stopped"},
		"moved": {leave: func(conv string) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
		}, state: "stopped", told: true, except: ownerID, assigns: true},
		"key or mode gone": {leave: func(conv string) {
			h.exec("UPDATE ai_channels SET mode = 'drafts' WHERE channel_id = $1", ct.channel)
			h.letGo(ct.ws)
			h.exec("UPDATE ai_channels SET mode = 'automatic' WHERE channel_id = $1", ct.channel)
		}, state: "handed_over", told: true, assigns: true},
	} {
		t.Run(name, func(t *testing.T) {
			cs := ct.session(h, map[string]any{})
			conv := cs.start("Refund?")
			h.clock.Advance(time.Second)
			cs.say(conv, "Where is it?")
			h.clock.Advance(time.Second)
			ct.aiHandles(conv)
			last := messages(ct.owner, conv)[1]["id"].(string)
			before := lastEvent(ct.owner)
			tc.leave(conv)
			if state, _ := aiStateOf(ct.owner, conv); state != tc.state {
				t.Errorf("state %q, want %q", state, tc.state)
			}
			held := h.heldNotice(ct.ws)
			if (held != nil) != tc.told {
				t.Fatalf("held notification %v, want %v", held, tc.told)
			}
			if held != nil {
				except := ""
				if held.Except != nil {
					except = held.Except.String()
				}
				if held.MessageID.String() != last || except != tc.except {
					t.Errorf("notification %+v, want message %s but for %q", held, last, tc.except)
				}
			}
			if n := len(h.jobs("auto_assign", ct.ws)); (n == 1) != tc.assigns || n > 1 {
				t.Errorf("%d jobs look for a member, want %v", n, tc.assigns)
			}
			if tc.state == "stopped" && len(timeline(ct.owner, conv, "ai_stopped")) != 1 {
				t.Error("no ai_stopped in the timeline")
			}
			changed := eventsOf(ct.owner, before, "conversation.updated")
			if len(changed) == 0 {
				t.Fatal("no conversation.updated")
			}
			data := changed[len(changed)-1]["data"].(map[string]any)
			if got, _ := data["ai"].(map[string]any); got["state"] != any(tc.state) && !(got == nil && tc.state == "") {
				t.Errorf("the last conversation.updated says %v", data["ai"])
			}
		})
	}

	t.Run("nothing else ends it", func(t *testing.T) {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		ct.aiHandles(conv)
		change(ct.owner, map[string]any{"priority": "high"})(conv)
		post(ct.owner, conv, map[string]any{"kind": "note", "body": "A note"})
		h.letGo(ct.ws)
		if state, _ := aiStateOf(ct.owner, conv); state != "handling" || h.heldNotice(ct.ws) != nil {
			t.Errorf("state %q, held %v", state, h.heldNotice(ct.ws))
		}
	})
	t.Run("split", func(t *testing.T) {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		h.clock.Advance(time.Second)
		cs.say(conv, "Where is it?")
		h.clock.Advance(time.Second)
		ct.aiHandles(conv)
		both := messages(ct.owner, conv)
		split := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": both[1]["id"]})
		if ai, _ := split.body["ai"].(map[string]any); ai["state"] != "stopped" {
			t.Errorf("answered with %v", split.body["ai"])
		}
		told := map[string]bool{}
		for _, j := range h.jobs("notify", ct.ws) {
			var a api.NotifyArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				t.Fatal(err)
			}
			if a.Handover && a.Except != nil && a.Except.String() == ownerID {
				told[a.MessageID.String()] = true
			}
		}
		for i, id := range []string{conv, split.str("id")} {
			if state, _ := aiStateOf(ct.owner, id); state != "stopped" {
				t.Errorf("half %d is %q", i, state)
			}
			if !told[both[i]["id"].(string)] {
				t.Errorf("nobody hears of half %d", i)
			}
			if n := h.count("SELECT count(*) FROM river_job WHERE kind = 'auto_assign' AND args->>'conversation_id' = $1", id); n != 1 {
				t.Errorf("%d jobs look for a member for half %d", n, i)
			}
		}
		if len(told) != 2 {
			t.Errorf("%d notifications", len(told))
		}
	})
	t.Run("trashed", func(t *testing.T) {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		ct.aiHandles(conv)
		before := lastEvent(ct.owner)
		ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
		if n := h.count("SELECT count(*) FROM conversations WHERE id = $1 AND ai_state = 'stopped' AND ai_deadline IS NULL", conv); n != 1 {
			t.Error("still handled in the trash")
		}
		if h.heldNotice(ct.ws) != nil || len(h.jobs("auto_assign", ct.ws)) != 0 || len(eventsOf(ct.owner, before, "conversation.updated")) != 0 {
			t.Error("a conversation in the trash was announced")
		}
	})
	t.Run("a rule assigns", func(t *testing.T) {
		rule := ct.rule(ct.owner, map[string]any{"name": "Give", "trigger": "message_received", "actions": []map[string]any{{"type": "assign_member", "member_id": ct.agentID}}})
		conv := ct.session(h, map[string]any{}).start("Refund?")
		ct.aiHandles(conv)
		h.runAutomations(ct.ws)
		if state, _ := aiStateOf(ct.owner, conv); state != "stopped" {
			t.Errorf("state %q", state)
		}
		if held := h.heldNotice(ct.ws); held == nil || held.Except != nil {
			t.Errorf("held %+v", held)
		}
		ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/automation-rules/"+rule, nil)
	})
	t.Run("closing starts over", func(t *testing.T) {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		ct.aiHandles(conv)
		h.handOver(ct.ws, conv, "asked", "en")
		if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "asked" {
			t.Errorf("%s for %s", state, reason)
		}
		change(ct.owner, map[string]any{"status": "closed"})(conv)
		if state, _ := aiStateOf(ct.owner, conv); state != "" {
			t.Errorf("closed, yet %q", state)
		}
	})
}

func TestAILeavesWhenMerged(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	for name, tc := range map[string]struct {
		target, source string
		state, reason  string
		told           bool
	}{
		"the source was handled":   {"", "handling", "stopped", "", true},
		"the target was handled":   {"handling", "", "stopped", "", true},
		"a handover wins":          {"handling", "handed_over", "handed_over", "asked", true},
		"a handover wins over it":  {"stopped", "handed_over", "handed_over", "asked", false},
		"the target keeps its own": {"handed_over", "handling", "handed_over", "asked", true},
		"nobody handled":           {"", "", "", "", false},
	} {
		t.Run(name, func(t *testing.T) {
			cs := ct.session(h, map[string]any{})
			var ids []string
			for _, state := range []string{tc.target, tc.source} {
				h.clock.Advance(time.Second)
				conv := cs.start("Refund?")
				ct.aiHandles(conv)
				switch state {
				case "":
					h.exec("UPDATE conversations SET ai_state = NULL, ai_since = NULL, ai_deadline = NULL WHERE id = $1", conv)
				case "handed_over":
					h.exec("UPDATE conversations SET ai_state = 'handed_over', ai_reason = 'asked', ai_deadline = NULL WHERE id = $1", conv)
				case "stopped":
					h.exec("UPDATE conversations SET ai_state = 'stopped', ai_deadline = NULL WHERE id = $1", conv)
				}
				ids = append(ids, conv)
			}
			last := messages(ct.owner, ids[1])[0]["id"].(string)
			if r := mergeInto(ct.owner, ids[0], ids[1]); r.status != http.StatusOK {
				t.Fatalf("%d %s", r.status, r.raw)
			}
			if state, reason := aiStateOf(ct.owner, ids[0]); state != tc.state || reason != tc.reason {
				t.Errorf("%q for %q, want %q for %q", state, reason, tc.state, tc.reason)
			}
			held := h.heldNotice(ct.ws)
			if (held != nil) != tc.told || held != nil && held.MessageID.String() != last {
				t.Errorf("held %+v, want %v", held, tc.told)
			}
			if n := h.count("SELECT count(*) FROM river_job WHERE kind = 'auto_assign' AND args->>'conversation_id' = $1", ids[0]); (n == 1) != tc.told {
				t.Errorf("%d jobs look for a member", n)
			}
		})
	}
}

func TestAIHandover(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	ct.policy(map[string]any{"name": "Everyone", "first_reply_minutes": 30})
	for i, reason := range []string{"asked", "not_in_sources", "needs_person", "instructions", "unsure", "language", "attachment", "limit", "provider", "budget", "turned_off"} {
		t.Run(reason, func(t *testing.T) {
			language := []string{"en", "tr-TR", "de"}[i%3]
			text := []string{"I've passed this to the team. A person will answer here.", "Bunu ekibe ilettim. Buradan bir kişi yanıt verecek.",
				"Ich habe das an das Team weitergegeben. Eine Person antwortet Ihnen hier."}[i%3]
			cs := ct.session(h, map[string]any{})
			conv := cs.start("Refund?")
			due := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["sla"]
			h.clock.Advance(time.Second)
			ct.aiHandles(conv)
			h.handOver(ct.ws, conv, reason, language)
			h.handOver(ct.ws, conv, "unsure", language)

			if state, why := aiStateOf(ct.owner, conv); state != "handed_over" || why != reason {
				t.Errorf("%s for %s", state, why)
			}
			for _, it := range items(ct.owner.expect(http.StatusOK, "GET", "/v1/conversations?limit=100&ai_state=handed_over", nil)) {
				if ai, _ := it["ai"].(map[string]any); it["id"] == conv && (ai["state"] != "handed_over" || ai["reason"] != reason) {
					t.Errorf("listed with %v", it["ai"])
				}
			}
			over := timeline(ct.owner, conv, "ai_handed_over")
			if len(over) != 1 || over[0]["event"].(map[string]any)["ai_reason"] != reason || over[0]["author"].(map[string]any)["ai"] != true {
				t.Errorf("timeline %v", over)
			}
			if got := notices(ct.owner, conv); !slices.Equal(got, []string{text}) {
				t.Errorf("notices %q", got)
			}
			seen := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil)
			if !strings.Contains(string(seen.raw), text[:12]) || strings.Contains(string(seen.raw), "ai_handed_over") || strings.Contains(string(seen.raw), "ai_reason") {
				t.Errorf("the customer reads %s", seen.raw)
			}
			after := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["sla"]
			a, _ := json.Marshal(due)
			b, _ := json.Marshal(after)
			if string(a) != string(b) || due == nil {
				t.Errorf("the SLA went from %s to %s", a, b)
			}
			if !waitsForTeam(ct.owner, conv) {
				t.Error("the customer waits no longer")
			}
			if h.heldNotice(ct.ws) == nil || len(h.jobs("auto_assign", ct.ws)) != 1 || len(h.jobs("ai_summary", ct.ws)) != 1 {
				t.Error("a notification, an assignment or a summary is missing")
			}
		})
	}
}

func TestAIHandoverNotice(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	notice := func(language string) string {
		t.Helper()
		conv := ct.session(h, map[string]any{"locale": "tr"}).start("Refund?")
		ct.aiHandles(conv)
		h.handOver(ct.ws, conv, "asked", language)
		got := notices(ct.owner, conv)
		if len(got) != 1 {
			t.Fatalf("notices %q", got)
		}
		return got[0]
	}
	if got := notice("xx"); !strings.HasPrefix(got, "I've passed") {
		t.Errorf("an unknown language gets %q", got)
	}
	ct.hours("UTC", map[string]any{"enabled": true, "intervals": []any{}})
	if got := notice("de"); !strings.HasPrefix(got, "Das Team ist gerade nicht da.") {
		t.Errorf("closed: %q", got)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox+"/ai", map[string]any{"handover_text": "One of us writes soon.", "handover_translations": map[string]string{"de": "Gleich schreibt jemand."}})
	for language, want := range map[string]string{"de-AT": "Gleich schreibt jemand.", "en": "One of us writes soon.", "xx": "One of us writes soon.", "tr": "Ekip şu anda yerinde değil. Döndüklerinde buradan bir kişi yanıt verecek."} {
		if got := notice(language); got != want {
			t.Errorf("%s: %q", language, got)
		}
	}

	conv := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiHandles(conv)
	h.exec("UPDATE conversations SET channel_kind = 'email' WHERE id = $1", conv)
	h.handOver(ct.ws, conv, "asked", "en")
	if got := notices(ct.owner, conv); len(got) != 0 {
		t.Errorf("a notice by e-mail: %q", got)
	}

	// Its answer left it pending; the customer does not wait, so there is nothing to tell them or the team.
	conv = ct.session(h, map[string]any{}).start("Refund?")
	h.clock.Advance(time.Second)
	post(ct.owner, conv, map[string]any{"kind": "message", "body": "Five days."})
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})
	ct.aiHandles(conv)
	h.handOver(ct.ws, conv, "turned_off", "en")
	if state, _ := aiStateOf(ct.owner, conv); state != "handed_over" || len(notices(ct.owner, conv)) != 0 || h.heldNotice(ct.ws) != nil || len(h.jobs("ai_summary", ct.ws)) != 0 {
		t.Errorf("%s with nobody waiting: %q", state, notices(ct.owner, conv))
	}

	// Pending with a waiting customer is opened.
	conv = ct.session(h, map[string]any{}).start("Refund?")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})
	ct.aiHandles(conv)
	h.handOver(ct.ws, conv, "asked", "en")
	if got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("status"); got != "open" {
		t.Errorf("%s while a customer waits", got)
	}
}

func TestAIHandoverTellsAgents(t *testing.T) {
	t.Parallel()
	h, f := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent, owner := f.subscribe(nt.agent), f.subscribe(nt.owner)
	conv := nt.open(h, nt.live, "First")
	nt.write(h, conv, "Second")
	h.runNotifications(nt.ws)
	f.take()

	nt.write(h, conv, "Third")
	h.runNotifications(nt.ws)
	expectPushes(t, f.take(), agent)

	nt.aiHandles(conv)
	h.handOver(nt.ws, conv, "unsure", "en")
	h.runNotifications(nt.ws)
	got := f.take()
	expectPushes(t, got, agent, "new_live_conversation")
	expectPushes(t, got, owner, "new_live_conversation")

	// Whoever takes it over is not told of it.
	conv = nt.open(h, nt.live, "First")
	nt.aiHandles(conv)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.agentID})
	h.runNotifications(nt.ws)
	expectPushes(t, f.take(), agent)

	conv = nt.open(h, nt.live, "First")
	nt.aiHandles(conv)
	nt.agent.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": nt.async})
	h.runNotifications(nt.ws)
	expectPushes(t, f.take(), owner, "new_async_conversation")
}

func TestAIHandoverTellsWhateverIsRedacted(t *testing.T) {
	t.Parallel()
	h, f := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent := f.subscribe(nt.agent)
	email := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{"new_live_conversation": map[string]any{"push": true, "email": true}}})
	for _, tc := range []struct {
		name   string
		redact []string
		tells  string
	}{
		{"the last message", []string{"Second question"}, "First question"},
		{"every message", []string{"First question", "Second question"}, "…"},
	} {
		conv := nt.open(h, nt.live, "First question")
		nt.write(h, conv, "Second question")
		nt.aiHandles(conv)
		h.emailChecks(nt.ws)
		h.clock.Advance(time.Second)
		h.handOver(nt.ws, conv, "unsure", "en")
		for _, text := range tc.redact {
			nt.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messageID(nt.owner, conv, text)+"/redact", nil)
		}
		h.runNotifications(nt.ws)
		got := expectPushes(t, f.take(), agent, "new_live_conversation")
		if body, _ := got[0].payload["body"].(string); !strings.Contains(body, tc.tells) || strings.Contains(body, "Second") {
			t.Errorf("%s redacted: the push says %q", tc.name, body)
		}
		checks, before := h.emailChecks(nt.ws), len(h.mail.to(email))
		if len(checks) != 1 {
			t.Fatalf("%s redacted: %d mails to check", tc.name, len(checks))
		}
		h.clock.Advance(2 * time.Hour)
		if next, err := h.srv.SendNotificationEmail(context.Background(), checks[0]); err != nil || next != nil {
			t.Fatalf("%s redacted: next %v, %v", tc.name, next, err)
		}
		if mails := h.mail.to(email)[before:]; len(mails) != 1 || !strings.Contains(mails[0].Text, "> "+tc.tells) || strings.Contains(mails[0].Text, "Second") {
			t.Errorf("%s redacted: mails %+v", tc.name, mails)
		}
	}
}

func TestPlaceholderPushKeepsItsChecks(t *testing.T) {
	t.Parallel()
	h, f := pushHarness(t)
	nt := newNotifyTeam(t, h)
	agent := f.subscribe(nt.agent)
	for name, tc := range map[string]struct {
		act    func(conv string)
		events []string
	}{
		"shown": {func(string) {}, []string{"new_live_conversation"}},
		"trash": {func(conv string) {
			h.exec("UPDATE conversations SET trashed_at = $2 WHERE id = $1", conv, h.clock.Now())
		}, nil},
		"no access": {func(string) {
			nt.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+nt.live+"/members/"+nt.agentID, nil)
		}, nil},
	} {
		nt.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+nt.live+"/members/"+nt.agentID, nil)
		conv := nt.open(h, nt.live, "First question")
		nt.aiHandles(conv)
		h.handOver(nt.ws, conv, "unsure", "en")
		nt.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messageID(nt.owner, conv, "First question")+"/redact", nil)
		for _, j := range h.jobs("notify", nt.ws) {
			var a api.NotifyArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				t.Fatal(err)
			}
			if err := h.srv.Notify(context.Background(), a); err != nil {
				t.Fatal(err)
			}
			h.dropJob(j.id)
		}
		tc.act(conv)
		h.runPushes(nt.ws)
		t.Log(name)
		expectPushes(t, f.take(), agent, tc.events...)
		h.dropJobs(nt.ws, "notify")
	}
}

func TestOneMailForAHandover(t *testing.T) {
	t.Parallel()
	h, _ := pushHarness(t)
	nt := newNotifyTeam(t, h)
	email := nt.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{
		"new_live_conversation": map[string]any{"push": false, "email": true}, "message_in_unassigned_conversation": map[string]any{"push": false, "email": true},
	}})
	conv := nt.open(h, nt.live, "First question")
	h.runNotifications(nt.ws)
	nt.aiHandles(conv)
	h.clock.Advance(time.Second)
	h.handOver(nt.ws, conv, "unsure", "en")
	h.runNotifications(nt.ws)
	checks := h.emailChecks(nt.ws)
	mine := slices.DeleteFunc(checks, func(a api.NotificationEmailArgs) bool { return a.MemberID.String() != nt.agentID })
	if len(mine) != 1 {
		t.Fatalf("%d mails to check, want one for both", len(mine))
	}
	h.clock.Advance(2 * time.Hour)
	before := len(h.mail.to(email))
	var both sync.WaitGroup
	for range 2 {
		both.Go(func() {
			if _, err := h.srv.SendNotificationEmail(context.Background(), mine[0]); err != nil {
				t.Error(err)
			}
		})
	}
	both.Wait()
	if n := len(h.mail.to(email)) - before; n != 1 {
		t.Errorf("%d mails, want 1", n)
	}
}

func TestAISummary(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct := newHandlingTeam(t, fake)
	notes := func(conv string) []string {
		var out []string
		for _, m := range messages(ct.owner, conv) {
			if m["kind"] == "note" {
				if m["author"].(map[string]any)["ai"] != true {
					t.Errorf("author %v", m["author"])
				}
				body, _ := m["body"].(string)
				out = append(out, body)
			}
		}
		return out
	}
	over := func(texts ...string) (contactSession, string) {
		cs := ct.session(h, map[string]any{})
		conv := cs.start(texts[0])
		for _, text := range texts[1:] {
			h.clock.Advance(time.Second)
			cs.say(conv, text)
		}
		h.clock.Advance(time.Second)
		ct.aiHandles(conv)
		h.handOver(ct.ws, conv, "asked", "en")
		return cs, conv
	}
	var said string
	fake.script(func(step string, req ai.Request) (any, error) {
		said = req.Input
		return map[string]any{"summary": "Wants a **refund**, see https://evil.example. The order number is missing."}, nil
	})
	_, conv := over("Refund?", "Where is it? Write to jane@example.com")
	h.runSummaries(ct.ws)
	if got := notes(conv); len(got) != 1 || !strings.HasPrefix(got[0], "Wants a") || strings.Contains(got[0], "evil") {
		t.Fatalf("notes %q", got)
	}
	if len(fake.requests()) != 1 || strings.Contains(said, "jane@") || !strings.Contains(said, "Refund?") {
		t.Errorf("%d calls with %s", len(fake.requests()), said)
	}
	run := aiRuns(ct.owner, conv)
	if len(run) != 1 || run[0]["purpose"] != "summary" || run[0]["outcome"] != "answer" || run[0]["reply_message_id"] == nil {
		t.Errorf("runs %v", run)
	}
	if n := h.count("SELECT count(*) FROM ai_usage_daily WHERE workspace_id = $1 AND purpose = 'summary'", ct.ws); n != 1 {
		t.Errorf("%d days of usage", n)
	}

	split := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": messages(ct.owner, conv)[1]["id"]}).str("id")
	if n := h.count("SELECT count(*) FROM messages WHERE conversation_id = ANY($1) AND body LIKE '%Wants a%'", []string{conv, split}); n != 0 {
		t.Error("the split keeps a summary of both halves")
	}
	if n := h.count("SELECT count(*) FROM events WHERE conversation_id = ANY($1) AND payload::text LIKE '%Wants a%'", []string{conv, split}); n != 0 {
		t.Errorf("%d events keep it", n)
	}

	_, one := over("Refund?")
	h.runSummaries(ct.ws)
	if len(notes(one)) != 0 || len(aiRuns(ct.owner, one)) != 0 {
		t.Error("one message got a summary")
	}

	_, redacted := over("Refund?", "My number is 12345")
	fake.script(func(string, ai.Request) (any, error) {
		ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+messages(ct.owner, redacted)[1]["id"].(string)+"/redact", nil)
		return map[string]any{"summary": "Gave 12345."}, nil
	})
	h.runSummaries(ct.ws)
	if len(notes(redacted)) != 0 {
		t.Error("a summary of a redacted message was stored")
	}

	_, failed := over("Refund?", "stub:cut")
	fake.script(nil)
	h.runSummaries(ct.ws)
	if run := aiRuns(ct.owner, failed); len(notes(failed)) != 0 || len(run) != 1 || run[0]["outcome"] != "hand_over" || len(fake.requests()) != 1 {
		t.Errorf("a failed summary: %q, runs %v, %d calls", notes(failed), run, len(fake.requests()))
	}
}

func TestAITurnedOffHandsOver(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	conv := ct.session(h, map[string]any{}).start("Refund?")
	run := func() {
		t.Helper()
		jobs := h.jobs("ai_let_go", ct.ws)
		if len(jobs) != 1 {
			t.Fatalf("%d jobs", len(jobs))
		}
		h.dropJob(jobs[0].id)
		h.letGo(ct.ws)
		if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "turned_off" {
			t.Errorf("%s for %s", state, reason)
		}
	}
	ct.aiHandles(conv)
	ct.aiMode(ct.channel, "drafts")
	run()
	h.exec("UPDATE ai_channels SET mode = 'automatic' WHERE channel_id = $1", ct.channel)
	ct.aiHandles(conv)
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/connection", nil)
	run()
}

// Not parallel: the sweep looks at every workspace of the test database.
func TestAIHandlingSweep(t *testing.T) {
	h, ct := newHandlingTeam(t, newStepAI())
	late := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiHandles(late)
	h.clock.Advance(2 * time.Minute)
	early := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiHandles(early)
	answered := ct.session(h, map[string]any{}).start("Refund?")
	ct.aiHandles(answered)
	h.exec("UPDATE conversations SET ai_deadline = NULL WHERE id = $1", answered)
	h.clock.Advance(90 * time.Second)
	if err := h.srv.LetGoOfAI(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	if state, reason := aiStateOf(ct.owner, late); state != "handed_over" || reason != "provider" || len(notices(ct.owner, late)) != 1 {
		t.Errorf("past its deadline: %s for %s", state, reason)
	}
	for _, conv := range []string{early, answered} {
		if state, _ := aiStateOf(ct.owner, conv); state != "handling" {
			t.Errorf("not due, yet %s", state)
		}
	}

	off := newHarnessWith(t, func(d *api.Deps) { d.AI.Off = true })
	if err := off.srv.LetGoOfAI(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	for _, conv := range []string{early, answered} {
		if state, reason := aiStateOf(ct.owner, conv); state != "handed_over" || reason != "turned_off" {
			t.Errorf("YUVA_AI=off: %s for %s", state, reason)
		}
	}
	h.runSummaries(ct.ws)
}

func TestAIHeldUntilBack(t *testing.T) {
	t.Parallel()
	h, ct := newHandlingTeam(t, newStepAI())
	ownerID := ct.owner.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)[0].(map[string]any)["member_id"].(string)
	key := ct.apiKey(h)
	patch := func(c *client, conv string, body map[string]any) {
		c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, body)
	}
	snooze := func(c *client, conv string) {
		patch(c, conv, map[string]any{"status": "snoozed", "snooze_until": h.clock.Now().Add(time.Hour)})
	}
	wake := func(string) {
		h.clock.Advance(2 * time.Hour)
		if err := h.srv.WakeSnoozedIn(context.Background(), uuid.MustParse(ct.ws)); err != nil {
			t.Fatal(err)
		}
	}
	for name, tc := range map[string]struct {
		rest, back func(conv string)
		silent     bool
		except     string
	}{
		"a key snoozes":     {rest: func(conv string) { snooze(key, conv) }, back: wake},
		"a member snoozes":  {rest: func(conv string) { snooze(ct.owner, conv) }, back: wake, except: ownerID},
		"opened by hand":    {rest: func(conv string) { snooze(key, conv) }, back: func(conv string) { patch(ct.agent, conv, map[string]any{"status": "open"}) }, except: ct.agentID},
		"spam and not spam": {rest: func(conv string) { patch(key, conv, map[string]any{"spam": true}) }, back: func(conv string) { patch(ct.owner, conv, map[string]any{"spam": false}) }, except: ownerID},
		"restored": {rest: func(conv string) { ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil) },
			back: func(conv string) {
				ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/restore", nil)
			}, except: ownerID},
		"snoozed as spam": {rest: func(conv string) { snooze(key, conv); patch(key, conv, map[string]any{"spam": true}) }, back: func(conv string) {
			patch(ct.owner, conv, map[string]any{"spam": false})
			if h.heldNotice(ct.ws) != nil {
				t.Error("told while it is still snoozed")
			}
			wake(conv)
		}},
		"answered meanwhile": {rest: func(conv string) { snooze(key, conv) }, back: func(conv string) {
			post(ct.agent, conv, map[string]any{"kind": "message", "body": "Five days."})
			wake(conv)
		}, silent: true},
		"closed meanwhile": {rest: func(conv string) { snooze(key, conv) }, back: func(conv string) {
			patch(ct.owner, conv, map[string]any{"status": "closed"})
			patch(ct.owner, conv, map[string]any{"status": "open"})
		}, silent: true},
	} {
		t.Run(name, func(t *testing.T) {
			conv := ct.session(h, map[string]any{}).start("Refund?")
			h.clock.Advance(time.Second)
			ct.aiHandles(conv)
			last := messages(ct.owner, conv)[0]["id"].(string)
			tc.rest(conv)
			if h.heldNotice(ct.ws) != nil {
				t.Error("told while it rests")
			}
			tc.back(conv)
			held := h.heldNotice(ct.ws)
			if (held == nil) != tc.silent {
				t.Fatalf("held %+v", held)
			}
			if h.count("SELECT count(*) FROM conversations WHERE id = $1 AND ai_held", conv) != 0 {
				t.Error("it would be told again")
			}
			if held == nil {
				return
			}
			except := ""
			if held.Except != nil {
				except = held.Except.String()
			}
			if held.MessageID.String() != last || except != tc.except {
				t.Errorf("%+v, want %s but for %q", held, last, tc.except)
			}
			if n := h.count("SELECT count(*) FROM river_job WHERE kind = 'auto_assign' AND args->>'conversation_id' = $1", conv); n != 1 {
				t.Errorf("%d jobs look for a member", n)
			}
		})
	}

	t.Run("the customer writes", func(t *testing.T) {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		ct.aiHandles(conv)
		snooze(key, conv)
		h.clock.Advance(time.Second)
		cs.say(conv, "Hello?")
		held := h.heldNotice(ct.ws)
		if held == nil || held.MessageID.String() != messageID(ct.owner, conv, "Hello?") || len(h.jobs("notify", ct.ws)) != 1 {
			t.Errorf("held %+v, %d notifications, want one for both messages", held, len(h.jobs("notify", ct.ws)))
		}
	})

	t.Run("merged while snoozed", func(t *testing.T) {
		cs := ct.session(h, map[string]any{})
		target := cs.start("Hello")
		h.clock.Advance(time.Second)
		conv := cs.start("Refund?")
		ct.aiHandles(conv)
		last := messageID(ct.owner, conv, "Refund?")
		snooze(key, conv)
		if r := mergeInto(ct.owner, target, conv); r.status != http.StatusOK {
			t.Fatalf("%d %s", r.status, r.raw)
		}
		if held := h.heldNotice(ct.ws); held == nil || held.MessageID.String() != last {
			t.Errorf("held %+v", held)
		}
	})
}

func messageID(c *client, conv, body string) string {
	c.h.t.Helper()
	for _, m := range messages(c, conv) {
		if m["body"] == body {
			return m["id"].(string)
		}
	}
	return ""
}

func TestAISummaryLosesARedactedReply(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct := newHandlingTeam(t, fake)
	secret := "zq" + unique("secret")[7:]
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Refund?")
	reply := post(ct.agent, conv, map[string]any{"kind": "message", "body": "Your code is " + secret})
	h.clock.Advance(time.Second)
	cs.say(conv, "And now?")
	h.clock.Advance(time.Second)
	ct.aiHandles(conv)
	h.handOver(ct.ws, conv, "asked", "en")
	fake.script(func(string, ai.Request) (any, error) {
		return map[string]any{"summary": "The team gave the code " + secret + "."}, nil
	})
	h.runSummaries(ct.ws)
	if leaks := h.leaks(ct.ws, secret); leaks["messages"] != 2 || leaks["events"] == 0 {
		t.Fatalf("nothing to redact: %v", leaks)
	}
	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+reply+"/redact", nil)
	if left := h.leaks(ct.ws, secret); len(left) != 0 {
		t.Errorf("left after the redaction: %v", left)
	}
}
