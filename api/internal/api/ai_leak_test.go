package api_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
)

func TestAIPromptsHoldNothingElse(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	ct := newChatTeam(t, h, "async", true)
	second, other := ct.team, newTeam(t, h)
	ct.inbox = ct.chatInbox
	ct.connectAI()
	ct.aiDocument(ct.owner, "Refunds", "customers", "A refund takes five days. KNOWN-TEXT")
	ct.aiDocument(ct.owner, "Refund margins", "team", "Refund TEAM-ONLY-TEXT")
	gone := ct.aiDocument(ct.owner, "Refund rules of last year", "customers", "Refund WITHDRAWN-TEXT")
	narrowed := ct.aiDocument(ct.owner, "Refund limits", "customers", "Refund NARROWED-TEXT")
	second.aiDocument(second.owner, "Refunds elsewhere", "customers", "Refund OTHER-INBOX-TEXT")
	other.aiDocument(other.owner, "Refunds of others", "customers", "Refund OTHER-WORKSPACE-TEXT")
	h.runAIIndex(ct.ws)
	h.runAIIndex(other.ws)

	cs := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "user-77", "name": "Zeynep Kaya", "email": "zeynep@example.com"}),
		"client_info": map[string]any{"platform": "ios", "device_model": "DEVICE-MODEL"}})
	conv := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{
		"body": "My refund for card 4111 1111 1111 1111 is late, answer to zeynep.kaya@example.com or TR33 0006 1005 1978 6457 8413 26", "client_id": unique("c"),
		"page_url": "https://shop.example/PAGE-ADDRESS", "page_title": "PAGE-TITLE",
	}).body["conversation"].(map[string]any)["id"].(string)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "refund INTERNAL-NOTE"})
	ct.say(ct.owner, conv, "Which order is it?")
	hidden := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "direction": "out", "body": "REDACTED-TEXT"}).str("id")
	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+hidden+"/redact", nil)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "direction": "out", "body": "DRAFT-TEXT", "draft": true})
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "The refund of last week", "client_id": unique("c")})
	ct.say(ct.owner, conv, "LATER-REPLY")
	cs.start("Another refund, OTHER-CONVERSATION")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"subject": "SUBJECT-LINE"})

	fake.script(nil)
	ask := func() {
		t.Helper()
		for _, body := range []map[string]any{
			{"conversation_id": conv}, {"question": "Is my refund on card 4111111111111111 sent to zeynep.kaya@example.com?"},
		} {
			if r := ct.try(body); r.body["outcome"] != "answer" {
				t.Fatalf("try: %s", r.raw)
			}
		}
	}
	ask()
	if !strings.Contains(prompts(fake), "WITHDRAWN-TEXT") {
		t.Fatal("the text to withdraw is not in the prompts before")
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/documents/"+gone, nil)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+narrowed, map[string]any{"audience": "team"})
	fake.script(nil)
	ask()
	whole := fake.requests()
	if len(whole) != 4 || !strings.Contains(prompts(fake), "[card number] sent to [e-mail]") {
		t.Fatalf("%d prompts with all of the knowledge: %s", len(whole), prompts(fake))
	}
	// The search reads the same passages: a try with a scripted first step that finds every refund text.
	for i := range 5 {
		ct.aiDocument(ct.owner, fmt.Sprintf("Guide %d", i), "customers", sentences(50, "settings"))
	}
	h.runAIIndex(ct.ws)
	fake.script(func(step string, _ ai.Request) (any, error) {
		switch step {
		case "understand":
			return map[string]any{"intent": "question", "language": "en", "question": "Where is the refund?",
				"concepts": []any{map[string]any{"forms": []string{"refund", "refunds"}}}, "picks": []any{map[string]any{"number": "1", "heading": ""}}}, nil
		case "answer":
			return answers("Five days.", "1"), nil
		}
		return checkPasses, nil
	})
	if r := ct.try(map[string]any{"conversation_id": conv, "model": "stronger"}); r.body["knowledge"] != "search" {
		t.Fatalf("search: %s", r.raw)
	}
	fake.mu.Lock()
	fake.asked = append(fake.asked, whole...)
	fake.mu.Unlock()

	all := prompts(fake)
	for _, want := range []string{"KNOWN-TEXT", "[card number]", "[e-mail]", "[IBAN]", "Which order is it?", "platform ios"} {
		if !strings.Contains(all, want) {
			t.Errorf("no prompt holds %q", want)
		}
	}
	for _, never := range []string{
		"TEAM-ONLY-TEXT", "Refund margins", "WITHDRAWN-TEXT", "NARROWED-TEXT", "OTHER-INBOX-TEXT", "OTHER-WORKSPACE-TEXT",
		"Zeynep", "zeynep", "user-77", "4111", "TR33", "DEVICE-MODEL", "PAGE-ADDRESS", "PAGE-TITLE", "INTERNAL-NOTE", "REDACTED-TEXT", "DRAFT-TEXT",
		"LATER-REPLY", "OTHER-CONVERSATION", "SUBJECT-LINE", ct.ws, conv, cs.contactID,
	} {
		if strings.Contains(all, never) {
			t.Errorf("a prompt holds %q", never)
		}
	}

	got, err := h.srv.AnswerAI(context.Background(), uuid.MustParse(ct.ws), uuid.MustParse(ct.inbox), false, true, "Where is my refund?")
	if err != nil || got.Outcome != "answer" {
		t.Fatalf("a draft: %+v, %v", got, err)
	}
	reqs := fake.requests()
	if last := reqs[len(reqs)-1]; stepOf(last) != "answer" || !strings.Contains(last.Stable+last.Input, "TEAM-ONLY-TEXT") {
		t.Error("a draft does not use what the team may read, or is checked")
	}
}

func prompts(f *stepAI) string {
	var b strings.Builder
	for _, r := range f.requests() {
		b.WriteString(r.Stable + "\n" + r.Input + "\n" + r.CacheKey + "\n")
	}
	return b.String()
}

func TestAIGate(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := stepHarness(t, fake)
	tm, other := newTeam(t, h), newTeam(t, h)
	for _, x := range []team{tm, other} {
		x.connectAI()
		x.aiDocument(x.owner, "Refunds", "customers", "A refund takes five days.")
		h.runAIIndex(x.ws)
	}
	second := tm
	second.inbox = tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	asks := func(x team, c *client) string {
		conv := x.conversation(c)
		x.scopedKey(h, "conversations:read", "messages:write").expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "direction": "in", "body": "Where is my refund?"})
		return conv
	}
	pm := tm.personalMailbox(h)
	mail := h.ingest(pm.address, []byte(fmt.Sprintf(attachmentMail, pm.address, newMessageID())), nil).str("conversation_id")
	// Spam marks the sender, so this conversation is somebody else's.
	spammer := tm
	spammer.contact = tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Spammer", "email": "spammer@example.com"}).str("id")
	trashed, spam, open := asks(tm, tm.owner), asks(spammer, tm.owner), asks(tm, tm.owner)
	tm.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+trashed, nil)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+spam, map[string]any{"spam": true})
	fake.script(nil)
	for name, conv := range map[string]string{
		"another workspace's": asks(other, other.owner), "another inbox's": asks(second, tm.owner), "a personal": mail,
		"a trashed": trashed, "a spam": spam, "no": uuid.New().String(),
	} {
		r := tm.owner.do("POST", tm.aiPath("/try"), map[string]any{"conversation_id": conv})
		if r.status != http.StatusNotFound || r.body["code"] != "not_found" {
			t.Errorf("%s conversation: %d %s", name, r.status, r.raw)
		}
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", tm.aiPath("/try"), map[string]any{"conversation_id": tm.conversation(tm.owner)})
	blank := asks(tm, tm.owner)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE messages SET body = $2 WHERE conversation_id = $1", blank, "\u00a0"); err != nil {
		t.Fatal(err)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", tm.aiPath("/try"), map[string]any{"conversation_id": blank})
	tm.owner.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"ask_consent": true})
	tm.owner.expectProblem(http.StatusConflict, "ai_consent_missing", "POST", tm.aiPath("/try"), map[string]any{"conversation_id": open})
	if n := len(fake.requests()); n != 0 {
		t.Fatalf("%d calls for conversations no model may read", n)
	}
	if r := tm.try(map[string]any{"question": "Where is my refund?"}); r.body["outcome"] != "answer" {
		t.Errorf("a typed question needs no consent: %s", r.raw)
	}
	tm.owner.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"ask_consent": false})

	fake.script(func(step string, _ ai.Request) (any, error) {
		tm.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+open, nil)
		return answers("Five days.", "1"), nil
	})
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "POST", tm.aiPath("/try"), map[string]any{"conversation_id": open})
	if n := len(fake.requests()); n != 1 {
		t.Errorf("%d calls, the check read a conversation that was trashed meanwhile", n)
	}
}
