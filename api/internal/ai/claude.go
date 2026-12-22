package ai

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

func (c *client) claude(cred Cred, res **http.Response) anthropic.Client {
	opts := []option.RequestOption{
		option.WithoutEnvironmentDefaults(),
		option.WithBaseURL(anthropicURL),
		option.WithAPIKey(cred.Key),
		option.WithHTTPClient(c.http),
		option.WithMaxRetries(0),
		// Without these two the SDK reads ANTHROPIC_OPEN_TELEMETRY_* itself, which can put the prompt in the
		// server's traces and send the trace id to the provider.
		option.WithoutOpenTelemetry(),
		option.WithOpenTelemetryPropagation(false),
		option.WithResponseInto(res),
	}
	if cred.WorkspaceID != "" {
		opts = append(opts, option.WithHeader("anthropic-workspace-id", cred.WorkspaceID))
	}
	return anthropic.NewClient(opts...)
}

func (c *client) claudeModels(ctx context.Context, cred Cred) (map[string]bool, error) {
	var res *http.Response
	cl := c.claude(cred, &res)
	page, err := cl.Models.List(ctx, anthropic.ModelListParams{Limit: anthropic.Int(1000)})
	if err != nil {
		return nil, claudeError(err, res)
	}
	ids := map[string]bool{}
	for i := range page.Data {
		ids[page.Data[i].ID] = true
	}
	return ids, nil
}

func (c *client) claudeComplete(ctx context.Context, cred Cred, model Model, req Request, schema answerSchema) (Result, error) {
	params := anthropic.MessageNewParams{
		Model:        anthropic.Model(model.ID),
		MaxTokens:    req.MaxOutput,
		OutputConfig: anthropic.OutputConfigParam{Format: anthropic.JSONOutputFormatParam{Schema: req.Schema}},
	}
	switch {
	case req.Model != Economy:
		params.OutputConfig.Effort = anthropic.OutputConfigEffortLow
	case req.Think:
		params.Thinking = anthropic.ThinkingConfigParamUnion{OfAdaptive: &anthropic.ThinkingConfigAdaptiveParam{}}
		params.OutputConfig.Effort = anthropic.OutputConfigEffortLow
	default:
		params.Thinking = anthropic.ThinkingConfigParamUnion{OfDisabled: &anthropic.ThinkingConfigDisabledParam{}}
	}
	if req.Stable != "" {
		params.System = []anthropic.TextBlockParam{{Text: req.Stable, CacheControl: anthropic.NewCacheControlEphemeralParam()}}
	}
	var content []anthropic.ContentBlockParamUnion
	if len(req.PDF) > 0 {
		content = append(content, anthropic.NewDocumentBlock(anthropic.Base64PDFSourceParam{Data: base64.StdEncoding.EncodeToString(req.PDF)}))
	}
	if req.Input != "" {
		content = append(content, anthropic.NewTextBlock(req.Input))
	}
	params.Messages = []anthropic.MessageParam{anthropic.NewUserMessage(content...)}

	var res *http.Response
	cl := c.claude(cred, &res)
	msg, err := cl.Messages.New(ctx, params)
	if err != nil {
		return Result{}, claudeError(err, res)
	}
	out := Result{
		Model: model.ID, PriceFactor: listPrice,
		Usage: Usage{
			Input: msg.Usage.InputTokens, CacheRead: msg.Usage.CacheReadInputTokens,
			CacheWrite: msg.Usage.CacheCreationInputTokens, Output: msg.Usage.OutputTokens,
		},
	}
	if msg.Usage.InferenceGeo == RegionUS {
		out.PriceFactor = regionalPrice
	}
	switch msg.StopReason {
	case anthropic.StopReasonEndTurn:
	case anthropic.StopReasonRefusal:
		return out, &Error{Kind: ErrRefused, Status: res.StatusCode}
	case anthropic.StopReasonMaxTokens, anthropic.StopReasonModelContextWindowExceeded:
		return out, &Error{Kind: ErrCut, Status: res.StatusCode}
	case "":
		return Result{}, &Error{Kind: ErrDown, Status: res.StatusCode, Uncertain: true}
	default:
		return out, &Error{Kind: ErrSchema, Status: res.StatusCode}
	}
	var text string
	for i := range msg.Content {
		if msg.Content[i].Type == "text" {
			text = msg.Content[i].Text
		}
	}
	if !schema.accepts(text) {
		return out, &Error{Kind: ErrSchema, Status: res.StatusCode}
	}
	out.JSON = json.RawMessage(text)
	return out, nil
}

func (c *client) claudeCount(ctx context.Context, cred Cred, model Model, stable string) (int64, error) {
	var res *http.Response
	cl := c.claude(cred, &res)
	// The provider wants a message; its few tokens stay in the count.
	count, err := cl.Messages.CountTokens(ctx, anthropic.MessageCountTokensParams{
		Model:    anthropic.Model(model.ID),
		System:   anthropic.MessageCountTokensParamsSystemUnion{OfTextBlockArray: []anthropic.TextBlockParam{{Text: stable}}},
		Messages: []anthropic.MessageParam{anthropic.NewUserMessage(anthropic.NewTextBlock("?"))},
	})
	if err != nil {
		return 0, claudeError(err, res)
	}
	return count.InputTokens, nil
}

func claudeError(err error, res *http.Response) error {
	var api *anthropic.Error
	if !errors.As(err, &api) {
		return unanswered(err)
	}
	e := &Error{Status: api.StatusCode}
	switch api.ErrorCode() {
	case anthropic.ErrorCodeEnforcedSpendLimitReached, anthropic.ErrorCodeContractSpendLimitReached:
		e.Kind = ErrCredit
		return e
	}
	switch api.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		e.Kind = ErrKey
	case http.StatusPaymentRequired:
		e.Kind = ErrCredit
	case http.StatusNotFound:
		e.Kind = ErrModel
		if strings.HasPrefix(api.Message, "Workspace ") {
			e.Kind, e.NeedsWorkspace = ErrKey, true
		}
	case http.StatusBadRequest:
		// These two causes have no code of their own, only a text. Read as ErrRefused, the connection would
		// look healthy while every call fails.
		switch text := strings.ToLower(api.Message); {
		case strings.Contains(text, "anthropic-workspace-id"):
			e.Kind, e.NeedsWorkspace = ErrKey, true
		case strings.HasPrefix(text, "you have reached your specified") && strings.Contains(text, "usage limits"),
			strings.Contains(text, "credit balance is too low"):
			e.Kind = ErrCredit
		default:
			e.Kind = ErrRefused
		}
	default:
		if api.StatusCode < 500 && api.StatusCode != http.StatusTooManyRequests && api.StatusCode != http.StatusRequestTimeout {
			e.Kind = ErrRefused
			return e
		}
		return serverError(res, api.StatusCode)
	}
	return e
}
