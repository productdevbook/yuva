package api_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	iosClient      = "yuva_client_ios"
	androidClient  = "yuva_client_android"
	memberRedirect = "yuva://oauth/callback"
	memberScopes   = "conversations:read conversations:write messages:write messages:redact drafts:send notes:write contacts:read contacts:write inboxes:read"
)

var memberVerifier = strings.Repeat("v", 43)

// memberAuthorize sends a built-in client's authorization request and answers the status, the body and
// the redirect.
func (h *harness) memberAuthorize(clientID string, extra map[string]string) (int, string, *url.URL) {
	h.t.Helper()
	sum := sha256.Sum256([]byte(memberVerifier))
	q := url.Values{
		"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {memberRedirect}, "state": {"s"},
		"code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}, "code_challenge_method": {"S256"}, "resource": {testOrigin},
	}
	for k, v := range extra {
		q.Set(k, v)
	}
	noFollow := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	req, _ := http.NewRequest("GET", h.url+"/oauth/authorize?"+q.Encode(), nil)
	req.Header.Set("X-Forwarded-For", h.client().ip)
	res, err := noFollow.Do(req)
	if err != nil {
		h.t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	loc, err := url.Parse(res.Header.Get("Location"))
	if err != nil {
		h.t.Fatal(err)
	}
	return res.StatusCode, string(body), loc
}

func (h *harness) memberRequest(clientID string, extra map[string]string) string {
	h.t.Helper()
	status, body, loc := h.memberAuthorize(clientID, extra)
	id := loc.Query().Get("request")
	if status != http.StatusFound || id == "" {
		h.t.Fatalf("authorize: %d %s %s", status, body, loc)
	}
	return id
}

func (h *harness) tokenCall(form url.Values) (int, map[string]any) {
	h.t.Helper()
	res, err := http.PostForm(h.url+"/oauth/token", form)
	if err != nil {
		h.t.Fatal(err)
	}
	defer res.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(res.Body).Decode(&out)
	return res.StatusCode, out
}

// memberApp signs member in to workspace with a built-in client and answers the client and its token
// response.
func (h *harness) memberApp(member *client, workspace, clientID string) (*client, map[string]any) {
	h.t.Helper()
	return h.memberAppOn(member, workspace, clientID, "")
}

// memberAppOn is memberApp on a named device.
func (h *harness) memberAppOn(member *client, workspace, clientID, device string) (*client, map[string]any) {
	h.t.Helper()
	var extra map[string]string
	if device != "" {
		extra = map[string]string{"device_name": device}
	}
	id := h.memberRequest(clientID, extra)
	approved := member.expect(http.StatusOK, "POST", "/v1/oauth/requests/"+id+"/approve",
		map[string]any{"workspace_id": workspace, "scopes": strings.Fields(memberScopes)})
	back, _ := url.Parse(approved.str("redirect_url"))
	status, tok := h.tokenCall(url.Values{
		"grant_type": {"authorization_code"}, "code": {back.Query().Get("code")}, "code_verifier": {memberVerifier},
		"client_id": {clientID}, "redirect_uri": {memberRedirect},
	})
	if status != http.StatusOK {
		h.t.Fatalf("token: %d %v", status, tok)
	}
	c := h.client()
	c.bearer = tok["access_token"].(string)
	return c, tok
}

// memberAppCalls are requests a member's session and member app answer with 2xx, in an order that
// can be repeated.
func memberAppCalls(tm team, person, conv, note, draft, run string) []struct {
	op, method, path string
	body             any
} {
	c := "/v1/conversations/" + conv
	some := map[string]any{"mentioned": map[string]any{"push": false}}
	return []struct {
		op, method, path string
		body             any
	}{
		{"GetMe", "GET", "/v1/me", nil},
		{"UpdateMe", "PATCH", "/v1/me", map[string]any{"name": "Agent"}},
		{"GetPersonAvatar", "GET", "/v1/people/" + person + "/avatar", nil},
		{"GetWorkspaceLogo", "GET", "/v1/workspaces/" + tm.ws + "/logo", nil},
		{"MarkConversationRead", "POST", c + "/read", nil},
		{"MarkConversationUnread", "POST", c + "/unread", nil},
		{"PinConversation", "PUT", c + "/pin", nil},
		{"UnpinConversation", "DELETE", c + "/pin", nil},
		{"StarConversation", "PUT", c + "/star", nil},
		{"UnstarConversation", "DELETE", c + "/star", nil},
		{"SetMemberTyping", "POST", c + "/typing", nil},
		{"RequestAiDraft", "POST", c + "/ai-draft", nil},
		{"SetAiRunVerdict", "PUT", "/v1/ai/runs/" + run + "/verdict", map[string]any{"verdict": "right"}},
		{"UnscheduleMessage", "DELETE", "/v1/messages/" + draft + "/schedule", nil},
		{"ListMentions", "GET", "/v1/me/mentions", nil},
		{"MarkMentionSeen", "POST", "/v1/me/mentions/" + note + "/seen", nil},
		{"MarkMentionsSeen", "POST", "/v1/me/mentions/seen", nil},
		{"ListFeed", "GET", "/v1/me/feed", nil},
		{"MarkFeedRead", "POST", "/v1/me/feed/read", map[string]any{"all": true}},
		{"SnoozeFeed", "POST", "/v1/me/feed/snooze", map[string]any{"ids": []string{uuid.New().String()}, "until_reply": true}},
		{"MarkFeedDone", "POST", "/v1/me/feed/done", map[string]any{"all": true, "done": true}},
		{"GetFeedCounts", "GET", "/v1/me/feed/counts", nil},
		{"GetNotificationSettings", "GET", "/v1/me/notifications", nil},
		{"UpdateNotificationSettings", "PATCH", "/v1/me/notifications", map[string]any{"email_delay_minutes": 10}},
		{"SetInboxNotifications", "PUT", "/v1/me/notifications/inboxes/" + tm.inbox, map[string]any{"events": some}},
		{"DeleteInboxNotifications", "DELETE", "/v1/me/notifications/inboxes/" + tm.inbox, nil},
		{"ListMySignatures", "GET", "/v1/me/signatures", nil},
		{"SetMySignature", "PUT", "/v1/me/signatures/" + tm.inbox, map[string]any{"body": "Agent"}},
		{"DeleteMySignature", "DELETE", "/v1/me/signatures/" + tm.inbox, nil},
		{"ListMyAddresses", "GET", "/v1/me/addresses", nil},
		{"ListMyApps", "GET", "/v1/me/apps", nil},
		{"ListMyDevices", "GET", "/v1/me/devices", nil},
	}
}

var sessionOnlyCalls = map[string]string{
	"SignOut":                     "POST /v1/auth/sign-out",
	"ListPasskeys":                "GET /v1/me/passkeys",
	"BeginPasskeyRegistration":    "POST /v1/me/passkeys/options",
	"FinishPasskeyRegistration":   "POST /v1/me/passkeys",
	"DeletePasskey":               "DELETE /v1/me/passkeys/{passkeyId}",
	"ListSessions":                "GET /v1/me/sessions",
	"DeleteOtherSessions":         "DELETE /v1/me/sessions",
	"DeleteMe":                    "DELETE /v1/me",
	"DeleteSession":               "DELETE /v1/me/sessions/{sessionId}",
	"ListMyInvites":               "GET /v1/me/invites",
	"AcceptMyInvite":              "POST /v1/me/invites/{inviteId}/accept",
	"DeclineMyInvite":             "POST /v1/me/invites/{inviteId}/decline",
	"LeaveWorkspace":              "DELETE /v1/me/memberships/{workspaceId}",
	"CreateWorkspace":             "POST /v1/workspaces",
	"UpdateSlack":                 "PATCH /v1/slack",
	"DisconnectSlack":             "DELETE /v1/slack",
	"ConnectSlack":                "POST /v1/slack/connect",
	"GetMySlack":                  "GET /v1/me/slack",
	"UnlinkMySlack":               "DELETE /v1/me/slack",
	"StartMySlackLink":            "POST /v1/me/slack/link",
	"ConfirmMySlackLink":          "POST /v1/me/slack/link/confirm",
	"GetVapidPublicKey":           "GET /v1/push/vapid-public-key",
	"ListPushSubscriptions":       "GET /v1/me/push-subscriptions",
	"CreatePushSubscription":      "POST /v1/me/push-subscriptions",
	"DeletePushSubscription":      "DELETE /v1/me/push-subscriptions/{pushSubscriptionId}",
	"TestPushSubscription":        "POST /v1/me/push-subscriptions/{pushSubscriptionId}/test",
	"GetReportSubscription":       "GET /v1/me/report-subscription",
	"SetReportSubscription":       "PUT /v1/me/report-subscription",
	"SendReportSummary":           "POST /v1/me/report-subscription/send",
	"ListMemberAddresses":         "GET /v1/members/{memberId}/addresses",
	"ApproveMemberAddress":        "POST /v1/members/{memberId}/addresses/{memberAddressId}/approve",
	"AddMyAddress":                "POST /v1/me/addresses",
	"VerifyMyAddress":             "POST /v1/me/addresses/{memberAddressId}/verify",
	"DeleteMyAddress":             "DELETE /v1/me/addresses/{memberAddressId}",
	"GetReaderAccount":            "GET /v1/account",
	"UpdateReaderAccount":         "PATCH /v1/account",
	"CreateReaderToken":           "POST /v1/account/reader-tokens",
	"ListReaderDiscussions":       "GET /v1/account/discussions",
	"ListReaderFollowing":         "GET /v1/account/following",
	"UnfollowReaderDiscussion":    "DELETE /v1/account/following/{discussionId}",
	"ListReaderNotifications":     "GET /v1/account/notifications",
	"MarkReaderNotificationsRead": "POST /v1/account/notifications/read",
	"UpdateMember":                "PATCH /v1/members/{memberId}",
	"RemoveMember":                "DELETE /v1/members/{memberId}",
	"CreateInvite":                "POST /v1/invites",
	"DeleteInvite":                "DELETE /v1/invites/{inviteId}",
	"ListApiKeys":                 "GET /v1/api-keys",
	"CreateApiKey":                "POST /v1/api-keys",
	"UpdateApiKey":                "PATCH /v1/api-keys/{apiKeyId}",
	"RevokeApiKey":                "DELETE /v1/api-keys/{apiKeyId}",
	"DeleteWorkspace":             "DELETE /v1/workspace",
	"UpdateAi":                    "PATCH /v1/ai",
	"SetAiConnection":             "PUT /v1/ai/connection",
	"DeleteAiConnection":          "DELETE /v1/ai/connection",
	"TestAiConnection":            "POST /v1/ai/connection/test",
	"SetChannelAi":                "PUT /v1/channels/{channelId}/ai",
	"ConfirmAiDocument":           "POST /v1/ai/documents/{documentId}/confirm",
	"CreateAiQuestion":            "POST /v1/inboxes/{inboxId}/ai/questions",
	"UpdateAiQuestion":            "PATCH /v1/ai/questions/{questionId}",
	"DeleteAiQuestion":            "DELETE /v1/ai/questions/{questionId}",
	"GetAiQuestionRun":            "GET /v1/inboxes/{inboxId}/ai/questions/run",
	"RunAiQuestions":              "POST /v1/inboxes/{inboxId}/ai/questions/run",
	"GetSsoSettings":              "GET /v1/sso",
	"UpdateSsoSettings":           "PATCH /v1/sso",
	"SetSsoOidcProvider":          "PUT /v1/sso/oidc",
	"DeleteSsoOidcProvider":       "DELETE /v1/sso/oidc",
	"AddSsoDomain":                "POST /v1/sso/domains",
	"VerifySsoDomain":             "POST /v1/sso/domains/{ssoDomainId}/verify",
	"DeleteSsoDomain":             "DELETE /v1/sso/domains/{ssoDomainId}",
	"UpdateSsoDomain":             "PATCH /v1/sso/domains/{ssoDomainId}",
	"GetOAuthRequest":             "GET /v1/oauth/requests/{oauthRequestId}",
	"ApproveOAuthRequest":         "POST /v1/oauth/requests/{oauthRequestId}/approve",
	"DenyOAuthRequest":            "POST /v1/oauth/requests/{oauthRequestId}/deny",
	"ListOAuthGrants":             "GET /v1/oauth/grants",
	"RevokeOAuthGrant":            "DELETE /v1/oauth/grants/{oauthGrantId}",
}

// aiRunOf sets the inbox's agent up, has the conversation's contact ask something and returns a run on it.
func aiRunOf(tm team, conv string) string {
	h := tm.owner.h
	h.t.Helper()
	h.connectAIRow(tm.ws, ai.OpenAI)
	tm.aiDocument(tm.owner, "Refunds", "customers", "A refund takes five days.")
	h.runAIIndex(tm.ws)
	var run string
	if err := h.st.Pool.QueryRow(context.Background(), `WITH m AS (
		INSERT INTO messages (id, workspace_id, conversation_id, kind, direction, author_type, author_contact_id, body, created_at)
		VALUES (gen_random_uuid(), $1, $2, 'message', 'in', 'contact', $3, 'Refund?', now()) RETURNING id)
		INSERT INTO ai_runs (id, workspace_id, conversation_id, message_id, inbox_id, purpose, requested, mode, outcome, language,
			passage_ids, given_ids, article_ids, document_ids, team_content, prompt_version, input_tokens, cache_read_tokens,
			cache_write_tokens, output_tokens, cost_micros, ms, created_at)
		SELECT gen_random_uuid(), $1, $2, m.id, $4, 'draft', false, 'drafts', 'answer', 'en', '{}', '{}', '{}', '{}', false, 1, 0, 0, 0, 0, 0, 0, now()
		FROM m RETURNING id`, tm.ws, conv, tm.contact, tm.inbox).Scan(&run); err != nil {
		h.t.Fatal(err)
	}
	return run
}

func TestMemberAppOperations(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	conv := tm.conversation(tm.owner)
	note := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages",
		map[string]any{"kind": "note", "body": "Look", "mentions": []string{tm.agentID}}).str("id")
	draft := tm.agent.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages",
		map[string]any{"kind": "message", "body": "Later", "draft": true}).str("id")
	person := tm.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["id"].(string)
	picture := jpegWithExif(t)
	if r := tm.owner.putLogo(picture); r.status != http.StatusOK {
		t.Fatalf("logo: %d %s", r.status, r.raw)
	}

	scopes := strings.Fields(memberScopes)
	with := func(token string) *client {
		c := h.client()
		c.bearer = token
		return c
	}
	ios, _ := h.memberApp(tm.agent, tm.ws, iosClient)
	android, _ := h.memberApp(tm.agent, tm.ws, androidClient)
	redirect := "http://127.0.0.1:33418/callback"
	acting := map[string]*client{
		"session": tm.agent, "iOS app": ios, "Android app": android,
		"listed app": with(h.oauthToken(tm.agent, tm.ws, "Our app", testOrigin, scopes)),
	}
	refused := map[string]*client{
		"API key":             with(tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "Bot", "scopes": scopes}).str("secret")),
		"drafts-only grant":   with(h.oauthTokenApproving(tm.agent, tm.ws, "Old app", testOrigin, scopes, redirect, redirect, map[string]any{"drafts_only": true})),
		"inbox-limited grant": with(h.oauthTokenApproving(tm.agent, tm.ws, "Narrow app", testOrigin, scopes, redirect, redirect, map[string]any{"inbox_ids": []string{tm.inbox}})),
	}
	mcpOnly := with(h.oauthToken(tm.agent, tm.ws, "Assistant", testOrigin+"/mcp", scopes))

	calls := memberAppCalls(tm, person, conv, note, draft, aiRunOf(tm, conv))
	app, session := api.MemberSessionOperations()
	for _, op := range app {
		if op != "SetMyAvatar" && op != "DeleteMyAvatar" && op != "RevokeMyApp" && op != "CreateMyDevice" && op != "DeleteMyDevice" && op != "TestMyDevice" && !slices.ContainsFunc(calls, func(c struct {
			op, method, path string
			body             any
		}) bool {
			return c.op == op
		}) {
			t.Errorf("no request for the member app operation %s", op)
		}
	}
	for _, op := range session {
		if sessionOnlyCalls[op] == "" {
			t.Errorf("no request for the session operation %s", op)
		}
	}
	if len(session) != len(sessionOnlyCalls) {
		t.Errorf("%d session operations, %d requests", len(session), len(sessionOnlyCalls))
	}

	for name, c := range acting {
		if r := c.putAvatar(picture); r.status != http.StatusOK {
			t.Errorf("%s SetMyAvatar: %d %s", name, r.status, r.raw)
		}
		for _, call := range calls {
			if r := c.do(call.method, call.path, call.body); r.status/100 != 2 {
				t.Errorf("%s %s: %d %s", name, call.op, r.status, r.raw)
			}
		}
		if r := c.do("DELETE", "/v1/me/avatar", nil); r.status != http.StatusNoContent {
			t.Errorf("%s DeleteMyAvatar: %d %s", name, r.status, r.raw)
		}
	}

	thirdParty := with(h.oauthToken(tm.agent, tm.ws, "Unlisted", testOrigin, scopes))
	h.firstParty.Clear()
	refused["third-party grant"] = thirdParty
	for name, c := range refused {
		if r := c.putAvatar(picture); r.status != http.StatusForbidden || r.str("code") != "member_session_required" {
			t.Errorf("%s SetMyAvatar: %d %s", name, r.status, r.raw)
		}
		for _, call := range calls {
			if r := c.do(call.method, call.path, call.body); r.status != http.StatusForbidden || r.str("code") != "member_session_required" {
				t.Errorf("%s %s: %d %s", name, call.op, r.status, r.raw)
			}
		}
	}
	for _, call := range calls {
		if r := mcpOnly.do(call.method, call.path, call.body); r.status != http.StatusUnauthorized || r.str("code") != "token_wrong_resource" {
			t.Errorf("/mcp token %s: %d %s", call.op, r.status, r.raw)
		}
	}

	refused["iOS app"], refused["Android app"] = ios, android
	for op, request := range sessionOnlyCalls {
		method, path, _ := strings.Cut(request, " ")
		for strings.Contains(path, "{") {
			from, to := strings.Index(path, "{"), strings.Index(path, "}")
			path = path[:from] + uuid.New().String() + path[to+1:]
		}
		var body any
		if method != "GET" && method != "DELETE" || op == "DeleteMe" || op == "DeleteWorkspace" {
			body = map[string]any{}
		}
		for name, c := range refused {
			if r := c.do(method, path, body); r.status != http.StatusForbidden || r.str("code") != "member_session_required" {
				t.Errorf("%s %s: %d %s", name, op, r.status, r.raw)
			}
		}
	}

	theirs := other.conversation(other.owner)
	ios.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/conversations/"+theirs+"/read", nil)
	ios.expectProblem(http.StatusNotFound, "not_found", "PUT", "/v1/me/signatures/"+other.inbox, map[string]any{"body": "x"})
	ios.workspace = other.ws
	ios.expectProblem(http.StatusForbidden, "workspace_mismatch", "GET", "/v1/me", nil)
	ios.expectProblem(http.StatusForbidden, "workspace_mismatch", "GET", "/v1/me/feed", nil)
}

func TestListedAppKeepsItsScopesOnMemberOperations(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	conv := tm.conversation(tm.owner)
	c := h.client()
	c.bearer = h.oauthToken(tm.owner, tm.ws, "Contacts app", testOrigin, []string{"contacts:read"})
	c.expect(http.StatusOK, "GET", "/v1/me", nil)
	c.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/me/feed", nil)
	c.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/me/mentions", nil)
	c.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", "/v1/conversations/"+conv+"/read", nil)
}

func TestListedAppNeitherSignsMailNorSignsPhonesOut(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	h.memberAppOn(tm.owner, tm.ws, iosClient, "Phone")
	reader, writer := h.client(), h.client()
	reader.bearer = h.oauthToken(tm.owner, tm.ws, "Reader app", testOrigin, []string{"conversations:read"})
	writer.bearer = h.oauthToken(tm.owner, tm.ws, "Writer app", testOrigin, []string{"conversations:read", "messages:write"})
	signature := "/v1/me/signatures/" + tm.inbox
	writer.expect(http.StatusOK, "PUT", signature, map[string]any{"body": "Mine"})
	reader.expectProblem(http.StatusForbidden, "insufficient_scope", "PUT", signature, map[string]any{"body": "Not mine"})
	reader.expectProblem(http.StatusForbidden, "insufficient_scope", "DELETE", signature, nil)

	apps := myApps(tm.owner)
	phone, own := appOn(t, apps, "Phone")["id"].(string), appOn(t, apps, "Reader app")["id"].(string)
	reader.expectProblem(http.StatusForbidden, "member_session_required", "DELETE", "/v1/me/apps/"+phone, nil)
	reader.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/apps/"+uuid.New().String(), nil)
	appOn(t, myApps(tm.owner), "Phone")
	reader.expect(http.StatusNoContent, "DELETE", "/v1/me/apps/"+own, nil)
	reader.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
}

func TestMemberAppSignIn(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)

	id := h.memberRequest(iosClient, map[string]string{"scope": "workspace:manage no:such", "device_name": " Ayşe's iPhone ", "workspace_id": tm.ws})
	shown := tm.owner.expect(http.StatusOK, "GET", "/v1/oauth/requests/"+id, nil)
	if shown.body["first_party"] != true || shown.str("device_name") != "Ayşe's iPhone" || shown.str("workspace_id") != tm.ws || shown.str("redirect_host") != "yuva:" {
		t.Fatalf("request: %s", shown.raw)
	}
	var offered []string
	for _, sc := range shown.body["workspaces"].([]any)[0].(map[string]any)["scopes"].([]any) {
		offered = append(offered, sc.(string))
	}
	if !slices.Equal(sorted(offered...), sorted(strings.Fields(memberScopes)...)) {
		t.Fatalf("offered %v", offered)
	}
	if r := other.owner.expect(http.StatusOK, "GET", "/v1/oauth/requests/"+id, nil); r.body["workspace_id"] != nil {
		t.Fatalf("a stranger is told the workspace: %s", r.raw)
	}
	plain := tm.owner.expect(http.StatusOK, "GET", "/v1/oauth/requests/"+h.memberRequest(androidClient, nil), nil)
	if plain.str("device_name") != "Yuva for Android" || plain.body["workspace_id"] != nil {
		t.Fatalf("request without a device: %s", plain.raw)
	}
	for _, bad := range []map[string]string{{"device_name": " "}, {"device_name": strings.Repeat("x", 101)}, {"device_name": "a\x00b"}, {"device_name": "\xff"}, {"workspace_id": "x"}} {
		if status, body, loc := h.memberAuthorize(iosClient, bad); status != http.StatusFound || loc.Query().Get("error") != "invalid_request" {
			t.Errorf("authorize with %q: %d %s %s", bad, status, body, loc)
		}
	}
	if status, body, _ := h.memberAuthorize(iosClient, map[string]string{"redirect_uri": "https://example.com/callback"}); status != http.StatusBadRequest {
		t.Errorf("another redirect URI: %d %s", status, body)
	}

	const narrowed = "a member app signs in as you; it cannot be limited to inboxes or to drafts"
	for _, extra := range []map[string]any{{"drafts_only": true}, {"inbox_ids": []string{tm.inbox}}} {
		body := map[string]any{"workspace_id": tm.ws, "scopes": []string{"conversations:read"}}
		for k, v := range extra {
			body[k] = v
		}
		if r := tm.owner.expect(http.StatusBadRequest, "POST", "/v1/oauth/requests/"+id+"/approve", body); r.str("code") != "validation_failed" || r.str("detail") != narrowed {
			t.Errorf("approve with %v: %s", extra, r.raw)
		}
	}

	for _, left := range strings.Fields(memberScopes) {
		some := slices.DeleteFunc(strings.Fields(memberScopes), func(sc string) bool { return sc == left })
		r := tm.owner.expect(http.StatusBadRequest, "POST", "/v1/oauth/requests/"+id+"/approve", map[string]any{"workspace_id": tm.ws, "scopes": some})
		if r.str("code") != "validation_failed" || r.str("detail") != "the Yuva app cannot work without "+left+"; allow everything it asks for, or deny the request" {
			t.Errorf("approve without %s: %s", left, r.raw)
		}
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/oauth/requests/"+id+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": append(strings.Fields(memberScopes), "workspace:manage")})
	if n := h.count("SELECT count(*) FROM oauth_grants WHERE workspace_id = $1", tm.ws); n != 0 {
		t.Fatalf("%d grants after refused approvals", n)
	}

	ios, tok := h.memberApp(tm.agent, tm.ws, iosClient)
	if !slices.Equal(sorted(strings.Fields(tok["scope"].(string))...), sorted(strings.Fields(memberScopes)...)) || tok["workspace_id"] != tm.ws || tok["member_id"] != tm.agentID {
		t.Fatalf("token response %v", tok)
	}
	status, again := h.tokenCall(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {tok["refresh_token"].(string)}, "client_id": {iosClient}})
	if status != http.StatusOK || again["workspace_id"] != tm.ws || again["member_id"] != tm.agentID {
		t.Fatalf("refresh %d %v", status, again)
	}
	ios.expectProblem(http.StatusForbidden, "insufficient_scope", "PATCH", "/v1/workspace", map[string]any{"name": "Taken"})

	errRollback := errors.New("rollback")
	err := h.st.InTxRaw(context.Background(), func(tx pgx.Tx, q *store.Queries) error {
		for _, table := range []string{"oauth_grants", "oauth_requests"} {
			if _, err := tx.Exec(context.Background(), "DELETE FROM "+table+" WHERE client_id IN (SELECT id FROM oauth_clients WHERE kind = 'builtin')"); err != nil {
				return err
			}
		}
		if _, err := q.DeleteUnusedOAuthClients(context.Background(), time.Now().Add(time.Hour)); err != nil {
			return err
		}
		for _, id := range []string{iosClient, androidClient} {
			if _, err := q.GetOAuthClientByClientID(context.Background(), id); err != nil {
				t.Errorf("%s after the unused clients went: %v", id, err)
			}
		}
		return errRollback
	})
	if !errors.Is(err, errRollback) {
		t.Fatal(err)
	}
}

func TestMemberAppWritesAsTheMember(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	conv := tm.conversation(tm.owner)
	ios, _ := h.memberApp(tm.owner, tm.ws, iosClient)
	android, _ := h.memberApp(tm.owner, tm.ws, androidClient)

	path := "/v1/conversations/" + conv + "/messages"
	reply := map[string]any{"kind": "message", "body": "On it"}
	first := ios.postIdempotent(path, "retry-1", reply)
	second := android.postIdempotent(path, "retry-1", reply)
	if first.status != http.StatusCreated || second.status != http.StatusCreated || first.str("id") != second.str("id") || second.header.Get("Idempotent-Replayed") != "true" {
		t.Fatalf("a retry from another grant of the member: %d %s, %d %s", first.status, first.raw, second.status, second.raw)
	}
	assistant := h.client()
	assistant.bearer = h.oauthToken(tm.owner, tm.ws, "Unlisted", testOrigin, strings.Fields(memberScopes))
	h.firstParty.Clear()
	note := map[string]any{"kind": "note", "body": "Seen"}
	if a, b := ios.postIdempotent(path, "retry-2", note), assistant.postIdempotent(path, "retry-2", note); a.str("id") == b.str("id") || b.status != http.StatusCreated {
		t.Fatalf("a third-party grant replays the member's answer: %s %s", a.raw, b.raw)
	}

	draft := ios.expect(http.StatusCreated, "POST", path, map[string]any{"kind": "message", "body": "Draft", "draft": true}).str("id")
	ios.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
	ios.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	named := 0
	for _, m := range messages(tm.owner, conv) {
		author := m["author"].(map[string]any)
		sent, _ := m["sent_by"].(map[string]any)
		if author["via"] == "Unlisted" {
			named++
		} else if author["via"] != nil || sent["via"] != nil {
			t.Errorf("written through %v, sent through %v: %v", author["via"], sent["via"], m)
		}
	}
	if named != 1 {
		t.Errorf("%d messages name the third-party client", named)
	}
	if n := h.count("SELECT count(*) FROM idempotency_keys WHERE workspace_id = $1 AND caller_type = 'member' AND key LIKE 'retry-%'", tm.ws); n != 2 {
		t.Errorf("%d keys claimed as the member", n)
	}

	message := first.str("id")
	ios.expect(http.StatusOK, "POST", "/v1/messages/"+message+"/redact", nil)
	if n := h.count("SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'message.redacted' AND actor_kind = 'oauth_grant' AND via = 'Yuva for iOS'", tm.ws); n != 1 {
		t.Errorf("the audit log names the app %d times", n)
	}
}

func TestMemberAppThroughSingleSignOn(t *testing.T) {
	h := newHarness(t)
	email := unique("ada") + "@example.com"
	w := h.bootstrap(email, unique("w"))
	x := h.bootstrap(unique("x-owner")+"@example.com", unique("x"))
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO members (id, workspace_id, person_id, role) VALUES ($1, $2, $3, 'admin')",
		uuid.New(), x.WorkspaceID, w.PersonID); err != nil {
		t.Fatal(err)
	}
	code := h.client()
	code.signIn(email)
	free, _ := h.memberApp(code, w.WorkspaceID.String(), androidClient)
	if n := len(free.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any)); n != 2 {
		t.Fatalf("an app approved with a code sees %d memberships", n)
	}

	settings := uuid.New()
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO sso_settings (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())",
		settings, w.WorkspaceID); err != nil {
		t.Fatal(err)
	}
	sso := ssoSessionFor(t, h, email, w.WorkspaceID)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE sessions SET sso_settings_id = $1 WHERE sso_workspace_id = $2", settings, w.WorkspaceID); err != nil {
		t.Fatal(err)
	}
	app, _ := h.memberApp(sso, w.WorkspaceID.String(), iosClient)
	me := app.expect(http.StatusOK, "GET", "/v1/me", nil)
	if ms := me.body["memberships"].([]any); len(ms) != 1 || ms[0].(map[string]any)["workspace"].(map[string]any)["id"] != w.WorkspaceID.String() {
		t.Fatalf("memberships: %s", me.raw)
	}
	app.expect(http.StatusOK, "GET", "/v1/me/feed", nil)
	app.expectProblem(http.StatusForbidden, "sso_session_scope", "PATCH", "/v1/me", map[string]any{"name": "Someone else"})
	app.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/workspaces/"+x.WorkspaceID.String()+"/logo", nil)
	app.workspace = x.WorkspaceID.String()
	app.expectProblem(http.StatusForbidden, "workspace_mismatch", "GET", "/v1/me", nil)
}

func TestMemberAppsTurnedOff(t *testing.T) {
	on := newHarness(t)
	tm := newTeam(t, on)
	ios, tok := on.memberApp(tm.owner, tm.ws, iosClient)
	pending := on.memberRequest(iosClient, nil)
	if v := on.client().expect(http.StatusOK, "GET", "/v1/version", nil); mustMarshal(v.body["member_apps"]) != `{"api":1,"push":false}` {
		t.Fatalf("version: %s", v.raw)
	}

	off := newHarnessWith(t, func(d *api.Deps) { d.Auth.MemberAppsOff = true })
	const refusal = "member apps are turned off on this server"
	if status, body, _ := off.memberAuthorize(iosClient, nil); status != http.StatusBadRequest || strings.TrimSpace(body) != "invalid_client: "+refusal {
		t.Errorf("authorize: %d %q", status, body)
	}
	ios.h = off
	for _, path := range []string{"/v1/me", "/v1/conversations"} {
		if r := ios.expect(http.StatusForbidden, "GET", path, nil); r.str("code") != "member_apps_disabled" || r.str("detail") != refusal {
			t.Errorf("GET %s: %s", path, r.raw)
		}
	}
	refresh := url.Values{"grant_type": {"refresh_token"}, "refresh_token": {tok["refresh_token"].(string)}, "client_id": {iosClient}}
	if status, body := off.tokenCall(refresh); status != http.StatusBadRequest || body["error"] != "invalid_client" || body["error_description"] != refusal {
		t.Errorf("refresh: %d %v", status, body)
	}
	tm.owner.h = off
	tm.owner.expectProblem(http.StatusForbidden, "member_apps_disabled", "POST", "/v1/oauth/requests/"+pending+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": []string{"conversations:read"}})
	if v := off.client().expect(http.StatusOK, "GET", "/v1/version", nil); v.body["member_apps"] != nil {
		t.Errorf("version: %s", v.raw)
	}
	listed := off.client()
	listed.bearer = off.oauthToken(tm.owner, tm.ws, "Our app", testOrigin, []string{"conversations:read"})
	listed.expect(http.StatusOK, "GET", "/v1/me", nil)

	if status, body := on.tokenCall(refresh); status != http.StatusOK {
		t.Errorf("refresh once the apps are back on: %d %v", status, body)
	}
	bare := newHarnessWith(t, func(d *api.Deps) { d.DisablePanel = true })
	if v := bare.client().expect(http.StatusOK, "GET", "/v1/version", nil); v.body["member_apps"] != nil {
		t.Errorf("version without the panel: %s", v.raw)
	}
}

func TestMemberAppSchedulesASend(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := et.conversation(et.owner)
	ios, _ := h.memberApp(et.owner, et.ws, iosClient)
	listed := func(name string, scopes ...string) *client {
		c := h.client()
		c.bearer = h.oauthToken(et.owner, et.ws, name, testOrigin, scopes)
		return c
	}
	narrow := listed("Narrow app", "conversations:read", "messages:write")
	at := func(d time.Duration) string {
		return h.clock.Now().Add(d).UTC().Truncate(time.Second).Format(time.RFC3339)
	}
	scheduled := func(c *client) []string {
		var out []string
		for _, it := range c.expect(http.StatusOK, "GET", "/v1/drafts?mine=true&scheduled=true", nil).body["items"].([]any) {
			out = append(out, mustMarshal(it))
		}
		return out
	}

	path := "/v1/conversations/" + conv + "/messages"
	first := ios.expect(http.StatusCreated, "POST", path, map[string]any{"kind": "message", "body": "Tomorrow", "send_at": at(time.Hour)})
	id := first.str("id")
	if first.body["draft"] != true || !sameInstant(first.body["scheduled_at"], h.clock.Now().Add(time.Hour).Truncate(time.Second)) || first.body["author"].(map[string]any)["via"] != nil {
		t.Fatalf("scheduled: %s", first.raw)
	}
	if r := et.owner.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"send_at": at(2 * time.Hour)}); r.body["scheduled_at"] == nil {
		t.Fatalf("the session moves the app's schedule: %s", r.raw)
	}
	if r := ios.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"send_at": at(3 * time.Hour)}); !sameInstant(r.body["scheduled_at"], h.clock.Now().Add(3*time.Hour).Truncate(time.Second)) {
		t.Fatalf("moved: %s", r.raw)
	}
	ios.expectProblem(http.StatusBadRequest, "invalid_send_at", "PATCH", "/v1/messages/"+id, map[string]any{"send_at": at(time.Second)})
	if n := len(scheduled(ios)); n != 1 {
		t.Fatalf("%d scheduled drafts", n)
	}
	if r := ios.expect(http.StatusOK, "DELETE", "/v1/messages/"+id+"/schedule", nil); r.body["draft"] != true || r.body["scheduled_at"] != nil {
		t.Fatalf("cancelled: %s", r.raw)
	}
	if n := len(scheduled(ios)); n != 0 {
		t.Fatalf("%d scheduled drafts after cancelling", n)
	}
	if r := ios.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/send", map[string]any{"send_at": at(time.Hour)}); r.body["scheduled_at"] == nil {
		t.Fatalf("scheduled through send: %s", r.raw)
	}
	ios.expect(http.StatusOK, "DELETE", "/v1/messages/"+id+"/schedule", nil)
	mail := ios.expect(http.StatusCreated, "POST", "/v1/conversations/mail", map[string]any{
		"inbox_id": et.inbox, "to": []string{"dora@example.com"}, "subject": "Plan", "body": "Soon", "send_at": at(time.Hour)})
	if mail.body["message"].(map[string]any)["scheduled_at"] == nil {
		t.Fatalf("new mail: %s", mail.raw)
	}

	if r := narrow.expect(http.StatusForbidden, "PATCH", "/v1/messages/"+id, map[string]any{"send_at": at(time.Hour)}); r.str("code") != "insufficient_scope" || r.body["scope"] != "drafts:send" {
		t.Fatalf("PATCH without drafts:send: %s", r.raw)
	}
	et.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	assistant := listed("Assistant", strings.Fields(memberScopes)...)
	h.firstParty.Clear()
	key := h.client()
	key.bearer = et.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "Bot", "scopes": strings.Fields(memberScopes)}).str("secret")
	for name, c := range map[string]*client{"assistant": assistant, "key": key} {
		for _, call := range [][2]string{{"POST", path}, {"PATCH", "/v1/messages/" + id}, {"POST", "/v1/messages/" + id + "/send"}} {
			body := map[string]any{"send_at": at(time.Hour)}
			if call[1] == path {
				body["kind"], body["body"] = "message", "Later"
			}
			if r := c.do(call[0], call[1], body); r.status != http.StatusBadRequest || r.str("detail") != "send_at needs a member session or a member app" {
				t.Errorf("%s %s %s: %d %s", name, call[0], call[1], r.status, r.raw)
			}
		}
	}
	if r := et.owner.expect(http.StatusOK, "GET", "/v1/drafts?mine=true&conversation_id="+conv, nil); strings.Contains(string(r.raw), "scheduled_at") {
		t.Errorf("a refused call scheduled the draft: %s", r.raw)
	}
}

func TestMemberAppSeesItsDraftsBcc(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	ios, _ := h.memberApp(et.owner, et.ws, iosClient)
	assistant := h.client()
	assistant.bearer = h.oauthToken(et.owner, et.ws, "Assistant", testOrigin, strings.Fields(memberScopes))
	h.firstParty.Clear()
	mail := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/mail", map[string]any{
		"inbox_id": et.inbox, "to": []string{"dora@example.com"}, "bcc": []string{"boss@example.com"}, "subject": "Plan", "body": "Not yet", "draft": true})
	conv := mail.body["conversation"].(map[string]any)["id"].(string)
	id := mail.body["message"].(map[string]any)["id"].(string)
	bcc := func(m map[string]any) string { return mustMarshal(m["recipients"].(map[string]any)["bcc"]) }
	for want, c := range map[string]*client{`["boss@example.com"]`: ios, `[]`: assistant} {
		if got := bcc(messages(c, conv)[0]); got != want {
			t.Errorf("message list: bcc %s, want %s", got, want)
		}
		if r := c.expect(http.StatusOK, "PATCH", "/v1/messages/"+id, map[string]any{"body": "Edited"}); bcc(r.body) != want {
			t.Errorf("edit: %s, want bcc %s", r.raw, want)
		}
	}
}

func TestMemberAppOnExportsKnowledgeAudiencesAndTranscripts(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	ios, _ := h.memberApp(et.owner, et.ws, iosClient)
	inbox, some := "/v1/inboxes/"+et.inbox, uuid.New().String()
	for request, code := range map[string]string{
		"GET /v1/conversation-exports":                       "insufficient_scope",
		"POST /v1/conversation-exports":                      "insufficient_scope",
		"GET /v1/conversation-exports/" + some:               "insufficient_scope",
		"GET /v1/conversation-exports/" + some + "/download": "insufficient_scope",
		"DELETE /v1/conversation-exports/" + some:            "insufficient_scope",
		"PATCH " + inbox + "/ai":                             "insufficient_scope",
		"GET " + inbox + "/ai/documents":                     "insufficient_scope",
		"POST " + inbox + "/ai/try":                          "member_session_required",
		"GET /v1/broadcast-audiences?inbox_id=" + et.inbox:   "insufficient_scope",
	} {
		method, path, _ := strings.Cut(request, " ")
		var body any
		if method == "POST" || method == "PATCH" {
			body = map[string]any{"format": "json", "question": "Hi?"}
		}
		if r := ios.do(method, path, body); r.status != http.StatusForbidden || r.str("code") != code {
			t.Errorf("%s: %d %s", request, r.status, r.raw)
		}
	}
	ios.expect(http.StatusOK, "GET", inbox+"/ai", nil)

	conv := et.open(h, unique("reader")+"@example.org", "Hello", nil)
	ios.expect(http.StatusAccepted, "POST", "/v1/conversations/"+conv+"/transcript", map[string]any{})
	if n := h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND event->>'type' = 'transcript_sent' AND author_type = 'member' AND via IS NULL", conv); n != 1 {
		t.Errorf("%d transcripts sent as the member", n)
	}
	ios.savedFile(macroPath(ios, "personal"), "mine.txt")
	if r := ios.saveFile(macroPath(et.owner, "shared"), file{"theirs.txt", "text/plain", []byte("x")}); r.status != http.StatusForbidden || r.str("code") != "insufficient_scope" {
		t.Errorf("a file on a shared macro: %d %s", r.status, r.raw)
	}
}
