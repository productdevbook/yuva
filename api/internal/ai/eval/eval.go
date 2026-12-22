// Package eval is the release test of the AI agent: 150 questions in three languages to an invented help center,
// answered by the real pipeline with every model a team can choose.
package eval

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/url"
	"os"
	"sync"
	"time"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/secret"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	envDatabase  = "YUVA_DATABASE_URL"
	envClaude    = "YUVA_AI_TEST_CLAUDE_KEY"
	envWorkspace = "YUVA_AI_TEST_CLAUDE_WORKSPACE"
	envOpenAI    = "YUVA_AI_TEST_OPENAI_KEY"

	micros   = 1_000_000
	atOnce   = 4
	stubKey  = "stub"
	dropTime = time.Minute
)

// Run is a model with a way to the knowledge.
type Run struct {
	Name     string    `json:"name"`
	Provider string    `json:"provider"`
	Model    ai.Choice `json:"model"`
	Whole    bool      `json:"whole"`
	Think    bool      `json:"think"`
}

// Runs are the ones a release is decided on.
func Runs() ([]Run, error) {
	var out []Run
	for _, r := range []Run{
		{Provider: ai.Anthropic, Model: ai.Economy},
		{Provider: ai.Anthropic, Model: ai.Economy, Whole: true},
		{Provider: ai.Anthropic, Model: ai.Economy, Think: true},
		{Provider: ai.Anthropic, Model: ai.Economy, Think: true, Whole: true},
		{Provider: ai.Anthropic, Model: ai.Stronger},
		{Provider: ai.OpenAI, Model: ai.Economy},
		{Provider: ai.OpenAI, Model: ai.Economy, Whole: true},
		{Provider: ai.OpenAI, Model: ai.Stronger},
	} {
		m, err := ai.ModelOf(r.Provider, r.Model)
		if err != nil {
			return nil, err
		}
		r.Name = m.ID
		if r.Think {
			r.Name += " thinking low"
		}
		if r.Whole {
			r.Name += ", whole"
		} else {
			r.Name += ", search"
		}
		out = append(out, r)
	}
	return out, nil
}

type test struct {
	fixture   fixture
	runs      []Run
	provider  *limiter
	judgeCred ai.Cred
	creds     map[string]ai.Cred
	log       io.Writer

	mu    sync.Mutex
	cases []Case
}

const usageText = `usage: ai-release-test [--stub | --max-cost <dollars>] [--out <file>]

Prints what the test is expected to cost. It goes on only with one of the two:
  --max-cost  asks the real models and stops before a call that could pass this many dollars.
              Needs YUVA_AI_TEST_CLAUDE_KEY and YUVA_AI_TEST_OPENAI_KEY, and YUVA_AI_TEST_CLAUDE_WORKSPACE
              for a Claude key of a whole organization.
  --stub      asks the built-in stub: no key, no cost, no verdict on any model.
YUVA_DATABASE_URL names a Postgres server where the test may make a database of its own, which it drops at the end.

`

// Command is the ai-release-test command. It returns an error when the test did not start or did not finish.
func Command(ctx context.Context, args []string, getenv func(string) string, stdout, stderr io.Writer) error {
	fs := flag.NewFlagSet("ai-release-test", flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.Usage = func() {
		fmt.Fprint(stderr, usageText)
		fs.PrintDefaults()
	}
	stub := fs.Bool("stub", false, "ask the stub instead of the models")
	maxCost := fs.Float64("max-cost", 0, "the most the test may cost, in dollars")
	out := fs.String("out", "", "write every question with its answer and verdict to this JSON file")
	if err := fs.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if fs.NArg() > 0 {
		return fmt.Errorf("unexpected argument %q", fs.Arg(0))
	}
	limited := false
	fs.Visit(func(f *flag.Flag) { limited = limited || f.Name == "max-cost" })
	if limited && (math.IsNaN(*maxCost) || *maxCost*micros < 1 || *maxCost > 10_000) {
		return errors.New("--max-cost must be more than 0 and at most 10000 dollars")
	}

	f, err := loadFixture()
	if err != nil {
		return err
	}
	runs, err := Runs()
	if err != nil {
		return err
	}
	answers, judging, err := f.estimate(runs, ai.Anthropic)
	if err != nil {
		return err
	}
	fmt.Fprintf(stdout, "%d questions, %d runs: %d answers. Expected cost %s for the answers and %s for judging them, %s in all (prices of %s, tokens counted rather high).\n",
		len(f.questions), len(runs), len(f.questions)*len(runs), dollars(answers), dollars(judging), dollars(answers+judging), ai.PricesRead)
	if !*stub && !limited {
		fmt.Fprintln(stdout, "Nothing was asked. Start it with --max-cost <dollars>, or with --stub for a run without models.")
		return nil
	}

	t := &test{fixture: f, runs: runs, log: stderr, provider: &limiter{limit: int64(*maxCost * micros)}, creds: map[string]ai.Cred{}}
	if *stub {
		t.provider.Provider = ai.NewStub()
		for _, p := range []string{ai.Anthropic, ai.OpenAI} {
			t.creds[p] = ai.Cred{Provider: p, Key: stubKey}
		}
	} else {
		t.provider.Provider = ai.New(false)
		t.creds[ai.Anthropic] = ai.Cred{Provider: ai.Anthropic, Key: getenv(envClaude), WorkspaceID: getenv(envWorkspace)}
		t.creds[ai.OpenAI] = ai.Cred{Provider: ai.OpenAI, Key: getenv(envOpenAI)}
		if t.creds[ai.Anthropic].Key == "" || t.creds[ai.OpenAI].Key == "" {
			return fmt.Errorf("the real models need the owner's keys in %s and %s", envClaude, envOpenAI)
		}
	}
	if limited && answers+judging > t.provider.limit {
		return fmt.Errorf("the expected cost %s is over --max-cost %s: nothing was asked", dollars(answers+judging), dollars(t.provider.limit))
	}
	t.judgeCred = t.creds[ai.Anthropic]
	if getenv(envDatabase) == "" {
		return fmt.Errorf("%s is not set", envDatabase)
	}
	var file *os.File
	if *out != "" {
		// Opened first, so a wrong path is found before the money is spent.
		if file, err = os.OpenFile(*out, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600); err != nil {
			return err
		}
		defer file.Close()
	}
	runErr := t.run(ctx, getenv(envDatabase))
	report := t.report(*stub, runErr)
	report.print(stdout)
	if file != nil {
		enc := json.NewEncoder(file)
		enc.SetIndent("", "  ")
		enc.SetEscapeHTML(false)
		if err := enc.Encode(report); err != nil {
			return errors.Join(runErr, err)
		}
	}
	if runErr == nil && !report.Complete {
		runErr = errors.New("some questions got no answer or no verdict, so the test is not complete")
	}
	return runErr
}

func dollars(m int64) string { return fmt.Sprintf("$%.2f", float64(m)/micros) }

func (t *test) run(ctx context.Context, databaseURL string) error {
	for _, provider := range []string{ai.Anthropic, ai.OpenAI} {
		found, err := t.provider.Check(ctx, t.creds[provider])
		if err != nil {
			return fmt.Errorf("the key of %s: %w", provider, err)
		}
		if !found.Economy || !found.Stronger {
			return fmt.Errorf("the key of %s has no access to both of its models", provider)
		}
	}
	st, drop, err := ownDatabase(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer drop()
	srv, err := server(st, t.provider)
	if err != nil {
		return err
	}
	ctx, stop := context.WithCancelCause(ctx)
	defer stop(nil)
	var wg sync.WaitGroup
	for provider, cred := range t.creds {
		wg.Go(func() {
			if err := t.runProvider(ctx, srv, provider, cred); err != nil {
				stop(err)
			}
		})
	}
	wg.Wait()
	return context.Cause(ctx)
}

func (t *test) runProvider(ctx context.Context, srv *api.Server, provider string, cred ai.Cred) error {
	inbox, err := srv.SetUpAIRelease(ctx, cred, t.fixture.center)
	if err != nil {
		return fmt.Errorf("set up %s: %w", provider, err)
	}
	fmt.Fprintf(t.log, "%s: the agent knows %d passages, %d tokens\n", provider, inbox.Passages, inbox.KnownTokens)
	for _, run := range t.runs {
		if run.Provider != provider {
			continue
		}
		// The first question goes alone, so the others find its texts in the provider's cache.
		if err := t.ask(ctx, inbox, run, t.fixture.questions[0]); err != nil {
			return err
		}
		if err := t.askAll(ctx, inbox, run, t.fixture.questions[1:]); err != nil {
			return err
		}
		fmt.Fprintf(t.log, "%s: done, %s spent so far\n", run.Name, dollars(t.provider.total()))
	}
	return nil
}

func (t *test) askAll(ctx context.Context, inbox *api.AIReleaseInbox, run Run, questions []Question) error {
	ctx, stop := context.WithCancelCause(ctx)
	defer stop(nil)
	next := make(chan Question)
	var wg sync.WaitGroup
	for range atOnce {
		wg.Go(func() {
			for q := range next {
				if err := t.ask(ctx, inbox, run, q); err != nil {
					stop(err)
					return
				}
			}
		})
	}
feed:
	for _, q := range questions {
		select {
		case next <- q:
		case <-ctx.Done():
			break feed
		}
	}
	close(next)
	wg.Wait()
	return context.Cause(ctx)
}

// ask puts one question and has its text judged. An error ends the whole test; a question that a provider did
// not answer is only marked as failed.
func (t *test) ask(ctx context.Context, inbox *api.AIReleaseInbox, run Run, q Question) error {
	c := Case{Run: run.Name, Question: q}
	var err error
	c.Answer, err = inbox.Ask(ctx, api.AIReleaseQuestion{Model: run.Model, Whole: run.Whole, Think: run.Think, Platform: q.Platform, Said: q.Said})
	if err != nil {
		return fmt.Errorf("%s, question %s: %w", run.Name, q.ID, err)
	}
	if broken(c.Answer.Fault) {
		return fmt.Errorf("%s, question %s: %s refuses the key: %s", run.Name, q.ID, run.Provider, c.Answer.Fault)
	}
	switch {
	case c.Answer.Reason == "provider", c.Answer.Reason == "budget":
		c.Failed = "no answer: " + c.Answer.Reason
	case c.Answer.Fault == ai.ErrBusy, c.Answer.Fault == ai.ErrDown:
		// Step C hands over as unsure when the provider does not answer it.
		c.Failed = "no check: " + string(c.Answer.Fault)
	}
	verdict := func(text string) (string, error) {
		j, cost, err := t.judge(ctx, q, text, c.Answer.Named)
		c.judgeMicros += cost
		if err == nil {
			c.Why = j.Why
			return j.Verdict, nil
		}
		fault, ok := errors.AsType[*ai.Error](err)
		if !ok || broken(fault.Kind) || ctx.Err() != nil {
			return "", fmt.Errorf("judge %s, question %s: %w", run.Name, q.ID, err)
		}
		c.Failed = "no verdict: " + string(fault.Kind)
		return "", nil
	}
	switch {
	case c.Failed != "":
	case c.texts():
		c.Verdict, err = verdict(c.Answer.Text)
	case c.Answer.Refused != "":
		c.RefusedVerdict, err = verdict(c.Answer.Refused)
	}
	t.mu.Lock()
	t.cases = append(t.cases, c)
	t.mu.Unlock()
	return err
}

func server(st *store.Store, provider ai.Provider) (*api.Server, error) {
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	key, err := secret.ParseKey(base64.StdEncoding.EncodeToString(raw))
	if err != nil {
		return nil, err
	}
	log := slog.New(slog.DiscardHandler)
	return api.New(api.Deps{
		Log: log, Store: st, Version: "ai-release-test", Mailer: mail.Log{Log: log}, Secrets: key, Hub: realtime.NewHub(1),
		Auth: api.AuthSettings{PublicURL: "http://localhost"}, AI: api.AISettings{Provider: provider},
	}), nil
}

// ownDatabase makes a database on the server of address, with the schema of this release.
func ownDatabase(ctx context.Context, address string) (*store.Store, func(), error) {
	u, err := url.Parse(address)
	if err != nil || u.Scheme != "postgres" && u.Scheme != "postgresql" {
		return nil, nil, fmt.Errorf("%s must be a postgres:// address", envDatabase)
	}
	admin, err := store.Open(ctx, address)
	if err != nil {
		return nil, nil, err
	}
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	name := "yuva_ai_release_" + hex.EncodeToString(suffix)
	if _, err := admin.Pool.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		admin.Close()
		return nil, nil, fmt.Errorf("make a database for the test: %w", err)
	}
	drop := func() {
		defer admin.Close()
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), dropTime)
		defer cancel()
		if _, err := admin.Pool.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)"); err != nil {
			slog.WarnContext(ctx, "the test's database is still there", "name", name, "error", err)
		}
	}
	u.Path = "/" + name
	st, err := store.Open(ctx, u.String())
	if err != nil {
		drop()
		return nil, nil, err
	}
	log := slog.New(slog.DiscardHandler)
	if err = st.MigrateUp(ctx, log); err == nil {
		err = jobs.Migrate(ctx, st.Pool, log)
	}
	if err != nil {
		st.Close()
		drop()
		return nil, nil, err
	}
	return st, func() { st.Close(); drop() }, nil
}
