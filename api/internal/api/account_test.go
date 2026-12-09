package api_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

func membershipIn(t *testing.T, c *client, ws string) map[string]any {
	t.Helper()
	for _, m := range c.expect(http.StatusOK, "GET", "/v1/me", nil).body["memberships"].([]any) {
		if mm := m.(map[string]any); mm["workspace"].(map[string]any)["id"] == ws {
			return mm
		}
	}
	return nil
}

func TestMyInvitesAcceptAndDecline(t *testing.T) {
	h := newHarness(t)
	a, b := newTeam(t, h), newTeam(t, h)
	email := unique("person") + "@example.com"
	h.bootstrap(email, unique("own"))
	person := h.client()
	person.signIn(email)

	a.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": email, "role": "admin"})
	b.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": email, "role": "agent"})

	if items := a.agent.expect(http.StatusOK, "GET", "/v1/me/invites", nil).body["items"].([]any); len(items) != 0 {
		t.Fatalf("another person sees invites: %v", items)
	}
	list := person.expect(http.StatusOK, "GET", "/v1/me/invites", nil)
	byWorkspace := map[string]map[string]any{}
	for _, it := range list.body["items"].([]any) {
		inv := it.(map[string]any)
		byWorkspace[inv["workspace"].(map[string]any)["id"].(string)] = inv
	}
	invA, invB := byWorkspace[a.ws], byWorkspace[b.ws]
	if len(byWorkspace) != 2 || invA == nil || invB == nil || invA["role"] != "admin" || invB["role"] != "agent" ||
		invA["invited_by"] == nil || invA["workspace"].(map[string]any)["name"] == "" || invA["expires_at"] == nil {
		t.Fatalf("invites: %s", list.raw)
	}
	idA, idB := invA["id"].(string), invB["id"].(string)

	a.agent.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/me/invites/"+idA+"/accept", nil)
	b.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/me/invites/"+idB+"/decline", nil)
	key := a.apiKey(h)
	key.expectProblem(http.StatusForbidden, "member_session_required", "GET", "/v1/me/invites", nil)
	key.expectProblem(http.StatusForbidden, "member_session_required", "POST", "/v1/me/invites/"+idA+"/accept", nil)
	if m := membershipIn(t, a.agent, b.ws); m != nil {
		t.Fatalf("a stranger joined through someone else's invite: %v", m)
	}

	me := person.expect(http.StatusOK, "POST", "/v1/me/invites/"+idA+"/accept", nil)
	var joined map[string]any
	for _, m := range me.body["memberships"].([]any) {
		if mm := m.(map[string]any); mm["workspace"].(map[string]any)["id"] == a.ws {
			joined = mm
		}
	}
	if joined == nil || joined["role"] != "admin" || len(me.body["memberships"].([]any)) != 2 {
		t.Fatalf("accept: %s", me.raw)
	}
	if n := h.count("SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'member.joined' AND target_id = $2", a.ws, joined["member_id"]); n != 1 {
		t.Fatalf("member.joined entries: %d", n)
	}
	person.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/me/invites/"+idA+"/accept", nil)

	person.expect(http.StatusNoContent, "POST", "/v1/me/invites/"+idB+"/decline", nil)
	if items := b.owner.expect(http.StatusOK, "GET", "/v1/invites", nil).body["items"].([]any); len(items) != 0 {
		t.Fatalf("declined invite still pending: %v", items)
	}
	if rows := h.auditRows(b.ws); !strings.Contains(rows, "invite.declined") || !strings.Contains(rows, email) {
		t.Fatalf("decline not audited: %s", rows)
	}
	if n := h.count("SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'invite.declined'", a.ws); n != 0 {
		t.Fatalf("decline audited in another workspace: %d", n)
	}
	if m := membershipIn(t, person, b.ws); m != nil {
		t.Fatalf("declined invite made a membership: %v", m)
	}
	person.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/me/invites/"+idB+"/accept", nil)

	b.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": email, "role": "agent"})
	h.clock.Advance(8 * 24 * time.Hour)
	if items := person.expect(http.StatusOK, "GET", "/v1/me/invites", nil).body["items"].([]any); len(items) != 0 {
		t.Fatalf("expired invites listed: %v", items)
	}
	var expiredID string
	if err := h.st.Pool.QueryRow(t.Context(), "SELECT id::text FROM invites WHERE workspace_id = $1 AND email = $2", b.ws, email).Scan(&expiredID); err != nil {
		t.Fatal(err)
	}
	person.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/me/invites/"+expiredID+"/accept", nil)
}

func TestLeaveWorkspace(t *testing.T) {
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)

	owner := membershipIn(t, tm.owner, tm.ws)
	if owner["only_owner"] != true || owner["member_count"] != float64(2) || owner["inbox_count"] != float64(1) || owner["unread"] != float64(0) {
		t.Fatalf("owner membership: %v", owner)
	}
	if m := membershipIn(t, tm.agent, tm.ws); m["only_owner"] != false || m["inbox_count"] != float64(0) {
		t.Fatalf("agent membership before inbox access: %v", m)
	}

	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	conv := tm.conversation(tm.owner)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": tm.agentID})
	h.runNotifications(tm.ws)
	agentEmail := tm.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any)["email"].(string)
	other.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": agentEmail, "role": "agent"})
	inv := tm.agent.expect(http.StatusOK, "GET", "/v1/me/invites", nil).body["items"].([]any)[0].(map[string]any)
	tm.agent.expect(http.StatusOK, "POST", "/v1/me/invites/"+inv["id"].(string)+"/accept", nil)
	if m := membershipIn(t, tm.agent, tm.ws); m["inbox_count"] != float64(1) || m["unread"] != float64(1) {
		t.Fatalf("agent membership in the first workspace: %v", m)
	}
	if m := membershipIn(t, tm.agent, other.ws); m == nil || m["unread"] != float64(0) || m["inbox_count"] != float64(0) || m["member_count"] != float64(3) {
		t.Fatalf("agent membership in the second workspace: %v", m)
	}

	tm.owner.expectProblem(http.StatusConflict, "last_owner", "DELETE", "/v1/me/memberships/"+tm.ws, nil)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/memberships/"+other.ws, nil)
	tm.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "DELETE", "/v1/me/memberships/"+tm.ws, nil)

	tm.agent.expect(http.StatusNoContent, "DELETE", "/v1/me/memberships/"+tm.ws, nil)
	if m := membershipIn(t, tm.agent, tm.ws); m != nil {
		t.Fatalf("still a member after leaving: %v", m)
	}
	if m := membershipIn(t, tm.agent, other.ws); m == nil {
		t.Fatal("leaving one workspace left another")
	}
	if n := h.count(`SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'member.removed' AND actor_member_id = $2
		AND target_id = $2 AND actor_name <> '' AND details->>'self' = 'true'`, tm.ws, tm.agentID); n != 1 {
		t.Fatalf("leave not audited with the member as actor: %s", h.auditRows(tm.ws))
	}
	if items := tm.owner.expect(http.StatusOK, "GET", "/v1/members", nil).body["items"].([]any); len(items) != 1 {
		t.Fatalf("members after leaving: %v", items)
	}
	if n := h.count("SELECT count(*) FROM members WHERE workspace_id = $1", other.ws); n != 3 {
		t.Fatalf("other workspace members: %d", n)
	}

	adminEmail := unique("admin") + "@example.com"
	tm.owner.expect(http.StatusCreated, "POST", "/v1/invites", map[string]any{"email": adminEmail, "role": "owner"})
	second := h.client()
	second.signIn(adminEmail)
	if m := membershipIn(t, tm.owner, tm.ws); m["only_owner"] != false {
		t.Fatalf("only_owner with two owners: %v", m)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/me/memberships/"+tm.ws, nil)
	if m := membershipIn(t, second, tm.ws); m["only_owner"] != true || m["member_count"] != float64(1) {
		t.Fatalf("remaining owner: %v", m)
	}
}

func TestDeleteOneSession(t *testing.T) {
	h, fake := pushHarness(t)
	email := unique("owner") + "@example.com"
	h.bootstrap(email, unique("ws"))
	laptop, phone := h.client(), h.client()
	laptop.signIn(email)
	phone.signIn(email)
	sub := fake.subscribe(phone)
	strangerEmail := unique("other") + "@example.com"
	h.bootstrap(strangerEmail, unique("ws"))
	stranger := h.client()
	stranger.signIn(strangerEmail)

	var current, phoneSession string
	for _, it := range laptop.expect(http.StatusOK, "GET", "/v1/me/sessions", nil).body["items"].([]any) {
		s := it.(map[string]any)
		if s["current"] == true {
			current = s["id"].(string)
		} else {
			phoneSession = s["id"].(string)
		}
	}
	if current == "" || phoneSession == "" {
		t.Fatal("sessions not listed")
	}

	laptop.expectProblem(http.StatusConflict, "current_session", "DELETE", "/v1/me/sessions/"+current, nil)
	stranger.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/sessions/"+phoneSession, nil)
	laptop.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/sessions/00000000-0000-4000-8000-000000000000", nil)
	h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", "DELETE", "/v1/me/sessions/"+phoneSession, nil)
	phone.expect(http.StatusOK, "GET", "/v1/me", nil)
	if n := h.count("SELECT count(*) FROM push_subscriptions WHERE id = $1", sub.id); n != 1 {
		t.Fatalf("push subscription before: %d", n)
	}

	laptop.expect(http.StatusNoContent, "DELETE", "/v1/me/sessions/"+phoneSession, nil)
	phone.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me", nil)
	if n := h.count("SELECT count(*) FROM push_subscriptions WHERE id = $1", sub.id); n != 0 {
		t.Fatalf("the ended session's push subscription is left: %d", n)
	}
	laptop.expect(http.StatusOK, "GET", "/v1/me", nil)
	stranger.expect(http.StatusOK, "GET", "/v1/me", nil)
	laptop.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/sessions/"+phoneSession, nil)
}

func TestDraftsOnlyGrantNeverDelivers(t *testing.T) {
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	r := h.ingest(et.address, buildMail(mailOpts{
		from: "customer@example.net", to: et.address, subject: "Refund", messageID: newMessageID(), body: "Can I get a refund?",
	}), nil)
	if r.status != http.StatusAccepted {
		t.Fatalf("ingest: %d %v", r.status, r.body)
	}
	conv := r.str("conversation_id")
	et.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true, "broadcasts_by_keys": true})

	redirect := "http://127.0.0.1:33418/callback"
	scopes := []string{"conversations:read", "conversations:write", "messages:write", "contacts:write", "drafts:send", "broadcasts:read", "broadcasts:send"}
	sending := []string{"send_reply", "send_draft", "compose_mail", "forward_conversation", "schedule_broadcast", "resume_broadcast"}
	stopping := []string{"pause_broadcast", "unschedule_broadcast", "cancel_broadcast"}

	full := h.oauthToken(et.owner, et.ws, "Full MCP client", testOrigin+"/mcp", scopes)
	if tools := toolNames(t, h.mcpSession(full)); !slices.Contains(tools, "send_reply") || !slices.Contains(tools, "schedule_broadcast") {
		t.Fatalf("bots_may_send and broadcasts_by_keys on, yet no send_reply or schedule_broadcast: %v", tools)
	}

	mcpToken := h.oauthTokenApproving(et.owner, et.ws, "Drafting MCP client", testOrigin+"/mcp", scopes, redirect, redirect, map[string]any{"drafts_only": true})
	cs := h.mcpSession(mcpToken)
	tools := toolNames(t, cs)
	for _, name := range sending {
		if slices.Contains(tools, name) {
			t.Fatalf("drafts-only grant lists %s: %v", name, tools)
		}
	}
	for _, name := range append(stopping, "draft_reply") {
		if !slices.Contains(tools, name) {
			t.Fatalf("drafts-only grant without %s: %v", name, tools)
		}
	}
	started, errText := callTool(t, cs, "start_conversation", map[string]any{"inbox_id": et.inbox, "contact_id": et.contact, "body": "Hello", "send": true})
	if errText != "" || !strings.Contains(fmt.Sprint(started["note"]), "drafts only") {
		t.Fatalf("start_conversation with send for a drafts-only grant: %v %s", started, errText)
	}
	if _, errText := callTool(t, cs, "send_reply", map[string]any{"conversation_id": conv, "body": "sent without review"}); !strings.Contains(errText, "drafts only") {
		t.Fatalf("send_reply for a drafts-only grant: %q", errText)
	}

	app := h.oauthTokenApproving(et.owner, et.ws, "Member App", testOrigin, scopes, redirect, redirect, map[string]any{"drafts_only": true})
	rest := h.client()
	rest.bearer = app
	rest.expectProblem(http.StatusForbidden, "bot_sending_disabled", "POST", "/v1/conversations/"+conv+"/messages",
		map[string]any{"kind": "message", "body": "sent without review"})
	draft := rest.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages",
		map[string]any{"kind": "message", "body": "for review", "draft": true})
	rest.expectProblem(http.StatusForbidden, "bot_sending_disabled", "POST", "/v1/messages/"+draft.str("id")+"/send", nil)
	rest.expectProblem(http.StatusForbidden, "bot_sending_disabled", "POST", "/v1/conversations/"+conv+"/forward",
		map[string]any{"to": []string{"success@simulator.amazonses.com"}})
	if jobs := h.jobs("email_send", et.ws); len(jobs) != 0 {
		t.Fatalf("e-mail queued: %d jobs", len(jobs))
	}

	grants := et.owner.expect(http.StatusOK, "GET", "/v1/oauth/grants", nil)
	shown := map[string]any{}
	for _, it := range grants.body["items"].([]any) {
		g := it.(map[string]any)
		shown[g["client"].(map[string]any)["name"].(string)] = g["drafts_only"]
	}
	if shown["Full MCP client"] != false || shown["Drafting MCP client"] != true || shown["Member App"] != true {
		t.Fatalf("grants: %s", grants.raw)
	}
	if n := h.count(`SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'oauth_grant.created' AND details->>'drafts_only' = 'true'`, et.ws); n != 2 {
		t.Fatalf("drafts_only in oauth_grant.created: %d", n)
	}
}

func TestDraftsOnlyGrantSavesNoSendingRule(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/workspace", map[string]any{"bots_may_send": true})
	canned := tm.owner.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "thanks", "title": "Thanks", "body": "Thanks."}).str("id")
	label := tm.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "vip"}).str("id")
	redirect := "http://127.0.0.1:33418/callback"
	scopes := []string{"automations:manage", "canned_replies:write", "conversations:read"}
	app := h.client()
	app.bearer = h.oauthTokenApproving(tm.owner, tm.ws, "Member App", testOrigin, scopes, redirect, redirect, map[string]any{"drafts_only": true})
	full := h.client()
	full.bearer = h.oauthToken(tm.owner, tm.ws, "Other Member App", testOrigin, scopes)

	reply := []map[string]any{{"type": "send_reply", "canned_reply_id": canned}}
	labels := []map[string]any{{"type": "add_labels", "label_ids": []string{label}}, {"type": "set_status", "status": "pending"}}
	rule := func(actions []map[string]any) map[string]any {
		return map[string]any{"name": "Rule " + unique("r"), "trigger": "message_received", "actions": actions}
	}

	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "POST", "/v1/automation-rules", rule(reply))
	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "POST", "/v1/automation-rules", rule(append(labels, reply...)))
	quiet := app.expect(http.StatusCreated, "POST", "/v1/automation-rules", rule(labels)).str("id")
	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "PATCH", "/v1/automation-rules/"+quiet, map[string]any{"actions": reply})
	app.expect(http.StatusOK, "PATCH", "/v1/automation-rules/"+quiet, map[string]any{"actions": labels[:1], "name": "Only labels"})

	sending := tm.owner.expect(http.StatusCreated, "POST", "/v1/automation-rules", rule(reply)).str("id")
	app.expect(http.StatusOK, "PATCH", "/v1/automation-rules/"+sending, map[string]any{"name": "Renamed"})
	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "PATCH", "/v1/automation-rules/"+sending, map[string]any{"trigger": "conversation_created"})
	app.expect(http.StatusOK, "PATCH", "/v1/automation-rules/"+sending, map[string]any{"enabled": false})
	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "PATCH", "/v1/automation-rules/"+sending, map[string]any{"enabled": true})
	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "PATCH", "/v1/automation-rules/"+sending, map[string]any{"actions": reply})
	if r := tm.owner.expect(http.StatusOK, "GET", "/v1/automation-rules/"+sending, nil); r.body["enabled"] != false || r.body["trigger"] != "message_received" {
		t.Fatalf("rule after the grant's changes: %s", r.raw)
	}
	full.expect(http.StatusCreated, "POST", "/v1/automation-rules", rule(reply))
	if n := h.count("SELECT count(*) FROM automation_rules WHERE workspace_id = $1 AND enabled AND actions::text LIKE '%send_reply%' AND saved_by_kind = 'oauth_grant'", tm.ws); n != 1 {
		t.Fatalf("enabled sending rules saved by grants: %d", n)
	}

	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "PATCH", "/v1/canned-replies/"+canned, map[string]any{"body": "Pay us first."})
	app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "DELETE", "/v1/canned-replies/"+canned, nil)
	if n := h.count("SELECT count(*) FROM canned_replies WHERE workspace_id = $1 AND id = $2 AND body = 'Thanks.'", tm.ws, canned); n != 1 {
		t.Fatal("the rule's canned reply changed")
	}
	own := app.expect(http.StatusCreated, "POST", "/v1/canned-replies", map[string]any{"shortcut": "later", "title": "Later", "body": "Soon."}).str("id")
	app.expect(http.StatusOK, "PATCH", "/v1/canned-replies/"+own, map[string]any{"body": "Very soon."})
	app.expect(http.StatusNoContent, "DELETE", "/v1/canned-replies/"+own, nil)
	full.expect(http.StatusOK, "PATCH", "/v1/canned-replies/"+canned, map[string]any{"title": "Thanks!"})
}
