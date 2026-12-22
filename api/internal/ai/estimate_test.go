package ai

import (
	"strings"
	"testing"
)

func TestEstimateTokens(t *testing.T) {
	for _, c := range []struct {
		text           string
		claude, openai int64
	}{
		{"", 0, 0},
		{"Merhaba dünya", 7, 5},
		{"12.50", 5, 5},
		{"你好", 2, 2},
		{"สวัสดี", 6, 6},
		{"🎉", 4, 4},
	} {
		if a, o := EstimateTokens(Anthropic, c.text), EstimateTokens(OpenAI, c.text); a != c.claude || o != c.openai {
			t.Errorf("%q: %d and %d, want %d and %d", c.text, a, o, c.claude, c.openai)
		}
	}
}

func TestMaxCostCoversTheCall(t *testing.T) {
	schema := map[string]any{"type": "object", "properties": map[string]any{"text": map[string]any{"type": "string"}}, "required": []string{"text"}, "additionalProperties": false}
	for _, cred := range []Cred{{Provider: Anthropic, Key: "k"}, {Provider: OpenAI, Region: RegionEU, Key: "k"}} {
		for _, choice := range []Choice{Economy, Stronger} {
			for _, n := range []int{1, 1000, 300_000} {
				req := Request{Model: choice, Stable: strings.Repeat("word ", n), Input: "stub:cut", Schema: schema, MaxOutput: 700}
				most, err := MaxCost(cred.Provider, req, 0)
				if err != nil {
					t.Fatal(err)
				}
				res, _ := NewStub().Complete(t.Context(), cred, req)
				m, _ := ModelOf(cred.Provider, choice)
				if cost := m.Cost(res.Usage, res.PriceFactor); cost == 0 || cost > most {
					t.Errorf("%s %s with %d words costs %d, more than %d", cred.Provider, choice, n, cost, most)
				}
			}
		}
	}
	req := Request{Model: Economy, Input: "x", Schema: schema, MaxOutput: 12_000, PDF: []byte("%PDF")}
	if _, err := MaxCost(Anthropic, req, 100); err == nil {
		t.Error("a PDF without its number of pages has a highest cost")
	}
	req.PDFPages = 3
	if c, err := MaxCost(Anthropic, req, 100); err != nil || c < 3*4568*125/1000+6000 {
		t.Errorf("three pages cost at most %d: %v", c, err)
	}
	req.MaxOutput = 0
	if _, err := MaxCost(Anthropic, req, 100); err == nil {
		t.Error("a call without an output limit has a highest cost")
	}
	for _, p := range []string{Anthropic, OpenAI} {
		if c, err := MaxCheckCost(p); err != nil || c <= 0 || c > 200 {
			t.Errorf("a test at %s costs at most %d: %v", p, c, err)
		}
	}
}
