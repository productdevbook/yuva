package api

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
	"github.com/productdevbook/yuva/api/internal/webhook"
)

const (
	oauthAccessPrefix  = "yuva_at_"
	oauthRefreshPrefix = "yuva_rt_"
	oauthClientPrefix  = "yuva_client_"
	oauthAccessTTL     = time.Hour
	oauthRefreshTTL    = 30 * 24 * time.Hour
	// Member apps stay signed in over a leave, and may repeat a refresh whose answer was lost.
	deviceRefreshTTL   = 90 * 24 * time.Hour
	deviceRefreshGrace = time.Minute
	oauthCodeTTL       = time.Minute
	oauthRequestTTL    = 10 * time.Minute
	oauthMetadataTTL   = 24 * time.Hour
	oauthConsentPath   = "/oauth/consent"
	oauthMaxDocBytes   = 64 << 10
	oauthMaxRedirects  = 20
	oauthMaxURIBytes   = 2000
	oauthMaxStateBytes = 2000
	tokenKindAccess    = "access"
	tokenKindRefresh   = "refresh"
	clientKindRegister = "registered"
	clientKindBuiltin  = "builtin"
	maxDeviceName      = 100
	// memberAppsAPI is the member app contract version GET /v1/version names.
	memberAppsAPI = 1
)

const memberAppsOffDetail = "member apps are turned off on this server"

var (
	errTokenExpired       = problem(http.StatusUnauthorized, "token_expired", "the access token has expired; refresh it")
	errTokenWrongResource = problem(http.StatusUnauthorized, "token_wrong_resource", "this token was issued for /mcp only; request one for the server's public URL to call /v1")
	errTokenWorkspace     = problem(http.StatusForbidden, "workspace_mismatch", "the token belongs to another workspace")
	errOAuthRequestGone   = problem(http.StatusNotFound, "not_found", "no such authorization request, or it has expired")
	errOAuthGrantGone     = problem(http.StatusNotFound, "not_found", "no such connected app")
	errMemberAppsDisabled = problem(http.StatusForbidden, "member_apps_disabled", memberAppsOffDetail)
	errMemberAppOwnGrant  = problem(http.StatusForbidden, "member_session_required", "this app can sign out only itself; another app needs a member session or Yuva's own app")
	errMemberAppNarrowed  = errValidation("a member app signs in as you; it cannot be limited to inboxes or to drafts")
)

// managerScopes need an owner or admin; tokens of agents are never offered them, and ownerScopes
// are offered to owners only. feedback:write, analytics:write, help:publish and changelog:publish
// are for API keys only and offered to nobody; namedScopes only to a request that names them.
var (
	ownerScopes    = []oas.ApiKeyScope{oas.AuditRead}
	managerScopes  = []oas.ApiKeyScope{oas.ConversationsDelete, oas.ConversationsExport, oas.InboxesManage, oas.LabelsWrite, oas.CannedRepliesWrite, oas.WebhooksManage, oas.WorkspaceManage, oas.ListsWrite, oas.BroadcastsWrite, oas.BroadcastsSend, oas.MigrationsManage, oas.AnalyticsManage, oas.IntegrationsManage, oas.FieldsManage, oas.AutomationsManage}
	keyOnlyScopes  = []oas.ApiKeyScope{oas.FeedbackWrite, oas.AnalyticsWrite, oas.HelpPublish, oas.ChangelogPublish}
	namedScopes    = []oas.ApiKeyScope{oas.RoadmapStage, oas.ConversationsExport}
	privateSchemeR = regexp.MustCompile(`^[a-z][a-z0-9+.-]*$`)
	refusedSchemes = []string{"javascript", "data", "file", "vbscript", "about", "blob", "ftp", "ws", "wss", "mailto", "tel", "http", "https"}
)

func (s *Server) apiResource() string { return s.auth.PublicURL }

// builtinClients are Yuva's own apps, inserted by migration 00208.
var builtinClients = []string{"yuva_client_ios", "yuva_client_android"}

func builtinClient(clientID string) bool { return slices.Contains(builtinClients, clientID) }

// memberAppRefused reports a built-in client while the operator has member apps turned off.
func (s *Server) memberAppRefused(clientID string) bool {
	return s.auth.MemberAppsOff && builtinClient(clientID)
}

// firstParty reports the member apps: the built-in clients and those the operator lists. Every other
// client is an assistant whose deliveries follow bots_may_send.
func (s *Server) firstParty(clientID string) bool {
	return builtinClient(clientID) || (s.auth.FirstPartyClients != nil && s.auth.FirstPartyClients(clientID))
}

func memberAppScopeNames() []string {
	out := make([]string, len(memberAppScopes))
	for i, sc := range memberAppScopes {
		out[i] = string(sc)
	}
	return out
}

func (s *Server) mcpResource() string { return s.auth.PublicURL + "/mcp" }

func normalizeResource(r string) string { return strings.TrimSuffix(strings.TrimSpace(r), "/") }

func (s *Server) resourceKind(resource string) oas.OAuthResource {
	if resource == s.mcpResource() {
		return oas.OAuthResourceMcp
	}
	return oas.OAuthResourceApi
}

func grantableScopes() []string {
	var out []string
	for _, sc := range allScopes {
		if !slices.Contains(keyOnlyScopes, sc) {
			out = append(out, string(sc))
		}
	}
	return out
}

// offeredScopes are the requested scopes (every scope but namedScopes when none were requested) that a member
// with role can use.
func offeredScopes(requested []string, role string) []oas.ApiKeyScope {
	out := []oas.ApiKeyScope{}
	for _, sc := range allScopes {
		if slices.Contains(keyOnlyScopes, sc) || (requested != nil && !slices.Contains(requested, string(sc))) || (requested == nil && slices.Contains(namedScopes, sc)) {
			continue
		}
		if role == roleAgent && slices.Contains(managerScopes, sc) {
			continue
		}
		if role != roleOwner && slices.Contains(ownerScopes, sc) {
			continue
		}
		out = append(out, sc)
	}
	return out
}

// resolveOAuthAccess turns an OAuth access token into its member, narrowed by the grant.
func (s *Server) resolveOAuthAccess(ctx context.Context, token string, kind access, selected *uuid.UUID, forMCP bool) (principal, error) {
	a, err := s.st.GetOAuthAccess(ctx, hashSecret(token))
	if store.IsNotFound(err) {
		return principal{}, errUnauthenticated
	}
	if err != nil {
		return principal{}, err
	}
	if !s.now().Before(a.ExpiresAt) {
		return principal{}, errTokenExpired
	}
	mcpOnly := a.Resource == s.mcpResource()
	if !mcpOnly && a.Resource != s.apiResource() {
		return principal{}, errUnauthenticated
	}
	if mcpOnly && !forMCP {
		return principal{}, errTokenWrongResource
	}
	if s.memberAppRefused(a.ClientKey) {
		return principal{}, errMemberAppsDisabled
	}
	p := principal{
		grantID: a.GrantID, workspaceID: a.WorkspaceID, memberID: a.MemberID, role: a.Role, scopes: a.Scopes,
		client: a.ClientName, mcpOnly: mcpOnly, firstParty: s.firstParty(a.ClientKey), builtin: builtinClient(a.ClientKey), botsMaySend: a.BotsMaySend, broadcastsByKeys: a.BroadcastsByKeys,
		draftsOnly: a.DraftsOnly, limited: a.InboxLimited,
		activeAt: a.LastActiveAt,
	}
	if p.memberApp() {
		p.personID, p.ssoSettings = a.PersonID, a.SsoSettingsID
		if a.SsoSettingsID != nil {
			p.ssoWorkspace = &a.WorkspaceID
		}
	} else {
		p.via = a.ClientName
	}
	if kind != accessMemberOrKey && !p.memberApp() {
		return principal{}, errMemberSessionRequired
	}
	if selected != nil && *selected != a.WorkspaceID {
		return principal{}, errTokenWorkspace
	}
	if err := s.ssoGate(ctx, a.WorkspaceID, a.PersonID, a.Role, a.SsoSettingsID); err != nil {
		return principal{}, err
	}
	return p, nil
}

// meterBearer applies the per-token rate limit to an API key or OAuth grant and counts a grant's
// request for Connected apps.
func (s *Server) meterBearer(ctx context.Context, p principal) error {
	key := "bearer:" + p.keyID.String()
	if p.isGrant() {
		key = "bearer:" + p.grantID.String()
	}
	now := s.now()
	if ok, wait := s.limits.allowWait(memberTraffic(ctx), nil, key, limitBearer); !ok {
		return rateLimited(wait)
	}
	if !p.isGrant() {
		return nil
	}
	return s.st.CountOAuthGrantRequest(ctx, store.CountOAuthGrantRequestParams{
		Now: now, Month: monthOf(now), WorkspaceID: p.workspaceID, ID: p.grantID,
	})
}

func (s *Server) serveOAuthServerMetadata(w http.ResponseWriter, r *http.Request) {
	yes := true
	base := s.auth.PublicURL
	register, revoke := base+"/oauth/register", base+"/oauth/revoke"
	scopes := grantableScopes()
	writeOAuthJSON(w, http.StatusOK, oas.OAuthServerMetadata{
		Issuer:                                     base,
		AuthorizationEndpoint:                      base + "/oauth/authorize",
		TokenEndpoint:                              base + "/oauth/token",
		RegistrationEndpoint:                       &register,
		RevocationEndpoint:                         &revoke,
		ScopesSupported:                            &scopes,
		ResponseTypesSupported:                     []string{"code"},
		GrantTypesSupported:                        &[]string{"authorization_code", "refresh_token"},
		TokenEndpointAuthMethodsSupported:          &[]string{"none"},
		RevocationEndpointAuthMethodsSupported:     &[]string{"none"},
		CodeChallengeMethodsSupported:              &[]string{"S256"},
		ClientIdMetadataDocumentSupported:          &yes,
		AuthorizationResponseIssParameterSupported: &yes,
	})
}

func (s *Server) serveResourceMetadata(resource, name string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scopes := grantableScopes()
		writeOAuthJSON(w, http.StatusOK, oas.OAuthResourceMetadata{
			Resource: resource, AuthorizationServers: &[]string{s.auth.PublicURL}, ScopesSupported: &scopes,
			BearerMethodsSupported: &[]string{"header"}, ResourceName: &name,
		})
	}
}

func writeOAuthJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

type oauthError struct {
	status      int
	code        string
	description string
}

func (e *oauthError) Error() string { return e.code + ": " + e.description }

func oauthErr(code, description string) *oauthError {
	return &oauthError{status: http.StatusBadRequest, code: code, description: description}
}

func (s *Server) writeOAuthError(w http.ResponseWriter, r *http.Request, err error) {
	var oe *oauthError
	if errors.As(err, &oe) {
		d := oe.description
		writeOAuthJSON(w, oe.status, oas.OAuthError{Error: oe.code, ErrorDescription: &d})
		return
	}
	var ae *apiError
	if errors.As(err, &ae) && ae.Status == http.StatusTooManyRequests {
		writeProblem(w, ae)
		return
	}
	s.log.ErrorContext(r.Context(), "oauth", slog.String("path", r.URL.Path), slog.Any("error", err))
	writeOAuthJSON(w, http.StatusInternalServerError, oas.OAuthError{Error: "server_error"})
}

// validRedirectURI accepts https, http on a loopback host, and private-use schemes of native apps.
func validRedirectURI(raw string) bool {
	if raw == "" || len(raw) > oauthMaxURIBytes || strings.Contains(raw, "#") {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil {
		return false
	}
	switch u.Scheme {
	case "https":
		return u.Host != ""
	case "http":
		return loopbackHost(u.Hostname())
	}
	if slices.Contains(refusedSchemes, u.Scheme) || !privateSchemeR.MatchString(u.Scheme) {
		return false
	}
	return u.Opaque != "" || u.Path != "" || u.Host != ""
}

// redirectMatches compares exactly, except that an http redirect on a loopback host may use any
// port (RFC 8252 section 7.3). localhost counts as loopback because Claude Code registers it.
func redirectMatches(registered, requested string) bool {
	if registered == requested {
		return true
	}
	r, err := url.Parse(registered)
	if err != nil || r.Scheme != "http" || !loopbackHost(r.Hostname()) {
		return false
	}
	q, err := url.Parse(requested)
	if err != nil || !validRedirectURI(requested) {
		return false
	}
	return q.Scheme == r.Scheme && q.Hostname() == r.Hostname() && q.User == nil &&
		q.EscapedPath() == r.EscapedPath() && q.RawQuery == r.RawQuery && q.ForceQuery == r.ForceQuery
}

func redirectHost(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return raw
	}
	if u.Scheme == "http" || u.Scheme == "https" {
		return u.Host
	}
	return u.Scheme + ":"
}

func withQuery(raw string, params map[string]string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return raw
	}
	q := u.Query()
	for k, v := range params {
		if v != "" {
			q.Set(k, v)
		}
	}
	u.RawQuery = q.Encode()
	return u.String()
}

type clientMetadata struct {
	ClientID                string   `json:"client_id"`
	RedirectURIs            []string `json:"redirect_uris"`
	ClientName              string   `json:"client_name"`
	ClientURI               string   `json:"client_uri"`
	TokenEndpointAuthMethod string   `json:"token_endpoint_auth_method"`
	GrantTypes              []string `json:"grant_types"`
	ResponseTypes           []string `json:"response_types"`
}

// check validates what both registration and metadata documents describe, and fills the name.
func (m *clientMetadata) check() error {
	if len(m.RedirectURIs) == 0 || len(m.RedirectURIs) > oauthMaxRedirects {
		return oauthErr("invalid_redirect_uri", "redirect_uris must list 1 to 20 URIs")
	}
	for _, u := range m.RedirectURIs {
		if !validRedirectURI(u) {
			return oauthErr("invalid_redirect_uri", "redirect URIs must be https, http on a loopback host, or a private-use scheme, without a fragment: "+u)
		}
	}
	// Grant types Yuva does not offer are ignored, not refused: claude.ai's metadata document also
	// lists jwt-bearer, and the token endpoint only ever honours authorization_code and refresh_token.
	if len(m.GrantTypes) > 0 && !slices.Contains(m.GrantTypes, "authorization_code") {
		return oauthErr("invalid_client_metadata", "grant_types must include authorization_code")
	}
	for _, t := range m.ResponseTypes {
		if t != "code" {
			return oauthErr("invalid_client_metadata", "response_types may hold only code")
		}
	}
	m.ClientName = strings.TrimSpace(m.ClientName)
	if n := []rune(m.ClientName); len(n) > 200 {
		m.ClientName = string(n[:200])
	}
	if m.ClientName == "" {
		m.ClientName = redirectHost(m.RedirectURIs[0])
	}
	if u, err := url.Parse(m.ClientURI); m.ClientURI != "" && (err != nil || u.Scheme != "https" || u.Host == "" || len(m.ClientURI) > oauthMaxURIBytes) {
		m.ClientURI = ""
	}
	return nil
}

func optional(v string) *string {
	if v == "" {
		return nil
	}
	return &v
}

func (s *Server) serveOAuthRegister(w http.ResponseWriter, r *http.Request) {
	if err := s.rateLimit(r.Context(), rateCheck{"oauth-register:" + rateIP(s.clientIP(r)), limitRegisterPerIP}); err != nil {
		s.writeOAuthError(w, r, &oauthError{status: http.StatusTooManyRequests, code: "rate_limited", description: "too many registrations from this address; try again later"})
		return
	}
	var m clientMetadata
	if err := json.NewDecoder(io.LimitReader(r.Body, oauthMaxDocBytes)).Decode(&m); err != nil {
		s.writeOAuthError(w, r, oauthErr("invalid_client_metadata", "the body must be a JSON object of client metadata"))
		return
	}
	if err := m.check(); err != nil {
		s.writeOAuthError(w, r, err)
		return
	}
	now := s.now()
	c, err := s.st.CreateOAuthClient(r.Context(), store.CreateOAuthClientParams{
		ID: newID(), ClientID: oauthClientPrefix + randomToken(18), Kind: clientKindRegister, Name: m.ClientName,
		ClientUri: optional(m.ClientURI), RedirectUris: m.RedirectURIs, CreatedAt: now,
	})
	if err != nil {
		s.writeOAuthError(w, r, err)
		return
	}
	grants := []oas.OAuthClientRegistrationGrantTypes{"authorization_code", "refresh_token"}
	responses := []oas.OAuthClientRegistrationResponseTypes{"code"}
	none := "none"
	writeOAuthJSON(w, http.StatusCreated, oas.OAuthClientRegistration{
		ClientId: c.ClientID, ClientIdIssuedAt: now.Unix(), RedirectUris: c.RedirectUris, ClientName: &c.Name,
		ClientUri: c.ClientUri, TokenEndpointAuthMethod: &none, GrantTypes: &grants, ResponseTypes: &responses,
	})
}

var (
	errUnknownClient = oauthErr("invalid_client", "unknown client_id")
	errMemberAppsOff = oauthErr("invalid_client", memberAppsOffDetail)
	errOtherResource = oauthErr("invalid_target", "resource does not match the authorization")
)

// oauthClient finds a registered or built-in client, or fetches and caches a Client ID Metadata Document.
func (s *Server) oauthClient(ctx context.Context, clientID string) (store.OauthClient, error) {
	c, err := s.st.GetOAuthClientByClientID(ctx, clientID)
	if err != nil && !store.IsNotFound(err) {
		return c, err
	}
	if !strings.HasPrefix(clientID, "https://") {
		if err != nil || (c.Kind != clientKindRegister && c.Kind != clientKindBuiltin) {
			return c, errUnknownClient
		}
		if s.memberAppRefused(clientID) {
			return c, errMemberAppsOff
		}
		return c, nil
	}
	if err == nil && c.FetchedAt != nil && s.now().Sub(*c.FetchedAt) < oauthMetadataTTL {
		return c, nil
	}
	m, err := s.fetchClientMetadata(ctx, clientID)
	if err != nil {
		return c, err
	}
	return s.st.SaveMetadataClient(ctx, store.SaveMetadataClientParams{
		ID: newID(), ClientID: clientID, Name: m.ClientName, ClientUri: optional(m.ClientURI), RedirectUris: m.RedirectURIs, Now: s.now(),
	})
}

func (s *Server) fetchClientMetadata(ctx context.Context, clientID string) (clientMetadata, error) {
	var m clientMetadata
	u, err := url.Parse(clientID)
	if err != nil || len(clientID) > oauthMaxURIBytes || u.Scheme != "https" || u.User != nil || u.Fragment != "" ||
		u.Path == "" || u.Path == "/" || slices.Contains(strings.Split(u.Path, "/"), ".") || slices.Contains(strings.Split(u.Path, "/"), "..") {
		return m, oauthErr("invalid_client", "a client_id URL must be https with a path, without credentials, fragment or dot segments")
	}
	if _, err := webhook.CheckURL(clientID, s.webhooks.AllowPrivate); err != nil {
		return m, oauthErr("invalid_client", "the client_id URL points to an address the server does not fetch")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, clientID, nil)
	if err != nil {
		return m, oauthErr("invalid_client", "the client_id URL is not valid")
	}
	req.Header.Set("Accept", "application/json")
	res, err := s.hooks.Do(req)
	if err != nil {
		return m, oauthErr("invalid_client", "the client metadata document could not be fetched")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return m, oauthErr("invalid_client", "the client metadata document answered "+res.Status)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, oauthMaxDocBytes+1))
	if err != nil || len(body) > oauthMaxDocBytes || json.Unmarshal(body, &m) != nil {
		return m, oauthErr("invalid_client", "the client metadata document is not a JSON object of at most 64 KiB")
	}
	if m.ClientID != clientID {
		return m, oauthErr("invalid_client", "the client metadata document's client_id must equal its URL")
	}
	if m.TokenEndpointAuthMethod != "" && m.TokenEndpointAuthMethod != "none" {
		return m, oauthErr("invalid_client", "only public clients (token_endpoint_auth_method none) are supported")
	}
	if err := m.check(); err != nil {
		return m, oauthErr("invalid_client", err.(*oauthError).description)
	}
	if m.ClientName == redirectHost(m.RedirectURIs[0]) {
		m.ClientName = u.Host
	}
	return m, nil
}

func validChallenge(c string) bool {
	if len(c) != 43 {
		return false
	}
	_, err := base64.RawURLEncoding.DecodeString(c)
	return err == nil
}

func (s *Server) serveOAuthAuthorize(w http.ResponseWriter, r *http.Request) {
	plain := func(status int, msg string) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		_, _ = io.WriteString(w, msg+"\n")
	}
	if err := s.rateLimit(r.Context(), rateCheck{"oauth-authorize:" + rateIP(s.clientIP(r)), limitAuthorizePerIP}); err != nil {
		plain(http.StatusTooManyRequests, "rate_limited: too many authorization requests; try again in a minute")
		return
	}
	q := r.URL.Query()
	ctx := r.Context()
	client, err := s.oauthClient(ctx, q.Get("client_id"))
	if err != nil {
		var oe *oauthError
		if errors.As(err, &oe) {
			plain(http.StatusBadRequest, oe.code+": "+oe.description)
			return
		}
		s.log.ErrorContext(ctx, "oauth authorize", slog.Any("error", err))
		plain(http.StatusInternalServerError, "server_error")
		return
	}
	redirect := q.Get("redirect_uri")
	switch {
	case redirect == "" && len(client.RedirectUris) == 1:
		redirect = client.RedirectUris[0]
	case redirect == "":
		plain(http.StatusBadRequest, "invalid_request: redirect_uri is required for a client with several redirect URIs")
		return
	case !slices.ContainsFunc(client.RedirectUris, func(registered string) bool { return redirectMatches(registered, redirect) }):
		plain(http.StatusBadRequest, "invalid_request: redirect_uri does not match any of the client's redirect URIs")
		return
	}
	state := q.Get("state")
	fail := func(code, description string) {
		http.Redirect(w, r, withQuery(redirect, map[string]string{
			"error": code, "error_description": description, "state": state, "iss": s.auth.PublicURL,
		}), http.StatusFound)
	}
	if s.noPanel {
		fail("temporarily_unavailable", "this server does not serve the panel, so it cannot ask for consent; use an API key")
		return
	}
	if q.Get("response_type") != "code" {
		fail("unsupported_response_type", "only response_type=code is supported")
		return
	}
	challenge := q.Get("code_challenge")
	if q.Get("code_challenge_method") != "S256" || !validChallenge(challenge) {
		fail("invalid_request", "PKCE is required: code_challenge_method=S256 and a 43-character code_challenge")
		return
	}
	if len(state) > oauthMaxStateBytes {
		fail("invalid_request", "state is too long")
		return
	}
	resources := q["resource"]
	if len(resources) != 1 {
		fail("invalid_target", "send exactly one resource: "+s.mcpResource()+" or "+s.apiResource())
		return
	}
	resource := normalizeResource(resources[0])
	if resource != s.mcpResource() && resource != s.apiResource() {
		fail("invalid_target", "resource must be "+s.mcpResource()+" or "+s.apiResource())
		return
	}
	if resource == s.apiResource() && !s.firstParty(client.ClientID) {
		fail("invalid_target", "this client may ask only for "+s.mcpResource()+"; "+s.apiResource()+" is for the server's own member apps")
		return
	}
	var device *string
	if q.Has("device_name") {
		name := strings.TrimSpace(q.Get("device_name"))
		if n := utf8.RuneCountInString(name); n < 1 || n > maxDeviceName || !utf8.ValidString(name) || strings.ContainsFunc(name, unicode.IsControl) {
			fail("invalid_request", "device_name must be 1 to 100 characters")
			return
		}
		device = &name
	}
	var workspace *uuid.UUID
	if raw := q.Get("workspace_id"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil {
			fail("invalid_request", "workspace_id must be a workspace id")
			return
		}
		workspace = &id
	}
	var scopes []string
	if builtinClient(client.ClientID) {
		scopes = memberAppScopeNames()
	} else if raw := strings.Fields(q.Get("scope")); len(raw) > 0 {
		scopes = []string{}
		for _, sc := range raw {
			if !slices.Contains(allScopes, oas.ApiKeyScope(sc)) {
				fail("invalid_scope", "unknown scope "+sc)
				return
			}
			if !slices.Contains(scopes, sc) {
				scopes = append(scopes, sc)
			}
		}
	}
	now := s.now()
	id := newID()
	if err := s.st.CreateOAuthRequest(ctx, store.CreateOAuthRequestParams{
		ID: id, ClientID: client.ID, RedirectUri: redirect, RedirectUriSent: q.Get("redirect_uri") != "", State: optional(state), CodeChallenge: challenge,
		Scopes: scopes, Resource: resource, DeviceName: device, WorkspaceHint: workspace, CreatedAt: now, ExpiresAt: now.Add(oauthRequestTTL),
	}); err != nil {
		s.log.ErrorContext(ctx, "oauth authorize", slog.Any("error", err))
		plain(http.StatusInternalServerError, "server_error")
		return
	}
	http.Redirect(w, r, s.auth.PublicURL+oauthConsentPath+"?request="+id.String(), http.StatusFound)
}

type tokenPair struct {
	access, refresh string
	refreshID       uuid.UUID
	accessTTL       time.Duration
}

// memberAppEnds is when a member app approved through single sign-on must sign in through the provider
// again, like a session made that way; nil for any other grant. A device's grant keeps its end when its
// client is no longer listed as a member app.
func (s *Server) memberAppEnds(clientID string, perDevice bool, ssoSettings *uuid.UUID, grantedAt time.Time) *time.Time {
	if ssoSettings == nil || !perDevice && !s.firstParty(clientID) {
		return nil
	}
	return new(grantedAt.Add(sessionTTL))
}

// issueTokens makes a pair for a grant; neither token outlives ends.
func (s *Server) issueTokens(ctx context.Context, q *store.Queries, workspaceID, grantID uuid.UUID, refreshTTL time.Duration, ends *time.Time, now time.Time) (tokenPair, error) {
	accessTTL := oauthAccessTTL
	if ends != nil {
		accessTTL, refreshTTL = min(accessTTL, ends.Sub(now)), min(refreshTTL, ends.Sub(now))
	}
	t := tokenPair{access: oauthAccessPrefix + randomToken(32), refresh: oauthRefreshPrefix + randomToken(32), refreshID: newID(), accessTTL: accessTTL}
	for _, tk := range []struct {
		id           uuid.UUID
		kind, secret string
		ttl          time.Duration
	}{{newID(), tokenKindAccess, t.access, accessTTL}, {t.refreshID, tokenKindRefresh, t.refresh, refreshTTL}} {
		if err := q.CreateOAuthToken(ctx, store.CreateOAuthTokenParams{
			WorkspaceID: workspaceID, ID: tk.id, GrantID: grantID, Kind: tk.kind, TokenHash: hashSecret(tk.secret),
			CreatedAt: now, ExpiresAt: now.Add(tk.ttl),
		}); err != nil {
			return t, err
		}
	}
	return t, nil
}

func revokeGrant(ctx context.Context, q *store.Queries, workspaceID, grantID uuid.UUID, now time.Time) (bool, error) {
	n, err := q.RevokeOAuthGrant(ctx, store.RevokeOAuthGrantParams{Now: now, WorkspaceID: workspaceID, ID: grantID})
	if err != nil || n == 0 {
		return false, err
	}
	if err := q.DeleteOAuthGrantTokens(ctx, store.DeleteOAuthGrantTokensParams{WorkspaceID: workspaceID, GrantID: grantID}); err != nil {
		return false, err
	}
	if err := q.DeleteGrantDevices(ctx, store.DeleteGrantDevicesParams{WorkspaceID: workspaceID, GrantID: grantID}); err != nil {
		return false, err
	}
	return true, q.DeleteOAuthGrantCodes(ctx, store.DeleteOAuthGrantCodesParams{WorkspaceID: workspaceID, GrantID: grantID})
}

func formClientID(r *http.Request) string {
	if id := r.PostForm.Get("client_id"); id != "" {
		return id
	}
	if u, _, ok := r.BasicAuth(); ok {
		if id, err := url.QueryUnescape(u); err == nil {
			return id
		}
	}
	return ""
}

func (s *Server) serveOAuthToken(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil || r.PostForm == nil {
		s.writeOAuthError(w, r, oauthErr("invalid_request", "send the parameters as application/x-www-form-urlencoded"))
		return
	}
	f := r.PostForm
	clientID := formClientID(r)
	if clientID == "" {
		s.writeOAuthError(w, r, oauthErr("invalid_request", "client_id is required"))
		return
	}
	if s.memberAppRefused(clientID) {
		s.writeOAuthError(w, r, errMemberAppsOff)
		return
	}
	var resource string
	if v, ok := f["resource"]; ok {
		if len(v) != 1 {
			s.writeOAuthError(w, r, oauthErr("invalid_target", "send at most one resource"))
			return
		}
		resource = normalizeResource(v[0])
	}
	now := s.now()
	var (
		out       oas.OAuthTokenResponse
		failed    *oauthError
		refreshID uuid.UUID
	)
	refreshTTL := oauthRefreshTTL
	if s.firstParty(clientID) {
		refreshTTL = deviceRefreshTTL
	}
	finish := func(q *store.Queries, workspaceID, memberID, grantID uuid.UUID, scopes []string, granted string, ends *time.Time) error {
		if resource != "" && resource != granted {
			failed = errOtherResource
			return nil
		}
		t, err := s.issueTokens(r.Context(), q, workspaceID, grantID, refreshTTL, ends, now)
		if err != nil {
			return err
		}
		refreshID = t.refreshID
		out = oas.OAuthTokenResponse{
			AccessToken: t.access, RefreshToken: t.refresh, TokenType: oas.Bearer, ExpiresIn: int(t.accessTTL / time.Second),
			Scope: strings.Join(scopes, " "),
		}
		if s.firstParty(clientID) {
			out.WorkspaceId, out.MemberId = &workspaceID, &memberID
		}
		return nil
	}
	var err error
	switch f.Get("grant_type") {
	case "authorization_code":
		code, verifier := f.Get("code"), f.Get("code_verifier")
		if code == "" || verifier == "" {
			s.writeOAuthError(w, r, oauthErr("invalid_request", "code and code_verifier are required"))
			return
		}
		err = s.st.InTx(r.Context(), func(q *store.Queries) error {
			if err := q.LockOAuthCodeGrant(r.Context(), hashSecret(code)); err != nil {
				return err
			}
			c, err := q.LockOAuthCode(r.Context(), hashSecret(code))
			if store.IsNotFound(err) {
				failed = oauthErr("invalid_grant", "the code is not valid")
				return nil
			}
			if err != nil {
				return err
			}
			ends := s.memberAppEnds(clientID, c.PerDevice, c.SsoSettingsID, c.GrantedAt)
			switch {
			case c.ClientKey != clientID:
				failed = oauthErr("invalid_grant", "the code was issued to another client")
			case c.UsedAt != nil:
				failed = oauthErr("invalid_grant", "the code was already used; the grant is revoked")
				_, err = revokeGrant(r.Context(), q, c.WorkspaceID, c.GrantID, now)
				return err
			case !now.Before(c.ExpiresAt):
				failed = oauthErr("invalid_grant", "the code has expired")
			case (c.RedirectUriSent || f.Get("redirect_uri") != "") && f.Get("redirect_uri") != c.RedirectUri:
				failed = oauthErr("invalid_grant", "redirect_uri must repeat the one the authorization request sent")
			case !pkceMatches(verifier, c.CodeChallenge):
				failed = oauthErr("invalid_grant", "code_verifier does not match the code_challenge")
			}
			if failed != nil {
				return nil
			}
			if err := q.MarkOAuthCodeUsed(r.Context(), store.MarkOAuthCodeUsedParams{Now: now, WorkspaceID: c.WorkspaceID, ID: c.ID}); err != nil {
				return err
			}
			return finish(q, c.WorkspaceID, c.MemberID, c.GrantID, c.Scopes, c.Resource, ends)
		})
	case "refresh_token":
		token := f.Get("refresh_token")
		if token == "" {
			s.writeOAuthError(w, r, oauthErr("invalid_request", "refresh_token is required"))
			return
		}
		err = s.st.InTx(r.Context(), func(q *store.Queries) error {
			if err := q.LockOAuthRefreshGrant(r.Context(), hashSecret(token)); err != nil {
				return err
			}
			t, err := q.LockOAuthRefreshToken(r.Context(), hashSecret(token))
			if store.IsNotFound(err) {
				failed = oauthErr("invalid_grant", "the refresh token is not valid")
				return nil
			}
			if err != nil {
				return err
			}
			ends := s.memberAppEnds(clientID, t.PerDevice, t.SsoSettingsID, t.GrantedAt)
			switch {
			case t.ClientKey != clientID:
				failed = oauthErr("invalid_grant", "the refresh token was issued to another client")
			case ends != nil && !now.Before(*ends):
				failed = oauthErr("invalid_grant", "the single sign-on sign-in has ended; sign in again")
			case t.UsedAt != nil:
				if s.firstParty(clientID) && t.SuccessorID != nil && now.Sub(*t.UsedAt) <= deviceRefreshGrace {
					if resource != "" && resource != t.Resource {
						failed = errOtherResource
						return nil
					}
					replaced, err := q.ReplaceUnusedTokenPair(r.Context(), store.ReplaceUnusedTokenPairParams{Now: now, WorkspaceID: t.WorkspaceID, RefreshID: *t.SuccessorID})
					if err != nil {
						return err
					}
					if replaced {
						break
					}
				}
				failed = oauthErr("invalid_grant", "the refresh token was already used; the grant is revoked")
				_, err = revokeGrant(r.Context(), q, t.WorkspaceID, t.GrantID, now)
				return err
			case !now.Before(t.ExpiresAt):
				failed = oauthErr("invalid_grant", "the refresh token has expired")
			}
			if failed != nil {
				return nil
			}
			if t.UsedAt == nil {
				if err := q.MarkOAuthTokenUsed(r.Context(), store.MarkOAuthTokenUsedParams{Now: now, WorkspaceID: t.WorkspaceID, ID: t.ID}); err != nil {
					return err
				}
			}
			if err := finish(q, t.WorkspaceID, t.MemberID, t.GrantID, t.Scopes, t.Resource, ends); err != nil || failed != nil {
				return err
			}
			return q.SetOAuthTokenSuccessor(r.Context(), store.SetOAuthTokenSuccessorParams{SuccessorID: refreshID, WorkspaceID: t.WorkspaceID, ID: t.ID})
		})
	case "":
		failed = oauthErr("invalid_request", "grant_type is required")
	default:
		failed = oauthErr("unsupported_grant_type", "grant_type must be authorization_code or refresh_token")
	}
	switch {
	case err != nil:
		s.writeOAuthError(w, r, err)
	case failed != nil:
		s.writeOAuthError(w, r, failed)
	default:
		writeOAuthJSON(w, http.StatusOK, out)
	}
}

func pkceMatches(verifier, challenge string) bool {
	if len(verifier) < 43 || len(verifier) > 128 {
		return false
	}
	sum := sha256.Sum256([]byte(verifier))
	return subtle.ConstantTimeCompare([]byte(base64.RawURLEncoding.EncodeToString(sum[:])), []byte(challenge)) == 1
}

func (s *Server) serveOAuthRevoke(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil || r.PostForm.Get("token") == "" {
		s.writeOAuthError(w, r, oauthErr("invalid_request", "token is required"))
		return
	}
	ctx := r.Context()
	t, err := s.st.GetOAuthTokenByHash(ctx, hashSecret(r.PostForm.Get("token")))
	if store.IsNotFound(err) {
		w.WriteHeader(http.StatusOK)
		return
	}
	if err != nil {
		s.writeOAuthError(w, r, err)
		return
	}
	if id := formClientID(r); id != "" && id != t.ClientKey {
		w.WriteHeader(http.StatusOK)
		return
	}
	if t.Kind == tokenKindRefresh {
		err = s.st.InTx(ctx, func(q *store.Queries) error {
			_, err := revokeGrant(ctx, q, t.WorkspaceID, t.GrantID, s.now())
			return err
		})
	} else {
		err = s.st.DeleteOAuthToken(ctx, store.DeleteOAuthTokenParams{WorkspaceID: t.WorkspaceID, ID: t.ID})
	}
	if err != nil {
		s.writeOAuthError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusOK)
}

var oauthCORSPaths = []string{"/oauth/register", "/oauth/token", "/oauth/revoke"}

// oauthCORS lets browser-based clients read metadata and call the token endpoints; none of them
// uses cookies.
func oauthCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/.well-known/oauth-") && !slices.Contains(oauthCORSPaths, r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", "*")
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, MCP-Protocol-Version")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
