package api

import (
	"encoding/json"

	"github.com/productdevbook/yuva/api/internal/ai"
)

const (
	// Sizes in tokens, as in section 5.5 of the design.
	aiGivenTokens    = 2400
	aiNamedTokens    = 1200
	aiUnderstandOut  = 250
	aiAnswerOut      = 300
	aiThinkingOut    = 300
	aiCheckOut       = 30
	aiSmallestCached = 4096
	aiDearestFactor  = 110
)

// AIEstimate says what automatic answers with step C are expected to cost. It counts tokens as reservations do,
// so it is rather too high.
type AIEstimate struct {
	Provider     string
	Model        ai.Choice
	Whole, Think bool
	// Factor is the regional price in percent, 0 when no answer told it yet.
	Factor int64
	// About is the inbox's part of every prompt, Titles and Knowledge the tokens of the list of titles and of
	// everything the agent knows.
	About             string
	Titles, Knowledge int64
}

// Cost is for questions asked one after the other, in millionths of a dollar.
func (e AIEstimate) Cost(questions []string) (int64, error) {
	economy, err := ai.ModelOf(e.Provider, ai.Economy)
	if err != nil {
		return 0, err
	}
	writer, err := ai.ModelOf(e.Provider, e.Model)
	if err != nil {
		return 0, err
	}
	schemas, err := json.Marshal([]any{aiUnderstandSchema, aiAnyAnswerSchema, aiCheckSchema})
	if err != nil {
		return 0, err
	}
	factor := e.Factor
	if factor == 0 {
		factor = aiDearestFactor
	}
	tokens := func(s string) int64 { return ai.EstimateTokens(e.Provider, s) }
	about, schema := tokens(e.About), tokens(string(schemas))/3
	answer, out := tokens(aiAnswerRules)+about, int64(aiAnswerOut)
	if e.Whole {
		answer += e.Knowledge
	}
	if e.Think || e.Model == ai.Stronger && e.Provider == ai.Anthropic {
		out += aiThinkingOut
	}
	var sum int64
	for i, q := range questions {
		said := tokens(q) + schema
		given := said
		if !e.Whole {
			given += aiGivenTokens
			sum += economy.Cost(aiExpectedUsage(tokens(aiUnderstandRules)+about+e.Titles, said, aiUnderstandOut, i == 0), factor)
		}
		sum += writer.Cost(aiExpectedUsage(answer, given, out, i == 0), factor)
		sum += economy.Cost(aiExpectedUsage(tokens(aiCheckRules)+about, said+aiNamedTokens, aiCheckOut, i == 0), factor)
	}
	return sum, nil
}

// aiExpectedUsage has the stable text in the provider's cache after the first call, when it is long enough for it.
func aiExpectedUsage(stable, input, output int64, first bool) ai.Usage {
	u := ai.Usage{Input: input, Output: output}
	switch {
	case stable < aiSmallestCached:
		u.Input += stable
	case first:
		u.CacheWrite = stable
	default:
		u.CacheRead = stable
	}
	return u
}
