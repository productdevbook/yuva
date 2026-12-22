package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

const (
	testAIKey  = "sk-ant-api03-first-secret-WXYZ"
	testAIKey2 = "sk-proj-second-secret-QRST"
)

type fakeAI struct {
	ai.Provider
	mu     sync.Mutex
	found  ai.Models
	err    error
	seen   []ai.Cred
	during func()
	// counted are the stable texts whose tokens were counted.
	counted []string
}

func newFakeAI() *fakeAI {
	return &fakeAI{found: ai.Models{Economy: true, Stronger: true, Probe: ai.Result{PriceFactor: 100}}}
}

func (f *fakeAI) Check(_ context.Context, cred ai.Cred) (ai.Models, error) {
	f.mu.Lock()
	f.seen = append(f.seen, cred)
	found, err, during := f.found, f.err, f.during
	f.during = nil
	f.mu.Unlock()
	if during != nil {
		during()
	}
	if err != nil {
		return ai.Models{}, err
	}
	return found, nil
}

func (f *fakeAI) CountTokens(_ context.Context, _ ai.Cred, _ ai.Choice, stable string) (int64, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.counted = append(f.counted, stable)
	if f.err != nil {
		return 0, f.err
	}
	return 4242, nil
}

func (f *fakeAI) fail(e *ai.Error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err = nil; e != nil {
		f.err = e
	}
}

func (f *fakeAI) calls() []ai.Cred {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]ai.Cred(nil), f.seen...)
}

func aiHarness(t *testing.T, fake *fakeAI, configure func(*api.Deps)) *harness {
	return newHarnessWith(t, func(d *api.Deps) {
		d.AI.Provider = fake
		if configure != nil {
			configure(d)
		}
	})
}

func claudeKey(key string) map[string]any { return map[string]any{"provider": "anthropic", "key": key} }

func aiConnection(c *client) map[string]any {
	c.h.t.Helper()
	conn, _ := c.expect(http.StatusOK, "GET", "/v1/ai", nil).body["connection"].(map[string]any)
	return conn
}

func (h *harness) runAITests(ws string) int {
	h.t.Helper()
	if err := h.srv.QueueAITests(context.Background()); err != nil {
		h.t.Fatal(err)
	}
	jobs := h.jobs("ai_test", ws)
	for _, j := range jobs {
		if err := h.srv.RetestAIKey(context.Background(), api.AITestArgs{WorkspaceID: uuid.MustParse(ws)}); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
	}
	return len(jobs)
}

func (h *harness) runAIMails(ws string) {
	h.t.Helper()
	for _, j := range h.jobs("ai_failing", ws) {
		var a api.AIFailingArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		if err := h.srv.NotifyAIFailing(context.Background(), a); err != nil {
			h.t.Fatal(err)
		}
		h.dropJob(j.id)
	}
}

func TestAIConnectReplaceAndDisconnect(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	var logs lockedBuffer
	h := aiHarness(t, fake, func(d *api.Deps) {
		d.Log = slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	})
	tm := newTeam(t, h)
	var replies strings.Builder
	call := func(status int, method, path string, body any) response {
		t.Helper()
		r := tm.owner.expect(status, method, path, body)
		fmt.Fprintln(&replies, string(r.raw))
		return r
	}

	if got := call(http.StatusOK, "GET", "/v1/ai", nil).body; got["connection"] != nil || got["monthly_budget_usd"] != nil || len(got["providers"].([]any)) != 2 {
		t.Fatalf("not connected: %v", got)
	}
	tm.owner.expectProblem(http.StatusConflict, "ai_not_connected", "POST", "/v1/ai/connection/test", nil)
	tm.owner.expectProblem(http.StatusConflict, "ai_not_connected", "DELETE", "/v1/ai/connection", nil)
	tm.owner.expectProblem(http.StatusConflict, "ai_not_connected", "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 20})

	out := call(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(" "+testAIKey+"\n")).body
	conn := out["connection"].(map[string]any)
	if conn["provider"] != "anthropic" || conn["key_hint"] != "WXYZ" || conn["state"] != "ok" || conn["region"] != nil || conn["connected_by_member_id"] != tm.ownerMemberID(t) ||
		len(conn["models"].([]any)) != 2 || out["monthly_budget_usd"] != float64(10) {
		t.Fatalf("connected: %v", out)
	}
	economy := out["providers"].([]any)[0].(map[string]any)["models"].([]any)[0].(map[string]any)
	for _, list := range []string{"passed_languages", "failed_languages"} {
		if _, ok := economy[list].([]any); !ok {
			t.Errorf("%s: %v", list, economy[list])
		}
	}
	if p := economy["prices"].(map[string]any); economy["id"] != "claude-haiku-5-5" || p["input"] != 0.1 || p["cache_read"] != 0.01 || p["cache_write"] != 0.125 || p["output"] != 0.5 {
		t.Fatalf("economy: %v", economy)
	}
	if got := fake.calls(); len(got) != 1 || got[0] != (ai.Cred{Provider: "anthropic", Region: "global", Key: testAIKey}) {
		t.Fatal("the provider was not asked with the key as given")
	}

	call(http.StatusOK, "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 25})
	call(http.StatusOK, "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 25})
	for _, v := range []int{0, 10001} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": v})
	}

	fake.fail(&ai.Error{Kind: ai.ErrKey, Status: 401})
	fmt.Fprintln(&replies, string(tm.owner.do("PUT", "/v1/ai/connection", map[string]any{"provider": "openai", "key": testAIKey2}).raw))
	if c := aiConnection(tm.owner); c["provider"] != "anthropic" || c["key_hint"] != "WXYZ" || c["state"] != "ok" {
		t.Fatalf("after a refused replacement: %v", c)
	}
	fake.fail(nil)
	call(http.StatusOK, "POST", "/v1/ai/connection/test", nil)
	if got := fake.calls(); got[len(got)-1].Key != testAIKey {
		t.Fatal("the working key is gone after a refused replacement")
	}

	fake.found.Stronger, fake.found.Probe.PriceFactor = false, 110
	out = call(http.StatusOK, "PUT", "/v1/ai/connection", map[string]any{"provider": "openai", "key": testAIKey2, "region": "eu"}).body
	if c := out["connection"].(map[string]any); c["provider"] != "openai" || c["region"] != "eu" || c["key_hint"] != "QRST" || len(c["models"].([]any)) != 1 || out["monthly_budget_usd"] != float64(25) {
		t.Fatalf("replaced: %v", out)
	}
	if n := h.count("SELECT price_factor FROM ai_connections WHERE workspace_id = $1", tm.ws); n != 110 {
		t.Fatalf("price factor %d", n)
	}
	for _, secret := range []string{testAIKey, testAIKey2} {
		if n := h.count("SELECT count(*) FROM ai_connections WHERE workspace_id = $1 AND position(convert_to($2, 'UTF8') IN sealed_key) > 0", tm.ws, secret); n != 0 {
			t.Fatal("the key is stored in the clear")
		}
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/connection", nil)
	if n := h.count("SELECT count(*) FROM ai_connections WHERE workspace_id = $1", tm.ws); n != 0 || aiConnection(tm.owner) != nil {
		t.Fatal("the connection is still there")
	}

	entries := auditLog(t, tm.owner, "")
	for action, want := range map[string]map[string]any{
		"ai.connected":      {"provider": "anthropic", "key_hint": "WXYZ"},
		"ai.budget_changed": {"from": float64(10), "to": float64(25)},
		"ai.key_replaced":   {"provider": "openai", "region": "eu", "key_hint": "QRST"},
		"ai.disconnected":   {"provider": "openai"},
	} {
		e := oneAudit(t, entries, action)
		if fmt.Sprint(detailsOf(e)) != fmt.Sprint(want) || targetOf(e)["type"] != "workspace" || targetOf(e)["id"] != tm.ws || actorOf(e)["member_id"] != tm.ownerMemberID(t) {
			t.Errorf("%s: %v", action, e)
		}
	}
	for _, secret := range []string{testAIKey, testAIKey2} {
		if strings.Contains(replies.String(), secret) || strings.Contains(logs.String(), secret) || strings.Contains(h.auditRows(tm.ws), secret) || len(h.leaks(tm.ws, secret)) != 0 {
			t.Error("a key got into an answer, the log, the audit log, an event or a job")
		}
	}
}

func TestAIKeyRefusals(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, nil)
	tm := newTeam(t, h)
	with := func(body map[string]any, extra ...any) map[string]any {
		for i := 0; i < len(extra); i += 2 {
			body[extra[i].(string)] = extra[i+1]
		}
		return body
	}
	openaiKey := func() map[string]any { return map[string]any{"provider": "openai", "key": testAIKey2} }
	for _, tc := range []struct {
		body   map[string]any
		err    *ai.Error
		status int
		code   string
		detail string
		asked  bool
	}{
		{with(claudeKey("k"), "provider", "gemini"), nil, 400, "validation_failed", "provider must be anthropic or openai", false},
		{claudeKey(" "), nil, 400, "validation_failed", "key must be 1 to 500 characters", false},
		{claudeKey(strings.Repeat("k", 501)), nil, 400, "validation_failed", "key must be 1 to 500 characters", false},
		{with(claudeKey(testAIKey), "region", "us"), nil, 400, "validation_failed", "region is only for openai", false},
		{with(openaiKey(), "region", "mars"), nil, 400, "validation_failed", "region must be global, us or eu", false},
		{with(openaiKey(), "provider_workspace_id", "wrkspc_1"), nil, 400, "validation_failed", "provider_workspace_id is only for anthropic", false},
		{claudeKey("sk-ant-admin01-x"), nil, 400, "ai_key_refused", "this is an admin key; create a normal API key", false},
		{claudeKey("sk-admin-x"), nil, 400, "ai_key_refused", "this is an admin key; create a normal API key", false},
		{with(openaiKey(), "key", "sk-ant-admin01-x"), nil, 400, "ai_key_refused", "this is an admin key; create a normal API key", false},
		{with(openaiKey(), "key", "sk-admin-x"), nil, 400, "ai_key_refused", "this is an admin key; create a normal API key", false},
		{claudeKey(testAIKey), &ai.Error{Kind: ai.ErrKey, Status: 401}, 400, "ai_key_refused", "the provider refused this key", true},
		{claudeKey(testAIKey), &ai.Error{Kind: ai.ErrKey, Status: 400, NeedsWorkspace: true}, 400, "ai_key_refused", "this key needs the Claude workspace id", true},
		{openaiKey(), &ai.Error{Kind: ai.ErrModel, Status: 404}, 400, "ai_key_refused", "this key has no access to gpt-6-luna", true},
		{claudeKey(testAIKey), &ai.Error{Kind: ai.ErrCredit, Status: 400}, 400, "ai_no_credit", "the key works but the account has no credit or reached its spend limit", true},
		{claudeKey(testAIKey), &ai.Error{Kind: ai.ErrBusy, Status: 429}, 502, "ai_provider_error", "the provider did not answer; try again", true},
		{claudeKey(testAIKey), &ai.Error{Kind: ai.ErrDown}, 502, "ai_provider_error", "the provider did not answer; try again", true},
	} {
		fake.fail(tc.err)
		before := len(fake.calls())
		r := tm.owner.do("PUT", "/v1/ai/connection", tc.body)
		if r.status != tc.status || r.body["code"] != tc.code || r.body["detail"] != tc.detail || len(fake.calls()) > before != tc.asked {
			t.Errorf("%s: %d %s", tc.detail, r.status, r.raw)
		}
		if needs := tc.err != nil && tc.err.NeedsWorkspace; needs != (r.body["field"] == "provider_workspace_id") {
			t.Errorf("%s: field %v", tc.detail, r.body["field"])
		}
	}
	if aiConnection(tm.owner) != nil {
		t.Fatal("a refused key was stored")
	}
	fake.fail(nil)
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", with(claudeKey(testAIKey), "provider_workspace_id", "wrkspc_1"))
	if c := aiConnection(tm.owner); c["provider_workspace_id"] != "wrkspc_1" || fake.calls()[len(fake.calls())-1].WorkspaceID != "wrkspc_1" {
		t.Fatalf("with a workspace id: %v", c)
	}
}

func TestAIConnectionRoles(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, nil)
	tm := newTeam(t, h)
	admin := newAdmin(tm)
	admin.expect(http.StatusOK, "PUT", "/v1/ai/connection", map[string]any{"provider": "anthropic", "key": testAIKey, "provider_workspace_id": "wrkspc_1"})
	admin.expect(http.StatusOK, "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 12})
	if c := aiConnection(admin); c["key_hint"] != "WXYZ" {
		t.Fatalf("an admin reads %v", c)
	}
	calls := len(fake.calls())

	writes := []struct {
		method, path string
		body         any
	}{
		{"PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 100}},
		{"PUT", "/v1/ai/connection", claudeKey(testAIKey2)},
		{"POST", "/v1/ai/connection/test", nil},
		{"DELETE", "/v1/ai/connection", nil},
	}
	key := tm.scopedKey(h, "inboxes:read", "inboxes:manage", "workspace:manage")
	token := h.client()
	token.bearer = h.oauthToken(tm.owner, tm.ws, "Member app", testOrigin, []string{"inboxes:read", "inboxes:manage"})
	for name, c := range map[string]*client{"agent": tm.agent, "key": key, "token": token} {
		r := c.expect(http.StatusOK, "GET", "/v1/ai", nil)
		if conn, _ := r.body["connection"].(map[string]any); conn["state"] != "ok" || conn["provider"] != "anthropic" {
			t.Errorf("%s reads %s", name, r.raw)
		}
		for _, hidden := range []string{"key_hint", "WXYZ", "provider_workspace_id", "wrkspc_1", "monthly_budget_usd", "prices"} {
			if strings.Contains(string(r.raw), hidden) {
				t.Errorf("%s reads %s", name, hidden)
			}
		}
		code := "member_session_required"
		if name == "agent" {
			code = "forbidden"
		}
		for _, w := range writes {
			c.expectProblem(http.StatusForbidden, code, w.method, w.path, w.body)
		}
	}
	mcpToken := h.client()
	mcpToken.bearer = h.oauthToken(tm.owner, tm.ws, "Assistant", testOrigin+"/mcp", []string{"inboxes:read", "inboxes:manage"})
	for _, w := range writes {
		if r := mcpToken.do(w.method, w.path, w.body); r.status != http.StatusUnauthorized && r.status != http.StatusForbidden {
			t.Errorf("an assistant's token: %s %s: %d", w.method, w.path, r.status)
		}
	}
	tm.scopedKey(h, "contacts:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/ai", nil)
	h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/ai", nil)

	other := newTeam(t, h)
	if aiConnection(other.owner) != nil {
		t.Error("another workspace sees the connection")
	}
	other.owner.expectProblem(http.StatusConflict, "ai_not_connected", "DELETE", "/v1/ai/connection", nil)
	other.owner.workspace = tm.ws
	for _, w := range append(writes, struct {
		method, path string
		body         any
	}{"GET", "/v1/ai", nil}) {
		other.owner.expectProblem(http.StatusForbidden, "not_a_member", w.method, w.path, w.body)
	}
	if c := aiConnection(admin); len(fake.calls()) != calls || c["key_hint"] != "WXYZ" {
		t.Errorf("a refused caller reached the provider or changed the connection: %v", c)
	}
}

func TestAIConnectionFailsAndRecovers(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, nil)
	tm := newTeam(t, h)
	admin := newAdmin(tm)
	admin.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"locale": "tr"})
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
	link := "/settings/ai?workspace=" + tm.ws
	mails := func(c *client) int { return len(h.mailsWith(personEmail(c), link)) }
	test := func(state string, lastError any) {
		t.Helper()
		c := tm.owner.expect(http.StatusOK, "POST", "/v1/ai/connection/test", nil).body["connection"].(map[string]any)
		failing := state == "failing"
		if c["state"] != state || c["last_error"] != lastError || (c["failing_since"] != nil) != failing || (c["last_error_at"] != nil) != failing {
			t.Fatalf("want %s %v: %v", state, lastError, c)
		}
	}

	fake.fail(&ai.Error{Kind: ai.ErrDown, Status: 500})
	tm.owner.expectProblem(http.StatusBadGateway, "ai_provider_error", "POST", "/v1/ai/connection/test", nil)
	if c := aiConnection(tm.owner); c["state"] != "ok" || h.runAITests(tm.ws) != 0 {
		t.Fatalf("a provider that is down made it %v", c)
	}

	for _, kind := range []ai.ErrorKind{ai.ErrKey, ai.ErrCredit, ai.ErrModel} {
		fake.fail(&ai.Error{Kind: kind, Status: 400})
		test("failing", string(kind))
	}
	if n := len(h.jobs("ai_failing", tm.ws)); n != 1 {
		t.Fatalf("%d mail jobs for one incident", n)
	}
	h.runAIMails(tm.ws)
	h.runAIMails(tm.ws)
	if mails(tm.owner) != 1 || mails(admin) != 1 || mails(tm.agent) != 0 {
		t.Fatalf("mails: owner %d, admin %d, agent %d", mails(tm.owner), mails(admin), mails(tm.agent))
	}
	if m := h.mailsWith(personEmail(admin), link)[0]; !strings.Contains(m.Subject, "yapay zekâ") || strings.Contains(m.Text, testAIKey) {
		t.Fatalf("mail: %q\n%s", m.Subject, m.Text)
	}

	h.clock.Advance(29 * time.Minute)
	if n := h.runAITests(tm.ws); n != 0 {
		t.Fatalf("%d tests before 30 minutes", n)
	}
	h.clock.Advance(time.Minute)
	if n := h.runAITests(tm.ws); n != 1 {
		t.Fatalf("%d tests after 30 minutes", n)
	}
	fake.fail(&ai.Error{Kind: ai.ErrDown})
	h.clock.Advance(30 * time.Minute)
	if n := h.runAITests(tm.ws); n != 1 || h.runAITests(tm.ws) != 0 || aiConnection(tm.owner)["state"] != "failing" {
		t.Fatalf("%d tests, or the provider's silence was not waited out", n)
	}
	fake.fail(nil)
	h.clock.Advance(30 * time.Minute)
	if n := h.runAITests(tm.ws); n != 1 || aiConnection(tm.owner)["state"] != "ok" {
		t.Fatalf("%d tests; the connection did not recover", n)
	}
	if h.clock.Advance(time.Hour); h.runAITests(tm.ws) != 0 {
		t.Fatal("a working connection was tested")
	}

	fake.fail(&ai.Error{Kind: ai.ErrCredit})
	test("failing", "credit")
	fake.fail(nil)
	test("ok", nil)
	h.runAIMails(tm.ws)
	if mails(tm.owner) != 1 {
		t.Fatal("a mail about an incident that was over")
	}

	fake.fail(&ai.Error{Kind: ai.ErrKey})
	test("failing", "key")
	h.runAIMails(tm.ws)
	if mails(tm.owner) != 2 {
		t.Fatal("no mail for a new incident")
	}
	h.clock.Advance(72*time.Hour - time.Minute)
	if n := h.runAITests(tm.ws); n != 1 {
		t.Fatalf("%d tests on the third day", n)
	}
	h.clock.Advance(time.Hour)
	if n := h.runAITests(tm.ws); n != 0 {
		t.Fatalf("%d tests after 3 days", n)
	}
	fake.fail(nil)
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
	if c := aiConnection(tm.owner); c["state"] != "ok" || c["last_error"] != nil {
		t.Fatalf("after a new key: %v", c)
	}
}

func TestAICheckOfAReplacedKeyIsDropped(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, nil)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
	fake.fail(&ai.Error{Kind: ai.ErrKey})
	fake.during = func() {
		fake.fail(nil)
		tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", map[string]any{"provider": "openai", "key": testAIKey2})
	}
	c := tm.owner.expect(http.StatusOK, "POST", "/v1/ai/connection/test", nil).body["connection"].(map[string]any)
	if c["provider"] != "openai" || c["state"] != "ok" || len(h.jobs("ai_failing", tm.ws)) != 0 {
		t.Fatalf("the old key's failure reached the new one: %v", c)
	}
}

func TestAIKeyTestsAreLimited(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, nil)
	tm := newTeam(t, h)
	admin := newAdmin(tm)
	second := h.bootstrap(personEmail(tm.owner), unique("ws")).WorkspaceID.String()
	tm.owner.workspace = tm.ws
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
	fake.fail(&ai.Error{Kind: ai.ErrKey, Status: 401})
	for i := range 28 {
		tm.owner.expectProblem(http.StatusBadRequest, "ai_key_refused", "PUT", "/v1/ai/connection", claudeKey(fmt.Sprintf("sk-ant-api03-%d", i)))
	}
	fake.fail(nil)
	tm.owner.expect(http.StatusOK, "POST", "/v1/ai/connection/test", nil)

	calls := len(fake.calls())
	refused := func(who string, c *client) {
		t.Helper()
		for _, r := range []response{c.do("PUT", "/v1/ai/connection", claudeKey(testAIKey2)), c.do("POST", "/v1/ai/connection/test", nil)} {
			if r.status != http.StatusTooManyRequests || r.str("code") != "rate_limited" || r.header.Get("Retry-After") == "" {
				t.Errorf("%s: %d %s", who, r.status, r.raw)
			}
		}
	}
	refused("the person", tm.owner)
	refused("another admin of the workspace", admin)
	tm.owner.workspace = second
	refused("the person in another workspace", tm.owner)
	tm.owner.workspace = tm.ws
	if n := len(fake.calls()); n != calls {
		t.Errorf("%d refused tests reached the provider", n-calls)
	}

	newTeam(t, h).owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
	h.clock.Advance(time.Hour)
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey2))
}

func TestAIOff(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, func(d *api.Deps) { d.AI.Off = true })
	tm := newTeam(t, h)
	key := tm.scopedKey(h, "inboxes:read")
	for _, c := range []*client{tm.owner, tm.agent, key} {
		c.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/ai", nil)
		c.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": 20})
		c.expectProblem(http.StatusNotFound, "not_found", "PUT", "/v1/ai/connection", claudeKey(testAIKey))
		c.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/ai/connection", nil)
		c.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/ai/connection/test", nil)
	}
	if len(fake.calls()) != 0 {
		t.Fatal("the provider was asked")
	}
}
