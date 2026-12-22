// Package ai calls the model a workspace connected with its own key, Claude or OpenAI, through one
// interface. It knows no workspace, reads no database and nothing of the server's environment.
package ai

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/jsonschema-go/jsonschema"
)

type Provider interface {
	// Check finds out which model choices a key can use: it lists the models and asks Economy for one
	// answer of a few tokens.
	Check(ctx context.Context, cred Cred) (Models, error)
	// Complete makes one call and never repeats it. The usage of the result is also set when the
	// provider answered and the error is ErrRefused, ErrCut or ErrSchema: that answer is billed.
	Complete(ctx context.Context, cred Cred, req Request) (Result, error)
	// CountTokens is the size of a Request.Stable. Claude counts it, free of charge; OpenAI has no such
	// call, so it is EstimateTokens there.
	CountTokens(ctx context.Context, cred Cred, model Choice, stable string) (int64, error)
}

// New returns the clients of both providers, or the stub of YUVA_AI_STUB.
func New(stub bool) Provider {
	if stub {
		return NewStub()
	}
	return newClient()
}

const (
	Anthropic = "anthropic"
	OpenAI    = "openai"

	RegionGlobal = "global"
	RegionUS     = "us"
	RegionEU     = "eu"
)

type Cred struct {
	Provider string
	// Region chooses the OpenAI host; Claude has only the empty or global one.
	Region string
	Key    string `json:"-"`
	// WorkspaceID is the Claude workspace a key of a whole organization works in.
	WorkspaceID string
}

func (c Cred) String() string   { return "ai.Cred(" + c.Provider + ")" }
func (c Cred) GoString() string { return c.String() }

func (c Cred) check() error {
	switch {
	case c.Provider != Anthropic && c.Provider != OpenAI:
		return fmt.Errorf("ai: unknown provider %q", c.Provider)
	case c.Region != "" && c.Region != RegionGlobal && (c.Provider != OpenAI || c.Region != RegionUS && c.Region != RegionEU):
		return fmt.Errorf("ai: %s has no region %q", c.Provider, c.Region)
	case c.WorkspaceID != "" && c.Provider != Anthropic:
		return fmt.Errorf("ai: %s has no workspace id", c.Provider)
	case !headerValue(c.Key):
		return &Error{Kind: ErrKey}
	case c.WorkspaceID != "" && !headerValue(c.WorkspaceID):
		return &Error{Kind: ErrKey, NeedsWorkspace: true}
	}
	return nil
}

func headerValue(s string) bool {
	return s != "" && !strings.ContainsFunc(s, func(r rune) bool { return r <= ' ' || r > '~' })
}

type Models struct {
	Economy  bool
	Stronger bool
	// Probe holds the usage and price factor of the answer Check asked for.
	Probe Result
}

type Request struct {
	Model Choice
	// Stable is sent first and cached: every byte that changes makes the next call pay for writing it again.
	Stable string
	Input  string
	// PDF is read by the model before Input.
	PDF []byte
	// PDFPages is how many pages PDF has. Only MaxCost reads it.
	PDFPages int64
	// Schema is the JSON schema of the answer: an object with every property required and no others allowed.
	Schema    map[string]any
	MaxOutput int64
	// CacheKey groups the calls that share a Stable text at OpenAI. Claude has no such field.
	CacheKey string
	// Think lets Claude's Economy think at low effort, as Stronger always does. Only the release test sets it.
	Think bool
}

type Usage struct {
	Input, CacheRead, CacheWrite, Output int64
}

type Result struct {
	JSON  json.RawMessage
	Usage Usage
	// PriceFactor is the regional price in percent of the list price: 100 or 110. 0 when no usage is known.
	PriceFactor int64
	Model       string
}

type ErrorKind string

const (
	ErrKey     ErrorKind = "key"
	ErrCredit  ErrorKind = "credit"
	ErrModel   ErrorKind = "model"
	ErrBusy    ErrorKind = "busy"
	ErrRefused ErrorKind = "refused"
	ErrCut     ErrorKind = "cut"
	ErrSchema  ErrorKind = "schema"
	ErrDown    ErrorKind = "down"
)

// Error never carries the provider's own text, which can repeat the request.
type Error struct {
	Kind ErrorKind
	// Status is the HTTP status of the provider's answer, 0 without one.
	Status int
	// Wait is how long a busy provider asked to wait, 0 when it did not say.
	Wait time.Duration
	// NeedsWorkspace says that the key belongs to a whole Claude organization and that the workspace id is
	// missing or wrong.
	NeedsWorkspace bool
	// Uncertain says that the provider may have worked on the call, so it may be billed.
	Uncertain bool
}

func (e *Error) Error() string {
	if e.Status == 0 {
		return "ai: " + string(e.Kind)
	}
	return fmt.Sprintf("ai: %s (status %d)", e.Kind, e.Status)
}

type answerSchema struct {
	plain    map[string]any
	resolved *jsonschema.Resolved
}

func (r Request) check() (answerSchema, error) {
	var s answerSchema
	if r.Input == "" && len(r.PDF) == 0 {
		return s, fmt.Errorf("ai: a request needs an input")
	}
	if !utf8.ValidString(r.Stable) || !utf8.ValidString(r.Input) {
		return s, fmt.Errorf("ai: a request must be UTF-8")
	}
	if r.MaxOutput < 1 || r.MaxOutput > maxOutputTokens {
		return s, fmt.Errorf("ai: the output limit must be 1 to %d tokens", maxOutputTokens)
	}
	raw, err := json.Marshal(r.Schema)
	if err != nil {
		return s, fmt.Errorf("ai: schema: %w", err)
	}
	var schema jsonschema.Schema
	if err := json.Unmarshal(raw, &schema); err != nil {
		return s, fmt.Errorf("ai: schema: %w", err)
	}
	if schema.Type != "object" {
		return s, fmt.Errorf("ai: the schema must be an object")
	}
	if s.resolved, err = schema.Resolve(nil); err != nil {
		return s, fmt.Errorf("ai: schema: %w", err)
	}
	return s, json.Unmarshal(raw, &s.plain)
}

func (s answerSchema) accepts(text string) bool {
	var v any
	return json.Unmarshal([]byte(text), &v) == nil && s.resolved.Validate(v) == nil
}
