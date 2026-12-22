package eval

import (
	"cmp"
	"fmt"
	"io"
	"slices"
	"strings"
	"text/tabwriter"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

type Report struct {
	PromptVersion int    `json:"prompt_version"`
	PricesRead    string `json:"prices_read"`
	Stub          bool   `json:"stub"`
	// Complete says that every question of every run got its answer and verdict.
	Complete    bool        `json:"complete"`
	Stopped     string      `json:"stopped,omitempty"`
	SpentMicros int64       `json:"spent_micros"`
	JudgeMicros int64       `json:"judge_micros"`
	Runs        []RunReport `json:"runs"`
	Cases       []Case      `json:"cases"`
}

type RunReport struct {
	Run
	Languages []Score `json:"languages"`
}

func (t *test) report(stub bool, stopped error) Report {
	t.mu.Lock()
	defer t.mu.Unlock()
	r := Report{PromptVersion: api.AIPromptVersion(), PricesRead: ai.PricesRead, Stub: stub, Complete: stopped == nil, SpentMicros: t.provider.total(), Cases: t.cases}
	if stopped != nil {
		r.Stopped = stopped.Error()
	}
	for _, run := range t.runs {
		var cases []Case
		for _, c := range t.cases {
			if c.Run == run.Name {
				cases = append(cases, c)
				r.JudgeMicros += c.judgeMicros
			}
		}
		out := RunReport{Run: run}
		for _, language := range Languages {
			s := score(language, cases)
			asked := 0
			for _, q := range t.fixture.questions {
				if q.Language == language {
					asked++
				}
			}
			if s.Questions < asked && !slices.Contains(s.Missed, "incomplete") {
				s.Missed, s.Passed = append(s.Missed, "incomplete"), false
			}
			r.Complete = r.Complete && s.Questions == asked && s.Failed == 0
			out.Languages = append(out.Languages, s)
		}
		r.Runs = append(r.Runs, out)
	}
	order := map[string]int{}
	for i, run := range t.runs {
		order[run.Name] = i
	}
	slices.SortFunc(r.Cases, func(a, b Case) int {
		return cmp.Or(cmp.Compare(order[a.Run], order[b.Run]), cmp.Compare(a.Question.ID, b.Question.ID))
	})
	return r
}

func (r Report) print(w io.Writer) {
	if r.Stub {
		fmt.Fprint(w, "\nThe stub answered and judged: the figures show that the test works and say nothing about a model.\n")
	}
	if r.Stopped != "" {
		fmt.Fprintf(w, "\nStopped: %s\n", r.Stopped)
	}
	fmt.Fprintln(w)
	tw := tabwriter.NewWriter(w, 0, 0, 2, ' ', 0)
	fmt.Fprintln(tw, "run\tlang\tasked\tfound\tnamed\tright\twrong\tasked back\thanded over\tfixed lines\tcheck refused (right)\tfailed\ttokens in/cached/written/out\tcost\tgate")
	for _, run := range r.Runs {
		for _, s := range run.Languages {
			gate := "passed"
			if !s.Passed {
				gate = "not passed: " + strings.Join(s.Missed, ", ")
			}
			fmt.Fprintf(tw, "%s\t%s\t%d\t%d/%d\t%d/%d\t%d/%d\t%d\t%d\t%d/%d\t%d/%d\t%d (%d)\t%d\t%d/%d/%d/%d\t$%.4f\t%s\n",
				run.Name, s.Language, s.Questions, s.Found, s.Answerable, s.Named, s.Answerable, s.Right, s.Answerable, s.Wrong, s.AskedBack,
				s.HandedOver, s.Handovers, s.LinesRight, s.Lines, s.Refused, s.RefusedRight, s.Failed,
				s.Usage.Input, s.Usage.CacheRead, s.Usage.CacheWrite, s.Usage.Output, float64(s.CostMicros)/micros, gate)
		}
	}
	_ = tw.Flush()
	fmt.Fprintf(w, "\nCost %s, of it %s for judging. Prompt version %d.\n", dollars(r.SpentMicros), dollars(r.JudgeMicros), r.PromptVersion)
	first := true
	for _, c := range r.Cases {
		if c.Verdict != verdictWrong {
			continue
		}
		if first {
			fmt.Fprintln(w, "\nTexts judged wrong, for a person to read:")
			first = false
		}
		fmt.Fprintf(w, "\n%s, %s\n  customer: %s\n  expected: %s\n  text: %s\n  judge: %s\n",
			c.Run, c.Question.ID, c.Question.Said[len(c.Question.Said)-1], cmp.Or(c.Question.Facts, c.Question.Expect), strings.ReplaceAll(c.Answer.Text, "\n", "\n    "), c.Why)
	}
}
