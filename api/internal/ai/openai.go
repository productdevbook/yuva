package ai

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/option"
	"github.com/openai/openai-go/v4/responses"
	"github.com/openai/openai-go/v4/shared"
)

// openai.NewClient is never used: it reads keys, organization, project, base URL and headers from the
// server's environment, and the SDK has no public option against that.
func (c *client) openaiOptions(cred Cred, res **http.Response) []option.RequestOption {
	base := openaiURL
	switch cred.Region {
	case RegionUS:
		base = openaiUSURL
	case RegionEU:
		base = openaiEUURL
	}
	return []option.RequestOption{
		option.WithBaseURL(base),
		option.WithAPIKey(cred.Key),
		option.WithHTTPClient(c.http),
		option.WithMaxRetries(0),
		option.WithResponseInto(res),
	}
}

func (c *client) openaiModels(ctx context.Context, cred Cred) (map[string]bool, error) {
	var res *http.Response
	service := openai.NewModelService(c.openaiOptions(cred, &res)...)
	page, err := service.List(ctx)
	if err != nil {
		return nil, openaiError(err, res)
	}
	ids := map[string]bool{}
	for i := range page.Data {
		ids[page.Data[i].ID] = true
	}
	return ids, nil
}

func (c *client) openaiComplete(ctx context.Context, cred Cred, model Model, req Request, schema answerSchema) (Result, error) {
	if req.Think {
		return Result{}, errors.New("ai: only Claude's Economy can be asked to think")
	}
	params := responses.ResponseNewParams{
		Model:           shared.ResponsesModel(model.ID),
		MaxOutputTokens: openai.Int(req.MaxOutput),
		Store:           openai.Bool(false),
		// The project's own default can be a tier with other prices than the ones in models.go.
		ServiceTier:        responses.ResponseNewParamsServiceTierDefault,
		Reasoning:          shared.ReasoningParam{Effort: shared.ReasoningEffortNone},
		PromptCacheOptions: responses.ResponseNewParamsPromptCacheOptions{Mode: "explicit"},
		Text: responses.ResponseTextConfigParam{Format: responses.ResponseFormatTextConfigUnionParam{
			OfJSONSchema: &responses.ResponseFormatTextJSONSchemaConfigParam{Name: "answer", Schema: req.Schema, Strict: openai.Bool(true)},
		}},
	}
	if req.CacheKey != "" {
		params.PromptCacheKey = openai.String(req.CacheKey)
	}
	var input responses.ResponseInputParam
	if req.Stable != "" {
		input = append(input, responses.ResponseInputItemParamOfMessage(responses.ResponseInputMessageContentListParam{{
			OfInputText: &responses.ResponseInputTextParam{Text: req.Stable, PromptCacheBreakpoint: responses.NewResponseInputTextPromptCacheBreakpointParam()},
		}}, responses.EasyInputMessageRoleDeveloper))
	}
	var content responses.ResponseInputMessageContentListParam
	if len(req.PDF) > 0 {
		content = append(content, responses.ResponseInputContentUnionParam{OfInputFile: &responses.ResponseInputFileParam{
			Filename: openai.String("document.pdf"),
			FileData: openai.String("data:application/pdf;base64," + base64.StdEncoding.EncodeToString(req.PDF)),
		}})
	}
	if req.Input != "" {
		content = append(content, responses.ResponseInputContentUnionParam{OfInputText: &responses.ResponseInputTextParam{Text: req.Input}})
	}
	params.Input.OfInputItemList = append(input, responses.ResponseInputItemParamOfMessage(content, responses.EasyInputMessageRoleUser))

	var res *http.Response
	service := responses.NewResponseService(c.openaiOptions(cred, &res)...)
	answer, err := service.New(ctx, params)
	if err != nil {
		return Result{}, openaiError(err, res)
	}
	cached, written := answer.Usage.InputTokensDetails.CachedTokens, answer.Usage.InputTokensDetails.CacheWriteTokens
	out := Result{
		Model: model.ID, PriceFactor: listPrice,
		Usage: Usage{
			Input: max(answer.Usage.InputTokens-cached-written, 0), CacheRead: cached, CacheWrite: written,
			Output: answer.Usage.OutputTokens,
		},
	}
	if cred.Region == RegionUS || cred.Region == RegionEU {
		out.PriceFactor = regionalPrice
	}
	switch answer.Status {
	case responses.ResponseStatusCompleted:
	case responses.ResponseStatusIncomplete:
		switch answer.IncompleteDetails.Reason {
		case "max_output_tokens":
			return out, &Error{Kind: ErrCut, Status: res.StatusCode}
		case "content_filter":
			return out, &Error{Kind: ErrRefused, Status: res.StatusCode}
		}
		return out, &Error{Kind: ErrDown, Status: res.StatusCode, Uncertain: true}
	case responses.ResponseStatusFailed:
		switch answer.Error.Code {
		case "rate_limit_exceeded":
			return out, &Error{Kind: ErrBusy, Status: res.StatusCode, Wait: retryAfter(res)}
		case "server_error", "":
			return out, &Error{Kind: ErrDown, Status: res.StatusCode, Uncertain: true}
		}
		return out, &Error{Kind: ErrRefused, Status: res.StatusCode}
	default:
		return Result{}, &Error{Kind: ErrDown, Status: res.StatusCode, Uncertain: true}
	}
	for i := range answer.Output {
		for j := range answer.Output[i].Content {
			if answer.Output[i].Content[j].Type == "refusal" {
				return out, &Error{Kind: ErrRefused, Status: res.StatusCode}
			}
		}
	}
	text := answer.OutputText()
	if !schema.accepts(text) {
		return out, &Error{Kind: ErrSchema, Status: res.StatusCode}
	}
	out.JSON = json.RawMessage(text)
	return out, nil
}

func openaiError(err error, res *http.Response) error {
	var api *openai.Error
	var code string
	status := 0
	if errors.As(err, &api) {
		status, code = api.StatusCode, api.Code
		if code == "" {
			code = api.Type
		}
	} else if res != nil && res.StatusCode >= 400 {
		// An error page of a proxy in front of the API is no JSON, and the SDK then drops the status.
		status = res.StatusCode
	} else {
		return unanswered(err)
	}
	e := &Error{Status: status}
	switch code {
	case "model_not_found":
		e.Kind = ErrModel
		return e
	case "credit_balance_exhausted", "insufficient_quota", "organization_spend_limit_exceeded", "project_spend_limit_exceeded",
		"api_key_spend_limit_exceeded", "organization_usage_limit_exceeded":
		e.Kind = ErrCredit
		return e
	case "misalignment_policy_violation":
		e.Kind = ErrRefused
		return e
	}
	switch {
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		e.Kind = ErrKey
	case status == http.StatusPaymentRequired:
		e.Kind = ErrCredit
	case status == http.StatusNotFound:
		e.Kind = ErrModel
	case status >= 500 || status == http.StatusTooManyRequests || status == http.StatusRequestTimeout:
		return serverError(res, status)
	default:
		e.Kind = ErrRefused
	}
	return e
}
