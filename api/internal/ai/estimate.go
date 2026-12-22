package ai

import (
	"encoding/json"
	"fmt"
	"unicode"
	"unicode/utf8"
)

const (
	promptOverhead = 500
	pdfPageTokens  = 6000
	assumedFactor  = regionalPrice
)

// EstimateTokens guesses how many tokens a text has, rather too many than too few: a reservation rests on
// it. Letters and spaces of scripts that put spaces between words count half a token at Claude and a third at
// OpenAI, any other character one, and symbols such as emoji one a byte.
func EstimateTokens(provider, text string) int64 {
	perToken := int64(2)
	if provider == OpenAI {
		perToken = 3
	}
	var spaced, rest int64
	for _, r := range text {
		switch {
		case unicode.IsSpace(r), unicode.In(r, unicode.Latin, unicode.Cyrillic, unicode.Greek, unicode.Arabic, unicode.Hebrew):
			spaced++
		case r < utf8.RuneSelf, unicode.IsLetter(r), unicode.IsMark(r):
			rest++
		default:
			rest += int64(utf8.RuneLen(r))
		}
	}
	return (spaced+perToken-1)/perToken + rest
}

// MaxCost is the most one call can cost in millionths of a dollar: its estimated prompt at the dearest rate
// and an answer as long as allowed. factor is the last Result.PriceFactor known, 0 when there is none.
func MaxCost(provider string, req Request, factor int64) (int64, error) {
	m, err := ModelOf(provider, req.Model)
	if err != nil {
		return 0, err
	}
	if req.MaxOutput < 1 || len(req.PDF) > 0 && req.PDFPages < 1 {
		return 0, fmt.Errorf("ai: a call needs an output limit and the pages of its PDF")
	}
	schema, err := json.Marshal(req.Schema)
	if err != nil {
		return 0, fmt.Errorf("ai: schema: %w", err)
	}
	prompt := promptOverhead + EstimateTokens(provider, req.Stable) + EstimateTokens(provider, req.Input) + EstimateTokens(provider, string(schema))
	if len(req.PDF) > 0 {
		prompt += req.PDFPages * pdfPageTokens
	}
	if factor == 0 {
		factor = assumedFactor
	}
	return m.Cost(Usage{CacheWrite: prompt, Output: req.MaxOutput}, factor), nil
}

// MaxCheckCost is the most Provider.Check can cost.
func MaxCheckCost(provider string) (int64, error) { return MaxCost(provider, probe, 0) }
