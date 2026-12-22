package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

func (h *harness) exec(query string, args ...any) {
	h.t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), query, args...); err != nil {
		h.t.Fatal(err)
	}
}

// repeats has the stand-in repeat secret in every draft.
func repeats(fake *stepAI, secret string) {
	fake.script(func(string, ai.Request) (any, error) { return answers("You wrote "+secret+".", "1"), nil })
}

func draftID(c *client, conv string) string {
	c.h.t.Helper()
	d := aiDrafts(c, conv)
	if len(d) != 1 {
		c.h.t.Fatalf("%d drafts in %s", len(d), conv)
	}
	return d[0]["draft"].(map[string]any)["id"].(string)
}

func TestAIPrivacyRedaction(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h := newHarnessWith(t, func(d *api.Deps) {
		d.AI.Provider = fake
		d.Slack = api.SlackSettings{ClientID: "slack-client", ClientSecret: "slack-client-secret", SigningSecret: testSlackSecret, APIBase: "http://127.0.0.1:9/api/"}
		d.Webhooks.AllowPrivate = true
	})
	ct := newChatTeam(t, h, "async", true)
	ct.inbox = ct.chatInbox
	ct.connectAI()
	ct.aiDocument(ct.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(ct.ws)
	ct.aiMode(ct.channel, "drafts")
	rcv := newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"draft.created", "draft.updated", "draft.deleted"}})
	secret := "zq" + unique("secret")[7:]
	repeats(fake, secret)

	cs := ct.session(h, map[string]any{})
	conv := cs.start("Hello")
	h.runAIDrafts(ct.ws)
	before := draftID(ct.agent, conv)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+before, map[string]any{"body": "Kept words"})
	ct.agent.expect(http.StatusOK, "POST", "/v1/messages/"+before+"/send", nil)
	h.exec("UPDATE events SET payload = jsonb_set(payload, '{body}', '\"Kept words\"') WHERE workspace_id = $1 AND payload->>'id' = $2", ct.ws, before)

	h.clock.Advance(time.Second)
	cs.say(conv, "The order of "+secret)
	asked := messages(ct.owner, conv)
	msg := asked[len(asked)-1]["id"].(string)
	h.runAIDrafts(ct.ws)
	overtaken := draftID(ct.agent, conv)
	h.clock.Advance(time.Second)
	cs.say(conv, "Hello?")
	h.runAIDrafts(ct.ws)
	edited := draftID(ct.agent, conv)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+edited, map[string]any{"body": "Edited, " + secret})
	h.exec(`INSERT INTO messages (id, workspace_id, conversation_id, kind, author_type, author_ai, body, created_at)
		VALUES (gen_random_uuid(), $1, $2, 'note', 'bot', true, $3, $4)`, ct.ws, conv, "Summary: "+secret, h.clock.Now().Add(time.Second))
	h.exec(`INSERT INTO slack_posts (workspace_id, channel_id, ts, conversation_id, message_id, with_content, created_at)
		SELECT $1, 'C1', id::text, $2, id, true, now() FROM messages WHERE conversation_id = $2 AND author_ai`, ct.ws, conv)
	h.exec(`INSERT INTO idempotency_keys (workspace_id, caller_type, caller_id, key, method, path, body_sha256, status, body, created_at)
		SELECT $1, 'api_key', gen_random_uuid(), 'k-' || e.id, 'PATCH', '/v1/messages', '\x00', 200, convert_to(e.payload::text, 'UTF8'), now()
		FROM events e WHERE e.workspace_id = $1 AND e.type LIKE 'draft.%'`, ct.ws)
	h.runWebhooks(ct.ws)
	leaks := h.leaks(ct.ws, secret)
	for _, table := range []string{"messages", "events", "webhook_deliveries", "idempotency_keys"} {
		if leaks[table] == 0 {
			t.Fatalf("nothing to redact in %s: %v", table, leaks)
		}
	}
	posts := h.count("SELECT count(*) FROM slack_posts WHERE workspace_id = $1", ct.ws)
	newest := lastEvent(ct.owner)

	ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+msg+"/redact", nil)
	if left := h.leaks(ct.ws, secret); len(left) != 0 {
		t.Errorf("left after the redaction: %v", left)
	}
	if n := len(aiDrafts(ct.owner, conv)); n != 0 {
		t.Errorf("%d drafts left", n)
	}
	if posts != 2 || h.count("SELECT count(*) FROM slack_posts WHERE workspace_id = $1", ct.ws) != 0 || len(h.jobs("slack_scrub", ct.ws)) != 2 {
		t.Errorf("%d Slack posts, %d rewrites", posts, len(h.jobs("slack_scrub", ct.ws)))
	}
	gone := eventsOf(ct.owner, newest, "draft.deleted")
	if len(gone) != 1 || gone[0]["data"].(map[string]any)["id"] != edited || gone[0]["data"].(map[string]any)["body"] != "" || edited == overtaken {
		t.Errorf("announced %v", gone)
	}
	if n := len(eventsOf(ct.owner, newest, "message.redacted")); n != 2 {
		t.Errorf("%d messages redacted, want the customer's and the summary", n)
	}
	h.runWebhooks(ct.ws)
	if left := h.leaks(ct.ws, secret); len(left) != 0 {
		t.Errorf("left after the webhooks: %v", left)
	}
	if m := messageByID(ct.owner, conv, before); m == nil || m["body"] != "Kept words" {
		t.Errorf("a sent answer from before: %v", m)
	}
	if runs := aiRuns(ct.owner, conv); len(runs) != 3 || runs[0]["reply_message_id"] != nil {
		t.Errorf("runs %v", runs)
	}

	// A run that read the message before stores nothing, for the agent and for a member.
	for _, member := range []bool{false, true} {
		other := ct.session(h, map[string]any{}).start("About " + secret)
		if member {
			h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_answer'", ct.ws)
			ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+other+"/ai-draft", nil)
		}
		first := messages(ct.owner, other)[0]["id"].(string)
		fake.script(func(string, ai.Request) (any, error) {
			ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+first+"/redact", nil)
			return answers("You wrote "+secret+".", "1"), nil
		})
		h.runAIDrafts(ct.ws)
		if len(fake.requests()) != 1 || len(aiDrafts(ct.owner, other)) != 0 || len(aiRuns(ct.owner, other)) != 0 || len(h.leaks(ct.ws, secret)) != 0 {
			t.Errorf("redacted during a run (member %v): %d calls, leaks %v", member, len(fake.requests()), h.leaks(ct.ws, secret))
		}
	}
}

// A message redacted while a run waits to call again is in no later call.
func TestAIPrivacyRedactionBetweenCalls(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	secret := "zq" + unique("secret")[7:]
	for name, tc := range map[string]struct {
		run   func(conv string)
		later bool
	}{
		"customer": {run: func(string) { h.runAIDrafts(ct.ws) }},
		"member": {run: func(conv string) {
			h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_answer'", ct.ws)
			ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+conv+"/ai-draft", nil)
			h.runAIDrafts(ct.ws)
		}},
		"try": {run: func(conv string) { ct.try(map[string]any{"conversation_id": conv}) }, later: true},
		"summary": {run: func(conv string) {
			ct.aiHandles(conv)
			h.handOver(ct.ws, conv, "asked", "en")
			h.runSummaries(ct.ws)
		}, later: true},
	} {
		t.Run(name, func(t *testing.T) {
			cs := ct.session(h, map[string]any{})
			conv := cs.start("My code is " + secret)
			for _, text := range []string{"Hello?", "When is my refund coming?"} {
				h.clock.Advance(time.Second)
				cs.say(conv, text)
			}
			first := messages(ct.owner, conv)[0]["id"].(string)
			calls := 0
			fake.script(func(_ string, req ai.Request) (any, error) {
				if calls++; calls > 1 {
					if strings.Contains(req.Input, secret) {
						t.Errorf("call %d still has the redacted text", calls)
					}
					return nil, nil
				}
				if !strings.Contains(req.Input, secret) {
					t.Error("the message was not in the prompt")
				}
				ct.owner.expect(http.StatusOK, "POST", "/v1/messages/"+first+"/redact", nil)
				return nil, &ai.Error{Kind: ai.ErrBusy}
			})
			tc.run(conv)
			if calls == 0 || (calls > 1) != tc.later {
				t.Errorf("%d calls", calls)
			}
			fake.script(nil)
			h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1", ct.ws)
		})
	}
}

// Not parallel: retention runs over every workspace, with the clock a day ahead.
func TestAIPrivacyDeletion(t *testing.T) {
	fake := newStepAI()
	h, ct, doc := newAITeam(t, fake)
	start := func() (string, string) {
		t.Helper()
		cs := ct.session(h, map[string]any{})
		conv := cs.start("Refund?")
		h.runAIDrafts(ct.ws)
		draftID(ct.owner, conv)
		h.exec("UPDATE conversations SET ai_consent_at = now() WHERE id = $1", conv)
		return conv, cs.contactID
	}
	gone := func(how, conv string) {
		t.Helper()
		if n := h.count("SELECT (SELECT count(*) FROM ai_runs WHERE conversation_id = $1) + (SELECT count(*) FROM conversations WHERE id = $1)", conv); n != 0 {
			t.Errorf("%s: %d rows left", how, n)
		}
	}
	conv, contact := start()
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+contact, nil)
	gone("contact deletion", conv)
	conv, _ = start()
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
	h.exec("UPDATE conversations SET trashed_at = trashed_at - interval '31 days' WHERE id = $1", conv)
	if err := h.srv.PurgeTrash(context.Background(), time.Minute); err != nil {
		t.Fatal(err)
	}
	gone("trash purge", conv)
	conv, _ = start()
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"retention_days": 1})
	h.clock.Advance(26 * time.Hour)
	if err := h.srv.ApplyRetention(context.Background()); err != nil {
		t.Fatal(err)
	}
	gone("retention", conv)

	stored := func(keys ...string) {
		t.Helper()
		var queued string
		for _, j := range h.jobs("storage_delete", ct.ws) {
			queued += string(j.args)
		}
		for _, k := range keys {
			if !strings.Contains(queued, k) {
				t.Errorf("%s is not queued for deletion", k)
			}
		}
	}
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	other := ct.team
	other.inbox = second
	kept := other.aiDocument(ct.owner, "Other", "customers", "Other text.")
	h.exec("UPDATE ai_documents SET storage_key = 'ai/' || id WHERE workspace_id = $1", ct.ws)
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+ct.chatInbox, nil)
	stored("ai/" + doc)
	for _, j := range h.jobs("storage_delete", ct.ws) {
		if strings.Contains(string(j.args), "ai/"+kept) {
			t.Error("the file of another inbox is queued")
		}
	}
	name := ct.owner.expect(http.StatusOK, "GET", "/v1/workspace", nil).str("name")
	ct.owner.expect(http.StatusAccepted, "DELETE", "/v1/workspace", map[string]any{"name": name})
	if p, err := h.srv.PurgeWorkspace(context.Background(), uuid.MustParse(ct.ws), time.Minute); err != nil || !p.Done {
		t.Fatalf("purge %+v %v", p, err)
	}
	stored("ai/" + kept)
}

func TestAIPrivacyMergeMoveAndSplit(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	consent := func(conv string) bool {
		t.Helper()
		return h.count("SELECT count(*) FROM conversations WHERE id = $1 AND ai_consent_at IS NOT NULL", conv) == 1
	}
	for name, tc := range map[string]struct {
		agreed [2]bool
		empty  bool
		want   bool
	}{
		"both agreed":             {agreed: [2]bool{true, true}, want: true},
		"only the target":         {agreed: [2]bool{true, false}},
		"only the source":         {agreed: [2]bool{false, true}},
		"the source says nothing": {agreed: [2]bool{true, false}, empty: true, want: true},
	} {
		cs := ct.session(h, map[string]any{})
		target, source := cs.start("Refund?"), cs.start("Another refund?")
		h.runAIDrafts(ct.ws)
		kept, dropped := draftID(ct.agent, target), draftID(ct.agent, source)
		ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+dropped, map[string]any{"body": "Edited"})
		if tc.empty {
			h.exec("UPDATE messages SET kind = 'note', direction = NULL, author_type = 'member', author_contact_id = NULL WHERE conversation_id = $1 AND direction = 'in'", source)
		}
		for i, conv := range []string{target, source} {
			if tc.agreed[i] {
				h.exec("UPDATE conversations SET ai_consent_at = now() WHERE id = $1", conv)
			}
		}
		before := lastEvent(ct.owner)
		if r := mergeInto(ct.owner, target, source); r.status != http.StatusOK {
			t.Fatalf("%s: merge %d %s", name, r.status, r.raw)
		}
		if got := draftID(ct.agent, target); got != kept {
			t.Errorf("%s: draft %s, want the target's", name, got)
		}
		if gone := eventsOf(ct.owner, before, "draft.deleted"); len(gone) != 1 || gone[0]["data"].(map[string]any)["body"] != "" {
			t.Errorf("%s: announced %v", name, gone)
		}
		if n := len(aiRuns(ct.agent, target)); n != 2 {
			t.Errorf("%s: %d runs", name, n)
		}
		if consent(target) != tc.want {
			t.Errorf("%s: consent %v", name, consent(target))
		}
	}

	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	for _, edit := range []bool{false, true} {
		conv := ct.session(h, map[string]any{}).start("Refund?")
		h.runAIDrafts(ct.ws)
		id := draftID(ct.owner, conv)
		if edit {
			ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "Edited"})
		}
		before := lastEvent(ct.owner)
		ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
		gone := eventsOf(ct.owner, before, "draft.deleted")
		if len(aiDrafts(ct.owner, conv)) != 0 || len(gone) != 1 || gone[0]["data"].(map[string]any)["body"] != "" || len(aiRuns(ct.owner, conv)) != 1 {
			t.Errorf("moved (edited %v): %d drafts, announced %v", edit, len(aiDrafts(ct.owner, conv)), gone)
		}
	}

	cs := ct.session(h, map[string]any{})
	conv := cs.start("Hello")
	h.runAIDrafts(ct.ws)
	h.clock.Advance(time.Second)
	cs.say(conv, "Refund?")
	h.runAIDrafts(ct.ws)
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/messages/"+draftID(ct.owner, conv), map[string]any{"body": "Edited five days"})
	moved := messages(ct.owner, conv)[1]["id"].(string)
	split := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": moved})
	to := split.str("id")
	if runs := aiRuns(ct.owner, to); len(aiDrafts(ct.owner, conv)) != 0 || len(runs) != 1 || runs[0]["message_id"] != moved || len(aiRuns(ct.owner, conv)) != 1 {
		t.Errorf("split: %d drafts, runs %v", len(aiDrafts(ct.owner, conv)), runs)
	}
	if n := h.count("SELECT count(*) FROM events WHERE conversation_id = ANY($1) AND payload::text LIKE '%five days%'", []string{conv, to}); n != 0 {
		t.Errorf("%d events still hold a draft after the split", n)
	}

	// A split takes a requested run away; the next request must not come to the id of one that is left.
	again := cs.start("First")
	h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_answer'", ct.ws)
	ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+again+"/ai-draft", nil)
	h.runAIDrafts(ct.ws)
	h.clock.Advance(time.Second)
	cs.say(again, "Refund?")
	h.exec("DELETE FROM river_job WHERE args->>'workspace_id' = $1 AND kind = 'ai_answer'", ct.ws)
	ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+again+"/ai-draft", nil)
	h.runAIDrafts(ct.ws)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+again+"/split", map[string]any{"message_id": messages(ct.owner, again)[0]["id"]})
	ct.agent.expect(http.StatusAccepted, "POST", "/v1/conversations/"+again+"/ai-draft", nil)
	h.runAIDrafts(ct.ws)
	if len(aiDrafts(ct.owner, again)) != 1 || len(aiRuns(ct.owner, again)) != 2 {
		t.Errorf("a request after a split: %d drafts, %d runs", len(aiDrafts(ct.owner, again)), len(aiRuns(ct.owner, again)))
	}
}

func TestAIRunTitlesStayWithTheirInbox(t *testing.T) {
	t.Parallel()
	h, ct, doc := newAITeam(t, newStepAI())
	second := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	narrow, narrowID := ct.newAgent()
	ct.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+second+"/members/"+narrowID, nil)
	conv := ct.session(h, map[string]any{}).start("Refund?")
	h.runAIDrafts(ct.ws)
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
	source := func(run map[string]any) map[string]any { return run["sources"].([]any)[0].(map[string]any) }
	run := aiRuns(narrow, conv)[0]
	if s := source(run); s["title"] != nil || s["document_id"] != doc {
		t.Errorf("a member of the new inbox reads %v", s)
	}
	judged := narrow.expect(http.StatusOK, "PUT", "/v1/ai/runs/"+run["id"].(string)+"/verdict", map[string]any{"verdict": "right"})
	if s := source(judged.body); s["title"] != nil {
		t.Errorf("the verdict answers %v", s)
	}
	if s := source(aiRuns(ct.owner, conv)[0]); s["title"] != "Refunds" {
		t.Errorf("the owner reads %v", s)
	}
}

func TestAIDraftStoresInTheOrderOfAnInboxChange(t *testing.T) {
	t.Parallel()
	fake := newStepAI()
	h, ct, _ := newAITeam(t, fake)
	ctx := context.Background()
	conv := ct.session(h, map[string]any{}).start("Refund?")
	free := make(chan bool, 1)
	fake.script(func(string, ai.Request) (any, error) {
		tx, err := h.st.Pool.Begin(ctx)
		if err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", conv); err != nil {
			return nil, err
		}
		go func() {
			defer tx.Rollback(ctx)
			for waiting := false; !waiting; time.Sleep(5 * time.Millisecond) {
				if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
					break
				}
			}
			// What changes the inbox locks it first, then its conversations: it must wait for the draft before that.
			tag, err := h.st.Pool.Exec(ctx, "SELECT 1 FROM inboxes WHERE id = $1 FOR UPDATE SKIP LOCKED", ct.chatInbox)
			free <- err != nil || tag.RowsAffected() > 0
		}()
		return answers("Five days.", "1"), nil
	})
	h.runAIDrafts(ct.ws)
	if <-free {
		t.Error("the draft waits for its conversation without holding the inbox")
	}
	if len(aiDrafts(ct.owner, conv)) != 1 {
		t.Error("no draft stored")
	}
}
