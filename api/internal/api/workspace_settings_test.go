package api_test

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (c *client) putLogo(data []byte) response {
	c.h.t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	hdr := textproto.MIMEHeader{}
	hdr.Set("Content-Disposition", `form-data; name="file"; filename="logo.jpg"`)
	hdr.Set("Content-Type", "image/jpeg")
	pw, _ := w.CreatePart(hdr)
	_, _ = pw.Write(data)
	_ = w.Close()
	req, _ := http.NewRequest("PUT", c.h.url+"/v1/workspace/logo", &buf)
	req.Header.Set("Content-Type", w.FormDataContentType())
	req.Header.Set("X-Forwarded-For", c.ip)
	req.Header.Set("Origin", testOrigin)
	if c.workspace != "" {
		req.Header.Set("Yuva-Workspace", c.workspace)
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.h.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := response{status: res.StatusCode, raw: raw, header: res.Header}
	_ = json.Unmarshal(raw, &out.body)
	return out
}

func actionEntries(t *testing.T, c *client, action string) []map[string]any {
	t.Helper()
	r := c.expect(http.StatusOK, "GET", "/v1/audit-log?limit=100&action="+action, nil)
	var out []map[string]any
	for _, it := range r.body["items"].([]any) {
		out = append(out, it.(map[string]any))
	}
	return out
}

func TestWorkspaceNameZoneWeekAndLogo(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)

	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/workspace", map[string]any{"name": "Mine"})
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/workspace", map[string]any{"week_start": "sunday"})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/workspace", map[string]any{"name": strings.Repeat("a", 81)})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/workspace", map[string]any{"timezone": "+03:00"})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/workspace", map[string]any{"join_role": "owner"})

	before := tm.owner.expect(http.StatusOK, "GET", "/v1/workspace", nil)
	if before.str("week_start") != "monday" || before.str("join_role") != "agent" || before.body["timezone"] != nil || before.body["logo_url"] != nil {
		t.Fatalf("defaults: %s", before.raw)
	}
	w := tm.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"name": "  Acme Support  ", "timezone": "Europe/Istanbul", "week_start": "sunday"})
	if w.str("name") != "Acme Support" || w.str("timezone") != "Europe/Istanbul" || w.str("week_start") != "sunday" {
		t.Fatalf("update: %s", w.raw)
	}
	renamed := actionEntries(t, tm.owner, "workspace.renamed")
	if len(renamed) != 1 || renamed[0]["details"].(map[string]any)["from"] != before.str("name") || renamed[0]["details"].(map[string]any)["to"] != "Acme Support" {
		t.Fatalf("rename audit: %v", renamed)
	}
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"name": "Acme Support"})
	if n := len(actionEntries(t, tm.owner, "workspace.renamed")); n != 1 {
		t.Fatalf("an unchanged name was audited: %d", n)
	}

	key := tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "ops", "scopes": []string{"workspace:manage", "inboxes:read"}})
	kc := h.client()
	kc.bearer = key.str("secret")
	if got := kc.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"week_start": "saturday"}); got.str("week_start") != "saturday" {
		t.Fatalf("key week_start: %s", got.raw)
	}
	kc.expectProblem(http.StatusForbidden, "member_session_required", "PATCH", "/v1/workspace", map[string]any{"name": "Bot"})
	kc.expectProblem(http.StatusForbidden, "member_session_required", "PATCH", "/v1/workspace", map[string]any{"join_role": "admin"})

	if r := tm.agent.putLogo(jpegWithExif(t)); r.status != http.StatusForbidden {
		t.Fatalf("agent logo: %d %s", r.status, r.raw)
	}
	if r := tm.owner.putLogo([]byte("nope")); r.status != http.StatusBadRequest || r.str("code") != "invalid_image" {
		t.Fatalf("bad logo: %d %s", r.status, r.raw)
	}
	up := tm.owner.putLogo(jpegWithExif(t))
	url := up.str("logo_url")
	if up.status != http.StatusOK || url != "/v1/workspaces/"+tm.ws+"/logo?v=1" {
		t.Fatalf("logo upload: %d %s", up.status, up.raw)
	}
	got := tm.agent.expect(http.StatusOK, "GET", url, nil)
	if got.header.Get("Cache-Control") != "private, max-age=31536000, immutable" || bytes.Contains(got.raw, []byte("GPSLatitude")) {
		t.Fatalf("logo answer: %v", got.header)
	}
	pic, err := png.Decode(bytes.NewReader(got.raw))
	if err != nil {
		t.Fatal(err)
	}
	if b := pic.Bounds(); b != image.Rect(0, 0, 512, 512) {
		t.Fatalf("logo is %v", b)
	}
	me := tm.agent.expect(http.StatusOK, "GET", "/v1/me", nil)
	if me.body["memberships"].([]any)[0].(map[string]any)["workspace"].(map[string]any)["logo_url"] != url {
		t.Fatalf("membership logo_url: %s", me.raw)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", url, nil)
	h.client().expect(http.StatusUnauthorized, "GET", url, nil)

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/workspace/logo", nil)
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", url, nil)
	if w := tm.owner.expect(http.StatusOK, "GET", "/v1/workspace", nil); w.body["logo_url"] != nil {
		t.Fatalf("logo_url after delete: %s", w.raw)
	}
}

func TestMemberLastActiveAt(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	ctx := context.Background()
	lastActive := func() time.Time {
		var at *time.Time
		if err := h.st.Pool.QueryRow(ctx, `SELECT last_active_at FROM members WHERE workspace_id = $1 AND id = $2`, tm.ws, tm.agentID).Scan(&at); err != nil {
			t.Fatal(err)
		}
		if at == nil {
			t.Fatal("last_active_at not set")
		}
		return *at
	}

	tm.agent.expect(http.StatusOK, "GET", "/v1/inboxes", nil)
	first := lastActive()
	h.clock.Advance(5 * time.Minute)
	tm.agent.expect(http.StatusOK, "GET", "/v1/inboxes", nil)
	if got := lastActive(); !got.Equal(first) {
		t.Fatalf("written again within 10 minutes: %v then %v", first, got)
	}
	h.clock.Advance(6 * time.Minute)
	tm.agent.expect(http.StatusOK, "GET", "/v1/inboxes", nil)
	if got := lastActive(); !got.After(first) {
		t.Fatalf("not written after 11 minutes: %v then %v", first, got)
	}

	for _, it := range tm.owner.expect(http.StatusOK, "GET", "/v1/members", nil).body["items"].([]any) {
		m := it.(map[string]any)
		if m["id"] == tm.agentID && m["last_active_at"] == nil {
			t.Fatalf("owner does not see the agent's last activity: %v", m)
		}
	}
	if r := tm.agent.expect(http.StatusOK, "GET", "/v1/members", nil); bytes.Contains(r.raw, []byte("last_active_at")) {
		t.Fatalf("an agent sees last_active_at: %s", r.raw)
	}
	if r := tm.agent.expect(http.StatusOK, "GET", "/v1/members/"+tm.agentID, nil); r.body["last_active_at"] != nil {
		t.Fatalf("an agent sees their own last_active_at: %s", r.raw)
	}
	key := tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "reader", "scopes": []string{"inboxes:read"}})
	kc := h.client()
	kc.bearer = key.str("secret")
	if r := kc.expect(http.StatusOK, "GET", "/v1/members", nil); bytes.Contains(r.raw, []byte("last_active_at")) {
		t.Fatalf("a key sees last_active_at: %s", r.raw)
	}
}

func TestTeamHandle(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)

	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/teams", map[string]any{"name": "Bad", "handle": "-x"})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/teams", map[string]any{"name": "Bad", "handle": "has space"})
	a := tm.owner.expect(http.StatusCreated, "POST", "/v1/teams", map[string]any{"name": "Billing", "handle": "Billing-EU"})
	if a.str("handle") != "billing-eu" {
		t.Fatalf("handle: %s", a.raw)
	}
	tm.owner.expectProblem(http.StatusConflict, "handle_taken", "POST", "/v1/teams", map[string]any{"name": "Other", "handle": "BILLING-eu"})
	tm.owner.expectProblem(http.StatusConflict, "team_taken", "POST", "/v1/teams", map[string]any{"name": "Billing", "handle": "fresh"})
	other.owner.expect(http.StatusCreated, "POST", "/v1/teams", map[string]any{"name": "Billing", "handle": "billing-eu"})

	b := tm.owner.expect(http.StatusCreated, "POST", "/v1/teams", map[string]any{"name": "Sales"})
	if _, ok := b.body["handle"]; ok {
		t.Fatalf("handle without one: %s", b.raw)
	}
	tm.owner.expectProblem(http.StatusConflict, "handle_taken", "PATCH", "/v1/teams/"+b.str("id"), map[string]any{"handle": "Billing-Eu"})
	if r := tm.owner.expect(http.StatusOK, "PATCH", "/v1/teams/"+b.str("id"), map[string]any{"handle": "sales"}); r.str("handle") != "sales" {
		t.Fatalf("set handle: %s", r.raw)
	}
	if r := tm.owner.expect(http.StatusOK, "PATCH", "/v1/teams/"+a.str("id"), map[string]any{"handle": nil}); r.body["handle"] != nil {
		t.Fatalf("clear handle: %s", r.raw)
	}
	if r := tm.owner.expect(http.StatusOK, "PATCH", "/v1/teams/"+b.str("id"), map[string]any{"handle": "billing-eu"}); r.str("handle") != "billing-eu" {
		t.Fatalf("reuse a cleared handle: %s", r.raw)
	}
}

func TestAuditExport(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	ctx := context.Background()

	tm.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "=HYPERLINK(\"http://x\")"})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"name": "@SUM(1)"})
	other.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"name": "Elsewhere"})
	const bulk = 1205
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO audit_log (id, workspace_id, actor_kind, actor_name, action, target_type, target_id, details, created_at)
		SELECT gen_random_uuid(), $1, 'system', '', 'conversation.deleted', 'conversation', gen_random_uuid(), '{}', $2::timestamptz - make_interval(secs => g)
		FROM generate_series(1, $3::int) g`, tm.ws, h.clock.Now(), bulk); err != nil {
		t.Fatal(err)
	}

	h.clock.Advance(time.Second)
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", "/v1/audit-log/export", nil)
	if r := tm.owner.expect(http.StatusOK, "GET", "/v1/audit-log?limit=1", nil); r.body["retention_days"] != float64(365) {
		t.Fatalf("retention_days: %s", r.raw)
	}

	res := tm.owner.expect(http.StatusOK, "GET", "/v1/audit-log/export", nil)
	if ct := res.header.Get("Content-Type"); ct != "text/csv; charset=utf-8" {
		t.Fatalf("content type %q", ct)
	}
	rows, err := csv.NewReader(bytes.NewReader(res.raw)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	var renamed []string
	deleted := 0
	for _, r := range rows[1:] {
		switch r[7] {
		case "workspace.renamed":
			renamed = r
		case "conversation.deleted":
			deleted++
		case "audit_log.exported":
			t.Fatal("the export holds its own entry")
		}
	}
	if deleted != bulk || renamed == nil {
		t.Fatalf("export rows: %d deleted of %d, renamed %v", deleted, bulk, renamed)
	}
	if renamed[4] != `'=HYPERLINK("http://x")` {
		t.Fatalf("actor name not defused: %q", renamed[4])
	}
	if bytes.Contains(res.raw, []byte("Elsewhere")) {
		t.Fatal("another workspace's entry in the export")
	}
	exported := actionEntries(t, tm.owner, "audit_log.exported")
	if len(exported) != 1 || exported[0]["details"].(map[string]any)["count"] != float64(len(rows)-1) {
		t.Fatalf("export audit: %v, %d rows", exported, len(rows)-1)
	}

	only := tm.owner.expect(http.StatusOK, "GET", "/v1/audit-log/export?action=workspace.renamed", nil)
	if rows, _ := csv.NewReader(bytes.NewReader(only.raw)).ReadAll(); len(rows) != 2 {
		t.Fatalf("filtered export: %s", only.raw)
	}
}

func TestJoinByDomain(t *testing.T) {
	e := newSSOEnv(t)
	h := e.h
	ctx := context.Background()
	ws := e.ws.WorkspaceID.String()
	e.owner.workspace = ws

	d := e.owner.expect(http.StatusCreated, "POST", "/v1/sso/domains", map[string]any{"domain": e.domain})
	if d.body["join"] != false {
		t.Fatalf("new domain: %s", d.raw)
	}
	e.owner.expectProblem(http.StatusConflict, "domain_not_verified", "PATCH", "/v1/sso/domains/"+d.str("id"), map[string]any{"join": true})
	e.dns.set(d.str("txt_name"), d.str("txt_value"))
	e.owner.expect(http.StatusOK, "POST", "/v1/sso/domains/"+d.str("id")+"/verify", nil)

	pendingDomain := unique("pending") + ".test"
	e.owner.expect(http.StatusCreated, "POST", "/v1/sso/domains", map[string]any{"domain": pendingDomain})

	rivalEmail := unique("rival") + "@example.com"
	h.bootstrap(rivalEmail, unique("ws"))
	rival := h.client()
	rival.signIn(rivalEmail)
	rival.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/sso/domains/"+d.str("id"), map[string]any{"join": true})

	agent := h.client()
	agentEmail := unique("agent") + "@" + e.domain
	e.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": agentEmail, "role": "agent"})
	agent.signIn(agentEmail)
	agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/sso/domains/"+d.str("id"), map[string]any{"join": true})

	outsider := unique("early") + "@" + e.domain
	h.client().expect(http.StatusAccepted, "POST", "/v1/auth/code", map[string]any{"email": outsider})
	if n := len(h.mail.to(outsider)); n != 0 {
		t.Fatalf("%d codes sent before join was on", n)
	}

	on := e.owner.expect(http.StatusOK, "PATCH", "/v1/sso/domains/"+d.str("id"), map[string]any{"join": true})
	if on.body["join"] != true {
		t.Fatalf("join on: %s", on.raw)
	}
	if a := actionEntries(t, e.owner, "sso_domain.join_changed"); len(a) != 1 || a[0]["details"].(map[string]any)["to"] != true {
		t.Fatalf("join audit: %v", a)
	}

	members := func() map[string]string {
		out := map[string]string{}
		for _, it := range e.owner.expect(http.StatusOK, "GET", "/v1/members", nil).body["items"].([]any) {
			m := it.(map[string]any)
			out[m["email"].(string)] = m["role"].(string)
		}
		return out
	}

	newcomer := unique("new") + "@" + e.domain
	nc := h.client()
	nc.signIn(newcomer)
	if role := members()[newcomer]; role != "agent" {
		t.Fatalf("newcomer role %q", role)
	}
	joined := actionEntries(t, e.owner, "member.joined")
	found := false
	for _, j := range joined {
		det := j["details"].(map[string]any)
		if det["via"] == "domain" && det["domain"] == e.domain && det["role"] == "agent" {
			found = true
		}
	}
	if !found {
		t.Fatalf("member.joined via domain: %v", joined)
	}
	nc.expect(http.StatusOK, "GET", "/v1/inboxes", nil)

	e.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"join_role": "admin"})
	second := unique("second") + "@" + e.domain
	h.client().signIn(second)
	if role := members()[second]; role != "admin" {
		t.Fatalf("join_role admin gave %q", role)
	}
	var owners int
	if err := h.st.Pool.QueryRow(ctx, `SELECT count(*) FROM members WHERE workspace_id = $1 AND role = 'owner'`, ws).Scan(&owners); err != nil || owners != 1 {
		t.Fatalf("owners after joins: %d %v", owners, err)
	}
	if _, err := h.st.Pool.Exec(ctx, `UPDATE workspaces SET join_role = 'owner' WHERE id = $1`, ws); err == nil {
		t.Fatal("join_role accepted owner")
	}

	stranger := unique("stranger") + "@" + pendingDomain
	rival.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": stranger, "role": "agent"})
	sc := h.client()
	sc.signIn(stranger)
	if _, ok := members()[stranger]; ok {
		t.Fatal("an address of a pending domain joined")
	}
	if _, err := h.st.Pool.Exec(ctx, `UPDATE sso_domains SET "join" = true WHERE workspace_id = $1 AND domain = $2`, ws, pendingDomain); err == nil {
		t.Fatal("a pending domain took join")
	}
	h.clock.Advance(time.Minute)
	sc.signIn(stranger)
	if _, ok := members()[stranger]; ok {
		t.Fatal("an address of a pending domain joined on a second sign-in")
	}

	e.owner.expect(http.StatusOK, "PUT", "/v1/sso/oidc", map[string]any{"issuer": e.idp.srv.URL, "client_id": idpClientID, "client_secret": idpClientSecret})
	e.owner.expect(http.StatusOK, "PATCH", "/v1/sso", map[string]any{"sso_required": true})
	gated := unique("gated") + "@" + e.domain
	h.client().expect(http.StatusAccepted, "POST", "/v1/auth/code", map[string]any{"email": gated})
	if n := len(h.mail.to(gated)); n != 0 {
		t.Fatalf("%d codes sent where SSO decides", n)
	}
	rival.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": gated, "role": "agent"})
	h.clock.Advance(time.Minute)
	h.client().signIn(gated)
	if _, ok := members()[gated]; ok {
		t.Fatal("joined by code where the workspace requires SSO")
	}
	e.owner.expect(http.StatusOK, "PATCH", "/v1/sso", map[string]any{"sso_required": false})

	id := uuid.MustParse(d.str("id"))
	e.dns.mu.Lock()
	delete(e.dns.txt, d.str("txt_name"))
	e.dns.mu.Unlock()
	h.clock.Advance(25 * time.Hour)
	if _, err := h.srv.RecheckSSODomain(ctx, e.ws.WorkspaceID, id); err != nil {
		t.Fatal(err)
	}
	h.clock.Advance(7*24*time.Hour + time.Minute)
	lapsed, err := h.srv.RecheckSSODomain(ctx, e.ws.WorkspaceID, id)
	if err != nil || lapsed.VerifiedAt != nil || lapsed.Join {
		t.Fatalf("after the lapse: %+v %v", lapsed, err)
	}
	late := unique("late") + "@" + e.domain
	h.client().expect(http.StatusAccepted, "POST", "/v1/auth/code", map[string]any{"email": late})
	if n := len(h.mail.to(late)); n != 0 {
		t.Fatalf("%d codes sent after the lapse", n)
	}
	var row store.SsoDomain
	if row, err = h.st.GetSsoDomain(ctx, store.GetSsoDomainParams{WorkspaceID: e.ws.WorkspaceID, ID: id}); err != nil || row.Join {
		t.Fatalf("stored join after the lapse: %+v %v", row, err)
	}
}

func TestJoinByDomainRefusesReadersAndRemovedPeople(t *testing.T) {
	dns := &ssoDNS{txt: map[string][]string{}}
	h := newHarnessWith(t, func(d *api.Deps) {
		d.Status.Resolver = dns
		d.OperatorEmails = []string{unique("operator") + "@example.com"}
	})
	domain := unique("join") + ".test"
	ws := h.bootstrap("owner@"+domain, unique("ws"))
	owner := h.client()
	owner.signIn("owner@" + domain)
	d := owner.expect(http.StatusCreated, "POST", "/v1/sso/domains", map[string]any{"domain": domain})
	dns.set(d.str("txt_name"), d.str("txt_value"))
	owner.expect(http.StatusOK, "POST", "/v1/sso/domains/"+d.str("id")+"/verify", nil)
	owner.expect(http.StatusOK, "PATCH", "/v1/sso/domains/"+d.str("id"), map[string]any{"join": true})
	memberID := func(email string) string {
		for _, it := range owner.expect(http.StatusOK, "GET", "/v1/members", nil).body["items"].([]any) {
			if m := it.(map[string]any); m["email"] == email {
				return m["id"].(string)
			}
		}
		return ""
	}
	notices := func(email string) int {
		return h.count(`SELECT count(*) FROM operator_notices WHERE email = $1 AND kind = 'signup'`, email)
	}

	first := unique("first") + "@" + domain
	h.client().signIn(first)
	if memberID(first) == "" {
		t.Fatal("an ordinary first sign-in did not join")
	}
	if n := notices(first); n != 1 {
		t.Fatalf("operator signup notes for a person made by joining: %d", n)
	}

	reader := unique("reader") + "@" + domain
	rc := h.client()
	rc.expect(http.StatusAccepted, "POST", "/v1/auth/code", map[string]any{"email": reader, "reader": true})
	rc.expect(http.StatusOK, "POST", "/v1/auth/code/verify", map[string]any{"email": reader, "code": h.mail.code(t, reader)})
	if memberID(reader) != "" {
		t.Fatal("a reader sign-in joined the workspace")
	}

	owner.expect(http.StatusNoContent, "DELETE", "/v1/members/"+memberID(first), nil)
	h.clock.Advance(time.Minute)
	h.client().signIn(first)
	if memberID(first) != "" {
		t.Fatal("a removed person joined again by domain")
	}
	removals := func() int {
		return h.count(`SELECT count(*) FROM member_removals WHERE workspace_id = $1`, ws.WorkspaceID)
	}
	if removals() != 1 {
		t.Fatalf("removal records: %d", removals())
	}
	owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": first, "role": "agent"})
	h.clock.Advance(time.Minute)
	h.client().signIn(first)
	if memberID(first) == "" || removals() != 0 {
		t.Fatalf("a new invite did not bring the person back: member %q, removals %d", memberID(first), removals())
	}
}

func TestRealtimeKeepsMemberActive(t *testing.T) {
	h := newHarnessWith(t, func(d *api.Deps) { d.RealtimeHeartbeat = 100 * time.Millisecond })
	tm := newTeam(t, h)
	ctx := context.Background()
	lastActive := func() *time.Time {
		var at *time.Time
		if err := h.st.Pool.QueryRow(ctx, `SELECT last_active_at FROM members WHERE workspace_id = $1 AND id = $2`, tm.ws, tm.agentID).Scan(&at); err != nil {
			t.Fatal(err)
		}
		return at
	}
	if at := lastActive(); at != nil {
		t.Fatalf("active before any request: %v", at)
	}
	ws := tm.agent.dial("")
	defer ws.conn.CloseNow()
	connected := lastActive()
	if connected == nil {
		t.Fatal("connecting to /v1/realtime did not count as activity")
	}
	h.clock.Advance(11 * time.Minute)
	deadline := time.Now().Add(5 * time.Second)
	for {
		if at := lastActive(); at != nil && at.After(*connected) {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the realtime heartbeat did not count as activity")
		}
		time.Sleep(20 * time.Millisecond)
	}
	got := lastActive()
	h.clock.Advance(5 * time.Minute)
	time.Sleep(400 * time.Millisecond)
	if at := lastActive(); !at.Equal(*got) {
		t.Fatalf("heartbeats wrote within 10 minutes: %v then %v", got, at)
	}
}
