package ai

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	stubBadKey   = "stub-bad"
	stubSlow     = 8 * time.Second
	stubBusyWait = 3 * time.Second
	stubQuote    = 200
)

// Stub answers by fixed rules without a network, for development and tests (YUVA_AI_STUB). It reads the
// question and the passages from the forms of TurnLine and PassageLine, and fills the properties it knows of
// whatever schema a step asks for.
type Stub struct {
	slow time.Duration

	mu     sync.Mutex
	cached map[string]bool
}

func NewStub() *Stub { return &Stub{slow: stubSlow, cached: map[string]bool{}} }

// EveryLanguage lets the agent answer by itself in every language: the stub has no release test.
func (s *Stub) EveryLanguage() bool { return true }

func (s *Stub) check(cred Cred) error {
	if err := cred.check(); err != nil {
		return err
	}
	if cred.Key == stubBadKey {
		return &Error{Kind: ErrKey, Status: 401}
	}
	return nil
}

func (s *Stub) Check(_ context.Context, cred Cred) (Models, error) {
	if err := s.check(cred); err != nil {
		return Models{}, err
	}
	return Models{Economy: true, Stronger: true, Probe: Result{
		Model: models[cred.Provider][Economy].ID, Usage: Usage{Input: 20, Output: 5}, PriceFactor: stubFactor(cred),
	}}, nil
}

func (s *Stub) CountTokens(_ context.Context, cred Cred, choice Choice, stable string) (int64, error) {
	if err := s.check(cred); err != nil {
		return 0, err
	}
	if _, err := ModelOf(cred.Provider, choice); err != nil {
		return 0, err
	}
	return stubTokens(stable), nil
}

func (s *Stub) Complete(ctx context.Context, cred Cred, req Request) (Result, error) {
	if err := s.check(cred); err != nil {
		return Result{}, err
	}
	model, err := ModelOf(cred.Provider, req.Model)
	if err != nil {
		return Result{}, err
	}
	schema, err := req.check()
	if err != nil {
		return Result{}, err
	}
	asked := question(req.Input)
	switch {
	case strings.Contains(asked, "stub:down"):
		return Result{}, &Error{Kind: ErrDown, Status: 500, Uncertain: true}
	case strings.Contains(asked, "stub:busy"):
		return Result{}, &Error{Kind: ErrBusy, Status: 429, Wait: stubBusyWait}
	case strings.Contains(asked, "stub:slow"):
		select {
		case <-time.After(s.slow):
		case <-ctx.Done():
			return Result{}, &Error{Kind: ErrDown, Uncertain: true}
		}
	}

	out := Result{Model: model.ID, PriceFactor: stubFactor(cred), Usage: s.prompt(cred, req)}
	if strings.Contains(asked, "stub:cut") {
		out.Usage.Output = req.MaxOutput
		return out, &Error{Kind: ErrCut, Status: 200}
	}
	raw, err := json.Marshal(newStubAnswer(req, asked).value("", schema.plain))
	if err != nil {
		return Result{}, fmt.Errorf("ai: stub: %w", err)
	}
	out.Usage.Output = stubTokens(string(raw))
	if out.Usage.Output > req.MaxOutput {
		out.Usage.Output = req.MaxOutput
		return out, &Error{Kind: ErrCut, Status: 200}
	}
	if !schema.accepts(string(raw)) {
		return out, &Error{Kind: ErrSchema, Status: 200}
	}
	out.JSON = raw
	return out, nil
}

func stubFactor(cred Cred) int64 {
	if cred.Region == RegionUS || cred.Region == RegionEU {
		return regionalPrice
	}
	return listPrice
}

func stubTokens(s string) int64 { return int64(utf8.RuneCountInString(s)+3) / 4 }

func (s *Stub) prompt(cred Cred, req Request) Usage {
	u := Usage{Input: stubTokens(req.Input) + int64(len(req.PDF))/100}
	if req.Stable == "" {
		return u
	}
	key := cred.Key + "\n" + string(req.Model) + "\n" + req.Stable
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cached[key] {
		u.CacheRead = stubTokens(req.Stable)
		return u
	}
	if len(s.cached) >= 100 {
		clear(s.cached)
	}
	s.cached[key] = true
	u.CacheWrite = stubTokens(req.Stable)
	return u
}

type stubAnswer struct {
	question string
	text     string
	action   string
	intent   string
	reason   string
	sources  []string
	words    []string
	yes      bool
}

func newStubAnswer(req Request, asked string) stubAnswer {
	a := stubAnswer{question: asked, words: stubWords(asked), yes: !strings.Contains(asked, "stub:unsure")}
	said := func(word string) bool { return slices.Contains(a.words, word) }
	switch {
	case said("person"):
		a.intent, a.action, a.reason = "person", "hand_over", "asked"
	case said("hello"):
		a.intent, a.action = "greeting", "greeting"
	case said("thanks"):
		a.intent, a.action = "thanks", "thanks"
	default:
		a.intent, a.action, a.reason = "question", "hand_over", "not_in_sources"
		for _, p := range append(passages(req.Stable), passages(req.Input)...) {
			if a.shares(p) {
				a.action, a.reason, a.sources = "answer", "", []string{p.ID}
				quote := []rune(p.Text)
				a.text = fmt.Sprintf("%s: %s", p.Title, string(quote[:min(len(quote), stubQuote)]))
				break
			}
		}
	}
	if len(req.PDF) > 0 {
		a.text = fmt.Sprintf("Text of a PDF of %d bytes.", len(req.PDF))
	}
	return a
}

func stubWords(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

// shares looks at words of four letters and more, so "how" and "the" do not match every passage.
func (a stubAnswer) shares(p passage) bool {
	have := stubWords(p.Title + " " + p.Text)
	return slices.ContainsFunc(a.words, func(w string) bool { return utf8.RuneCountInString(w) >= 4 && slices.Contains(have, w) })
}

func (a stubAnswer) value(name string, schema map[string]any) any {
	if options, ok := schema["enum"].([]any); ok && len(options) > 0 {
		for _, known := range []string{a.known(name), a.action, a.intent} {
			if slices.Contains(options, any(known)) {
				return known
			}
		}
		return options[0]
	}
	kind, _ := schema["type"].(string)
	if kinds, ok := schema["type"].([]any); ok && len(kinds) > 0 {
		kind, _ = kinds[0].(string)
	}
	switch kind {
	case "object":
		out := map[string]any{}
		props, _ := schema["properties"].(map[string]any)
		for key, prop := range props {
			if p, ok := prop.(map[string]any); ok {
				out[key] = a.value(key, p)
			}
		}
		return out
	case "array":
		items, _ := schema["items"].(map[string]any)
		out := []any{}
		switch name {
		case "sources":
			for _, id := range a.sources {
				if n, err := strconv.ParseInt(id, 10, 64); err == nil && items["type"] == "integer" {
					out = append(out, n)
				} else {
					out = append(out, id)
				}
			}
		case "concepts", "forms":
			for _, w := range a.words[:min(len(a.words), 8)] {
				out = append(out, stubAnswer{question: w, text: w, words: []string{w}, yes: a.yes}.value(name, items))
			}
		}
		return out
	case "boolean":
		return a.yes
	case "integer", "number":
		return 0
	case "null":
		return nil
	}
	return a.known(name)
}

func (a stubAnswer) known(name string) string {
	switch name {
	case "action":
		return a.action
	case "intent":
		return a.intent
	case "reason":
		return a.reason
	case "language", "locale":
		return "en"
	case "text":
		return a.text
	}
	return a.question
}
