package ai

import (
	"bytes"
	"encoding/json"
	"strings"
)

// Turn authors of a conversation in a prompt.
const (
	Customer = "customer"
	Team     = "team"
)

type passage struct {
	ID    string `json:"passage"`
	Title string `json:"title"`
	Text  string `json:"text"`
}

// PassageLine writes one passage of the knowledge as a line of JSON, for Request.Stable or Request.Input.
// The stub finds passages in this form.
func PassageLine(id, title, text string) string { return line(passage{id, title, text}) }

// TurnLine writes one message of a conversation as a line of JSON, for Request.Input. The stub finds the
// question in this form.
func TurnLine(author, text string) string { return line(map[string]string{author: text}) }

func line(v any) string {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
	return b.String()
}

func passages(text string) []passage {
	var out []passage
	for l := range strings.Lines(text) {
		var p passage
		if strings.HasPrefix(l, "{") && json.Unmarshal([]byte(l), &p) == nil && p.ID != "" {
			out = append(out, p)
		}
	}
	return out
}

// question is the last customer message of an input or, without a conversation in it, the input without its
// passages.
func question(input string) string {
	var last string
	var found bool
	var rest strings.Builder
	for l := range strings.Lines(input) {
		var turn struct {
			Customer *string `json:"customer"`
			Passage  string  `json:"passage"`
		}
		if strings.HasPrefix(l, "{") && json.Unmarshal([]byte(l), &turn) == nil {
			if turn.Customer != nil {
				last, found = *turn.Customer, true
			}
			if turn.Passage != "" {
				continue
			}
		}
		rest.WriteString(l)
	}
	if found {
		return last
	}
	return strings.TrimSpace(rest.String())
}
