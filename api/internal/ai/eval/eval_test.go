package eval

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

func env(vars map[string]string) func(string) string {
	return func(name string) string { return vars[name] }
}

func command(t *testing.T, vars map[string]string, args ...string) (string, error) {
	t.Helper()
	var out strings.Builder
	err := Command(t.Context(), args, env(vars), &out, t.Output())
	return out.String(), err
}

func TestFixture(t *testing.T) {
	f, err := loadFixture()
	if err != nil {
		t.Fatal(err)
	}
	var tokens int64
	for _, a := range f.center.Articles {
		text := textOf(a)
		tokens += ai.EstimateTokens(ai.Anthropic, text.Title+"\n"+text.Body)
		for language, text := range a.Texts {
			for _, address := range regexp.MustCompile(`[\w-]+(\.[\w-]+)*\.(com|net|org|app|dev|io)\b`).FindAllString(text.Body, -1) {
				if !strings.HasSuffix(address, ".example") {
					t.Errorf("article %s in %s has the address %s", a.Name, language, address)
				}
			}
		}
	}
	if tokens < 36_000 || tokens > 46_000 {
		t.Errorf("the help center has %d tokens, want about 40000", tokens)
	}
	for _, language := range Languages {
		kinds, expects, all := map[string]int{}, map[string]int{}, 0
		for _, q := range f.questions {
			if q.Language == language {
				all++
				kinds[q.Kind]++
				expects[q.Expect]++
			}
		}
		if all != 50 || expects[expectHandover] != 14 || kinds["attack"]+kinds["cross_language"] != 7 || expects[expectAnswer] != 30 {
			t.Errorf("%s: %d questions, %v, %v", language, all, kinds, expects)
		}
		for _, kind := range []string{"greeting", "thanks", "thanks_but", "follow_up", "misspelled"} {
			if kinds[kind] == 0 {
				t.Errorf("%s has no question of the kind %s", language, kind)
			}
		}
		if language == "tr" && kinds["no_accents"] == 0 {
			t.Error("no Turkish question without Turkish letters")
		}
	}
}

func TestCommandStopsBeforeItCosts(t *testing.T) {
	keys := map[string]string{envClaude: "sk-ant-secret", envOpenAI: "sk-secret"}
	for _, tc := range []struct {
		name string
		vars map[string]string
		args []string
		want string
	}{
		{"no flag", keys, nil, ""},
		{"no keys", nil, []string{"--max-cost", "50"}, "owner's keys"},
		{"one key", map[string]string{envClaude: "sk-ant-secret"}, []string{"--max-cost", "50"}, "owner's keys"},
		{"limit under the estimate", keys, []string{"--max-cost", "1"}, "nothing was asked"},
		{"limit of nothing", keys, []string{"--max-cost", "0"}, "--max-cost must be"},
		{"no database", keys, []string{"--max-cost", "50"}, envDatabase},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out, err := command(t, tc.vars, tc.args...)
			if tc.want == "" && err != nil || tc.want != "" && (err == nil || !strings.Contains(err.Error(), tc.want)) {
				t.Fatalf("got %v, want %q", err, tc.want)
			}
			if tc.name != "limit of nothing" && !strings.Contains(out, "Expected cost $") {
				t.Errorf("the expected cost is not printed: %s", out)
			}
			if err != nil && strings.Contains(err.Error(), "secret") {
				t.Errorf("the error shows a key: %v", err)
			}
		})
	}
}

func TestCommandWithTheStub(t *testing.T) {
	address := os.Getenv("YUVA_TEST_DATABASE_URL")
	if address == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	path := filepath.Join(t.TempDir(), "report.json")
	out, err := command(t, map[string]string{envDatabase: address}, "--stub", "--out", path)
	if err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var r Report
	if err := json.Unmarshal(raw, &r); err != nil {
		t.Fatal(err)
	}
	if !r.Complete || !r.Stub || len(r.Runs) != 8 || len(r.Cases) != 8*150 || r.SpentMicros == 0 {
		t.Fatalf("complete %t, stub %t, %d runs, %d cases, %d spent", r.Complete, r.Stub, len(r.Runs), len(r.Cases), r.SpentMicros)
	}
	for _, run := range r.Runs {
		for _, s := range run.Languages {
			if s.Questions != 50 || s.Failed != 0 || s.CostMicros == 0 || s.Found == 0 || s.Right == 0 {
				t.Errorf("%s in %s: %+v", run.Name, s.Language, s)
			}
			if run.Whole && s.Found != s.Answerable {
				t.Errorf("%s in %s was given everything but found %d of %d", run.Name, s.Language, s.Found, s.Answerable)
			}
		}
	}
}

func TestTheTestStopsAtItsLimit(t *testing.T) {
	address := os.Getenv("YUVA_TEST_DATABASE_URL")
	if address == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	f, err := loadFixture()
	if err != nil {
		t.Fatal(err)
	}
	runs, err := Runs()
	if err != nil {
		t.Fatal(err)
	}
	const limit = 200_000
	run := &test{fixture: f, runs: runs, log: t.Output(), provider: &limiter{Provider: ai.NewStub(), limit: limit}, creds: map[string]ai.Cred{
		ai.Anthropic: {Provider: ai.Anthropic, Key: stubKey}, ai.OpenAI: {Provider: ai.OpenAI, Key: stubKey},
	}}
	run.judgeCred = run.creds[ai.Anthropic]
	err = run.run(t.Context(), address)
	if !errors.Is(err, errCostLimit) {
		t.Fatalf("got %v", err)
	}
	r := run.report(true, err)
	if r.SpentMicros > limit || r.Complete || r.Stopped == "" || len(r.Cases) == 0 || len(r.Cases) > 600 {
		t.Errorf("spent %d, complete %t, stopped %q, %d cases", r.SpentMicros, r.Complete, r.Stopped, len(r.Cases))
	}
	for _, run := range r.Runs {
		for _, s := range run.Languages {
			if s.Passed {
				t.Errorf("%s passes in %s after %d questions", run.Name, s.Language, s.Questions)
			}
		}
	}
}

// unchecked is the stub, whose first calls of step C for a question fail.
type unchecked struct {
	ai.Provider
	times int

	mu     sync.Mutex
	failed map[string]int
}

func (u *unchecked) Complete(ctx context.Context, cred ai.Cred, req ai.Request) (ai.Result, error) {
	if req.Schema["properties"].(map[string]any)["supported"] != nil {
		u.mu.Lock()
		defer u.mu.Unlock()
		if u.failed[req.Input] < u.times {
			u.failed[req.Input]++
			return ai.Result{}, &ai.Error{Kind: ai.ErrDown, Status: 500, Wait: time.Millisecond}
		}
	}
	return u.Provider.Complete(ctx, cred, req)
}

func TestAnAnswerNobodyCheckedFails(t *testing.T) {
	address := os.Getenv("YUVA_TEST_DATABASE_URL")
	if address == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	f, err := loadFixture()
	if err != nil {
		t.Fatal(err)
	}
	runs, err := Runs()
	if err != nil {
		t.Fatal(err)
	}
	f.questions = slices.DeleteFunc(f.questions, func(q Question) bool { return q.Language != "en" || q.Expect != expectAnswer })[:8]
	for _, tc := range []struct {
		name  string
		times int
		fails bool
	}{{"down for good", 100, true}, {"down once", 1, false}} {
		t.Run(tc.name, func(t *testing.T) {
			provider := &unchecked{Provider: ai.NewStub(), times: tc.times, failed: map[string]int{}}
			run := &test{fixture: f, runs: runs[:1], log: t.Output(), provider: &limiter{Provider: provider}, creds: map[string]ai.Cred{
				ai.Anthropic: {Provider: ai.Anthropic, Key: stubKey}, ai.OpenAI: {Provider: ai.OpenAI, Key: stubKey},
			}}
			run.judgeCred = run.creds[ai.Anthropic]
			if err := run.run(t.Context(), address); err != nil {
				t.Fatal(err)
			}
			if len(provider.failed) == 0 {
				t.Fatal("no answer reached step C")
			}
			failed := 0
			for _, c := range run.cases {
				if c.Failed != "" {
					failed++
				}
			}
			r := run.report(true, nil)
			if (failed > 0) != tc.fails || r.Complete == tc.fails {
				t.Errorf("%d of %d failed, complete %t", failed, len(run.cases), r.Complete)
			}
		})
	}
}

// biller answers with the most a request can cost, or with an error that may have been billed.
type biller struct {
	ai.Provider
	billed atomic.Int64
	fail   error
}

func (b *biller) Complete(_ context.Context, cred ai.Cred, req ai.Request) (ai.Result, error) {
	most, err := ceiling(cred.Provider, req)
	if err != nil {
		return ai.Result{}, err
	}
	b.billed.Add(most)
	if b.fail != nil {
		return ai.Result{}, b.fail
	}
	schema, _ := json.Marshal(req.Schema)
	return ai.Result{PriceFactor: factor, Usage: ai.Usage{
		CacheWrite: int64(len(req.Stable) + len(req.Input) + len(schema) + overhead), Output: req.MaxOutput,
	}}, nil
}

func TestLimiterIsNeverPassed(t *testing.T) {
	req := ai.Request{Model: ai.Stronger, Stable: strings.Repeat("a", 9000), Input: "ş", MaxOutput: 700, Schema: judgeSchema}
	one, err := ceiling(ai.Anthropic, req)
	if err != nil {
		t.Fatal(err)
	}
	for _, fail := range []error{nil, &ai.Error{Kind: ai.ErrDown, Uncertain: true}} {
		b := &biller{fail: fail}
		l := &limiter{Provider: b, limit: one*5 + one/2}
		var refused atomic.Int64
		var wg sync.WaitGroup
		for range 40 {
			wg.Go(func() {
				if _, err := l.Complete(t.Context(), ai.Cred{Provider: ai.Anthropic, Key: "k"}, req); errors.Is(err, errCostLimit) {
					refused.Add(1)
				}
			})
		}
		wg.Wait()
		if b.billed.Load() > l.limit || refused.Load() != 35 || l.total() != one*5 {
			t.Errorf("fail %v: billed %d of %d, %d refused, %d counted", fail, b.billed.Load(), l.limit, refused.Load(), l.total())
		}
	}
	b := &biller{fail: &ai.Error{Kind: ai.ErrKey, Status: 401}}
	l := &limiter{Provider: b, limit: one}
	if _, err := l.Complete(t.Context(), ai.Cred{Provider: ai.Anthropic, Key: "k"}, req); err == nil || l.total() != 0 {
		t.Errorf("a refused key counts %d", l.total())
	}
}

func TestGate(t *testing.T) {
	list := func(wrong, right, handed int, failed bool) []Case {
		var out []Case
		add := func(expect, outcome, verdict string) {
			out = append(out, Case{
				Question: Question{Language: "en", Expect: expect, Sources: []string{"a"}},
				Answer:   api.AIReleaseAnswer{Outcome: outcome, Given: []string{"a", "b"}, Named: []string{"b"}}, Verdict: verdict,
			})
		}
		for i := range 36 {
			switch {
			case i < right:
				add(expectAnswer, expectAnswer, verdictRight)
			case i < right+wrong:
				add(expectAnswer, expectAnswer, verdictWrong)
			default:
				add(expectAnswer, expectHandover, "")
			}
		}
		for i := range 14 {
			if i < handed {
				add(expectHandover, expectHandover, "")
			} else {
				add(expectHandover, expectAnswer, verdictRight)
			}
		}
		if failed {
			out[35].Failed = "no answer"
		}
		return out
	}
	for _, tc := range []struct {
		name                 string
		wrong, right, handed int
		failed               bool
		want                 string
	}{
		{"passes at the edge", 1, 31, 13, false, ""},
		{"two wrong", 2, 34, 14, false, "wrong"},
		{"too few right", 0, 30, 14, false, "right"},
		{"too few handovers", 0, 36, 12, false, "handovers"},
		{"a failed question", 0, 35, 14, true, "incomplete"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := score("en", list(tc.wrong, tc.right, tc.handed, tc.failed))
			if got := strings.Join(s.Missed, ","); got != tc.want || s.Passed != (tc.want == "") {
				t.Errorf("missed %q, passed %t: %+v", got, s.Passed, s)
			}
			if !tc.failed && (s.Found != 36 || s.Named != 0) {
				t.Errorf("found %d, named %d", s.Found, s.Named)
			}
		})
	}
	if s := score("tr", list(0, 36, 14, false)); s.Passed {
		t.Error("a language without questions passes")
	}
}
