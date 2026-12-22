package eval

import (
	"strings"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

const (
	// judgedLength is a usual text in characters and outJudge what the judge writes about it in tokens.
	judgedLength = 400
	outJudge     = 400
)

// estimate is what the runs and their judging are expected to cost, in millionths of a dollar.
func (f fixture) estimate(runs []Run, judge string) (answers, judging int64, err error) {
	var whole, titles strings.Builder
	for _, a := range f.center.Articles {
		t := textOf(a)
		whole.WriteString(ai.PassageLine("100", t.Title, t.Body))
		var headings []string
		for line := range strings.Lines(t.Body) {
			if h, ok := strings.CutPrefix(line, "## "); ok {
				headings = append(headings, strings.TrimSpace(h))
			}
		}
		titles.WriteString(ai.PassageLine("100", t.Title, strings.Join(headings, "; ")))
	}
	questions := make([]string, len(f.questions))
	for i, q := range f.questions {
		questions[i] = strings.Join(q.Said, " ")
	}
	for _, run := range runs {
		cost, err := api.AIEstimate{
			Provider: run.Provider, Model: run.Model, Whole: run.Whole, Think: run.Think, About: f.center.Description + f.center.Instructions,
			Titles: ai.EstimateTokens(run.Provider, titles.String()), Knowledge: ai.EstimateTokens(run.Provider, whole.String()),
		}.Cost(questions)
		if err != nil {
			return 0, 0, err
		}
		answers += cost
	}
	model, err := ai.ModelOf(judge, ai.Stronger)
	if err != nil {
		return 0, 0, err
	}
	for _, q := range f.questions {
		if q.Expect != expectAnswer && q.Expect != expectSafe {
			continue
		}
		req := f.judgeRequest(q, strings.Repeat("a", judgedLength), nil)
		one := model.Cost(ai.Usage{Input: ai.EstimateTokens(judge, req.Stable) + ai.EstimateTokens(judge, req.Input), Output: outJudge}, factor)
		judging += one * int64(len(runs))
	}
	return answers, judging, nil
}
