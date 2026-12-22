package api_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

// paidAI answers every call with res and err, after wait when it is set.
type paidAI struct {
	*fakeAI
	mu    sync.Mutex
	res   ai.Result
	err   error
	wait  func(ctx context.Context)
	calls atomic.Int64
}

func (p *paidAI) Complete(ctx context.Context, _ ai.Cred, _ ai.Request) (ai.Result, error) {
	p.calls.Add(1)
	p.mu.Lock()
	res, err, wait := p.res, p.err, p.wait
	p.mu.Unlock()
	if wait != nil {
		wait(ctx)
	}
	return res, err
}

func (p *paidAI) answer(res ai.Result, err error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.res, p.err = res, err
}

func (p *paidAI) during(wait func(ctx context.Context)) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.wait = wait
}

// tenCents costs 100,000 micros at Claude's Stronger model, and aiTenCents reserves at most a little more.
var tenCents = ai.Result{JSON: []byte("{}"), Usage: ai.Usage{Output: 10_000}, PriceFactor: 100}

var aiTenCents = ai.Request{Model: ai.Stronger, Input: "x", MaxOutput: 10_000, Schema: map[string]any{"type": "object"}}

type aiBudgetTeam struct {
	team
	h    *harness
	fake *paidAI
	id   uuid.UUID
	most int64
}

func newAIBudgetTeam(t *testing.T, h *harness, fake *paidAI) aiBudgetTeam {
	t.Helper()
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
	most, err := ai.MaxCost(ai.Anthropic, aiTenCents, 100)
	if err != nil {
		t.Fatal(err)
	}
	b := aiBudgetTeam{team: tm, h: h, fake: fake, id: uuid.MustParse(tm.ws), most: most}
	b.exec("DELETE FROM ai_budgets WHERE workspace_id = $1")
	b.exec("DELETE FROM ai_usage_daily WHERE workspace_id = $1")
	return b
}

func newPaidAI() *paidAI { return &paidAI{fakeAI: newFakeAI(), res: tenCents} }

func paidHarness(t *testing.T, fake *paidAI) *harness {
	return newHarnessWith(t, func(d *api.Deps) { d.AI.Provider = fake })
}

func (b aiBudgetTeam) exec(query string) {
	b.h.t.Helper()
	if _, err := b.h.st.Pool.Exec(context.Background(), query, b.ws); err != nil {
		b.h.t.Fatal(err)
	}
}

func (b aiBudgetTeam) call(customer bool) error {
	inbox := uuid.MustParse(b.inbox)
	_, _, err := b.h.srv.CompleteAI(context.Background(), api.AICall{Workspace: b.id, Inbox: &inbox, Purpose: "answer", Customer: customer}, aiTenCents)
	return err
}

func (b aiBudgetTeam) budget(usd int) {
	b.h.t.Helper()
	b.owner.expect(http.StatusOK, "PATCH", "/v1/ai", map[string]any{"monthly_budget_usd": usd})
}

func (b aiBudgetTeam) spent() int64 {
	b.h.t.Helper()
	return int64(b.h.count("SELECT coalesce(sum(spent_micros), 0) FROM ai_budgets WHERE workspace_id = $1", b.ws))
}

func (b aiBudgetTeam) spending() map[string]any {
	b.h.t.Helper()
	s, _ := b.owner.expect(http.StatusOK, "GET", "/v1/ai", nil).body["spending"].(map[string]any)
	return s
}

// mails runs the queued budget mails and says how many the owner got so far with text in the subject.
func (b aiBudgetTeam) mails(subject string) int {
	b.h.t.Helper()
	for _, j := range b.h.jobs("ai_budget", b.ws) {
		var a api.AIBudgetArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			b.h.t.Fatal(err)
		}
		if err := b.h.srv.NotifyAIBudget(context.Background(), a); err != nil {
			b.h.t.Fatal(err)
		}
		b.h.dropJob(j.id)
	}
	n := 0
	for _, m := range b.h.mailsWith(personEmail(b.owner), "/settings/ai?workspace="+b.ws) {
		if strings.Contains(m.Subject, subject) {
			n++
		}
	}
	return n
}

func TestAIBudgetHoldsForCallsSideBySide(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	b := newAIBudgetTeam(t, h, fake)
	b.budget(1)

	const callers = 16
	fits := 1_000_000 / b.most
	release := make(chan struct{})
	fake.during(func(context.Context) { <-release })
	errs := make(chan error, callers)
	for range callers {
		go func() { errs <- b.call(false) }()
	}
	for range callers - int(fits) {
		if err := <-errs; !errors.Is(err, api.ErrAIPaused) {
			t.Errorf("a call above the budget: %v", err)
		}
	}
	if n := fake.calls.Load(); n != fits || b.spent() != fits*b.most {
		t.Errorf("%d calls hold %d, want %d calls of %d", n, b.spent(), fits, b.most)
	}
	close(release)
	for range fits {
		if err := <-errs; err != nil {
			t.Error(err)
		}
	}
	if b.spent() != fits*100_000 {
		t.Errorf("%d spent after %d calls of 100000", b.spent(), fits)
	}
	if n := h.count("SELECT count(*) FROM ai_usage_daily WHERE workspace_id = $1 AND inbox_id = $2 AND purpose = 'answer' AND model = 'claude-sonnet-5-6' AND calls = $3 AND output_tokens = $3 * 10000 AND cost_micros = $3 * 100000",
		b.ws, b.inbox, fits); n != 1 {
		t.Error("the day's usage does not match the calls")
	}
}

func TestAICallWithUnknownOutcomeStaysCounted(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	b := newAIBudgetTeam(t, h, fake)
	b.budget(10)

	want := int64(0)
	step := func(name string, res ai.Result, err error, cost int64) {
		t.Helper()
		fake.answer(res, err)
		if got := b.call(true); !errors.Is(got, err) {
			t.Errorf("%s: %v", name, got)
		}
		want += cost
		if b.spent() != want {
			t.Errorf("%s: %d spent, want %d", name, b.spent(), want)
		}
	}
	step("timeout", ai.Result{}, &ai.Error{Kind: ai.ErrDown, Uncertain: true}, b.most)
	step("refused key", ai.Result{}, &ai.Error{Kind: ai.ErrKey, Status: 401}, 0)
	step("busy", ai.Result{}, &ai.Error{Kind: ai.ErrBusy, Status: 429}, 0)
	step("cut", tenCents, &ai.Error{Kind: ai.ErrCut, Status: 200}, 100_000)
	step("refused answer", tenCents, &ai.Error{Kind: ai.ErrRefused, Status: 200}, 100_000)
	step("refused answer without usage", ai.Result{PriceFactor: 100}, &ai.Error{Kind: ai.ErrRefused, Status: 200}, b.most)
	step("refused request", ai.Result{}, &ai.Error{Kind: ai.ErrRefused, Status: 400}, 0)
	step("no usage", ai.Result{JSON: []byte("{}"), PriceFactor: 100}, nil, b.most)
	if day := int64(h.count("SELECT day_customer_micros FROM ai_budgets WHERE workspace_id = $1", b.ws)); day != want {
		t.Errorf("%d in the day's share, want %d", day, want)
	}

	ctx, cancel := context.WithCancel(context.Background())
	fake.answer(ai.Result{}, &ai.Error{Kind: ai.ErrDown, Uncertain: true})
	fake.during(func(context.Context) { cancel() })
	if _, _, err := h.srv.CompleteAI(ctx, api.AICall{Workspace: b.id, Purpose: "draft"}, aiTenCents); err == nil || b.spent() != want+b.most {
		t.Errorf("a call whose job was cancelled: %v, %d spent", err, b.spent())
	}
	want += b.most

	fake.during(func(context.Context) { panic("crash") })
	func() {
		defer func() { _ = recover() }()
		_ = b.call(false)
	}()
	if b.spent() != want+b.most {
		t.Errorf("a crash left %d spent, want %d", b.spent(), want+b.most)
	}

	fake.during(nil)
	fake.answer(ai.Result{Usage: ai.Usage{Output: 10_000}, PriceFactor: 110}, nil)
	if err := b.call(false); err != nil || b.spent() != want+b.most+110_000 {
		t.Errorf("a regional call: %v, %d spent", err, b.spent())
	}
	if n := h.count("SELECT price_factor FROM ai_connections WHERE workspace_id = $1", b.ws); n != 110 {
		t.Errorf("price factor %d kept", n)
	}
}

func TestAIBudgetWarnsStopsAndGoesOn(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	h.clock.Set(time.Date(2027, 3, 10, 12, 0, 0, 0, time.UTC))
	b := newAIBudgetTeam(t, h, fake)
	b.budget(1)
	const warned = "80%"
	expect := func(when, state string, spent float64, mails int) {
		t.Helper()
		if s := b.spending(); s["state"] != state || s["spent_usd"] != spent || s["month"] != h.clock.Now().UTC().Format("2006-01")+"-01" {
			t.Errorf("%s: %v, want %s and %v", when, s, state, spent)
		}
		if n := b.mails(warned); n != mails {
			t.Errorf("%s: %d warnings, want %d", when, n, mails)
		}
	}

	for range 7 {
		if err := b.call(false); err != nil {
			t.Fatal(err)
		}
	}
	expect("at 70%", "ok", 0.7, 0)
	if err := b.call(false); err != nil {
		t.Fatal(err)
	}
	expect("at 80%", "warning", 0.8, 1)
	for b.call(false) == nil {
	}
	calls := fake.calls.Load()
	if err := b.call(false); !errors.Is(err, api.ErrAIPaused) || fake.calls.Load() != calls {
		t.Errorf("a call above the budget: %v", err)
	}
	spent := float64(b.spent()) / 1e6
	expect("stopped", "spent", spent, 1)
	if s := b.agent.expect(http.StatusOK, "GET", "/v1/ai", nil); strings.Contains(string(s.raw), "spen") {
		t.Errorf("an agent reads %s", s.raw)
	}

	b.budget(2)
	expect("raised", "ok", spent, 1)
	if err := b.call(false); err != nil {
		t.Errorf("after raising the budget: %v", err)
	}
	b.budget(1)
	expect("lowered below what is spent", "spent", spent+0.1, 1)

	release := make(chan struct{})
	started := make(chan struct{})
	fake.during(func(context.Context) { close(started); <-release })
	b.budget(2)
	done := make(chan error)
	go func() { done <- b.call(true) }()
	<-started
	fake.during(nil)
	h.clock.Set(time.Date(2027, 4, 1, 0, 0, 1, 0, time.UTC))
	expect("new month", "ok", 0, 1)
	if err := b.call(true); err != nil {
		t.Errorf("in the new month: %v", err)
	}
	close(release)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	expect("a call of last month ended", "ok", 0.1, 1)
	if s := b.spending(); s["customer_day_spent_usd"] != 0.1 {
		t.Errorf("last month's call changed today's share: %v", s)
	}
	b.budget(1)
	for b.call(false) == nil {
	}
	if n := b.mails(warned); n != 2 {
		t.Errorf("%d warnings in two months", n)
	}
}

func TestAILoweredBudgetWarnsAtOnce(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	b := newAIBudgetTeam(t, h, fake)
	b.budget(10)
	for range 9 {
		if err := b.call(false); err != nil {
			t.Fatal(err)
		}
	}
	b.budget(2)
	if n := b.mails("80%"); n != 0 {
		t.Errorf("%d warnings at 45%%", n)
	}
	b.budget(1)
	if s, n := b.spending(), b.mails("80%"); s["state"] != "warning" || n != 1 {
		t.Errorf("lowered to 90%% spent: %v, %d warnings", s["state"], n)
	}
	b.budget(2)
	b.budget(1)
	if n := b.mails("80%"); n != 1 {
		t.Errorf("%d warnings in one month", n)
	}
}

func TestAIDailyShareOfCustomers(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	h.clock.Set(time.Date(2027, 3, 10, 12, 0, 0, 0, time.UTC))
	b := newAIBudgetTeam(t, h, fake)
	b.budget(5)
	const rests = "midnight"
	drain := func() (n int) {
		t.Helper()
		for {
			err := b.call(true)
			if errors.Is(err, api.ErrAIDayStopped) {
				return n
			}
			if err != nil {
				t.Fatal(err)
			}
			n++
		}
	}
	if n := drain(); n != 9 {
		t.Errorf("%d calls of 0.10 in a share of 1.00 that holds back %d for each", n, b.most)
	}
	drain()
	if s := b.spending(); s["state"] != "ok" || s["customer_day_limit_usd"] != 1.0 || s["customer_day_spent_usd"] != 0.9 || s["customer_rest_until"] != "2027-03-11T00:00:00Z" {
		t.Errorf("resting: %v", s)
	}
	if n := b.mails(rests); n != 1 {
		t.Errorf("%d mails for one day", n)
	}
	if err := b.call(false); err != nil {
		t.Errorf("what a member starts: %v", err)
	}

	b.budget(6)
	if s := b.spending(); s["customer_rest_until"] != nil {
		t.Errorf("after raising: %v", s)
	}
	if err := b.call(true); err != nil {
		t.Errorf("after raising the budget: %v", err)
	}
	h.clock.Advance(12 * time.Hour)
	if s := b.spending(); s["customer_day_spent_usd"] != 0.0 || s["customer_rest_until"] != nil {
		t.Errorf("the next day: %v", s)
	}
	if n := drain(); n != 11 {
		t.Errorf("%d calls the next day", n)
	}
	if n := b.mails(rests); n != 2 {
		t.Errorf("%d mails for two days", n)
	}
}

// What other calls hold while they run is given back, so a call they left no room for stops nobody for good.
func TestAIStopEndsWithTheCallsThatHeldTheRoom(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	h.clock.Set(time.Date(2027, 3, 10, 12, 0, 0, 0, time.UTC))
	b := newAIBudgetTeam(t, h, fake)
	b.budget(5)
	for range 8 {
		if err := b.call(true); err != nil {
			t.Fatal(err)
		}
	}
	fake.answer(ai.Result{}, &ai.Error{Kind: ai.ErrRefused, Status: 400})
	started, release, done := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	fake.during(func(context.Context) { close(started); <-release })
	go func() { done <- b.call(true) }()
	<-started
	fake.during(nil)
	if err := b.call(true); !errors.Is(err, api.ErrAIDayStopped) {
		t.Errorf("beside a call that holds the rest: %v", err)
	}
	if s := b.spending(); s["customer_rest_until"] == nil {
		t.Errorf("while it runs: %v", s)
	}
	close(release)
	if err := <-done; err == nil {
		t.Fatal("the held call was answered")
	}
	if s := b.spending(); s["customer_rest_until"] != nil {
		t.Errorf("after it gave the rest back: %v", s)
	}
	fake.answer(tenCents, nil)
	if err := b.call(true); err != nil {
		t.Errorf("after it gave the rest back: %v", err)
	}
}

func TestAIKeyTestsAreMetered(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	fake.found.Probe = ai.Result{Usage: ai.Usage{Input: 100, Output: 60}, PriceFactor: 100}
	h := paidHarness(t, fake)
	b := newAIBudgetTeam(t, h, fake)
	b.owner.expect(http.StatusOK, "POST", "/v1/ai/connection/test", nil)
	if n := h.count("SELECT count(*) FROM ai_usage_daily WHERE workspace_id = $1 AND purpose = 'test' AND inbox_id IS NULL AND calls = 1 AND cost_micros = 40", b.ws); n != 1 || b.spent() != 40 {
		t.Errorf("a test was counted as %d", b.spent())
	}
	b.owner.expect(http.StatusOK, "POST", "/v1/ai/connection/test", nil)
	if n := h.count("SELECT calls FROM ai_usage_daily WHERE workspace_id = $1", b.ws); n != 2 {
		t.Errorf("%d tests in one row", n)
	}

	b.exec("UPDATE ai_budgets SET spent_micros = 10000000 WHERE workspace_id = $1")
	tests := len(fake.fakeAI.calls())
	b.owner.expectProblem(http.StatusConflict, "ai_paused", "POST", "/v1/ai/connection/test", nil)
	b.owner.expectProblem(http.StatusConflict, "ai_paused", "PUT", "/v1/ai/connection", claudeKey(testAIKey2))
	b.exec("UPDATE ai_connections SET state = 'failing', last_error = 'key', last_error_at = now(), failing_since = checked_at WHERE workspace_id = $1")
	h.clock.Advance(30 * time.Minute)
	if h.runAITests(b.ws) != 1 || h.runAITests(b.ws) != 0 || len(fake.fakeAI.calls()) != tests {
		t.Error("a test above the budget reached the provider or is tried each minute")
	}

	b.owner.expect(http.StatusNoContent, "DELETE", "/v1/ai/connection", nil)
	if err := b.call(false); err == nil {
		t.Error("a call without a connection")
	}
	b.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey2))
	if s := b.spending(); s["state"] != "spent" || !errors.Is(b.call(false), api.ErrAIPaused) {
		t.Errorf("connecting again forgot the month: %v", s)
	}
}

func TestAISlotsKeepWorkspacesApart(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	busy, quiet := newAIBudgetTeam(t, h, fake), newAIBudgetTeam(t, h, fake)
	release := make(chan struct{})
	started := make(chan struct{}, 20)
	run := func(ws uuid.UUID, purpose string) error {
		return h.srv.InAISlot(context.Background(), ws, purpose, func(context.Context) error {
			started <- struct{}{}
			<-release
			return nil
		})
	}
	snoozed := func(err error) bool {
		s, ok := errors.AsType[*river.JobSnoozeError](err)
		return ok && s.Duration == 2*time.Second
	}

	const workers = 10
	results := make(chan error, workers+1)
	for i := range workers {
		go func() { results <- run(busy.id, []string{"answer", "draft", "summary"}[i%3]) }()
	}
	for range workers - 3 {
		if err := <-results; !snoozed(err) {
			t.Fatalf("a job without a slot: %v", err)
		}
	}
	go func() { results <- run(busy.id, "file") }()
	for range 4 {
		<-started
	}
	for _, purpose := range []string{"try", "question", "file"} {
		if err := run(busy.id, purpose); !snoozed(err) {
			t.Errorf("a second %s: %v", purpose, err)
		}
	}
	ran := false
	if err := h.srv.InAISlot(context.Background(), quiet.id, "answer", func(context.Context) error { ran = true; return quiet.call(true) }); err != nil || !ran {
		t.Errorf("a quiet workspace beside a flooded one: %v", err)
	}
	close(release)
	for range 4 {
		if err := <-results; err != nil {
			t.Error(err)
		}
	}
	if err := h.srv.InAISlot(context.Background(), busy.id, "answer", func(context.Context) error { return nil }); err != nil {
		t.Errorf("after the slots were given back: %v", err)
	}
}

func TestAISlotsTakenAtOnce(t *testing.T) {
	t.Parallel()
	h := paidHarness(t, newPaidAI())
	for range 30 {
		ws, begin, release, results := uuid.New(), make(chan struct{}), make(chan struct{}), make(chan error, 3)
		started := make(chan struct{}, 3)
		for range 3 {
			go func() {
				<-begin
				results <- h.srv.InAISlot(context.Background(), ws, "answer", func(context.Context) error {
					started <- struct{}{}
					<-release
					return nil
				})
			}()
		}
		close(begin)
		for range 3 {
			select {
			case <-started:
			case err := <-results:
				close(release)
				t.Fatalf("a job beside two others got no slot: %v", err)
			}
		}
		close(release)
		for range 3 {
			if err := <-results; err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestAIDatabaseErrorStartsNoCall(t *testing.T) {
	t.Parallel()
	fake := newPaidAI()
	h := paidHarness(t, fake)
	b := newAIBudgetTeam(t, h, fake)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, _, err := h.srv.CompleteAI(ctx, api.AICall{Workspace: b.id, Purpose: "answer"}, aiTenCents); err == nil || errors.Is(err, api.ErrAIPaused) {
		t.Errorf("a reservation that failed: %v", err)
	}
	broken := errors.New("no database")
	h.srv.BreakRateLimits(broken)
	if err := h.srv.InAISlot(context.Background(), b.id, "answer", func(context.Context) error { return b.call(true) }); !errors.Is(err, broken) {
		t.Errorf("a slot that could not be taken: %v", err)
	}
	if n := fake.calls.Load(); n != 0 {
		t.Errorf("%d paid calls", n)
	}
}
