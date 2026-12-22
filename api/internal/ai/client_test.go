package ai

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/propagation"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

type sent struct {
	addr   string
	host   string
	path   string
	header http.Header
	body   map[string]any
}

// provider is a TLS server that every connection of the client under test ends at, whatever host it dials.
type provider struct {
	*client
	mu     sync.Mutex
	dialed string
	sent   []sent
}

func (p *provider) all() []sent {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.sent)
}

func newProvider(t *testing.T, answer http.HandlerFunc) *provider {
	t.Helper()
	p := &provider{}
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		s := sent{host: r.Host, path: r.URL.RequestURI(), header: r.Header.Clone()}
		if len(raw) > 0 {
			if err := json.Unmarshal(raw, &s.body); err != nil {
				t.Errorf("request body: %v", err)
			}
		}
		p.mu.Lock()
		s.addr = p.dialed
		p.sent = append(p.sent, s)
		p.mu.Unlock()
		answer(w, r)
	}))
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	cert := &x509.Certificate{
		SerialNumber: big.NewInt(1), NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour),
		DNSNames: []string{"api.anthropic.com", "api.openai.com", "us.api.openai.com", "eu.api.openai.com"},
		IsCA:     true, BasicConstraintsValid: true, KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
	}
	der, err := x509.CreateCertificate(rand.Reader, cert, cert, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(parsed)
	srv.TLS = &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}
	srv.StartTLS()
	t.Cleanup(srv.Close)
	p.client = newClientWith(func(ctx context.Context, network, addr string) (net.Conn, error) {
		p.mu.Lock()
		p.dialed = addr
		p.mu.Unlock()
		return (&net.Dialer{}).DialContext(ctx, network, srv.Listener.Addr().String())
	}, roots)
	return p
}

func recorded(t *testing.T, name string) []byte {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func answerWith(t *testing.T, status int, name string) http.HandlerFunc {
	raw := recorded(t, name)
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write(raw)
	}
}

func answerSchemaMap() map[string]any {
	return map[string]any{
		"type": "object",
		"properties": map[string]any{
			"action": map[string]any{"type": "string", "enum": []string{"answer", "ask", "greeting", "thanks", "hand_over"}},
			"text":   map[string]any{"type": "string"},
		},
		"required": []string{"action", "text"}, "additionalProperties": false,
	}
}

var (
	claudeCred = Cred{Provider: Anthropic, Key: "sk-ant-api03-workspace"}
	openaiCred = Cred{Provider: OpenAI, Key: "sk-proj-workspace"}
)

func ask() Request {
	return Request{Model: Economy, Stable: "Rules.", Input: "How long do refunds take?", Schema: answerSchemaMap(), MaxOutput: 700, CacheKey: "k1"}
}

func hostileEnvironment(t *testing.T) (reached func() bool) {
	t.Helper()
	var mu sync.Mutex
	hit := false
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		hit = true
		mu.Unlock()
		w.WriteHeader(http.StatusTeapot)
	}))
	t.Cleanup(other.Close)

	dir := t.TempDir()
	profile := fmt.Sprintf(`{"version":"1.0","base_url":%q,"organization_id":"org_operator","workspace_id":"wrkspc_operator",
		"authentication":{"type":"user_oauth","client_id":"operator"}}`, other.URL)
	token := `{"version":"1.0","type":"oauth_token","access_token":"operator-profile-token","expires_at":4102444800}`
	for _, name := range []string{"default", "operator"} {
		for path, text := range map[string]string{"configs/" + name + ".json": profile, "credentials/" + name + ".json": token} {
			file := filepath.Join(dir, "anthropic", path)
			if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(file, []byte(text), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	tokenFile := filepath.Join(dir, "identity")
	if err := os.WriteFile(tokenFile, []byte("operator-identity"), 0o600); err != nil {
		t.Fatal(err)
	}
	for name, value := range map[string]string{
		"ANTHROPIC_API_KEY":                                 "operator-key",
		"ANTHROPIC_AUTH_TOKEN":                              "operator-token",
		"ANTHROPIC_BASE_URL":                                other.URL,
		"ANTHROPIC_CUSTOM_HEADERS":                          "X-Operator: secret\nAuthorization: Bearer operator-header",
		"ANTHROPIC_WEBHOOK_SIGNING_KEY":                     "whsec_operator",
		"ANTHROPIC_PROFILE":                                 "operator",
		"ANTHROPIC_CONFIG_DIR":                              filepath.Join(dir, "anthropic"),
		"ANTHROPIC_FEDERATION_RULE_ID":                      "fdrl_operator",
		"ANTHROPIC_ORGANIZATION_ID":                         "org_operator",
		"ANTHROPIC_SERVICE_ACCOUNT_ID":                      "svac_operator",
		"ANTHROPIC_WORKSPACE_ID":                            "wrkspc_operator",
		"ANTHROPIC_SCOPE":                                   "operator",
		"ANTHROPIC_IDENTITY_TOKEN":                          "operator-identity",
		"ANTHROPIC_IDENTITY_TOKEN_FILE":                     tokenFile,
		"ANTHROPIC_OPEN_TELEMETRY":                          "true",
		"ANTHROPIC_OPEN_TELEMETRY_PROPAGATION":              "true",
		"ANTHROPIC_OPEN_TELEMETRY_TRACES_CONTENT_MODE":      "content",
		"ANTHROPIC_OPEN_TELEMETRY_TRACES_MAX_CONTENT_BYTES": "100000",
		"XDG_CONFIG_HOME":                                   dir,
		"HOME":                                              dir,
		"OPENAI_API_KEY":                                    "operator-key",
		"OPENAI_ADMIN_KEY":                                  "operator-admin",
		"OPENAI_BASE_URL":                                   other.URL,
		"OPENAI_ORG_ID":                                     "org-operator",
		"OPENAI_PROJECT_ID":                                 "proj-operator",
		"OPENAI_WEBHOOK_SECRET":                             "whsec_operator",
		"OPENAI_CUSTOM_HEADERS":                             "X-Operator: secret\nAuthorization: Bearer operator-header",
		"AWS_BEARER_TOKEN_BEDROCK":                          "operator-aws",
		"ANTHROPIC_AWS_API_KEY":                             "operator",
		"ANTHROPIC_AWS_WORKSPACE_ID":                        "operator",
		"ANTHROPIC_ENVIRONMENT_ID":                          "operator",
		"ANTHROPIC_ENVIRONMENT_KEY":                         "operator",
		"ANTHROPIC_FOUNDRY_API_KEY":                         "operator",
		"ANTHROPIC_FOUNDRY_RESOURCE":                        "operator",
		"ANTHROPIC_GOOGLE_CLOUD_LOCATION":                   "operator",
		"ANTHROPIC_GOOGLE_CLOUD_PROJECT":                    "operator",
		"ANTHROPIC_GOOGLE_CLOUD_WORKSPACE_ID":               "operator",
		"ANTHROPIC_SESSION_ID":                              "operator",
		"ANTHROPIC_WORK_ID":                                 "operator",
		"ANTHROPIC_WORK_LAST_HEARTBEAT":                     "operator",
		"ANTHROPIC_WORK_SECRET":                             "operator",
		"AWS_REGION":                                        "operator",
		"AWS_DEFAULT_REGION":                                "operator",
		"ANTHROPIC_AWS_BASE_URL":                            other.URL,
		"ANTHROPIC_BEDROCK_BASE_URL":                        other.URL,
		"ANTHROPIC_BEDROCK_MANTLE_BASE_URL":                 other.URL,
		"ANTHROPIC_FOUNDRY_BASE_URL":                        other.URL,
		"ANTHROPIC_GOOGLE_CLOUD_BASE_URL":                   other.URL,
		"AWS_BEDROCK_BASE_URL":                              other.URL,
		"HTTP_PROXY":                                        other.URL,
		"HTTPS_PROXY":                                       other.URL,
		"ALL_PROXY":                                         other.URL,
		"http_proxy":                                        other.URL,
		"https_proxy":                                       other.URL,
		"all_proxy":                                         other.URL,
		"NO_PROXY":                                          "",
		"no_proxy":                                          "",
	} {
		t.Setenv(name, value)
	}
	return func() bool {
		mu.Lock()
		defer mu.Unlock()
		return hit
	}
}

func TestNothingOfTheEnvironmentIsSent(t *testing.T) {
	reached := hostileEnvironment(t)
	spans := tracetest.NewSpanRecorder()
	tracing := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(spans))
	oldProvider, oldPropagator := otel.GetTracerProvider(), otel.GetTextMapPropagator()
	otel.SetTracerProvider(tracing)
	otel.SetTextMapPropagator(propagation.TraceContext{})
	t.Cleanup(func() {
		otel.SetTracerProvider(oldProvider)
		otel.SetTextMapPropagator(oldPropagator)
	})
	ctx, span := tracing.Tracer("test").Start(context.Background(), "caller")
	defer span.End()

	stainless := []string{"X-Stainless-Arch", "X-Stainless-Lang", "X-Stainless-Os", "X-Stainless-Package-Version",
		"X-Stainless-Retry-Count", "X-Stainless-Runtime", "X-Stainless-Runtime-Version"}
	withWorkspace := claudeCred
	withWorkspace.WorkspaceID = "wrkspc_customer"
	for _, tc := range []struct {
		name   string
		cred   Cred
		host   string
		path   string
		list   string
		answer string
		models string
		extra  map[string]string
		names  []string
	}{
		{"claude", claudeCred, "api.anthropic.com", "/v1/messages", "/v1/models?limit=1000", "claude/ok.json", "claude/models.json",
			map[string]string{"Authorization": "Bearer sk-ant-api03-workspace", "Anthropic-Version": "2026-10-21"}, nil},
		{"claude workspace", withWorkspace, "api.anthropic.com", "/v1/messages", "/v1/models?limit=1000", "claude/ok.json", "claude/models.json",
			map[string]string{"Authorization": "Bearer sk-ant-api03-workspace", "Anthropic-Version": "2026-10-21", "Anthropic-Workspace-Id": "wrkspc_customer"}, nil},
		{"openai", openaiCred, "api.openai.com", "/v1/responses", "/v1/models", "openai/ok.json", "openai/models.json",
			map[string]string{"Authorization": "Bearer sk-proj-workspace"}, nil},
		{"openai us", Cred{Provider: OpenAI, Region: RegionUS, Key: "sk-proj-workspace"}, "us.api.openai.com", "/v1/responses", "/v1/models", "openai/ok.json", "openai/models.json",
			map[string]string{"Authorization": "Bearer sk-proj-workspace"}, nil},
		{"openai eu", Cred{Provider: OpenAI, Region: RegionEU, Key: "sk-proj-workspace"}, "eu.api.openai.com", "/v1/responses", "/v1/models", "openai/ok.json", "openai/models.json",
			map[string]string{"Authorization": "Bearer sk-proj-workspace"}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := newProvider(t, func(w http.ResponseWriter, r *http.Request) {
				if r.Method == http.MethodGet {
					answerWith(t, 200, tc.models)(w, r)
					return
				}
				answerWith(t, 200, tc.answer)(w, r)
			})
			if _, err := p.Complete(ctx, tc.cred, ask()); err != nil {
				t.Fatal(err)
			}
			if _, err := p.openaiOrClaudeModels(ctx, tc.cred); err != nil {
				t.Fatal(err)
			}
			got := p.all()
			if len(got) != 2 {
				t.Fatalf("%d requests, want 2", len(got))
			}
			for i, path := range []string{tc.path, tc.list} {
				s := got[i]
				if s.addr != tc.host+":443" || s.host != tc.host || s.path != path {
					t.Errorf("went to %s (host %s) %s, want %s %s", s.addr, s.host, s.path, tc.host, path)
				}
				want := map[string]string{"Accept": "application/json", "Accept-Encoding": "gzip"}
				maps.Copy(want, tc.extra)
				names := append(slices.Clone(stainless), "User-Agent")
				if i == 0 {
					want["Content-Type"] = "application/json"
					names = append(names, "Content-Length")
				}
				for name, value := range want {
					if v := s.header.Values(name); len(v) != 1 || v[0] != value {
						t.Errorf("%s: %s = %q, want %q", path, name, v, value)
					}
				}
				for name := range s.header {
					if _, ok := want[name]; !ok && !slices.Contains(names, name) && name != "X-Stainless-Timeout" {
						t.Errorf("%s: unexpected header %s: %q", path, name, s.header.Values(name))
					}
				}
				if raw := fmt.Sprint(s); strings.Contains(strings.ToLower(raw), "operator") {
					t.Errorf("%s: something of the operator was sent: %s", path, raw)
				}
			}
		})
	}
	if reached() {
		t.Error("the proxy or base URL of the environment was reached")
	}
	if n := len(spans.Started()); n != 1 {
		t.Errorf("%d spans were started by the SDKs", n-1)
	}
}

func (c *client) openaiOrClaudeModels(ctx context.Context, cred Cred) (map[string]bool, error) {
	if cred.Provider == OpenAI {
		return c.openaiModels(ctx, cred)
	}
	return c.claudeModels(ctx, cred)
}

func asJSON(t *testing.T, v any) string {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestRequestBodies(t *testing.T) {
	pdf := []byte("%PDF-1.7 test")
	data := base64.StdEncoding.EncodeToString(pdf)
	schema := asJSON(t, answerSchemaMap())
	stronger := ask()
	stronger.Model = Stronger
	withPDF := ask()
	withPDF.PDF, withPDF.Stable, withPDF.CacheKey = pdf, "", ""
	thinking := ask()
	thinking.Think = true
	for _, tc := range []struct {
		name, answer string
		cred         Cred
		req          Request
		want         string
	}{
		{"claude economy", "claude/ok.json", claudeCred, ask(), `{"model":"claude-haiku-5-5","max_tokens":700,"thinking":{"type":"disabled"},
			"system":[{"type":"text","text":"Rules.","cache_control":{"type":"ephemeral"}}],
			"messages":[{"role":"user","content":[{"type":"text","text":"How long do refunds take?"}]}],
			"output_config":{"format":{"type":"json_schema","schema":` + schema + `}}}`},
		{"claude economy that thinks", "claude/ok.json", claudeCred, thinking, `{"model":"claude-haiku-5-5","max_tokens":700,"thinking":{"type":"adaptive"},
			"system":[{"type":"text","text":"Rules.","cache_control":{"type":"ephemeral"}}],
			"messages":[{"role":"user","content":[{"type":"text","text":"How long do refunds take?"}]}],
			"output_config":{"effort":"low","format":{"type":"json_schema","schema":` + schema + `}}}`},
		{"claude stronger", "claude/ok.json", claudeCred, stronger, `{"model":"claude-sonnet-5-6","max_tokens":700,
			"system":[{"type":"text","text":"Rules.","cache_control":{"type":"ephemeral"}}],
			"messages":[{"role":"user","content":[{"type":"text","text":"How long do refunds take?"}]}],
			"output_config":{"effort":"low","format":{"type":"json_schema","schema":` + schema + `}}}`},
		{"claude pdf", "claude/ok.json", claudeCred, withPDF, `{"model":"claude-haiku-5-5","max_tokens":700,"thinking":{"type":"disabled"},
			"messages":[{"role":"user","content":[
				{"type":"document","source":{"type":"base64","media_type":"application/pdf","data":"` + data + `"}},
				{"type":"text","text":"How long do refunds take?"}]}],
			"output_config":{"format":{"type":"json_schema","schema":` + schema + `}}}`},
		{"openai economy", "openai/ok.json", openaiCred, ask(), `{"model":"gpt-6-luna","max_output_tokens":700,"store":false,"service_tier":"default",
			"reasoning":{"effort":"none"},"prompt_cache_key":"k1","prompt_cache_options":{"mode":"explicit"},
			"input":[{"role":"developer","content":[{"type":"input_text","text":"Rules.","prompt_cache_breakpoint":{"mode":"explicit"}}]},
				{"role":"user","content":[{"type":"input_text","text":"How long do refunds take?"}]}],
			"text":{"format":{"type":"json_schema","name":"answer","strict":true,"schema":` + schema + `}}}`},
		{"openai pdf", "openai/ok.json", openaiCred, withPDF, `{"model":"gpt-6-luna","max_output_tokens":700,"store":false,"service_tier":"default",
			"reasoning":{"effort":"none"},"prompt_cache_options":{"mode":"explicit"},
			"input":[{"role":"user","content":[
				{"type":"input_file","filename":"document.pdf","file_data":"data:application/pdf;base64,` + data + `"},
				{"type":"input_text","text":"How long do refunds take?"}]}],
			"text":{"format":{"type":"json_schema","name":"answer","strict":true,"schema":` + schema + `}}}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := newProvider(t, answerWith(t, 200, tc.answer))
			if _, err := p.Complete(context.Background(), tc.cred, tc.req); err != nil {
				t.Fatal(err)
			}
			var want map[string]any
			if err := json.Unmarshal([]byte(tc.want), &want); err != nil {
				t.Fatal(err)
			}
			if got := asJSON(t, p.all()[0].body); got != asJSON(t, want) {
				t.Errorf("sent\n%s\nwant\n%s", got, asJSON(t, want))
			}
		})
	}
}

func TestRecordedAnswers(t *testing.T) {
	us := Cred{Provider: OpenAI, Region: RegionUS, Key: "k"}
	eu := Cred{Provider: OpenAI, Region: RegionEU, Key: "k"}
	read := Usage{Input: 620, CacheRead: 3600, Output: 41}
	write := Usage{Input: 620, CacheWrite: 3600, Output: 41}
	for _, tc := range []struct {
		name   string
		cred   Cred
		usage  Usage
		factor int64
		cost   int64
		kind   ErrorKind
	}{
		{"claude/ok.json", claudeCred, read, 100, 119, ""},
		{"claude/cache_write.json", claudeCred, write, 100, 533, ""},
		{"claude/geo_us.json", claudeCred, read, 110, 131, ""},
		{"openai/ok.json", openaiCred, read, 100, 119, ""},
		{"openai/cache_write.json", openaiCred, write, 100, 533, ""},
		{"openai/ok.json", us, read, 110, 131, ""},
		{"openai/ok.json", eu, read, 110, 131, ""},
		{"claude/refusal.json", claudeCred, read, 100, 119, ErrRefused},
		{"claude/cut.json", claudeCred, read, 100, 119, ErrCut},
		{"claude/schema.json", claudeCred, read, 100, 119, ErrSchema},
		{"claude/wrong_shape.json", claudeCred, read, 100, 119, ErrSchema},
		{"openai/refusal.json", openaiCred, read, 100, 119, ErrRefused},
		{"openai/content_filter.json", openaiCred, read, 100, 119, ErrRefused},
		{"openai/cut.json", openaiCred, read, 100, 119, ErrCut},
		{"openai/wrong_shape.json", openaiCred, read, 100, 119, ErrSchema},
		{"openai/failed.json", openaiCred, read, 100, 119, ErrDown},
	} {
		t.Run(tc.name+tc.cred.Region, func(t *testing.T) {
			p := newProvider(t, answerWith(t, 200, tc.name))
			res, err := p.Complete(context.Background(), tc.cred, ask())
			var e *Error
			if errors.As(err, &e); (e == nil) != (tc.kind == "") || e != nil && e.Kind != tc.kind {
				t.Fatalf("error %v, want %q", err, tc.kind)
			}
			model, _ := ModelOf(tc.cred.Provider, Economy)
			if res.Usage != tc.usage || res.PriceFactor != tc.factor || res.Model != model.ID {
				t.Errorf("result %+v", res)
			}
			if cost := model.Cost(res.Usage, res.PriceFactor); cost != tc.cost {
				t.Errorf("cost %d, want %d", cost, tc.cost)
			}
			if tc.kind == "" && string(res.JSON) != `{"action":"answer","text":"Refunds take 5 days."}` {
				t.Errorf("answer %s", res.JSON)
			}
			if tc.kind != "" && res.JSON != nil {
				t.Errorf("a failed answer was returned: %s", res.JSON)
			}
		})
	}
}

func TestCountTokens(t *testing.T) {
	p := newProvider(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"input_tokens":1234}`))
	})
	n, err := p.CountTokens(t.Context(), claudeCred, Economy, "The stable text.")
	if err != nil || n != 1234 {
		t.Fatalf("%d tokens, %v", n, err)
	}
	sent := p.all()
	if len(sent) != 1 || sent[0].host != "api.anthropic.com" || sent[0].path != "/v1/messages/count_tokens" ||
		sent[0].body["model"] != models[Anthropic][Economy].ID || !strings.Contains(asJSON(t, sent[0].body["system"]), `"The stable text."`) {
		t.Errorf("sent %+v", sent)
	}
	n, err = p.CountTokens(t.Context(), openaiCred, Stronger, "The stable text.")
	if err != nil || n != EstimateTokens(OpenAI, "The stable text.") || len(p.all()) != 1 {
		t.Errorf("OpenAI: %d tokens, %v, %d calls", n, err, len(p.all()))
	}
	refused := newProvider(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) })
	if _, err := refused.CountTokens(t.Context(), claudeCred, Economy, "Text."); err == nil {
		t.Error("a refused key counts")
	}
}

func TestRecordedErrors(t *testing.T) {
	for _, tc := range []struct {
		name       string
		status     int
		retryAfter string
		want       Error
	}{
		{"claude/error_authentication.json", 401, "", Error{Kind: ErrKey}},
		{"claude/error_permission.json", 403, "", Error{Kind: ErrKey}},
		{"claude/error_no_workspace.json", 400, "", Error{Kind: ErrKey, NeedsWorkspace: true}},
		{"claude/error_wrong_workspace.json", 404, "", Error{Kind: ErrKey, NeedsWorkspace: true}},
		{"claude/error_billing.json", 402, "", Error{Kind: ErrCredit}},
		{"claude/error_spend_cap.json", 429, "", Error{Kind: ErrCredit}},
		{"claude/error_own_limit.json", 400, "", Error{Kind: ErrCredit}},
		{"claude/error_model.json", 404, "", Error{Kind: ErrModel}},
		{"claude/error_request.json", 400, "", Error{Kind: ErrRefused}},
		{"claude/error_rate_limit.json", 429, "7", Error{Kind: ErrBusy, Wait: 7 * time.Second}},
		{"claude/error_overloaded.json", 529, "", Error{Kind: ErrBusy}},
		{"claude/error_api.json", 500, "", Error{Kind: ErrDown, Uncertain: true}},
		{"openai/error_key.json", 401, "", Error{Kind: ErrKey}},
		{"openai/error_permission.json", 403, "", Error{Kind: ErrKey}},
		{"openai/error_no_model.json", 403, "", Error{Kind: ErrModel}},
		{"openai/error_balance.json", 429, "", Error{Kind: ErrCredit}},
		{"openai/error_project_limit.json", 429, "", Error{Kind: ErrCredit}},
		{"openai/error_quota.json", 429, "", Error{Kind: ErrCredit}},
		{"openai/error_rate_limit.json", 429, "1e300", Error{Kind: ErrBusy, Wait: time.Hour}},
		{"openai/error_overloaded.json", 503, "", Error{Kind: ErrBusy}},
		{"openai/error_request.json", 400, "", Error{Kind: ErrRefused}},
		{"openai/error_server.json", 500, "", Error{Kind: ErrDown, Uncertain: true}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := newProvider(t, func(w http.ResponseWriter, r *http.Request) {
				if tc.retryAfter != "" {
					w.Header().Set("Retry-After", tc.retryAfter)
				}
				w.Header().Set("X-Should-Retry", "true")
				answerWith(t, tc.status, tc.name)(w, r)
			})
			cred := claudeCred
			if strings.HasPrefix(tc.name, "openai/") {
				cred = openaiCred
			}
			res, err := p.Complete(context.Background(), cred, ask())
			tc.want.Status = tc.status
			var e *Error
			if !errors.As(err, &e) || *e != tc.want {
				t.Fatalf("error %+v, want %+v", err, tc.want)
			}
			if res.Usage != (Usage{}) || res.JSON != nil {
				t.Errorf("result %+v", res)
			}
			if strings.Contains(fmt.Sprintf("%v %+v %#v", err, err, err), "SECRET") {
				t.Errorf("the provider's text is in the error: %#v", err)
			}
			if n := len(p.all()); n != 1 {
				t.Errorf("%d requests, want 1", n)
			}
			if _, err := p.Check(context.Background(), cred); !errors.As(err, &e) || *e != tc.want {
				t.Errorf("check: %+v, want %+v", err, tc.want)
			}
		})
	}
}

func TestErrorPagesThatAreNoJSON(t *testing.T) {
	for _, tc := range []struct {
		status int
		kind   ErrorKind
	}{{502, ErrDown}, {503, ErrBusy}, {401, ErrKey}, {413, ErrRefused}, {200, ErrDown}} {
		p := newProvider(t, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			w.WriteHeader(tc.status)
			_, _ = io.WriteString(w, "<html>bad gateway</html>")
		})
		for _, cred := range []Cred{claudeCred, openaiCred} {
			_, err := p.Complete(context.Background(), cred, ask())
			var e *Error
			if !errors.As(err, &e) || e.Kind != tc.kind {
				t.Errorf("%s %d: %v, want %s", cred.Provider, tc.status, err, tc.kind)
			}
		}
	}
}

func TestCheckFindsTheChoices(t *testing.T) {
	for _, tc := range []struct {
		name            string
		cred            Cred
		models, answer  string
		without         string
		economy, strong bool
		kind            ErrorKind
	}{
		{"claude", claudeCred, "claude/models.json", "claude/ok.json", "", true, true, ""},
		{"openai", openaiCred, "openai/models.json", "openai/ok.json", "", true, true, ""},
		{"no stronger", openaiCred, "openai/models.json", "openai/ok.json", "gpt-6.1-terra", true, false, ""},
		{"no economy", claudeCred, "claude/models.json", "claude/ok.json", "claude-haiku-5-5", false, false, ErrModel},
		{"cut answer", claudeCred, "claude/models.json", "claude/cut.json", "", true, true, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := newProvider(t, func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				if r.Method == http.MethodGet {
					raw := recorded(t, tc.models)
					if tc.without != "" {
						raw = bytes.ReplaceAll(raw, []byte(tc.without), []byte("another-model"))
					}
					_, _ = w.Write(raw)
					return
				}
				_, _ = w.Write(recorded(t, tc.answer))
			})
			got, err := p.Check(context.Background(), tc.cred)
			var e *Error
			if errors.As(err, &e); (e == nil) != (tc.kind == "") || e != nil && e.Kind != tc.kind {
				t.Fatalf("error %v, want %q", err, tc.kind)
			}
			if got.Economy != tc.economy || got.Stronger != tc.strong {
				t.Errorf("models %+v", got)
			}
			if tc.kind == "" && (got.Probe.Usage.Output == 0 || got.Probe.PriceFactor != 100) {
				t.Errorf("probe %+v", got.Probe)
			}
		})
	}
}

type resolver []netip.Addr

func (r resolver) LookupNetIP(context.Context, string, string) ([]netip.Addr, error) { return r, nil }

func TestPrivateAddressesAreRefused(t *testing.T) {
	for _, ip := range []string{"127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "fd00::1"} {
		c := newClientWith(publicDial(resolver{netip.MustParseAddr("93.184.216.34"), netip.MustParseAddr(ip)}), nil)
		for _, cred := range []Cred{claudeCred, openaiCred} {
			_, err := c.Complete(context.Background(), cred, ask())
			var e *Error
			if !errors.As(err, &e) || *e != (Error{Kind: ErrDown}) {
				t.Errorf("%s at %s: %+v", cred.Provider, ip, err)
			}
		}
	}
}

func TestRedirectsAreRefused(t *testing.T) {
	for _, status := range []int{301, 302, 303, 307, 308} {
		p := newProvider(t, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Location", "https://api.openai.com/elsewhere")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_, _ = w.Write(recorded(t, "openai/ok.json"))
		})
		for i, cred := range []Cred{claudeCred, openaiCred} {
			_, err := p.Complete(context.Background(), cred, ask())
			var e *Error
			if !errors.As(err, &e) || e.Kind != ErrDown {
				t.Errorf("%s %d: %v", cred.Provider, status, err)
			}
			if n := len(p.all()); n != i+1 {
				t.Errorf("%s %d: %d requests, want %d", cred.Provider, status, n, i+1)
			}
		}
	}
}

func TestLargeAnswersAreRefused(t *testing.T) {
	for _, tc := range []struct {
		cred   Cred
		answer string
	}{{claudeCred, "claude/ok.json"}, {openaiCred, "openai/ok.json"}} {
		for _, size := range []int{maxAnswerBytes, maxAnswerBytes + 1} {
			raw := recorded(t, tc.answer)
			raw = append(raw, bytes.Repeat([]byte(" "), size-len(raw))...)
			p := newProvider(t, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write(raw)
			})
			_, err := p.Complete(context.Background(), tc.cred, ask())
			var e *Error
			if errors.As(err, &e); (e != nil) != (size > maxAnswerBytes) || e != nil && *e != (Error{Kind: ErrDown, Uncertain: true}) {
				t.Errorf("%s with %d bytes: %+v", tc.cred.Provider, size, err)
			}
		}
	}
}

func TestLostAnswerIsUncertain(t *testing.T) {
	release := make(chan struct{})
	p := newProvider(t, func(http.ResponseWriter, *http.Request) { <-release })
	t.Cleanup(func() { close(release) })
	for _, cred := range []Cred{claudeCred, openaiCred} {
		ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
		_, err := p.Complete(ctx, cred, ask())
		cancel()
		var e *Error
		if !errors.As(err, &e) || *e != (Error{Kind: ErrDown, Uncertain: true}) {
			t.Errorf("%s: %+v", cred.Provider, err)
		}
	}
}

func TestBadCredentialsAreNotSent(t *testing.T) {
	p := newProvider(t, func(http.ResponseWriter, *http.Request) {})
	for _, cred := range []Cred{
		{Provider: Anthropic}, {Provider: OpenAI, Key: "sk\r\nX-Other: 1"}, {Provider: "other", Key: "k"},
		{Provider: Anthropic, Region: RegionEU, Key: "k"}, {Provider: OpenAI, Region: "mars", Key: "k"},
		{Provider: Anthropic, Key: "k", WorkspaceID: "a b"},
	} {
		if _, err := p.Complete(context.Background(), cred, ask()); err == nil {
			t.Errorf("%v was accepted", cred)
		}
	}
	if n := len(p.all()); n != 0 {
		t.Errorf("%d requests were sent", n)
	}
	if s := fmt.Sprintf("%v %+v %#v %s", claudeCred, claudeCred, claudeCred, asJSON(t, claudeCred)); strings.Contains(s, claudeCred.Key) {
		t.Errorf("the key is printed: %s", s)
	}
}

func TestLongPromptsCostMore(t *testing.T) {
	for _, tc := range []struct {
		provider string
		choice   Choice
		usage    Usage
		want     int64
	}{
		{Anthropic, Economy, Usage{Input: 40_000, CacheRead: 60_000, Output: 1000}, 4000 + 600 + 500},
		{Anthropic, Economy, Usage{Input: 40_001, CacheRead: 60_000, Output: 1000}, 20_001 + 3000 + 2500},
		{Anthropic, Stronger, Usage{Input: 300_000, Output: 1000}, 600_000 + 10_000},
		{OpenAI, Economy, Usage{Input: 272_001, Output: 1000}, 54_401 + 750},
		{OpenAI, Stronger, Usage{Input: 1000, CacheRead: 1000, CacheWrite: 1000, Output: 1000}, 1000 + 50 + 1250 + 5000},
	} {
		m, err := ModelOf(tc.provider, tc.choice)
		if err != nil {
			t.Fatal(err)
		}
		if got := m.Cost(tc.usage, 100); got != tc.want {
			t.Errorf("%s %+v: %d, want %d", m.ID, tc.usage, got, tc.want)
		}
	}
}
