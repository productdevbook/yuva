package api_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
	"uuid"
)

const secretWord = "goldfish"

type internalTeam struct {
	commentTeam
	collection, internal string
}

// newInternalTeam has a public article beside one that is public too until setVisibility hides it:
// published in both languages, alone in its collection and suggested on /billing pages.
func newInternalTeam(t *testing.T, h *harness) internalTeam {
	t.Helper()
	it := internalTeam{commentTeam: newCommentTeam(t, h)}
	it.collection = it.owner.expect(http.StatusCreated, "POST", it.help("/collections"), map[string]any{"translations": map[string]any{"en": map[string]any{"name": "Refund rules"}}}).str("id")
	it.internal = it.owner.expect(http.StatusCreated, "POST", it.help("/articles"), map[string]any{
		"locale": "en", "title": "Refund " + secretWord, "body": "Approve by hand.", "collection_id": it.collection, "paths": []string{"/billing/*"},
	}).str("id")
	it.owner.expect(http.StatusCreated, "PUT", it.help("/articles/"+it.internal+"/translations/de"), map[string]any{"base_version": 0, "title": "Erstattung " + secretWord, "body": "Von Hand."})
	for _, l := range []string{"en", "de"} {
		it.owner.expect(http.StatusOK, "POST", it.help("/articles/"+it.internal+"/translations/"+l+"/publish"), nil)
	}
	return it
}

func (it internalTeam) help(p string) string { return "/v1/help-centers/" + it.center + p }

func (it internalTeam) setVisibility(c *client, article, v string) response {
	it.h.t.Helper()
	r := c.expect(http.StatusOK, "PATCH", it.help("/articles/"+article), map[string]any{"visibility": v})
	if r.str("visibility") != v {
		it.h.t.Fatalf("visibility: %s", r.raw)
	}
	return r
}

func (it internalTeam) refused(r response, id string) {
	it.h.t.Helper()
	if r.status != http.StatusBadRequest || r.str("code") != "validation_failed" || r.str("detail") != "article_ids: "+id+" is internal and cannot be sent to a customer" {
		it.h.t.Fatalf("internal card: %d %s", r.status, r.raw)
	}
}

func TestHelpInternalIsNeverPublic(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	visitor := h.client()
	cs := it.session(h, map[string]any{})
	ws, center, id := uuid.MustParse(it.ws), uuid.MustParse(it.center), uuid.MustParse(it.internal)
	h.srv.CountHelpView(ws, center, id, "en")
	if err := h.srv.FlushHelpCounters(t.Context()); err != nil {
		t.Fatal(err)
	}
	public := "/help/" + it.slug
	client := "/client/v1/channels/" + it.key + "/help"
	page := public + "/en/articles/3-refund-" + secretWord
	reads := []struct {
		path string
		in   bool
		gone bool
	}{
		{public + "/en/", true, false},
		{public + "/en/collections/1-refund-rules", true, true},
		{page, true, true},
		{public + "/de/articles/3-erstattung-" + secretWord, true, true},
		{public + "/en/articles/3-wrong", false, true},
		{public + "/en/search?q=refund", true, false},
		{public + "/sitemap.xml", true, false},
		{client, true, false},
		{client + "?page=" + url.QueryEscape("https://shop.example/billing/pay"), true, false},
		{client + "/search?q=refund", true, false},
		{client + "/collections/" + it.collection, true, true},
		{client + "/articles/" + it.internal, true, true},
		{client + "/articles/" + it.internal + "?locale=de", true, true},
	}
	get := func(path string) response {
		if strings.HasPrefix(path, "/client") {
			return cs.do("GET", path, nil)
		}
		return visitor.page(path)
	}
	check := func(when string, hidden bool) {
		t.Helper()
		for _, r := range reads {
			a := get(r.path)
			named := strings.Contains(string(a.raw), secretWord)
			if hidden && (named || (a.status == http.StatusNotFound) != r.gone) || !hidden && r.in && !named {
				t.Errorf("%s, %s: %d, names the article: %v", when, r.path, a.status, named)
			}
		}
	}
	posts := func(want int) {
		t.Helper()
		if a := it.send(page+"/helpful", "", "198.51.100.7", "rating=down", nil); a.status != want {
			t.Errorf("reaction on the page: %d", a.status)
		}
		if a := it.send(page+"/comment", "", "198.51.100.7", "comment=hello", nil); a.status != want {
			t.Errorf("comment: %d", a.status)
		}
		clientWant := http.StatusNoContent
		if want == http.StatusNotFound {
			clientWant = want
		}
		if a := cs.do("POST", client+"/articles/"+it.internal+"/reactions", map[string]any{"rating": "up", "locale": "en"}); a.status != clientWant {
			t.Errorf("client reaction: %d %s", a.status, a.raw)
		}
		if a := cs.do("POST", client+"/searches/click", map[string]any{"q": "refund", "locale": "en", "article_id": it.internal}); a.status != clientWant {
			t.Errorf("client click: %d %s", a.status, a.raw)
		}
	}
	kept := func() (conversation, feedback any) {
		t.Helper()
		started := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "help", "help_article_id": it.internal, "client_id": unique("c")})
		sent := cs.expect(http.StatusCreated, "POST", "/client/v1/feedback", map[string]any{"body": "missing", "help_article_id": it.internal})
		of := func(r response) any {
			return it.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+r.body["conversation"].(map[string]any)["id"].(string), nil).body["help_article_id"]
		}
		return of(started), of(sent)
	}
	key := h.client()
	key.bearer = it.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "site"}).str("secret")
	keyFeedback := map[string]any{"inbox_id": it.chatInbox, "contact": map[string]any{"external_id": "u1"}, "category": "other", "body": "x", "help_article_id": it.internal}

	check("public", false)
	posts(http.StatusSeeOther)
	if c, f := kept(); c != it.internal || f != it.internal {
		t.Fatalf("public article dropped: %v %v", c, f)
	}
	key.expect(http.StatusCreated, "POST", "/v1/feedback", keyFeedback)

	it.setVisibility(it.owner, it.internal, "internal")
	check("internal", true)
	posts(http.StatusNotFound)
	if c, f := kept(); c != nil || f != nil {
		t.Fatalf("internal article kept: %v %v", c, f)
	}
	key.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/feedback", keyFeedback)
	if a := get(public + "/en/articles/1-reset-your-password"); a.status != http.StatusOK {
		t.Fatalf("the public article: %d", a.status)
	}
	it.owner.expect(http.StatusOK, "PATCH", it.help("/articles/"+it.article), map[string]any{"collection_id": it.collection})
	for _, path := range []string{public + "/en/articles/1-reset-your-password", public + "/en/collections/1-refund-rules", client + "/articles/" + it.article, client + "/collections/" + it.collection} {
		if a := get(path); a.status != http.StatusOK || strings.Contains(string(a.raw), secretWord) {
			t.Errorf("%s beside an internal article: %d", path, a.status)
		}
	}
	for _, c := range cs.expect(http.StatusOK, "GET", client, nil).body["collections"].([]any) {
		if m := c.(map[string]any); m["article_count"] != 1.0 {
			t.Errorf("count with an internal article: %v", m)
		}
	}
	if p := it.owner.expect(http.StatusOK, "GET", it.help("/preview"), nil); strings.Contains(string(p.raw), secretWord) {
		t.Error("the preview of the home page lists an internal article")
	}
	if p := it.owner.expect(http.StatusOK, "GET", it.help("/preview?view=article&id="+it.internal), nil); !strings.Contains(string(p.raw), secretWord) {
		t.Error("the team cannot preview an internal article")
	}

	it.setVisibility(it.owner, it.internal, "public")
	check("public again", false)
}

func TestHelpInternalForTheTeam(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	other := newTeam(t, h)
	it.setVisibility(it.owner, it.internal, "internal")
	it.owner.expect(http.StatusOK, "PATCH", it.help(""), map[string]any{"published": false})

	key := h.client()
	key.bearer = it.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "reader", "scopes": []string{"help:read"}, "inbox_ids": []string{it.chatInbox}}).str("secret")
	hits := func(c *client, query string) []string {
		t.Helper()
		var out []string
		for _, i := range c.expect(http.StatusOK, "GET", it.help("/search?q=refund"+query), nil).body["items"].([]any) {
			m := i.(map[string]any)
			if m["visibility"] != "internal" || m["url"] != nil {
				t.Fatalf("hit %v", m)
			}
			out = append(out, m["article_id"].(string))
		}
		return out
	}
	listed := func(c *client, query string) []string {
		t.Helper()
		var out []string
		for _, i := range c.expect(http.StatusOK, "GET", it.help("/articles?limit=50"+query), nil).body["items"].([]any) {
			m := i.(map[string]any)
			for _, tr := range m["translations"].([]any) {
				if (m["visibility"] == "internal" || tr.(map[string]any)["state"] == "draft") != (tr.(map[string]any)["url"] == nil) {
					t.Fatalf("url of %v", m)
				}
			}
			out = append(out, m["id"].(string))
		}
		return out
	}
	for name, c := range map[string]*client{"owner": it.owner, "agent": it.agent, "key": key} {
		for query, want := range map[string]int{"": 1, "&visibility=internal": 1, "&visibility=public": 0, "&drafts=true": 1, "&drafts=true&visibility=public": 0, "&drafts=true&visibility=internal&locale=de": 0} {
			if got := hits(c, query); len(got) != want || want == 1 && got[0] != it.internal {
				t.Errorf("%s searches %q: %v", name, query, got)
			}
		}
		if all, team, public := listed(c, ""), listed(c, "&visibility=internal"), listed(c, "&visibility=public"); len(all) != 3 || len(team) != 1 || team[0] != it.internal || len(public) != 2 {
			t.Errorf("%s lists %v, internal %v, public %v", name, all, team, public)
		}
		a := c.expect(http.StatusOK, "GET", it.help("/articles/"+it.internal), nil)
		for _, tr := range a.body["translations"].([]any) {
			if m := tr.(map[string]any); m["url"] != nil || m["published"] == nil {
				t.Errorf("%s reads %v", name, m)
			}
		}
	}
	for _, path := range []string{"/articles?visibility=secret", "/search?q=refund&visibility=secret"} {
		if r := it.owner.expect(http.StatusBadRequest, "GET", it.help(path), nil); r.str("code") != "validation_failed" || r.str("detail") != "visibility must be public or internal" {
			t.Errorf("%s: %s", path, r.raw)
		}
	}

	elsewhere := h.client()
	elsewhere.bearer = it.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "elsewhere", "scopes": []string{"help:read", "help:write", "help:publish"}, "inbox_ids": []string{it.inbox}}).str("secret")
	it.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+it.chatInbox+"/members/"+it.agentID, nil)
	for name, c := range map[string]*client{"another workspace": other.owner, "a key of another inbox": elsewhere, "an agent without the inbox": it.agent} {
		for _, path := range []string{"/search?q=refund", "/articles/" + it.internal, "/articles?visibility=internal"} {
			if r := c.do("GET", it.help(path), nil); r.status != http.StatusNotFound {
				t.Errorf("%s reads %s: %d", name, path, r.status)
			}
		}
		if r := c.do("PATCH", it.help("/articles/"+it.internal), map[string]any{"visibility": "public"}); r.status != http.StatusNotFound {
			t.Errorf("%s changes it: %d", name, r.status)
		}
	}
}

func TestHelpInternalPermissionsEventsAudit(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	other := newTeam(t, h)
	article := it.help("/articles/" + it.internal)
	keyWith := func(scopes ...string) *client {
		c := h.client()
		c.bearer = it.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": scopes[len(scopes)-1], "scopes": scopes}).str("secret")
		return c
	}
	writer, publisher := keyWith("help:read", "help:write"), keyWith("help:read", "help:write", "help:publish")
	grant := h.client()
	grant.bearer = h.oauthToken(it.owner, it.ws, "Claude Code", testOrigin, []string{"help:read", "help:write"})
	hide := map[string]any{"visibility": "internal"}
	it.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", article, hide)
	if r := writer.expect(http.StatusForbidden, "PATCH", article, hide); r.str("code") != "insufficient_scope" || !strings.Contains(string(r.raw), "help:publish") {
		t.Fatalf("key without help:publish: %s", r.raw)
	}
	grant.expectProblem(http.StatusForbidden, "member_session_required", "PATCH", article, hide)
	it.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", article, map[string]any{"visibility": "secret"})
	it.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", it.help("/articles"), map[string]any{"locale": "en", "title": "Nope", "visibility": "secret"})
	it.agent.expect(http.StatusOK, "PATCH", article, map[string]any{"visibility": "public", "position": 4})
	ht := helpTeam{team: it.team, h: h, center: it.center}
	if n := len(ht.events("help.article.unpublished")); n != 0 || len(auditOf(auditLog(t, it.owner, ""), "help.article_visibility_changed")) != 0 {
		t.Fatalf("refused and unchanged saves left %d events or an audit entry", n)
	}

	for name, c := range map[string]*client{"agent": it.agent, "key": writer, "OAuth": grant} {
		r := c.expect(http.StatusCreated, "POST", it.help("/articles"), map[string]any{"locale": "en", "title": "Draft by " + name, "visibility": "internal"})
		if r.str("visibility") != "internal" {
			t.Fatalf("%s creates %s", name, r.raw)
		}
		it.setVisibility(c, r.str("id"), "public")
	}
	drafts := auditOf(auditLog(t, it.owner, ""), "help.article_visibility_changed")
	if len(drafts) != 3 || len(ht.events("help.article.published")) != 4 || len(ht.events("help.article.unpublished")) != 0 {
		t.Fatalf("visibility of drafts: %d audit entries, %d published events", len(drafts), len(ht.events("help.article.published")))
	}
	moved := func() time.Time {
		t.Helper()
		var at time.Time
		if err := h.st.Pool.QueryRow(t.Context(), "SELECT changed_at FROM help_centers WHERE id = $1", uuid.MustParse(it.center)).Scan(&at); err != nil {
			t.Fatal(err)
		}
		return at
	}

	before := moved()
	it.setVisibility(it.owner, it.internal, "internal")
	if !moved().After(before) {
		t.Fatal("changed_at did not move")
	}
	locales := func(events []map[string]any, visibility string, titled bool) {
		t.Helper()
		seen := map[any]bool{}
		for _, e := range events {
			d := e["data"].(map[string]any)
			seen[d["locale"]] = true
			if d["article_id"] != it.internal || d["visibility"] != visibility || (d["title"] != nil) != titled || e["inbox_id"] != it.chatInbox {
				t.Fatalf("event %v", e)
			}
		}
		if len(events) != 2 || !seen["en"] || !seen["de"] {
			t.Fatalf("events %v", events)
		}
	}
	locales(ht.events("help.article.unpublished"), "internal", false)

	save := map[string]any{"base_version": 1, "title": "Refund " + secretWord + " again", "body": "New."}
	it.agent.expect(http.StatusOK, "PUT", article+"/translations/en", save)
	it.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", article+"/translations/en/publish", nil)
	if r := it.owner.expect(http.StatusOK, "POST", article+"/translations/en/publish", nil); r.body["url"] != nil || r.str("state") != "published" {
		t.Fatalf("publishing an internal article: %s", r.raw)
	}
	it.owner.expect(http.StatusOK, "POST", article+"/translations/en/unpublish", nil)
	it.owner.expect(http.StatusOK, "POST", article+"/translations/en/publish", nil)
	published := ht.events("help.article.published")
	unpublished := ht.events("help.article.unpublished")
	for _, e := range []map[string]any{published[len(published)-1], published[len(published)-2], unpublished[len(unpublished)-1]} {
		if d := e["data"].(map[string]any); d["visibility"] != "internal" || d["title"] != nil || d["url"] != nil {
			t.Fatalf("internal event %v", d)
		}
	}

	it.setVisibility(publisher, it.internal, "public")
	back := ht.events("help.article.published")[len(published):]
	locales(back, "public", true)
	for _, e := range back {
		if u, _ := e["data"].(map[string]any)["url"].(string); !strings.Contains(u, "/articles/3-") {
			t.Fatalf("url of %v", e)
		}
	}
	it.setVisibility(it.owner, it.internal, "internal")
	it.owner.expect(http.StatusNoContent, "DELETE", article, nil)
	if d := ht.events("help.article.deleted")[0]["data"].(map[string]any); d["visibility"] != "internal" || d["title"] != nil {
		t.Fatalf("deleted event %v", d)
	}

	var ours []map[string]any
	for _, e := range auditOf(auditLog(t, it.owner, "&action=help.article_visibility_changed"), "help.article_visibility_changed") {
		if targetOf(e)["id"] == it.internal {
			ours = append(ours, e)
		}
	}
	if len(ours) != 3 {
		t.Fatalf("%d audit entries", len(ours))
	}
	first := ours[2]
	if d := detailsOf(first); len(d) != 4 || d["center_id"] != it.center || d["number"] != 3.0 || d["from"] != "public" || d["to"] != "internal" ||
		targetOf(first)["type"] != "help_article" || actorOf(first)["kind"] != "member" || actorOf(ours[1])["kind"] != "api_key" {
		t.Fatalf("audit %v", first)
	}
	if n := h.count("SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action LIKE 'help.%'", other.ws); n != 0 {
		t.Fatalf("%d audit entries in another workspace", n)
	}
}

func TestHelpInternalIsNeverSent(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	other := newInternalTeam(t, h)
	other.setVisibility(other.owner, other.internal, "internal")
	cs := it.session(h, map[string]any{})
	conv := cs.start("Where is my refund?")
	path := "/v1/conversations/" + conv + "/messages"
	with := func(id string, extra map[string]any) map[string]any {
		m := map[string]any{"kind": "message", "body": "Here", "article_ids": []string{id}}
		for k, v := range extra {
			m[k] = v
		}
		return m
	}
	later := func() string { return h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339) }
	sent := it.owner.expect(http.StatusCreated, "POST", path, with(it.internal, nil)).str("id")
	draft := it.owner.expect(http.StatusCreated, "POST", path, with(it.internal, map[string]any{"draft": true})).str("id")
	scheduled := it.owner.expect(http.StatusCreated, "POST", path, with(it.internal, map[string]any{"send_at": later()})).str("id")
	plain := it.owner.expect(http.StatusCreated, "POST", path, with(it.article, map[string]any{"draft": true})).str("id")

	it.setVisibility(it.owner, it.internal, "internal")
	it.refused(it.owner.do("POST", path, with(it.internal, nil)), it.internal)
	it.refused(it.owner.do("POST", path, map[string]any{"kind": "message", "body": "Two", "article_ids": []string{it.article, it.internal}}), it.internal)
	it.refused(it.owner.do("POST", path, with(it.internal, map[string]any{"draft": true})), it.internal)
	it.refused(it.owner.do("POST", path, with(it.internal, map[string]any{"send_at": later()})), it.internal)
	if r := it.owner.expect(http.StatusBadRequest, "POST", path, with(other.internal, nil)); strings.Contains(r.str("detail"), "internal") {
		t.Fatalf("another workspace's internal article is told apart: %s", r.raw)
	}
	it.refused(it.owner.do("POST", "/v1/messages/"+draft+"/send", nil), it.internal)
	it.refused(it.owner.do("POST", "/v1/messages/"+draft+"/send", map[string]any{"send_at": later()}), it.internal)
	it.owner.expect(http.StatusOK, "POST", "/v1/messages/"+plain+"/send", nil)

	job := h.scheduledJob(t, it.ws, scheduled)
	h.clock.Advance(time.Hour)
	if err := h.srv.SendScheduled(t.Context(), job, false); err != nil {
		t.Fatal(err)
	}
	if d, at, sendErr := h.sendError(t, it.ws, scheduled); !d || at != nil || !strings.Contains(sendErr, "article_ids: "+it.internal+" is internal and cannot be sent to a customer") {
		t.Fatalf("due reply: draft %v scheduled %v error %s", d, at, sendErr)
	}
	if len(h.jobs("scheduled_failed_notify", it.ws)) != 1 {
		t.Fatal("the author is not told")
	}
	cards := 0
	for _, m := range cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).body["items"].([]any) {
		msg := m.(map[string]any)
		if msg["id"] == draft || msg["id"] == scheduled {
			t.Fatalf("the visitor got %v", msg)
		}
		if msg["id"] == sent && strings.Contains(fmt.Sprint(msg), secretWord) {
			cards++
		}
	}
	if cards != 1 {
		t.Fatal("the card sent while the article was public lost its text")
	}

	it.setVisibility(it.owner, it.internal, "public")
	it.owner.expect(http.StatusOK, "POST", "/v1/messages/"+draft+"/send", nil)
}

func TestHelpInternalOverMCP(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	it.setVisibility(it.owner, it.internal, "internal")
	conv := it.session(h, map[string]any{}).start("Refund?")
	cs := h.mcpSession(h.oauthToken(it.owner, it.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read", "conversations:read", "messages:write", "help:read", "help:write"}))

	found, errText := callTool(t, cs, "search_help_articles", map[string]any{"center_id": it.center, "query": "refund"})
	if errText != "" || len(found["items"].([]any)) != 1 {
		t.Fatalf("search: %v %s", found, errText)
	}
	if hit := found["items"].([]any)[0].(map[string]any); hit["visibility"] != "internal" || hit["url"] != nil {
		t.Fatalf("hit %v", hit)
	}
	if a, errText := callTool(t, cs, "get_help_article", map[string]any{"center_id": it.center, "article_id": it.article}); errText != "" || a["visibility"] != "public" {
		t.Fatalf("public article: %v %s", a, errText)
	}
	d, errText := callTool(t, cs, "draft_help_article", map[string]any{"center_id": it.center, "title": "Escalation steps", "body": "Ask Ada.", "visibility": "internal"})
	if errText != "" {
		t.Fatal(errText)
	}
	if a, errText := callTool(t, cs, "get_help_article", map[string]any{"center_id": it.center, "article_id": d["article_id"]}); errText != "" || a["visibility"] != "internal" {
		t.Fatalf("drafted: %v %s", a, errText)
	}
	if _, errText := callTool(t, cs, "draft_help_article", map[string]any{"center_id": it.center, "article_id": d["article_id"], "locale": "de", "title": "Eskalation", "body": "x", "visibility": "public"}); !strings.Contains(errText, "new article only") {
		t.Fatalf("visibility of an existing article: %s", errText)
	}
	if _, errText := callTool(t, cs, "draft_reply", map[string]any{"conversation_id": conv, "body": "See", "article_ids": []string{it.internal}}); !strings.Contains(errText, "article_ids: "+it.internal+" is internal and cannot be sent to a customer") {
		t.Fatalf("draft_reply: %s", errText)
	}
	if _, errText := callTool(t, cs, "draft_reply", map[string]any{"conversation_id": conv, "body": "See", "article_ids": []string{it.article}}); errText != "" {
		t.Fatalf("draft_reply with a public article: %s", errText)
	}
}

func TestHelpInternalLeavesImportRedirects(t *testing.T) {
	r := newImportRun(t)
	id := r.start(t, map[string]any{"source": "zendesk", "migration_id": r.zendeskMigration(t)})
	before := r.run(t, id)["redirects"].(float64)
	var article string
	var languages int
	if err := r.h.st.Pool.QueryRow(t.Context(), `SELECT article_id::text, (SELECT count(*) FROM help_article_translations o WHERE o.article_id = t.article_id)
		FROM help_article_translations t WHERE t.workspace_id = $1 AND t.title = 'Reset your password'`, uuid.MustParse(r.tm.ws)).Scan(&article, &languages); err != nil {
		t.Fatal(err)
	}
	r.tm.owner.expect(http.StatusOK, "PATCH", r.path("/articles/"+article), map[string]any{"visibility": "internal"})
	after := r.tm.owner.expect(http.StatusOK, "GET", r.path("/imports/"+id), nil).body["redirects"].(float64)
	csv := string(r.tm.owner.expect(http.StatusOK, "GET", r.path("/imports/"+id+"/redirects.csv"), nil).raw)
	if after != before-float64(languages) || strings.Count(csv, "\n") != int(after)+1 || strings.Contains(csv, "reset-your-password\"") {
		t.Fatalf("redirects %v, then %v:\n%s", before, after, csv)
	}
}
