package api_test

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (h *harness) refresh(clientID, token string) (int, map[string]any) {
	h.t.Helper()
	return h.tokenCall(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {token}, "client_id": {clientID}})
}

func (h *harness) withToken(tok map[string]any) *client {
	c := h.client()
	c.bearer = tok["access_token"].(string)
	return c
}

func refreshOf(tok map[string]any) string { return tok["refresh_token"].(string) }

func myApps(c *client) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range c.expect(http.StatusOK, "GET", "/v1/me/apps", nil).body["items"].([]any) {
		out = append(out, it.(map[string]any))
	}
	return out
}

func appOn(t *testing.T, apps []map[string]any, device string) map[string]any {
	t.Helper()
	for _, a := range apps {
		if a["device_name"] == device {
			return a
		}
	}
	t.Fatalf("no app on %s in %v", device, apps)
	return nil
}

func (h *harness) joinAs(personID, workspaceID uuid.UUID, role string) {
	h.t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO members (id, workspace_id, person_id, role) VALUES ($1, $2, $3, $4)",
		uuid.New(), workspaceID, personID, role); err != nil {
		h.t.Fatal(err)
	}
}

func TestEachDeviceHasItsOwnGrant(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	phone, phoneTok := h.memberAppOn(tm.agent, tm.ws, iosClient, "Ada's iPhone")
	tablet, tabletTok := h.memberAppOn(tm.agent, tm.ws, iosClient, "Ada's iPad")
	h.memberApp(tm.agent, tm.ws, androidClient)

	apps := myApps(phone)
	if len(apps) != 3 {
		t.Fatalf("apps: %v", apps)
	}
	mine, other := appOn(t, apps, "Ada's iPhone"), appOn(t, apps, "Ada's iPad")
	if mine["current"] != true || mine["client_name"] != "Yuva for iOS" || mine["workspace_id"] != tm.ws || mine["workspace_name"] == "" ||
		mine["created_at"] == nil || mine["last_used_at"] == nil || other["current"] != false || mine["id"] == other["id"] {
		t.Fatalf("apps: %v", apps)
	}
	appOn(t, apps, "Yuva for Android")
	for _, a := range myApps(tm.agent) {
		if a["current"] != false {
			t.Errorf("a session is shown as the app %v", a)
		}
	}
	grants := tm.agent.expect(http.StatusOK, "GET", "/v1/oauth/grants", nil)
	if !strings.Contains(string(grants.raw), "Ada's iPad") {
		t.Errorf("connected apps without the device: %s", grants.raw)
	}

	tablet.expect(http.StatusNoContent, "DELETE", "/v1/me/apps/"+other["id"].(string), nil)
	tablet.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	if status, body := h.refresh(iosClient, refreshOf(tabletTok)); status != http.StatusBadRequest || body["error"] != "invalid_grant" {
		t.Errorf("refresh of a signed-out device: %d %v", status, body)
	}
	phone.expect(http.StatusOK, "GET", "/v1/me", nil)
	if status, body := h.refresh(iosClient, refreshOf(phoneTok)); status != http.StatusOK {
		t.Errorf("refresh on the other device: %d %v", status, body)
	}

	_, third := h.memberAppOn(tm.agent, tm.ws, iosClient, "Third")
	res, err := http.PostForm(h.url+"/oauth/revoke", url.Values{"token": {refreshOf(third)}, "client_id": {iosClient}})
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	h.withToken(third).expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	phone.expect(http.StatusOK, "GET", "/v1/me", nil)

	entries := auditLog(t, tm.owner, "")
	devices := map[any]bool{}
	for _, e := range auditOf(entries, "oauth_grant.created") {
		devices[detailsOf(e)["device"]] = true
	}
	if !devices["Ada's iPhone"] || !devices["Ada's iPad"] || !devices["Yuva for Android"] {
		t.Errorf("created entries name %v", devices)
	}
	revoked := oneAudit(t, entries, "oauth_grant.revoked")
	if d := detailsOf(revoked); d["device"] != "Ada's iPad" || d["client"] != "Yuva for iOS" || targetOf(revoked)["id"] != other["id"] || actorOf(revoked)["kind"] != "oauth_grant" {
		t.Errorf("revoked entry %v", revoked)
	}
}

func TestMyAppsAreThePersonsOwn(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	stranger := newTeam(t, h)
	h.memberAppOn(tm.agent, tm.ws, iosClient, "Phone")
	id := myApps(tm.agent)[0]["id"].(string)

	gone := func(c *client, id string) {
		t.Helper()
		if r := c.expect(http.StatusNotFound, "DELETE", "/v1/me/apps/"+id, nil); r.str("code") != "not_found" || r.str("detail") != "no such connected app" {
			t.Errorf("DELETE: %s", r.raw)
		}
	}
	strangersApp, _ := h.memberApp(stranger.owner, stranger.ws, iosClient)
	for _, c := range []*client{stranger.owner, strangersApp, tm.owner} {
		gone(c, id)
	}
	gone(tm.agent, uuid.New().String())

	scopes := []string{"conversations:read"}
	h.oauthToken(tm.agent, tm.ws, "Assistant", testOrigin+"/mcp", scopes)
	unlisted := h.client()
	unlisted.bearer = h.oauthToken(tm.agent, tm.ws, "Unlisted", testOrigin, scopes)
	h.firstParty.Clear()
	key := h.client()
	key.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "Bot", "scopes": scopes}).str("secret")
	for _, c := range []*client{unlisted, key} {
		c.expectProblem(http.StatusForbidden, "member_session_required", "GET", "/v1/me/apps", nil)
		c.expectProblem(http.StatusForbidden, "member_session_required", "DELETE", "/v1/me/apps/"+id, nil)
	}
	h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me/apps", nil)

	apps := myApps(tm.agent)
	appOn(t, apps, "Phone")
	appOn(t, apps, "Unlisted")
	if len(apps) != 2 {
		t.Fatalf("apps: %v", apps)
	}
	for _, g := range tm.agent.expect(http.StatusOK, "GET", "/v1/oauth/grants", nil).body["items"].([]any) {
		if g := g.(map[string]any); g["client"].(map[string]any)["name"] == "Assistant" {
			gone(tm.agent, g["id"].(string))
		}
	}
	tm.agent.expect(http.StatusNoContent, "DELETE", "/v1/me/apps/"+id, nil)
	gone(tm.agent, id)
}

func TestMemberAppRefreshGrace(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	refused := func(clientID, token, description string) {
		t.Helper()
		if status, body := h.refresh(clientID, token); status != http.StatusBadRequest || body["error"] != "invalid_grant" || !strings.Contains(body["error_description"].(string), description) {
			t.Fatalf("refresh: %d %v", status, body)
		}
	}
	granted := func(clientID, token string) map[string]any {
		t.Helper()
		status, body := h.refresh(clientID, token)
		if status != http.StatusOK {
			t.Fatalf("refresh: %d %v", status, body)
		}
		return body
	}

	first, tok := h.memberApp(tm.agent, tm.ws, iosClient)
	h.clock.Advance(time.Second)
	lost := granted(iosClient, refreshOf(tok))
	h.clock.Advance(30 * time.Second)
	if status, body := h.tokenCall(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {refreshOf(tok)}, "client_id": {iosClient},
		"resource": {testOrigin + "/mcp"}}); status != http.StatusBadRequest || body["error"] != "invalid_target" {
		t.Fatalf("another resource: %d %v", status, body)
	}
	h.withToken(lost).expect(http.StatusOK, "GET", "/v1/me", nil)
	again := granted(iosClient, refreshOf(tok))
	h.withToken(again).expect(http.StatusOK, "GET", "/v1/me", nil)
	h.withToken(lost).expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	first.expect(http.StatusOK, "GET", "/v1/me", nil)
	h.clock.Advance(29 * time.Second)
	again = granted(iosClient, refreshOf(tok))
	h.clock.Advance(2 * time.Second)
	refused(iosClient, refreshOf(tok), "the grant is revoked")
	h.withToken(again).expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	refused(iosClient, refreshOf(again), "not valid")

	_, tok = h.memberApp(tm.agent, tm.ws, iosClient)
	next := granted(iosClient, refreshOf(tok))
	h.clock.Advance(time.Second)
	after := granted(iosClient, refreshOf(next))
	refused(iosClient, refreshOf(tok), "the grant is revoked")
	h.withToken(after).expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)

	_, tok = h.memberApp(tm.agent, tm.ws, iosClient)
	stolen := refreshOf(tok)
	phone := granted(iosClient, stolen)
	h.clock.Advance(30 * time.Second)
	thief := granted(iosClient, stolen)
	h.clock.Advance(time.Hour)
	thief = granted(iosClient, refreshOf(thief))
	refused(iosClient, refreshOf(phone), "the grant is revoked")
	h.withToken(thief).expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	refused(iosClient, refreshOf(thief), "not valid")

	_, tok = h.memberApp(tm.agent, tm.ws, iosClient)
	h.clock.Advance(89 * 24 * time.Hour)
	tok = granted(iosClient, refreshOf(tok))
	h.clock.Advance(91 * 24 * time.Hour)
	refused(iosClient, refreshOf(tok), "expired")
}

func TestOneRefreshTokenUsedAtOnce(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	_, tok := h.memberApp(tm.agent, tm.ws, iosClient)
	h.clock.Advance(time.Second)
	var wg sync.WaitGroup
	answers := make([]map[string]any, 6)
	for i := range answers {
		wg.Go(func() {
			if status, body := h.refresh(iosClient, refreshOf(tok)); status == http.StatusOK {
				answers[i] = body
			} else {
				t.Errorf("refresh %d: %d %v", i, status, body)
			}
		})
	}
	wg.Wait()
	working := 0
	for _, a := range answers {
		if a != nil && h.withToken(a).do("GET", "/v1/me", nil).status == http.StatusOK {
			working++
		}
	}
	if working != 1 {
		t.Errorf("%d of the pairs work", working)
	}
}

func TestAssistantRefreshHasNoGrace(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	h.oauthToken(tm.agent, tm.ws, "Assistant", testOrigin+"/mcp", []string{"conversations:read"})
	var days float64
	if err := h.st.Pool.QueryRow(context.Background(),
		"SELECT extract(epoch FROM expires_at - created_at) / 86400 FROM oauth_tokens WHERE workspace_id = $1 AND kind = 'refresh'", tm.ws).Scan(&days); err != nil || days != 30 {
		t.Fatalf("an assistant's refresh token lives %v days, %v", days, err)
	}
	var clientID string
	if err := h.st.Pool.QueryRow(context.Background(),
		"SELECT c.client_id FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id WHERE g.workspace_id = $1", tm.ws).Scan(&clientID); err != nil {
		t.Fatal(err)
	}
	h.firstParty.Store(clientID, true)
	_, tok := h.memberListedApp(tm.agent, tm.ws, clientID)
	h.firstParty.Clear()
	status, next := h.refresh(clientID, refreshOf(tok))
	if status != http.StatusOK {
		t.Fatalf("refresh: %d %v", status, next)
	}
	if status, body := h.refresh(clientID, refreshOf(tok)); status != http.StatusBadRequest || body["error"] != "invalid_grant" {
		t.Fatalf("reuse by an assistant: %d %v", status, body)
	}
	h.withToken(next).expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
}

// memberListedApp signs member in with a client registered by oauthToken.
func (h *harness) memberListedApp(member *client, workspace, clientID string) (*client, map[string]any) {
	h.t.Helper()
	const redirect = "http://127.0.0.1:33418/callback"
	id := h.memberRequest(clientID, map[string]string{"redirect_uri": redirect, "scope": "conversations:read"})
	approved := member.expect(http.StatusOK, "POST", "/v1/oauth/requests/"+id+"/approve",
		map[string]any{"workspace_id": workspace, "scopes": []string{"conversations:read"}})
	back, _ := url.Parse(approved.str("redirect_url"))
	status, tok := h.tokenCall(url.Values{
		"grant_type": {"authorization_code"}, "code": {back.Query().Get("code")}, "code_verifier": {memberVerifier},
		"client_id": {clientID}, "redirect_uri": {redirect},
	})
	if status != http.StatusOK {
		h.t.Fatalf("token: %d %v", status, tok)
	}
	return h.withToken(tok), tok
}

func TestTheTwentyFirstDeviceSignsTheLeastRecentlyUsedOut(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	theirs, _ := h.memberAppOn(tm.owner, tm.ws, iosClient, "Owner's phone")
	var devices []*client
	for i := range 20 {
		h.clock.Advance(time.Minute)
		client := iosClient
		if i%2 == 1 {
			client = androidClient
		}
		c, _ := h.memberAppOn(tm.agent, tm.ws, client, fmt.Sprintf("Device %d", i))
		devices = append(devices, c)
	}
	h.clock.Advance(time.Minute)
	devices[0].expect(http.StatusOK, "GET", "/v1/me", nil)
	if n := len(myApps(tm.agent)); n != 20 {
		t.Fatalf("%d apps", n)
	}
	h.clock.Advance(time.Minute)
	last, _ := h.memberAppOn(tm.agent, tm.ws, iosClient, "Device 20")
	if n := len(myApps(tm.agent)); n != 20 {
		t.Fatalf("%d apps after one more", n)
	}
	devices[1].expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	for _, c := range []*client{devices[0], devices[2], last, theirs} {
		c.expect(http.StatusOK, "GET", "/v1/me", nil)
	}
	if d := detailsOf(oneAudit(t, auditLog(t, tm.owner, "&action=oauth_grant.revoked"), "oauth_grant.revoked")); d["device"] != "Device 1" {
		t.Errorf("revoked entry %v", d)
	}
}

func TestSigningOutEverywhereSignsAppsOut(t *testing.T) {
	h := newHarness(t)
	email := unique("ada") + "@example.com"
	a := h.bootstrap(email, unique("a"))
	b := h.bootstrap(unique("b-owner")+"@example.com", unique("b"))
	h.joinAs(a.PersonID, b.WorkspaceID, "admin")
	me := h.client()
	me.signIn(email)
	bystander := newTeam(t, h)
	theirs, _ := h.memberApp(bystander.owner, bystander.ws, iosClient)

	signIn := func() []*client {
		var out []*client
		for _, on := range []struct {
			ws     uuid.UUID
			device string
		}{{a.WorkspaceID, "Phone"}, {a.WorkspaceID, "Tablet"}, {b.WorkspaceID, "Phone"}} {
			h.clock.Advance(time.Second)
			c, _ := h.memberAppOn(me, on.ws.String(), iosClient, on.device)
			out = append(out, c)
		}
		return out
	}
	revoked := func(ws uuid.UUID) string {
		t.Helper()
		var out string
		if err := h.st.Pool.QueryRow(context.Background(), `SELECT coalesce(string_agg(actor_kind || ' ' || (details - 'client')::text, E'\n' ORDER BY id), '')
			FROM audit_log WHERE workspace_id = $1 AND action = 'oauth_grant.revoked'`, ws).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	apps := signIn()
	assistant := h.client()
	assistant.bearer = h.oauthToken(me, a.WorkspaceID.String(), "Assistant", testOrigin+"/mcp", []string{"conversations:read"})
	if n := len(myApps(me)); n != 3 {
		t.Fatalf("%d apps in both workspaces", n)
	}
	other := h.client()
	other.signIn(email)
	if r := me.expect(http.StatusOK, "DELETE", "/v1/me/sessions", nil); r.body["revoked"] != 1.0 || r.body["apps_revoked"] != 3.0 {
		t.Fatalf("signed out %s", r.raw)
	}
	for _, c := range append(apps, other) {
		c.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	}
	theirs.expect(http.StatusOK, "GET", "/v1/me", nil)
	assistant.expectProblem(http.StatusUnauthorized, "token_wrong_resource", "GET", "/v1/me", nil)
	if got := revoked(a.WorkspaceID); got != `member {"device": "Tablet", "devices": ["Tablet", "Phone"], "grants_revoked": 2}` {
		t.Errorf("audit of the first workspace: %s", got)
	}
	if got := revoked(b.WorkspaceID); got != `member {"device": "Phone"}` {
		t.Errorf("audit of the second workspace: %s", got)
	}
	if r := me.expect(http.StatusOK, "DELETE", "/v1/me/sessions", nil); r.body["revoked"] != 0.0 || r.body["apps_revoked"] != 0.0 {
		t.Fatalf("signed out twice: %s", r.raw)
	}

	apps = signIn()
	begin := me.expect(http.StatusOK, "POST", "/v1/me/passkeys/options", nil)
	created := me.expect(http.StatusCreated, "POST", "/v1/me/passkeys", map[string]any{"ceremony_id": begin.str("ceremony_id"), "name": "Laptop",
		"credential": newSoftAuthenticator(t).create(begin.body["options"].(map[string]any))})
	me.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/passkeys/"+uuid.New().String(), nil)
	apps[0].expect(http.StatusOK, "GET", "/v1/me", nil)
	me.expect(http.StatusNoContent, "DELETE", "/v1/me/passkeys/"+created.str("id"), nil)
	for _, c := range apps {
		c.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	}
	if n := strings.Count(revoked(b.WorkspaceID), "\n"); n != 1 {
		t.Errorf("audit after the passkey went: %s", revoked(b.WorkspaceID))
	}
	me.expect(http.StatusOK, "GET", "/v1/me", nil)
}

func TestMyAppsThroughSingleSignOn(t *testing.T) {
	h := newHarness(t)
	email := unique("ada") + "@example.com"
	a := h.bootstrap(email, unique("a"))
	b := h.bootstrap(unique("b-owner")+"@example.com", unique("b"))
	h.joinAs(a.PersonID, b.WorkspaceID, "admin")
	code := h.client()
	code.signIn(email)
	h.memberAppOn(code, a.WorkspaceID.String(), iosClient, "Phone in A")
	h.memberAppOn(code, b.WorkspaceID.String(), iosClient, "Phone in B")
	elsewhere := appOn(t, myApps(code), "Phone in B")["id"].(string)

	settings := uuid.New()
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO sso_settings (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())",
		settings, a.WorkspaceID); err != nil {
		t.Fatal(err)
	}
	sso := ssoSessionFor(t, h, email, a.WorkspaceID)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE sessions SET sso_settings_id = $1 WHERE sso_workspace_id = $2", settings, a.WorkspaceID); err != nil {
		t.Fatal(err)
	}
	app, _ := h.memberAppOn(sso, a.WorkspaceID.String(), iosClient, "SSO phone")
	for _, c := range []*client{sso, app} {
		apps := myApps(c)
		if len(apps) != 2 {
			t.Errorf("a single sign-on caller sees %v", apps)
		}
		appOn(t, apps, "Phone in A")
		c.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/apps/"+elsewhere, nil)
	}
	sso.expectProblem(http.StatusForbidden, "sso_session_scope", "DELETE", "/v1/me/sessions", nil)
	app.expect(http.StatusNoContent, "DELETE", "/v1/me/apps/"+appOn(t, myApps(app), "Phone in A")["id"].(string), nil)
	if n := len(myApps(code)); n != 2 {
		t.Errorf("%d apps left", n)
	}
}

func TestMemberAppThroughSingleSignOnEndsLikeASession(t *testing.T) {
	h := newHarness(t)
	email := unique("ada") + "@example.com"
	w := h.bootstrap(email, unique("w"))
	ws := w.WorkspaceID.String()
	code := h.client()
	code.signIn(email)
	_, free := h.memberApp(code, ws, iosClient)
	settings := uuid.New()
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO sso_settings (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())", settings, ws); err != nil {
		t.Fatal(err)
	}
	sso := ssoSessionFor(t, h, email, w.WorkspaceID)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE sessions SET sso_settings_id = $1 WHERE sso_workspace_id = $2", settings, ws); err != nil {
		t.Fatal(err)
	}
	_, tok := h.memberApp(sso, ws, iosClient)
	refresh := func(token string) map[string]any {
		t.Helper()
		status, body := h.refresh(iosClient, token)
		if status != http.StatusOK {
			t.Fatalf("refresh: %d %v", status, body)
		}
		return body
	}
	h.clock.Advance(20 * 24 * time.Hour)
	tok, free = refresh(refreshOf(tok)), refresh(refreshOf(free))
	h.clock.Advance(10*24*time.Hour - 30*time.Minute)
	tok = refresh(refreshOf(tok))
	if in := tok["expires_in"].(float64); in > 1800 || in < 1700 {
		t.Errorf("the last access token lives %v seconds", in)
	}
	h.withToken(tok).expect(http.StatusOK, "GET", "/v1/me", nil)
	h.clock.Advance(31 * time.Minute)
	h.withToken(tok).expectProblem(http.StatusUnauthorized, "token_expired", "GET", "/v1/me", nil)
	if status, body := h.refresh(iosClient, refreshOf(tok)); status != http.StatusBadRequest || body["error"] != "invalid_grant" ||
		body["error_description"] != "the single sign-on sign-in has ended; sign in again" {
		t.Errorf("refresh past the limit: %d %v", status, body)
	}
	h.withToken(refresh(refreshOf(free))).expect(http.StatusOK, "GET", "/v1/me", nil)
}

func TestAnUnlistedMemberAppKeepsItsSingleSignOnEnd(t *testing.T) {
	h := newHarness(t)
	email := unique("ada") + "@example.com"
	w := h.bootstrap(email, unique("w"))
	ws := w.WorkspaceID.String()
	code := h.client()
	code.signIn(email)
	h.oauthToken(code, ws, "Listed app", testOrigin+"/mcp", []string{"conversations:read"})
	var clientID string
	if err := h.st.Pool.QueryRow(context.Background(),
		"SELECT c.client_id FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id WHERE g.workspace_id = $1", ws).Scan(&clientID); err != nil {
		t.Fatal(err)
	}
	settings := uuid.New()
	if _, err := h.st.Pool.Exec(context.Background(), "INSERT INTO sso_settings (id, workspace_id, created_at, updated_at) VALUES ($1, $2, now(), now())", settings, ws); err != nil {
		t.Fatal(err)
	}
	sso := ssoSessionFor(t, h, email, w.WorkspaceID)
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE sessions SET sso_settings_id = $1 WHERE sso_workspace_id = $2", settings, ws); err != nil {
		t.Fatal(err)
	}
	h.firstParty.Store(clientID, true)
	_, tok := h.memberListedApp(sso, ws, clientID)
	h.firstParty.Delete(clientID)
	h.clock.Advance(20 * 24 * time.Hour)
	status, next := h.refresh(clientID, refreshOf(tok))
	if status != http.StatusOK {
		t.Fatalf("refresh before the end: %d %v", status, next)
	}
	h.clock.Advance(10*24*time.Hour + time.Minute)
	if status, body := h.refresh(clientID, refreshOf(next)); status != http.StatusBadRequest || body["error_description"] != "the single sign-on sign-in has ended; sign in again" {
		t.Fatalf("refresh past the end: %d %v", status, body)
	}
}

func TestACodeReplayedWhileItsDeviceSignsOut(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	id := h.memberRequest(iosClient, nil)
	approved := tm.owner.expect(http.StatusOK, "POST", "/v1/oauth/requests/"+id+"/approve", map[string]any{"workspace_id": tm.ws, "scopes": strings.Fields(memberScopes)})
	back, _ := url.Parse(approved.str("redirect_url"))
	form := url.Values{
		"grant_type": {"authorization_code"}, "code": {back.Query().Get("code")}, "code_verifier": {memberVerifier},
		"client_id": {iosClient}, "redirect_uri": {memberRedirect},
	}
	if status, tok := h.tokenCall(form); status != http.StatusOK {
		t.Fatalf("token: %d %v", status, tok)
	}
	tx := h.begin()
	execTx(t, tx, "sign out", "UPDATE oauth_grants SET revoked_at = now() WHERE workspace_id = $1 AND revoked_at IS NULL", tm.ws)
	replayed := make(chan int, 1)
	go func() {
		status, _ := h.tokenCall(form)
		replayed <- status
	}()
	h.waitBehind(tx)
	execTx(t, tx, "delete the codes", "DELETE FROM oauth_codes WHERE workspace_id = $1", tm.ws)
	commitTx(t, tx)
	if status := <-replayed; status != http.StatusBadRequest {
		t.Fatalf("replay: %d", status)
	}
}

func TestMemberAppConnectedMail(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	addr := personEmail(tm.agent)
	for locale, subject := range map[string]string{
		"en": "A device signed in to ", "tr": "Bir cihaz Yuva for iOS ile ", "de": "Ein Gerät hat sich mit Yuva for iOS bei ",
	} {
		tm.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"locale": locale})
		before := len(h.mailsWith(addr, "/settings/profile?workspace="+tm.ws))
		h.memberAppOn(tm.agent, tm.ws, iosClient, "Ada's <iPhone>")
		got := h.mailsWith(addr, "/settings/profile?workspace="+tm.ws)[before:]
		if len(got) != 1 || !strings.HasPrefix(got[0].Subject, subject) || !strings.Contains(got[0].Text, "Ada's <iPhone>") || strings.Contains(got[0].HTML, "<iPhone>") {
			t.Fatalf("%s: %+v", locale, got)
		}
	}
	before := len(h.mail.to(addr))
	h.oauthToken(tm.agent, tm.ws, "Assistant", testOrigin+"/mcp", []string{"conversations:read"})
	if n := len(h.mail.to(addr)); n != before {
		t.Errorf("%d mails for an assistant", n-before)
	}
}

func TestDeadDeviceGrantsAreRevoked(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	h.memberAppOn(tm.agent, tm.ws, iosClient, "Signed in")
	id := h.memberRequest(iosClient, map[string]string{"device_name": "Never came back"})
	tm.agent.expect(http.StatusOK, "POST", "/v1/oauth/requests/"+id+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": strings.Fields(memberScopes)})
	h.oauthToken(tm.agent, tm.ws, "Assistant", testOrigin+"/mcp", []string{"conversations:read"})
	workspace := uuid.MustParse(tm.ws)
	sweep := func(after time.Duration) int64 {
		t.Helper()
		now := time.Now().Add(after)
		n, err := h.st.RevokeDeadDeviceGrants(context.Background(), store.RevokeDeadDeviceGrantsParams{WorkspaceID: workspace, Now: now, Before: now.Add(-jobs.UnusedDeviceGrantAge)})
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := sweep(30 * time.Minute); n != 0 {
		t.Fatalf("%d grants revoked during the sign-in", n)
	}
	if n := sweep(2 * time.Hour); n != 1 {
		t.Fatalf("%d grants revoked", n)
	}
	if apps := myApps(tm.agent); len(apps) != 1 || apps[0]["device_name"] != "Signed in" {
		t.Fatalf("apps: %v", apps)
	}
	if n := sweep(89 * 24 * time.Hour); n != 0 {
		t.Fatalf("%d grants revoked before the refresh token expired", n)
	}
	worker := &jobs.EventCleanupWorker{Queries: h.st.Queries, Now: func() time.Time { return time.Now().Add(91 * 24 * time.Hour) }}
	if err := worker.Work(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	if n := h.count("SELECT count(*) FROM oauth_grants WHERE workspace_id = $1 AND revoked_at IS NULL", tm.ws); n != 1 {
		t.Errorf("%d live grants, want only the assistant's", n)
	}
}

// heldDeviceLocks takes the members' device grant locks in a transaction of the test, and run starts
// call and answers once it waits for that transaction.
func (h *harness) heldDeviceLocks(ctx context.Context, members ...string) (tx pgx.Tx, run func(call func() response) <-chan response) {
	h.t.Helper()
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		h.t.Fatal(err)
	}
	for _, m := range members {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('yuva_device_grants:' || $1::uuid::text, 0))", m); err != nil {
			h.t.Fatal(err)
		}
	}
	return tx, func(call func() response) <-chan response {
		h.t.Helper()
		done := make(chan response, 1)
		go func() { done <- call() }()
		deadline := time.Now().Add(10 * time.Second)
		for waiting := false; !waiting; time.Sleep(10 * time.Millisecond) {
			if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
				h.t.Fatal(err)
			}
			if time.Now().After(deadline) {
				h.t.Fatal("the request never waited for the device grant lock")
			}
		}
		return done
	}
}

func TestSigningOutEverywhereMeetsAnApproval(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	email := unique("ada") + "@example.com"
	a := h.bootstrap(email, unique("a"))
	me, stolen := h.client(), h.client()
	me.signIn(email)
	stolen.signIn(email)
	var member string
	if err := h.st.Pool.QueryRow(ctx, "SELECT id::text FROM members WHERE workspace_id = $1 AND person_id = $2", a.WorkspaceID, a.PersonID).Scan(&member); err != nil {
		t.Fatal(err)
	}
	live := func() int {
		return h.count("SELECT count(*) FROM oauth_grants WHERE workspace_id = $1 AND revoked_at IS NULL", a.WorkspaceID)
	}

	tx, run := h.heldDeviceLocks(ctx, member)
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `INSERT INTO oauth_grants (workspace_id, id, member_id, client_id, scopes, resource, created_at, per_device, device_name)
		SELECT $1, $2, $3, id, '{conversations:read}', $4, now(), true, 'Thief' FROM oauth_clients WHERE client_id = $5`,
		a.WorkspaceID, uuid.New(), member, testOrigin, iosClient); err != nil {
		t.Fatal(err)
	}
	done := run(func() response { return me.do("DELETE", "/v1/me/sessions", nil) })
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusOK || r.body["revoked"] != 1.0 || r.body["apps_revoked"] != 1.0 || live() != 0 {
		t.Fatalf("an approval ahead of the sign-out: %d %s, %d live grants", r.status, r.raw, live())
	}

	stolen.signIn(email)
	id := h.memberRequest(iosClient, nil)
	tx, run = h.heldDeviceLocks(ctx, member)
	defer tx.Rollback(ctx)
	done = run(func() response {
		return stolen.do("POST", "/v1/oauth/requests/"+id+"/approve", map[string]any{"workspace_id": a.WorkspaceID, "scopes": strings.Fields(memberScopes)})
	})
	if _, err := tx.Exec(ctx, "DELETE FROM sessions WHERE person_id = $1", a.PersonID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusUnauthorized || r.str("code") != "unauthenticated" || live() != 0 {
		t.Fatalf("an approval behind the sign-out: %d %s, %d live grants", r.status, r.raw, live())
	}
}
