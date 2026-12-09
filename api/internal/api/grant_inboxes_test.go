package api_test

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/store"
)

// oauthRequest starts an authorization of clientID, a newly registered client when empty, and
// answers the pending request id and the client id.
func (h *harness) oauthRequest(clientID, resource string, scopes []string) (string, string) {
	h.t.Helper()
	redirect := "http://127.0.0.1:33418/callback"
	if clientID == "" {
		reg, _ := json.Marshal(map[string]any{"client_name": "Assistant " + unique("c"), "redirect_uris": []string{redirect}})
		res, err := http.Post(h.url+"/oauth/register", "application/json", strings.NewReader(string(reg)))
		if err != nil {
			h.t.Fatal(err)
		}
		var registered struct {
			ClientID string `json:"client_id"`
		}
		_ = json.NewDecoder(res.Body).Decode(&registered)
		res.Body.Close()
		clientID = registered.ClientID
	}
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	sum := sha256.Sum256([]byte(base64.RawURLEncoding.EncodeToString(b)))
	q := url.Values{
		"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {redirect}, "state": {"s"},
		"code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}, "code_challenge_method": {"S256"},
		"resource": {resource}, "scope": {strings.Join(scopes, " ")},
	}
	noFollow := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	ares, err := noFollow.Get(h.url + "/oauth/authorize?" + q.Encode())
	if err != nil {
		h.t.Fatal(err)
	}
	ares.Body.Close()
	consent, err := url.Parse(ares.Header.Get("Location"))
	if err != nil || consent.Query().Get("request") == "" {
		h.t.Fatalf("authorize: %d %s", ares.StatusCode, ares.Header.Get("Location"))
	}
	return consent.Query().Get("request"), clientID
}

func offeredIDs(v any) []string {
	var out []string
	for _, it := range v.([]any) {
		out = append(out, it.(map[string]any)["id"].(string))
	}
	return out
}

func TestGrantLimitedToInboxes(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Billing", "slug": "billing"}).body["inbox"].(map[string]any)["id"].(string)
	secretContact := tm.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Billing only", "emails": []string{"billing-only@example.com"}}).str("id")
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+hidden+"/members/"+tm.agentID, nil)
	shown := tm.conversation(tm.owner)
	secret := tm.owner.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": hidden, "contact_id": secretContact, "subject": "Invoice"}).str("id")
	tm.say(tm.owner, secret, "billing secret")

	scopes := []string{"conversations:read", "conversations:write", "contacts:read", "contacts:write", "inboxes:read", "reports:read"}
	req, _ := h.oauthRequest("", testOrigin+"/mcp", append(slices.Clone(scopes), "inboxes:manage"))
	offer := tm.owner.expect(http.StatusOK, "GET", "/v1/oauth/requests/"+req, nil)
	var offered []string
	for _, w := range offer.body["workspaces"].([]any) {
		offered = append(offered, offeredIDs(w.(map[string]any)["inboxes"])...)
	}
	if !slices.Equal(sorted(offered...), sorted(tm.inbox, hidden)) {
		t.Fatalf("offered inboxes %v", offered)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/oauth/requests/"+req+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": []string{"conversations:read", "inboxes:manage"}, "inbox_ids": []string{tm.inbox}})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/oauth/requests/"+req+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": []string{"conversations:read"}, "inbox_ids": []string{other.inbox}})
	tm.agent.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/oauth/requests/"+req+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": []string{"conversations:read"}, "inbox_ids": []string{tm.inbox, other.inbox}})
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/oauth/requests/"+req+"/approve",
		map[string]any{"workspace_id": tm.ws, "scopes": []string{"conversations:read"}, "inbox_ids": []string{}})

	limited := map[string]any{"inbox_ids": []string{tm.inbox}}
	rest := h.client()
	rest.bearer = h.oauthTokenApproving(tm.owner, tm.ws, "Limited app", testOrigin, scopes, "http://127.0.0.1:33418/callback", "http://127.0.0.1:33418/callback", limited)
	agentRest := h.client()
	agentRest.bearer = h.oauthTokenApproving(tm.agent, tm.ws, "Agent's limited app", testOrigin, scopes, "http://127.0.0.1:33418/callback", "http://127.0.0.1:33418/callback", limited)
	full := h.client()
	full.bearer = h.oauthToken(tm.agent, tm.ws, "Agent's full app", testOrigin, scopes)

	if got := itemIDs(full.expect(http.StatusOK, "GET", "/v1/conversations", nil)); !slices.Equal(got, sorted(shown, secret)) {
		t.Fatalf("an unlimited grant lists %v", got)
	}
	for name, c := range map[string]*client{"owner's": rest, "agent's": agentRest} {
		if got := itemIDs(c.expect(http.StatusOK, "GET", "/v1/conversations", nil)); !slices.Equal(got, []string{shown}) {
			t.Fatalf("%s limited grant lists %v", name, got)
		}
		if got := itemIDs(c.expect(http.StatusOK, "GET", "/v1/conversations?q=billing", nil)); len(got) != 0 {
			t.Fatalf("%s limited grant finds %v", name, got)
		}
		if got := itemIDs(c.expect(http.StatusOK, "GET", "/v1/inboxes", nil)); !slices.Equal(got, []string{tm.inbox}) {
			t.Fatalf("%s limited grant lists inboxes %v", name, got)
		}
		counts := c.expect(http.StatusOK, "GET", "/v1/conversations/counts", nil)
		if rnum(counts.body, "all") != 1 {
			t.Fatalf("%s limited grant counts %s", name, counts.raw)
		}
		for _, path := range []string{"/v1/conversations/" + secret, "/v1/conversations/" + secret + "/messages", "/v1/inboxes/" + hidden,
			"/v1/contacts/" + secretContact, "/v1/conversations?inbox_id=" + hidden, "/v1/reports?from=2026-01-01&to=2026-01-02&inbox_id=" + hidden} {
			c.expectProblem(http.StatusNotFound, "not_found", "GET", path, nil)
		}
		c.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/conversations/"+secret, map[string]any{"status": "closed"})
		if got := itemIDs(c.expect(http.StatusOK, "GET", "/v1/contacts", nil)); slices.Contains(got, secretContact) {
			t.Fatalf("%s limited grant lists the billing contact", name)
		}
		c.expect(http.StatusOK, "GET", "/v1/conversations/"+shown, nil)
		page := c.expect(http.StatusOK, "GET", "/v1/events?after=0&limit=500", nil)
		for _, e := range page.body["events"].([]any) {
			ev := e.(map[string]any)
			if ev["inbox_id"] == hidden || strings.Contains(mustMarshal(ev), secret) || strings.Contains(mustMarshal(ev), secretContact) {
				t.Fatalf("%s limited grant reads event %s", name, mustMarshal(ev))
			}
		}
	}
	rest.expectProblem(http.StatusForbidden, "forbidden", "POST", "/v1/contacts/"+tm.contact+"/merge", map[string]any{"source_id": secretContact})

	ws := rest.dial("")
	ws.ready()
	tm.say(tm.owner, secret, "second billing secret")
	tm.say(tm.owner, shown, "support reply")
	for _, m := range ws.until(messageIn(shown)) {
		if m.InboxID == hidden || m.ConversationID == secret {
			t.Fatalf("realtime gives the limited grant %s in %s", m.Type, m.InboxID)
		}
	}
	ws.close()

	cs := h.mcpSession(h.oauthTokenApproving(tm.owner, tm.ws, "Limited MCP", testOrigin+"/mcp", scopes, "http://127.0.0.1:33418/callback", "http://127.0.0.1:33418/callback", limited))
	out, errText := callTool(t, cs, "search_conversations", map[string]any{"query": "billing"})
	if errText != "" || len(out["items"].([]any)) != 0 {
		t.Fatalf("search_conversations over a limited grant: %v %q", out, errText)
	}
	out, errText = callTool(t, cs, "search_conversations", map[string]any{})
	if errText != "" || len(out["items"].([]any)) != 1 || out["items"].([]any)[0].(map[string]any)["id"] != shown {
		t.Fatalf("search_conversations over a limited grant: %v %q", out, errText)
	}
	if _, err := cs.ReadResource(context.Background(), &mcp.ReadResourceParams{URI: "yuva://conversation/" + secret}); err == nil {
		t.Fatal("the MCP resource of a hidden conversation is read")
	}
	if _, err := cs.ReadResource(context.Background(), &mcp.ReadResourceParams{URI: "yuva://conversation/" + shown}); err != nil {
		t.Fatalf("the MCP resource of a listed conversation: %v", err)
	}
	listed, err := cs.ListResources(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range listed.Resources {
		if strings.Contains(r.URI, hidden) {
			t.Fatalf("MCP lists %s", r.URI)
		}
	}

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	agentRest.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+shown, nil)
	if got := agentRest.expect(http.StatusOK, "GET", "/v1/conversations", nil).body["items"].([]any); len(got) != 0 {
		t.Fatalf("a grant whose member lost the inbox lists %d conversations", len(got))
	}
	if got := full.expect(http.StatusOK, "GET", "/v1/conversations", nil).body["items"].([]any); len(got) != 1 {
		t.Fatalf("the agent's unlimited grant lists %d conversations", len(got))
	}
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	agentRest.expect(http.StatusOK, "GET", "/v1/conversations/"+shown, nil)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+tm.agentID, map[string]any{"role": "admin"})
	if got := itemIDs(agentRest.expect(http.StatusOK, "GET", "/v1/conversations", nil)); !slices.Equal(got, []string{shown}) {
		t.Fatalf("an admin's limited grant lists %v", got)
	}

	grants := tm.owner.expect(http.StatusOK, "GET", "/v1/oauth/grants", nil)
	for _, it := range grants.body["items"].([]any) {
		g := it.(map[string]any)
		limitedTo, has := g["inbox_ids"]
		switch g["client"].(map[string]any)["name"] {
		case "Agent's full app":
			if has {
				t.Fatalf("an unlimited grant shows inbox_ids: %s", mustMarshal(g))
			}
		default:
			if !has || mustMarshal(limitedTo) != mustMarshal([]string{tm.inbox}) {
				t.Fatalf("a limited grant shows %s", mustMarshal(g))
			}
		}
	}
	if n := h.count(`SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'oauth_grant.created' AND details->>'inbox_count' = '1'`, tm.ws); n != 3 {
		t.Fatalf("inbox_count in oauth_grant.created: %d", n)
	}

	approveAgain := func(clientID string, extra map[string]any) (string, map[string]any) {
		req, clientID := h.oauthRequest(clientID, testOrigin+"/mcp", scopes)
		body := map[string]any{"workspace_id": tm.ws, "scopes": scopes}
		maps.Copy(body, extra)
		tm.owner.expect(http.StatusOK, "POST", "/v1/oauth/requests/"+req+"/approve", body)
		var mine []map[string]any
		for _, it := range tm.owner.expect(http.StatusOK, "GET", "/v1/oauth/grants", nil).body["items"].([]any) {
			if g := it.(map[string]any); g["client"].(map[string]any)["client_id"] == clientID {
				mine = append(mine, g)
			}
		}
		if len(mine) != 1 {
			t.Fatalf("client %s has %d grants", clientID, len(mine))
		}
		return clientID, mine[0]
	}
	cid, g := approveAgain("", map[string]any{"inbox_ids": []string{tm.inbox}})
	first := g["id"]
	if _, g = approveAgain(cid, map[string]any{"inbox_ids": []string{hidden}}); g["id"] != first || mustMarshal(g["inbox_ids"]) != mustMarshal([]string{hidden}) {
		t.Fatalf("approving again does not replace the set: %s", mustMarshal(g))
	}
	if _, g = approveAgain(cid, nil); g["id"] != first || g["inbox_ids"] != nil {
		t.Fatalf("approving again without a limit keeps one: %s", mustMarshal(g))
	}

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox, nil)
	inboxes := rest.expect(http.StatusOK, "GET", "/v1/inboxes", nil).body["items"].([]any)
	convs := rest.expect(http.StatusOK, "GET", "/v1/conversations", nil).body["items"].([]any)
	if len(inboxes) != 0 || len(convs) != 0 {
		t.Fatalf("a grant whose every inbox is gone sees %d inboxes, %d conversations", len(inboxes), len(convs))
	}
	if got := rest.expect(http.StatusOK, "GET", "/v1/contacts", nil).body["items"].([]any); len(got) != 0 {
		t.Fatalf("a grant whose every inbox is gone lists %d contacts", len(got))
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+secret, nil)
}

func limitedGrantID(t *testing.T, h *harness, ws, memberID string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := h.st.Pool.QueryRow(context.Background(), `SELECT id FROM oauth_grants WHERE workspace_id = $1 AND member_id = $2 AND inbox_limited`, ws, memberID).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func feedbackProgress(t *testing.T, h *harness, conv string) *string {
	t.Helper()
	var p *string
	if err := h.st.Pool.QueryRow(context.Background(), `SELECT feedback_progress FROM conversations WHERE id = $1`, conv).Scan(&p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestLimitedGrantLeavesTheMembersMailboxAlone(t *testing.T) {
	ctx := context.Background()
	h := newHarness(t)
	tm := newTeam(t, h)
	member, memberID := tm.newAgent()
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+memberID, map[string]any{"role": "admin"})
	box, mail := personalMailboxWithMail(t, h, member, memberID)
	shared := tm.conversation(tm.owner)

	scopes := []string{"conversations:read", "conversations:write", "conversations:delete", "contacts:read", "contacts:write", "lists:read"}
	grant := h.client()
	grant.bearer = h.oauthTokenApproving(member, tm.ws, "Limited app", testOrigin, scopes, "http://127.0.0.1:33418/callback", "http://127.0.0.1:33418/callback", map[string]any{"inbox_ids": []string{tm.inbox}})
	grantID := limitedGrantID(t, h, tm.ws, memberID)
	grant.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+mail, nil)

	list := member.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": box, "name": "Mine"}).str("id")
	sub := member.expect(http.StatusCreated, "POST", "/v1/lists/"+list+"/subscriptions", map[string]any{"email": "success@simulator.amazonses.com", "consent": map[string]any{"confirmed": true}})
	subscriber := sub.body["contact"].(map[string]any)["id"].(string)
	member.expect(http.StatusOK, "GET", "/v1/lists/"+list, nil)
	grant.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/lists/"+list, nil)
	if got := itemIDs(grant.expect(http.StatusOK, "GET", "/v1/lists", nil)); slices.Contains(got, list) {
		t.Fatal("a grant limited to a shared inbox lists its member's mailbox list")
	}
	if r := grant.do("GET", "/v1/contacts/"+subscriber+"/subscriptions", nil); r.status != http.StatusNotFound && strings.Contains(string(r.raw), list) {
		t.Fatalf("a grant limited to a shared inbox reads the mailbox subscriptions: %s", r.raw)
	}

	made := grant.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Made by the app"}).str("id")
	if n := h.count(`SELECT count(*) FROM contacts WHERE id = $1 AND created_by = $2`, made, memberID); n != 1 {
		t.Fatal("a contact a grant creates does not name its member")
	}
	member.expect(http.StatusOK, "GET", "/v1/contacts/"+made, nil)
	own := member.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "The member's own"}).str("id")
	for _, id := range []string{made, own, subscriber} {
		grant.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/contacts/"+id, nil)
		grant.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/contacts/"+id, map[string]any{"name": "Renamed by the app"})
	}
	if got := itemIDs(grant.expect(http.StatusOK, "GET", "/v1/contacts", nil)); slices.Contains(got, made) || slices.Contains(got, own) || slices.Contains(got, subscriber) {
		t.Fatalf("a limited grant lists contacts outside its inboxes: %v", got)
	}
	live := grant.dial("")
	live.ready()
	for _, id := range []string{own, subscriber} {
		member.expect(http.StatusOK, "PATCH", "/v1/contacts/"+id, map[string]any{"name": "Renamed by the member"})
	}
	tm.say(tm.owner, shared, "after the renames")
	for _, m := range live.until(messageIn(shared)) {
		if strings.Contains(string(m.Data), own) || strings.Contains(string(m.Data), subscriber) {
			t.Fatalf("realtime gives a limited grant %s for a contact outside its inboxes", m.Type)
		}
	}
	live.close()

	if _, err := h.st.Pool.Exec(ctx, `UPDATE conversations SET trashed_at = now() WHERE id = ANY($1)`, []string{mail, shared}); err != nil {
		t.Fatal(err)
	}
	if r := grant.expect(http.StatusConflict, "POST", "/v1/conversations/trash/empty", map[string]any{"confirm_count": 2}); r.body["count"] != float64(1) {
		t.Fatalf("a limited grant counts the mailbox trash: %s", r.raw)
	}
	if r := member.expect(http.StatusConflict, "POST", "/v1/conversations/trash/empty", map[string]any{"confirm_count": 0}); r.body["count"] != float64(2) {
		t.Fatalf("the member's own trash: %s", r.raw)
	}
	empty := uuid.New()
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO trash_empties (workspace_id, id, created_at) VALUES ($1, $2, now())`, tm.ws, empty); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO trash_empty_items (workspace_id, empty_id, conversation_id, trashed_at)
		SELECT workspace_id, $2, id, trashed_at FROM conversations WHERE workspace_id = $1 AND id = ANY($3)`, tm.ws, empty, []string{mail, shared}); err != nil {
		t.Fatal(err)
	}
	args := api.TrashEmptyArgs{WorkspaceID: uuid.MustParse(tm.ws), EmptyID: empty, MemberID: uuid.MustParse(memberID), GrantID: grantID, Via: "Limited app"}
	if err := h.srv.EmptyTrashRun(ctx, args, time.Minute); err != nil {
		t.Fatal(err)
	}
	if n := h.count(`SELECT count(*) FROM conversations WHERE id = $1`, mail); n != 1 {
		t.Fatal("the trash-empty job of a limited grant deleted the member's mailbox conversation")
	}
	if n := h.count(`SELECT count(*) FROM conversations WHERE id = $1`, shared); n != 0 {
		t.Fatal("the trash-empty job of a limited grant left its own inbox's conversation")
	}

	feed := map[string]uuid.UUID{mail: uuid.New(), tm.conversation(tm.owner): uuid.New()}
	var visibleItem, mailItem uuid.UUID
	for conv, id := range feed {
		if _, err := h.st.Pool.Exec(ctx, `INSERT INTO member_feed (id, workspace_id, member_id, event, conversation_id, created_at, sort_at) VALUES ($1, $2, $3, 'assigned_to_me', $4, now(), now())`, id, tm.ws, memberID, conv); err != nil {
			t.Fatal(err)
		}
		if conv == mail {
			mailItem = id
		} else {
			visibleItem = id
		}
	}
	ws, mem := uuid.MustParse(tm.ws), uuid.MustParse(memberID)
	now := time.Now()
	if n, err := h.st.MarkFeedRead(ctx, store.MarkFeedReadParams{Now: &now, WorkspaceID: ws, MemberID: mem, Every: true, ViewerID: grantID}); err != nil || n != 1 {
		t.Fatalf("a limited viewer marks %d feed items read: %v", n, err)
	}
	if n, err := h.st.MarkFeedRead(ctx, store.MarkFeedReadParams{Now: &now, WorkspaceID: ws, MemberID: mem, ConversationID: new(uuid.MustParse(mail)), ViewerID: grantID}); err != nil || n != 0 {
		t.Fatalf("a limited viewer marks the mailbox's feed item read: %d %v", n, err)
	}
	if n, err := h.st.SnoozeFeed(ctx, store.SnoozeFeedParams{Until: new(now.Add(time.Hour)), WorkspaceID: ws, MemberID: mem, Ids: []uuid.UUID{mailItem, visibleItem}, ViewerID: grantID}); err != nil || n != 1 {
		t.Fatalf("a limited viewer snoozes %d feed items: %v", n, err)
	}
	if n, err := h.st.MarkFeedDone(ctx, store.MarkFeedDoneParams{Now: &now, WorkspaceID: ws, MemberID: mem, Ids: []uuid.UUID{mailItem, visibleItem}, ViewerID: grantID}); err != nil || n != 1 {
		t.Fatalf("a limited viewer marks %d feed items done: %v", n, err)
	}
	if n, err := h.st.UndoFeedDone(ctx, store.UndoFeedDoneParams{WorkspaceID: ws, MemberID: mem, Every: true, ViewerID: grantID}); err != nil || n != 1 {
		t.Fatalf("a limited viewer undoes %d feed items: %v", n, err)
	}
	if n, err := h.st.MarkFeedDone(ctx, store.MarkFeedDoneParams{Now: &now, WorkspaceID: ws, MemberID: mem, Ids: []uuid.UUID{mailItem}, ViewerID: mem}); err != nil || n != 1 {
		t.Fatalf("the member marks %d of its mailbox's feed items done: %v", n, err)
	}

	for _, in := range []string{box, tm.inbox} {
		member.expect(http.StatusOK, "PUT", "/v1/me/notifications/inboxes/"+in, map[string]any{
			"events": map[string]any{"new_async_conversation": map[string]any{"push": false, "email": false}},
		})
	}
	overrides := func(viewer uuid.UUID) []uuid.UUID {
		rows, err := h.st.ListInboxNotifications(ctx, store.ListInboxNotificationsParams{WorkspaceID: ws, MemberID: mem, AllInboxes: viewer == mem, ViewerID: viewer})
		if err != nil {
			t.Fatal(err)
		}
		var out []uuid.UUID
		for _, r := range rows {
			out = append(out, r.InboxID)
		}
		return out
	}
	if got := overrides(grantID); len(got) != 1 || got[0] != uuid.MustParse(tm.inbox) {
		t.Fatalf("a limited viewer reads notification overrides of %v", got)
	}
	if got := overrides(mem); len(got) != 2 {
		t.Fatalf("the member reads notification overrides of %v", got)
	}
}

func TestLimitedGrantRoadmapProgressStaysInItsInboxes(t *testing.T) {
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	box, _ := personalMailboxWithMail(t, h, rt.agent, rt.agentID)
	idea := rt.idea(rt.agent, "Dark mode")
	kept, moved := rt.feedback(h), rt.feedback(h)
	for _, c := range []string{kept, moved} {
		rt.agent.expect(http.StatusNoContent, "PUT", "/v1/discussions/"+idea+"/conversations/"+c, nil)
	}
	if _, err := h.st.Pool.Exec(context.Background(), `UPDATE conversations SET inbox_id = $2 WHERE id = $1`, moved, box); err != nil {
		t.Fatal(err)
	}
	grant := h.client()
	grant.bearer = h.oauthTokenApproving(rt.agent, rt.ws, "Roadmap app", testOrigin, []string{"roadmap:read", "roadmap:stage", "conversations:read", "conversations:write"},
		"http://127.0.0.1:33418/callback", "http://127.0.0.1:33418/callback", map[string]any{"inbox_ids": []string{rt.chatInbox}})
	grant.expect(http.StatusOK, "POST", "/v1/discussions/"+idea+"/stage", map[string]any{"stage": "planned"})
	rt.runProgress(t)
	if p := feedbackProgress(t, h, kept); p == nil || *p != "planned" {
		t.Fatalf("progress in the grant's inbox: %v", p)
	}
	if p := feedbackProgress(t, h, moved); p != nil {
		t.Fatalf("the job of a limited grant set progress in its member's mailbox: %s", *p)
	}
}
