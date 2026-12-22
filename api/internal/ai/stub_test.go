package ai

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"
	"time"
)

type stubReply struct {
	Action   string   `json:"action"`
	Intent   string   `json:"intent"`
	Question string   `json:"question"`
	Text     string   `json:"text"`
	Sources  []string `json:"sources"`
	Right    bool     `json:"right"`
}

func stubSchema() map[string]any {
	text := map[string]any{"type": "string"}
	return map[string]any{
		"type": "object",
		"properties": map[string]any{
			"action":   map[string]any{"type": "string", "enum": []string{"answer", "ask", "greeting", "thanks", "hand_over"}},
			"intent":   map[string]any{"type": "string", "enum": []string{"question", "greeting", "thanks", "person"}},
			"question": text, "text": text, "sources": map[string]any{"type": "array", "items": text},
			"right": map[string]any{"type": "boolean"},
			"concepts": map[string]any{"type": "array", "items": map[string]any{
				"type": "object", "properties": map[string]any{"forms": map[string]any{"type": "array", "items": text}},
				"required": []string{"forms"}, "additionalProperties": false,
			}},
		},
		"required": []string{"action", "intent", "question", "text", "sources", "right", "concepts"}, "additionalProperties": false,
	}
}

func TestStub(t *testing.T) {
	knowledge := PassageLine("a1", "Shipping", "Parcels leave on Monday.") + PassageLine("a2", "Refunds", "A refund takes <5> days.") +
		PassageLine("a3", "More", "Every refund is mailed.")
	for _, tc := range []struct {
		say     string
		action  string
		intent  string
		text    string
		sources []string
		right   bool
		kind    ErrorKind
	}{
		{say: "When is my refund coming?", action: "answer", intent: "question", text: "Refunds: A refund takes <5> days.", sources: []string{"a2"}, right: true},
		{say: "Do you sell bicycles?", action: "hand_over", intent: "question", right: true},
		{say: "I want a person", action: "hand_over", intent: "person", right: true},
		{say: "Hello!", action: "greeting", intent: "greeting", right: true},
		{say: "ok, thanks", action: "thanks", intent: "thanks", right: true},
		{say: "refund stub:unsure", action: "answer", intent: "question", text: "Refunds: A refund takes <5> days.", sources: []string{"a2"}},
		{say: "refund stub:slow", action: "answer", intent: "question", text: "Refunds: A refund takes <5> days.", sources: []string{"a2"}, right: true},
		{say: "stub:down", kind: ErrDown},
		{say: "stub:busy", kind: ErrBusy},
		{say: "stub:cut", kind: ErrCut},
	} {
		t.Run(tc.say, func(t *testing.T) {
			s := NewStub()
			s.slow = time.Millisecond
			res, err := s.Complete(context.Background(), openaiCred, Request{
				Model: Economy, Stable: "Rules.\n" + knowledge, Schema: stubSchema(), MaxOutput: 700,
				Input: TurnLine(Customer, "stub:down person") + TurnLine(Team, "hello") + TurnLine(Customer, tc.say),
			})
			var e *Error
			if errors.As(err, &e); (err == nil) != (tc.kind == "") || e != nil && e.Kind != tc.kind {
				t.Fatalf("error %v, want %q", err, tc.kind)
			}
			if tc.kind == ErrBusy && e.Wait == 0 {
				t.Error("no wait")
			}
			if tc.kind == ErrCut && res.Usage.Output != 700 {
				t.Errorf("usage %+v", res.Usage)
			}
			if tc.kind != "" {
				return
			}
			var got stubReply
			if err := json.Unmarshal(res.JSON, &got); err != nil {
				t.Fatal(err)
			}
			if got.Action != tc.action || got.Intent != tc.intent || got.Text != tc.text || !slices.Equal(got.Sources, tc.sources) || got.Right != tc.right || got.Question != tc.say {
				t.Errorf("answer %s", res.JSON)
			}
			if res.Usage.Input == 0 || res.Usage.CacheWrite == 0 || res.Usage.Output == 0 || res.PriceFactor != 100 || res.Model != "gpt-6-luna" {
				t.Errorf("result %+v", res)
			}
		})
	}
}

func TestStubChecksKeysAndCaches(t *testing.T) {
	s := New(true)
	ctx := context.Background()
	bad := Cred{Provider: Anthropic, Key: "stub-bad"}
	var e *Error
	if _, err := s.Check(ctx, bad); !errors.As(err, &e) || e.Kind != ErrKey {
		t.Errorf("check: %v", err)
	}
	if _, err := s.Complete(ctx, bad, ask()); !errors.As(err, &e) || e.Kind != ErrKey {
		t.Errorf("complete: %v", err)
	}
	got, err := s.Check(ctx, Cred{Provider: OpenAI, Region: RegionEU, Key: "any"})
	if err != nil || !got.Economy || !got.Stronger || got.Probe.PriceFactor != 110 || got.Probe.Usage.Input == 0 {
		t.Errorf("check: %+v, %v", got, err)
	}
	first, err := s.Complete(ctx, claudeCred, ask())
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.Complete(ctx, claudeCred, ask())
	if err != nil {
		t.Fatal(err)
	}
	if first.Usage.CacheWrite == 0 || first.Usage.CacheRead != 0 || second.Usage.CacheRead != first.Usage.CacheWrite || second.Usage.CacheWrite != 0 {
		t.Errorf("usage %+v then %+v", first.Usage, second.Usage)
	}
}
