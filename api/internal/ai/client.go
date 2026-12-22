package ai

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"io"
	"math"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/productdevbook/yuva/api/internal/webhook"
)

const (
	anthropicURL = "https://api.anthropic.com/"
	openaiURL    = "https://api.openai.com/v1/"
	openaiUSURL  = "https://us.api.openai.com/v1/"
	openaiEUURL  = "https://eu.api.openai.com/v1/"

	maxAnswerBytes = 1 << 20
	connectTimeout = 10 * time.Second
	callTimeout    = 30 * time.Second
	pdfCallTimeout = 120 * time.Second
	maxWait        = time.Hour

	listPrice     = 100
	regionalPrice = 110
)

var (
	errRedirect    = errors.New("ai: the provider answered with a redirect")
	errAnswerBytes = errors.New("ai: the answer is too large")
)

type client struct {
	http *http.Client
}

type dialFunc func(ctx context.Context, network, addr string) (net.Conn, error)

func newClient() *client { return newClientWith(publicDial(nil), nil) }

func publicDial(r webhook.Resolver) dialFunc {
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		return webhook.Dial(ctx, r, false, connectTimeout, network, addr)
	}
}

func newClientWith(dial dialFunc, roots *x509.CertPool) *client {
	return &client{http: &http.Client{
		Transport: guard{&http.Transport{
			Proxy:                  nil,
			DialContext:            dial,
			TLSClientConfig:        &tls.Config{RootCAs: roots},
			ForceAttemptHTTP2:      true,
			TLSHandshakeTimeout:    connectTimeout,
			MaxResponseHeaderBytes: 64 << 10,
			MaxIdleConnsPerHost:    10,
			IdleConnTimeout:        90 * time.Second,
		}},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// guard refuses redirects and cuts off an answer over maxAnswerBytes, counted after decompression.
type guard struct{ next http.RoundTripper }

func (g guard) RoundTrip(req *http.Request) (*http.Response, error) {
	res, err := g.next.RoundTrip(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode >= 300 && res.StatusCode < 400 {
		_ = res.Body.Close()
		return nil, errRedirect
	}
	res.Body = &limitedBody{ReadCloser: res.Body, left: maxAnswerBytes}
	return res, nil
}

type limitedBody struct {
	io.ReadCloser
	left int64
}

func (b *limitedBody) Read(p []byte) (int, error) {
	if int64(len(p)) > b.left+1 {
		p = p[:b.left+1]
	}
	n, err := b.ReadCloser.Read(p)
	if b.left -= int64(n); b.left < 0 {
		return 0, errAnswerBytes
	}
	return n, err
}

// probe is the one answer Check asks for.
var probe = Request{
	Model: Economy, Input: "Answer with ok set to true.", MaxOutput: 64,
	Schema: map[string]any{
		"type": "object", "properties": map[string]any{"ok": map[string]any{"type": "boolean"}},
		"required": []string{"ok"}, "additionalProperties": false,
	},
}

func (c *client) Check(ctx context.Context, cred Cred) (Models, error) {
	if err := cred.check(); err != nil {
		return Models{}, err
	}
	list := c.claudeModels
	if cred.Provider == OpenAI {
		list = c.openaiModels
	}
	listCtx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	ids, err := list(listCtx, cred)
	if err != nil {
		return Models{}, err
	}
	found := Models{Economy: ids[models[cred.Provider][Economy].ID], Stronger: ids[models[cred.Provider][Stronger].ID]}
	if !found.Economy {
		return Models{}, &Error{Kind: ErrModel}
	}
	found.Probe, err = c.Complete(ctx, cred, probe)
	// Any billed answer proves the key and the credit, also one that says something else.
	if err != nil && found.Probe.Usage == (Usage{}) {
		return Models{}, err
	}
	return found, nil
}

func (c *client) CountTokens(ctx context.Context, cred Cred, choice Choice, stable string) (int64, error) {
	if err := cred.check(); err != nil {
		return 0, err
	}
	model, err := ModelOf(cred.Provider, choice)
	if err != nil {
		return 0, err
	}
	if cred.Provider == OpenAI {
		return EstimateTokens(OpenAI, stable), nil
	}
	ctx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	return c.claudeCount(ctx, cred, model, stable)
}

func (c *client) Complete(ctx context.Context, cred Cred, req Request) (Result, error) {
	if err := cred.check(); err != nil {
		return Result{}, err
	}
	model, err := ModelOf(cred.Provider, req.Model)
	if err != nil {
		return Result{}, err
	}
	schema, err := req.check()
	if err != nil {
		return Result{}, err
	}
	timeout := callTimeout
	if len(req.PDF) > 0 {
		timeout = pdfCallTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	if cred.Provider == OpenAI {
		return c.openaiComplete(ctx, cred, model, req, schema)
	}
	return c.claudeComplete(ctx, cred, model, req, schema)
}

// unanswered is the error of a call that got no answer that could be read.
func unanswered(err error) *Error {
	var dns *net.DNSError
	var op *net.OpError
	neverSent := errors.Is(err, webhook.ErrRefusedAddress) || errors.As(err, &dns) || errors.As(err, &op) && op.Op == "dial"
	return &Error{Kind: ErrDown, Uncertain: !neverSent}
}

func serverError(res *http.Response, status int) *Error {
	e := &Error{Kind: ErrDown, Status: status, Uncertain: true}
	if status == http.StatusTooManyRequests || status == http.StatusServiceUnavailable || status == 529 {
		e.Kind, e.Wait, e.Uncertain = ErrBusy, retryAfter(res), false
	}
	return e
}

func retryAfter(res *http.Response) time.Duration {
	if res == nil {
		return 0
	}
	for _, h := range []struct {
		name string
		unit time.Duration
	}{{"Retry-After-Ms", time.Millisecond}, {"Retry-After", time.Second}} {
		v := res.Header.Get(h.name)
		if v == "" {
			continue
		}
		if n, err := strconv.ParseFloat(v, 64); err == nil && !math.IsNaN(n) {
			return time.Duration(min(max(n, 0), float64(maxWait/h.unit)) * float64(h.unit))
		}
		if t, err := http.ParseTime(v); err == nil {
			return min(max(time.Until(t), 0), maxWait)
		}
	}
	return 0
}
