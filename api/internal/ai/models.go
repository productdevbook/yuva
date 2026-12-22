package ai

import "fmt"

// Choice is what a team picks for an inbox instead of a model id.
type Choice string

const (
	Economy  Choice = "economy"
	Stronger Choice = "stronger"
)

// PricesRead is the day the prices and limits below were read on the providers' pages.
const PricesRead = "2026-12-22"

const maxOutputTokens = 128_000

// Prices are in thousandths of a millionth of a dollar for one token, so 1000 is 1 USD for a million tokens.
type Prices struct {
	Input, CacheRead, CacheWrite, Output int64
}

type Model struct {
	ID     string
	Prices Prices
	// A prompt of more than LongPrompt tokens costs LongPrices, all of it; 0 when there is one price.
	LongPrompt int64
	LongPrices Prices

	ContextTokens   int64
	MaxOutputTokens int64

	// Languages that passed and that failed the release test with this model. In neither: not tested.
	PassedLanguages []string
	FailedLanguages []string
}

var models = map[string]map[Choice]Model{
	Anthropic: {
		Economy: {
			ID:         "claude-haiku-5-5",
			Prices:     Prices{Input: 100, CacheRead: 10, CacheWrite: 125, Output: 500},
			LongPrompt: 100_000, LongPrices: Prices{Input: 500, CacheRead: 50, CacheWrite: 625, Output: 2500},
			ContextTokens: 1_000_000, MaxOutputTokens: maxOutputTokens,
		},
		Stronger: {
			ID:            "claude-sonnet-5-6",
			Prices:        Prices{Input: 2000, CacheRead: 100, CacheWrite: 2500, Output: 10_000},
			ContextTokens: 1_000_000, MaxOutputTokens: maxOutputTokens,
		},
	},
	OpenAI: {
		Economy: {
			ID:         "gpt-6-luna",
			Prices:     Prices{Input: 100, CacheRead: 10, CacheWrite: 125, Output: 500},
			LongPrompt: 272_000, LongPrices: Prices{Input: 200, CacheRead: 20, CacheWrite: 250, Output: 750},
			ContextTokens: 1_050_000, MaxOutputTokens: maxOutputTokens,
		},
		Stronger: {
			ID:         "gpt-6.1-terra",
			Prices:     Prices{Input: 1000, CacheRead: 50, CacheWrite: 1250, Output: 5000},
			LongPrompt: 272_000, LongPrices: Prices{Input: 2000, CacheRead: 100, CacheWrite: 2500, Output: 7500},
			ContextTokens: 1_050_000, MaxOutputTokens: maxOutputTokens,
		},
	},
}

func ModelOf(provider string, choice Choice) (Model, error) {
	m, ok := models[provider][choice]
	if !ok {
		return Model{}, fmt.Errorf("ai: %q has no model choice %q", provider, choice)
	}
	return m, nil
}

// Cost is what a call costs in millionths of a dollar, rounded up. factor is Result.PriceFactor.
func (m Model) Cost(u Usage, factor int64) int64 {
	p := m.Prices
	if m.LongPrompt > 0 && u.Input+u.CacheRead+u.CacheWrite > m.LongPrompt {
		p = m.LongPrices
	}
	sum := u.Input*p.Input + u.CacheRead*p.CacheRead + u.CacheWrite*p.CacheWrite + u.Output*p.Output
	return (sum*factor + 99_999) / 100_000
}
