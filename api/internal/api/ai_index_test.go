package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

// runAIIndex runs the queued reading jobs of a workspace until none is left.
func (h *harness) runAIIndex(ws string) {
	h.t.Helper()
	ctx := context.Background()
	for range 5 {
		ran := false
		for _, j := range h.jobs("ai_index_inbox", ws) {
			var a api.AIIndexInboxArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				h.t.Fatal(err)
			}
			if err := h.srv.IndexAIInbox(ctx, a); err != nil {
				h.t.Fatal(err)
			}
			h.dropJob(j.id)
			ran = true
		}
		for _, j := range h.jobs("ai_index_article", ws) {
			var a api.AIIndexArticleArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				h.t.Fatal(err)
			}
			if err := h.srv.IndexAIArticle(ctx, a); err != nil {
				h.t.Fatal(err)
			}
			h.dropJob(j.id)
			ran = true
		}
		for _, j := range h.jobs("ai_index_document", ws) {
			var a api.AIIndexDocumentArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				h.t.Fatal(err)
			}
			if err := h.srv.IndexAIDocument(ctx, a); err != nil {
				h.t.Fatal(err)
			}
			h.dropJob(j.id)
			ran = true
		}
		if !ran {
			return
		}
	}
	h.t.Fatal("reading jobs keep queueing more")
}

func (tm team) aiPath(p string) string { return "/v1/inboxes/" + tm.inbox + "/ai" + p }

func (tm team) aiDocument(c *client, title, audience, body string) string {
	c.h.t.Helper()
	return c.expect(http.StatusCreated, "POST", tm.aiPath("/documents"), map[string]any{"title": title, "audience": audience, "body": body}).str("id")
}

func (tm team) passages(where string) int {
	return tm.owner.h.count("SELECT count(*) FROM ai_passages WHERE workspace_id = $1 AND inbox_id = $2 AND "+where, tm.ws, tm.inbox)
}

func (tm team) contexts() int {
	return tm.owner.h.count("SELECT count(*) FROM ai_contexts WHERE workspace_id = $1 AND inbox_id = $2", tm.ws, tm.inbox)
}

func (tm team) connectAI() {
	tm.owner.expect(http.StatusOK, "PUT", "/v1/ai/connection", claudeKey(testAIKey))
}

func (tm team) aiContext(teamToo bool, kind string) (string, int32) {
	tm.owner.h.t.Helper()
	c, err := tm.owner.h.srv.AIContext(context.Background(), uuid.MustParse(tm.ws), uuid.MustParse(tm.inbox), teamToo, kind)
	if err != nil {
		tm.owner.h.t.Fatal(err)
	}
	return c.Body, c.Tokens
}

func sentences(n int, word string) string {
	var b strings.Builder
	for i := range n {
		fmt.Fprintf(&b, "Sentence %d says something about the %s here. ", i, word)
	}
	return strings.TrimSpace(b.String())
}

func TestCutPassages(t *testing.T) {
	t.Parallel()
	long := sentences(14, "invoice")
	md := strings.Join([]string{
		"An intro.", "", "## Billing", "", long, "", "### Refunds", "", "Refunds take 5 days.", "", "### Fees", "", "No fees.", "",
		"```sh", "## not a heading", "```", "", "Teams", "---", "", long, "", "#### Deep", "", "Still teams.", "", "# Other", "", long,
	}, "\n")
	got := api.CutPassages(md)
	var headings []string
	for _, p := range got {
		headings = append(headings, strings.Join(p.Headings, "|"))
		if p.Tokens > 800 {
			t.Errorf("a passage of %d tokens", p.Tokens)
		}
	}
	if want := "Billing|Billing › Refunds|Billing › Fees;Teams;Other"; strings.Join(headings, ";") != want {
		t.Errorf("headings %q", headings)
	}
	all := ""
	for _, p := range got {
		all += p.Body + "\n"
	}
	for _, want := range []string{"An intro.", "## not a heading", "#### Deep\n\nStill teams.", "Teams\n---"} {
		if strings.Count(all, want) != 1 {
			t.Errorf("%q is there %d times", want, strings.Count(all, want))
		}
	}

	section := api.CutPassages("## Long\n\n" + strings.Repeat(sentences(5, "team")+"\n\n", 12))
	if len(section) < 3 {
		t.Fatalf("a long section became %d passages", len(section))
	}
	for i, p := range section {
		if len(p.Headings) != 1 || p.Headings[0] != "Long" || p.Tokens > 800 {
			t.Errorf("passage %d: %v, %d tokens", i, p.Headings, p.Tokens)
		}
	}

	var plain strings.Builder
	for i := range 40 {
		fmt.Fprintf(&plain, "Paragraph %d has a few words of its own to say.\n\n", i)
	}
	parts := api.CutPassages(plain.String())
	if len(parts) < 2 {
		t.Fatalf("%d passages", len(parts))
	}
	for i := 1; i < len(parts); i++ {
		start := parts[i].Body[:min(len(parts[i].Body), 20)]
		if !strings.Contains(parts[i-1].Body, start) {
			t.Errorf("passage %d does not repeat the end of the one before: %q", i, start)
		}
	}

	for name, md := range map[string]string{
		"one line": strings.Repeat("word ", 5000), "no spaces": strings.Repeat("x", 20_000), "Japanese": strings.Repeat("請求書は設定で見られます。", 500),
		"an open fence": "```\n" + strings.Repeat("a = 1\n\n", 2000),
	} {
		for _, p := range api.CutPassages(md) {
			if p.Tokens > 800 {
				t.Errorf("%s: a passage of %d tokens", name, p.Tokens)
				break
			}
		}
	}
	if got := api.CutPassages(" \n\n"); len(got) != 0 {
		t.Errorf("an empty text has passages: %v", got)
	}
}

func TestAIIndexArticles(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	locales := []string{"en", "tr", "de", "fr", "ja"}
	ht := newHelpTeam(t, h, locales...)
	texts := map[string][3]string{
		"en": {"Your invoices", "## Download\n\nOpen Settings and pick an invoice.", "invoice"},
		"tr": {"Faturalarınız", "## İndirme\n\nAyarlar bölümünde faturayı seçin.", "fatura"},
		"de": {"Ihre Rechnungen", "## Laden\n\nWählen Sie in den Einstellungen eine Rechnung.", "Rechnung"},
		"fr": {"Vos factures", "## Télécharger\n\nChoisissez une facture dans les réglages.", "facture"},
		"ja": {"請求書", "## ダウンロード\n\n設定で請求書を選びます。", "請求書"},
	}
	id, _ := ht.article(ht.owner, "en", texts["en"][0], texts["en"][1])
	for _, l := range locales {
		version := 0
		if l == "en" {
			version = 1
		}
		ht.owner.do("PUT", ht.path("/articles/"+id+"/translations/"+l), map[string]any{
			"title": texts[l][0], "body": texts[l][1], "keywords": "receipt vatno", "base_version": version,
		})
		ht.publish(ht.owner, id, l)
	}
	if n := len(h.jobs("ai_index_article", ht.ws)); n != 0 {
		t.Fatalf("%d jobs before the agent is set up", n)
	}
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	h.runAIIndex(ht.ws)
	if n := ht.passages("article_id IS NOT NULL AND audience = 'customers'"); n != 5 {
		t.Fatalf("%d passages, want one for each language", n)
	}
	ctx := context.Background()
	ws, inbox := uuid.MustParse(ht.ws), uuid.MustParse(ht.inbox)
	for _, l := range locales {
		found, err := h.srv.FindAIPassages(ctx, ws, inbox, false, l, []string{texts[l][2]})
		if err != nil || len(found) != 1 || found[0].Locale != l {
			t.Errorf("%s: found %v, %v", l, found, err)
		}
		if found, _ := h.srv.FindAIPassages(ctx, ws, inbox, false, l, []string{"vatno"}); len(found) != 1 {
			t.Errorf("%s: the keyword finds %v", l, found)
		}
	}
	info := ht.owner.expect(http.StatusOK, "GET", ht.aiPath(""), nil)
	if k := info.body["knowledge"].(map[string]any); info.body["set_up"] != true || k["articles"] != 1.0 || k["passages"] != 1.0 || k["customer_tokens"].(float64) < 10 {
		t.Errorf("agent %s", info.raw)
	}

	hashes := func() string {
		var out string
		if err := h.st.Pool.QueryRow(ctx, "SELECT string_agg(id::text, ',' ORDER BY id) FROM ai_passages WHERE workspace_id = $1", ht.ws).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	before := hashes()
	if err := h.srv.IndexAIArticle(ctx, api.AIIndexArticleArgs{WorkspaceID: ws, ArticleID: uuid.MustParse(id)}); err != nil {
		t.Fatal(err)
	}
	if hashes() != before {
		t.Error("an unchanged article is written again")
	}

	h.connectAIRow(ht.ws, ai.OpenAI)
	whole, _ := ht.aiContext(false, "whole")
	if !strings.Contains(whole, "Open Settings") || strings.Contains(whole, "Ayarlar") {
		t.Errorf("the whole text should hold the article once, in English: %s", whole)
	}
	ht.owner.expect(http.StatusOK, "POST", ht.path("/articles/"+id+"/translations/en/unpublish"), nil)
	if ht.passages("locale = 'en'") != 0 || ht.passages("true") != 4 || ht.contexts() != 0 {
		t.Errorf("after unpublishing: %d English, %d passages, %d contexts", ht.passages("locale = 'en'"), ht.passages("true"), ht.contexts())
	}
	whole, _ = ht.aiContext(false, "whole")
	if !strings.Contains(whole, "Ayarlar") || strings.Contains(whole, "facture") {
		t.Errorf("the whole text should hold the first published language: %s", whole)
	}
	ht.owner.expect(http.StatusNoContent, "DELETE", ht.path("/articles/"+id+"/translations/tr"), nil)
	if ht.passages("locale = 'tr'") != 0 || ht.contexts() != 0 {
		t.Error("a deleted translation is still known")
	}
	ht.aiContext(false, "titles")
	ht.owner.expect(http.StatusOK, "PATCH", "/v1/help-centers/"+ht.center, map[string]any{"default_locale": "de"})
	if ht.contexts() != 0 {
		t.Error("the center's other default language keeps the built text")
	}
	ht.aiContext(false, "titles")
	ht.owner.expect(http.StatusNoContent, "DELETE", ht.path("/articles/"+id), nil)
	if ht.passages("true") != 0 || ht.contexts() != 0 {
		t.Error("a deleted article is still known")
	}

	other, _ := ht.article(ht.owner, "en", "Another article", "It has text.")
	ht.publish(ht.owner, other, "en")
	h.runAIIndex(ht.ws)
	if ht.passages("true") != 1 {
		t.Fatal("a published article is not read")
	}
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": false})
	if ht.passages("true") != 0 {
		t.Error("articles are known although the agent does not use them")
	}
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": true})
	h.runAIIndex(ht.ws)
	if ht.passages("true") != 1 {
		t.Error("the articles are not read again")
	}
	ht.aiContext(false, "whole")
	ht.owner.expect(http.StatusNoContent, "DELETE", "/v1/help-centers/"+ht.center, nil)
	if ht.passages("true") != 0 || ht.contexts() != 0 {
		t.Error("a deleted help center is still known")
	}
}

func TestAICountsWaitingArticles(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ht := newHelpTeam(t, h, "en")
	waiting := func(want float64) {
		t.Helper()
		k := ht.owner.expect(http.StatusOK, "GET", ht.aiPath(""), nil).body["knowledge"].(map[string]any)
		if k["articles_waiting"] != want {
			t.Fatalf("%v articles are waiting, want %v", k["articles_waiting"], want)
		}
	}
	for _, body := range []string{"Open Settings.", "", " \n\n"} {
		id, _ := ht.article(ht.owner, "en", "An article", body)
		ht.publish(ht.owner, id, "en")
	}
	ht.article(ht.owner, "en", "A draft", "Nobody reads it yet.")
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	waiting(1)
	h.runAIIndex(ht.ws)
	waiting(0)
	if n := ht.passages("true"); n != 1 {
		t.Fatalf("%d passages, want 1", n)
	}
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": false})
	waiting(0)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": true})
	waiting(1)
}

func TestAITeamOnlyArticles(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ht := newHelpTeam(t, h, "en", "de")
	h.connectAIRow(ht.ws, ai.OpenAI)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	id, _ := ht.article(ht.owner, "en", "Refund limits", "Approve goldfish refunds by hand.")
	ht.owner.expect(http.StatusCreated, "PUT", ht.path("/articles/"+id+"/translations/de"), map[string]any{"base_version": 0, "title": "Erstattung", "body": "Goldfish von Hand."})
	ht.publish(ht.owner, id, "en")
	ht.publish(ht.owner, id, "de")
	hidden := ht.owner.expect(http.StatusCreated, "POST", ht.path("/articles"), map[string]any{
		"locale": "en", "title": "Never told", "body": "The goldfish stays here.", "visibility": "internal",
	})
	if hidden.str("ai_use") != "default" {
		t.Errorf("a new article %s", hidden.raw)
	}
	ht.publish(ht.owner, hidden.str("id"), "en")
	h.runAIIndex(ht.ws)
	ws, inbox := uuid.MustParse(ht.ws), uuid.MustParse(ht.inbox)
	// known counts the passages of the article for customers and for the team, and what each may read of all.
	known := func(when string, customers, team, told, read int) {
		t.Helper()
		if c, m := ht.passages("article_id = '"+id+"' AND audience = 'customers'"), ht.passages("article_id = '"+id+"' AND audience = 'team'"); c != customers || m != team {
			t.Errorf("%s: %d passages for customers and %d for the team, want %d and %d", when, c, m, customers, team)
		}
		for teamToo, want := range map[bool]int{false: told, true: read} {
			if found, err := h.srv.FindAIPassages(context.Background(), ws, inbox, teamToo, "en", []string{"goldfish"}); err != nil || len(found) != want {
				t.Errorf("%s: found %v, %v, want %d", when, found, err, want)
			}
		}
	}
	known("one public, one team-only", 2, 0, 1, 2)
	if whole, _ := ht.aiContext(false, "whole"); !strings.Contains(whole, "by hand") || strings.Contains(whole, "stays here") {
		t.Fatalf("the whole text for customers: %s", whole)
	}
	if whole, _ := ht.aiContext(true, "whole"); !strings.Contains(whole, "stays here") {
		t.Fatalf("the whole text for the team: %s", whole)
	}

	patch := func(body map[string]any, visibility, use string) {
		t.Helper()
		ht.aiContext(false, "whole")
		ht.aiContext(true, "titles")
		r := ht.owner.expect(http.StatusOK, "PATCH", ht.path("/articles/"+id), body)
		if r.str("visibility") != visibility || r.str("ai_use") != use {
			t.Errorf("%v: %s", body, r.raw)
		}
	}
	forgot := func(when string) {
		t.Helper()
		if ht.contexts() != 0 {
			t.Errorf("%s: a built text stays", when)
		}
	}
	patch(map[string]any{"visibility": "internal"}, "internal", "default")
	forgot("made team-only")
	known("made team-only", 0, 2, 0, 2)
	patch(map[string]any{"ai_use": "answers"}, "internal", "answers")
	forgot("marked for answers")
	known("marked for answers", 2, 0, 1, 2)
	patch(map[string]any{"ai_use": "never"}, "internal", "never")
	forgot("not used")
	known("not used", 0, 0, 0, 1)
	ht.owner.expect(http.StatusOK, "PUT", ht.path("/articles/"+id+"/translations/en"), map[string]any{"base_version": 1, "title": "Refund limits", "body": "Approve goldfish refunds twice."})
	ht.publish(ht.owner, id, "en")
	h.runAIIndex(ht.ws)
	known("published while not used", 0, 0, 0, 1)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": false})
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": true})
	h.runAIIndex(ht.ws)
	known("all articles read again", 0, 0, 0, 1)
	if k := ht.owner.expect(http.StatusOK, "GET", ht.aiPath(""), nil).body["knowledge"].(map[string]any); k["articles"] != 1.0 || k["articles_waiting"] != 0.0 || k["customer_passages"] != 0.0 {
		t.Errorf("knowledge %v", k)
	}
	patch(map[string]any{"visibility": "public"}, "public", "never")
	known("public and not used", 0, 0, 0, 1)
	patch(map[string]any{"ai_use": "answers"}, "public", "answers")
	h.runAIIndex(ht.ws)
	known("used again", 2, 0, 1, 2)
	patch(map[string]any{"visibility": "internal"}, "internal", "default")
	known("an old mark does not outlive the public page", 0, 2, 0, 2)

	// The passages hold the text before until the job has run; opening the article must not open that text.
	ht.owner.expect(http.StatusOK, "PUT", ht.path("/articles/"+id+"/translations/en"), map[string]any{"base_version": 2, "title": "Refund limits", "body": "Ask for the goldfish."})
	ht.publish(ht.owner, id, "en")
	patch(map[string]any{"visibility": "public"}, "public", "default")
	known("opened before it was read", 2, 0, 1, 2)
	if whole, _ := ht.aiContext(false, "whole"); strings.Contains(whole, "twice") || !strings.Contains(whole, "Ask for") {
		t.Errorf("the whole text: %s", whole)
	}
	patch(map[string]any{"visibility": "internal", "ai_use": "answers"}, "internal", "answers")
	h.runAIIndex(ht.ws)
	known("hidden and marked at once", 2, 0, 1, 2)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{"use_help_center": false})
	patch(map[string]any{"ai_use": "default"}, "internal", "default")
	known("without the help center", 0, 0, 0, 0)
}

func TestAIUseOfArticlesIsForPublishers(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ht := newHelpTeam(t, h)
	other := newHelpTeam(t, h)
	draft, _ := ht.article(ht.owner, "en", "Refund limits", "Approve goldfish refunds by hand.")
	path := ht.path("/articles/" + draft)
	ht.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+ht.inbox+"/members/"+ht.agentID, nil)
	writes := ht.scopedKey(h, "help:read", "help:write")
	publishes := ht.scopedKey(h, "help:read", "help:write", "help:publish")
	grant := h.client()
	grant.bearer = h.oauthToken(ht.owner, ht.ws, "Assistant", testOrigin, []string{"help:read", "help:write"})
	use := func(v string) map[string]any { return map[string]any{"ai_use": v} }
	for _, c := range []struct {
		c    *client
		code string
	}{{ht.agent, "forbidden"}, {writes, "insufficient_scope"}, {grant, "member_session_required"}} {
		for _, v := range []string{"never", "answers"} {
			c.c.expectProblem(http.StatusForbidden, c.code, "PATCH", path, use(v))
		}
		c.c.expect(http.StatusOK, "PATCH", path, use("default"))
		c.c.expect(http.StatusOK, "PATCH", path, map[string]any{"visibility": "internal"})
		c.c.expect(http.StatusOK, "PATCH", path, map[string]any{"visibility": "public"})
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", path, use("never"))
	ht.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", path, use("always"))

	publishes.expect(http.StatusOK, "PATCH", path, use("answers"))
	grant.expectProblem(http.StatusForbidden, "member_session_required", "PATCH", path, map[string]any{"visibility": "internal", "ai_use": "answers"})
	if r := grant.expect(http.StatusOK, "PATCH", path, map[string]any{"visibility": "internal"}); r.str("ai_use") != "default" {
		t.Errorf("hidden by an assistant: %s", r.raw)
	}
	ht.owner.expect(http.StatusOK, "PATCH", "/v1/help-centers/"+ht.center, map[string]any{"agents_may_publish": true})
	ht.agent.expect(http.StatusOK, "PATCH", path, use("answers"))
	changes := auditOf(auditLog(t, ht.owner, ""), "help.article_ai_use_changed")
	if len(changes) != 3 {
		t.Fatalf("%d changes in the audit log", len(changes))
	}
	marked := 0
	for _, e := range changes {
		if d := detailsOf(e); targetOf(e)["id"] != draft || d["center_id"] != ht.center || d["from"] == d["to"] {
			t.Errorf("audit entry %v", e)
		} else if d["to"] == "answers" {
			marked++
		}
	}
	if marked != 2 {
		t.Errorf("%d marks in the audit log", marked)
	}
}

func TestAITeamOnlyArticleNeedsHelpRead(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ht := newHelpTeam(t, h)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	id := ht.owner.expect(http.StatusCreated, "POST", ht.path("/articles"), map[string]any{
		"locale": "en", "title": "Refund limits", "body": "Approve goldfish refunds by hand.", "visibility": "internal",
	}).str("id")
	ht.publish(ht.owner, id, "en")
	h.runAIIndex(ht.ws)
	search := ht.aiPath("/search?q=goldfish")
	ht.scopedKey(h, "inboxes:read", "conversations:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", search, nil)
	for _, c := range []*client{ht.owner, ht.scopedKey(h, "inboxes:read", "help:read")} {
		if got := items(c.expect(http.StatusOK, "GET", search, nil)); len(got) != 1 || got[0]["article_id"] != id || got[0]["audience"] != "team" {
			t.Errorf("found %v", got)
		}
	}
}

// connectAIRow stores a connection to provider that no test calls.
func (h *harness) connectAIRow(ws, provider string) {
	h.t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), `INSERT INTO ai_connections (workspace_id, provider, sealed_key, key_hint, has_stronger, checked_at, connected_at, created_at, updated_at)
		VALUES ($1, $2, '\x00', 'TEST', true, now(), now(), now(), now())`, ws, provider); err != nil {
		h.t.Fatal(err)
	}
}

func TestAIIndexRacesWithdrawal(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ht := newHelpTeam(t, h, "en")
	h.connectAIRow(ht.ws, ai.OpenAI)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	id, _ := ht.article(ht.owner, "en", "Refunds", "Refunds take 5 days.")
	document := ht.aiDocument(ht.owner, "Hours", "customers", "Open from 9 to 5.")
	ws, inbox := uuid.MustParse(ht.ws), uuid.MustParse(ht.inbox)
	ctx := context.Background()
	for i := range 15 {
		ht.publish(ht.owner, id, "en")
		errs := make(chan error, 4)
		go func() {
			errs <- h.srv.IndexAIArticle(ctx, api.AIIndexArticleArgs{WorkspaceID: ws, ArticleID: uuid.MustParse(id)})
		}()
		go func() {
			errs <- h.srv.IndexAIDocument(ctx, api.AIIndexDocumentArgs{WorkspaceID: ws, DocumentID: uuid.MustParse(document)})
		}()
		go func() {
			_, err := h.srv.AIContext(ctx, ws, inbox, false, "whole")
			errs <- err
		}()
		go func() {
			if r := ht.owner.do("PATCH", ht.aiPath(""), map[string]any{"instructions": fmt.Sprint("Version ", i)}); r.status != http.StatusOK {
				errs <- fmt.Errorf("settings: %s", r.raw)
				return
			}
			errs <- nil
		}()
		ht.owner.expect(http.StatusOK, "POST", ht.path("/articles/"+id+"/translations/en/unpublish"), nil)
		for range 4 {
			if err := <-errs; err != nil {
				t.Fatal(err)
			}
		}
		if n := ht.passages("article_id IS NOT NULL"); n != 0 {
			t.Fatalf("round %d: %d passages of an unpublished article", i, n)
		}
		if whole, _ := ht.aiContext(false, "whole"); strings.Contains(whole, "5 days") {
			t.Fatalf("round %d: the built text holds an unpublished article", i)
		}
	}
}

func TestAIDocuments(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.AI.MaxDocuments = 3 })
	tm := newTeam(t, h)
	o := tm.owner
	if r := o.expect(http.StatusOK, "GET", tm.aiPath(""), nil); r.body["set_up"] != false || r.str("name") != "AI agent" || r.str("model") != "economy" {
		t.Errorf("defaults %s", r.raw)
	}
	for _, tc := range []struct {
		body map[string]any
		want string
	}{
		{map[string]any{"title": "Hours", "body": "Open."}, "audience must be customers or team"},
		{map[string]any{"title": "Hours", "body": "Open.", "audience": "all"}, "audience must be customers or team"},
		{map[string]any{"title": "Ho", "body": "Open.", "audience": "team"}, "title must be 3 to 200 characters"},
		{map[string]any{"title": "Hours", "body": " ", "audience": "team"}, "body must be 1 to 100000 characters"},
		{map[string]any{"title": "Hours", "body": strings.Repeat("ş", 100_001), "audience": "team"}, "body must be 1 to 100000 characters"},
		{map[string]any{"title": "Hours", "body": "a\x00b", "audience": "team"}, "body must be plain text"},
		{map[string]any{"title": "Hours", "body": "Open.", "audience": "team", "locale": "Turkish"}, "locale must be a language tag such as en or tr"},
	} {
		if r := o.expect(http.StatusBadRequest, "POST", tm.aiPath("/documents"), tc.body); r.str("code") != "validation_failed" || r.str("detail") != tc.want {
			t.Errorf("%s, want %q", r.raw, tc.want)
		}
	}
	created := o.expect(http.StatusCreated, "POST", tm.aiPath("/documents"), map[string]any{
		"title": "Opening hours", "body": "We are open from 9 to 5.", "audience": "customers", "locale": "tr",
	})
	id := created.str("id")
	if created.str("state") != "waiting" || created.str("kind") != "text" || created.str("locale") != "tr" || created.body["characters"] != 24.0 {
		t.Errorf("document %s", created.raw)
	}
	h.runAIIndex(tm.ws)
	if r := o.expect(http.StatusOK, "GET", "/v1/ai/documents/"+id, nil); r.str("state") != "ready" || r.str("body") != "We are open from 9 to 5." {
		t.Errorf("document %s", r.raw)
	}
	h.connectAIRow(tm.ws, ai.OpenAI)
	if body, _ := tm.aiContext(false, "whole"); !strings.Contains(body, "9 to 5") {
		t.Errorf("whole text %s", body)
	}

	o.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"audience": "team"})
	if tm.passages("audience = 'team'") != 1 || tm.passages("audience = 'customers'") != 0 || tm.contexts() != 0 {
		t.Error("a narrowed document is still told to customers")
	}
	if body, _ := tm.aiContext(false, "whole"); strings.Contains(body, "9 to 5") {
		t.Errorf("team-only text for customers: %s", body)
	}
	if body, _ := tm.aiContext(true, "whole"); !strings.Contains(body, "9 to 5") {
		t.Errorf("a draft misses the team's text: %s", body)
	}
	o.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"audience": "customers", "body": "Open every day.", "base_version": tm.documentVersion(id)})
	if tm.passages("true") != 0 {
		t.Error("the old team text is told to customers until the new one is read")
	}
	h.runAIIndex(tm.ws)
	if r := o.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"body": "Closed on Sunday."}); r.str("state") != "waiting" {
		t.Errorf("document %s", r.raw)
	}
	if tm.passages("body = 'Open every day.'") != 1 {
		t.Error("the text read before is gone while the new one waits")
	}
	h.runAIIndex(tm.ws)
	if tm.passages("body = 'Closed on Sunday.' AND audience = 'customers'") != 1 || tm.passages("true") != 1 {
		t.Error("the changed text is not read")
	}

	o.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"body": "SECRET-TEXT", "audience": "team"})
	h.runAIIndex(tm.ws)
	o.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"body": "Closed on Sunday."})
	o.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+id, map[string]any{"audience": "customers", "base_version": tm.documentVersion(id)})
	if tm.passages("audience = 'customers'") != 0 {
		t.Error("a text nobody opened to customers is told to them until the new one is read")
	}
	h.runAIIndex(tm.ws)
	if tm.passages("body = 'Closed on Sunday.' AND audience = 'customers'") != 1 {
		t.Error("the text opened to customers is not read")
	}

	second, third := tm.aiDocument(o, "Second", "team", "Two."), tm.aiDocument(o, "Third", "team", "Three.")
	full := o.expect(http.StatusUnprocessableEntity, "POST", tm.aiPath("/documents"), map[string]any{"title": "Fourth", "audience": "team", "body": "Four."})
	if full.str("code") != "hosted_limit" || full.str("limit") != "YUVA_AI_MAX_DOCUMENTS" || full.str("detail") != "an inbox can have at most 3 documents" {
		t.Errorf("limit %s", full.raw)
	}
	page := o.expect(http.StatusOK, "GET", tm.aiPath("/documents?limit=2"), nil)
	items := page.body["items"].([]any)
	if len(items) != 2 || items[0].(map[string]any)["id"] != third || items[1].(map[string]any)["id"] != second || items[0].(map[string]any)["body"] != nil {
		t.Errorf("first page %s", page.raw)
	}
	if rest := o.expect(http.StatusOK, "GET", tm.aiPath("/documents?limit=2&cursor="+page.str("next_cursor")), nil); len(rest.body["items"].([]any)) != 1 || rest.body["next_cursor"] != nil {
		t.Errorf("last page %s", rest.raw)
	}

	tm.aiContext(false, "titles")
	o.expect(http.StatusNoContent, "DELETE", "/v1/ai/documents/"+id, nil)
	if tm.passages("audience = 'customers'") != 0 || tm.contexts() != 0 {
		t.Error("a deleted document is still known")
	}
	o.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/ai/documents/"+id, nil)

	entries := auditLog(t, o, "")
	if n := len(auditOf(entries, "ai.document_added")); n != 3 {
		t.Errorf("%d documents added in the audit log", n)
	}
	if n := len(auditOf(entries, "ai.document_audience_changed")); n != 4 {
		t.Errorf("%d audience changes in the audit log", n)
	}
	if e := oneAudit(t, entries, "ai.document_deleted"); targetOf(e)["id"] != tm.inbox || detailsOf(e)["document_id"] != id || detailsOf(e)["audience"] != "customers" {
		t.Errorf("audit entry %v", e)
	}

	o.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox, nil)
	if n := h.count("SELECT (SELECT count(*) FROM ai_inboxes WHERE workspace_id = $1) + (SELECT count(*) FROM ai_documents WHERE workspace_id = $1) + (SELECT count(*) FROM ai_passages WHERE workspace_id = $1)", tm.ws); n != 0 {
		t.Errorf("%d rows outlive their inbox", n)
	}
}

func (tm team) documentVersion(id string) string {
	tm.owner.h.t.Helper()
	return tm.owner.expect(http.StatusOK, "GET", "/v1/ai/documents/"+id, nil).str("version")
}

func TestAIDocumentVersion(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	id := tm.aiDocument(tm.owner, "Refunds", "team", "A refund takes five days.")
	one := "/v1/ai/documents/" + id
	seen := tm.documentVersion(id)
	if seen == "" || items(tm.owner.expect(http.StatusOK, "GET", tm.aiPath("/documents"), nil))[0]["version"] != nil {
		t.Errorf("version %q", seen)
	}
	h.runAIIndex(tm.ws)
	if v := tm.documentVersion(id); v != seen {
		t.Error("reading a document changed its version")
	}
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", one, map[string]any{"audience": "customers"})

	first := tm.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"body": "Our secret margin.", "base_version": seen})
	if first.str("version") == seen || first.str("version") != tm.documentVersion(id) {
		t.Errorf("version after an edit %s", first.raw)
	}
	for _, change := range []map[string]any{{"audience": "customers"}, {"body": "A refund takes nine days."}, {"title": "Money"}} {
		change["base_version"] = seen
		r := tm.owner.expect(http.StatusConflict, "PATCH", one, change)
		if now, _ := r.body["document"].(map[string]any); r.str("code") != "version_conflict" || now["body"] != "Our secret margin." || now["version"] != first.str("version") {
			t.Errorf("conflict %s", r.raw)
		}
	}
	if d := tm.owner.expect(http.StatusOK, "GET", one, nil); d.str("body") != "Our secret margin." || d.str("audience") != "team" || d.str("title") != "Refunds" {
		t.Errorf("a refused edit was saved: %s", d.raw)
	}
	opened := tm.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"audience": "customers", "base_version": first.str("version")})
	if opened.str("audience") != "customers" || opened.str("version") == first.str("version") {
		t.Errorf("opened %s", opened.raw)
	}
	tm.owner.expect(http.StatusOK, "PATCH", one, map[string]any{"audience": "team"})
}

func TestAIWhoMayWrite(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	admin := newAdmin(tm)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	manage := tm.scopedKey(h, "inboxes:manage", "inboxes:read", "help:read")
	publish := tm.scopedKey(h, "inboxes:manage", "help:publish")
	reads := tm.scopedKey(h, "inboxes:read")
	grant := h.client()
	grant.bearer = h.oauthToken(tm.owner, tm.ws, "Assistant", testOrigin, []string{"inboxes:read", "inboxes:manage", "help:read"})
	doc := func(audience string) map[string]any {
		return map[string]any{"title": "Refunds", "audience": audience, "body": "Refunds take 5 days."}
	}
	docs := tm.aiPath("/documents")

	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", docs, doc("team"))
	manage.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", docs, doc("customers"))
	grant.expectProblem(http.StatusForbidden, "member_session_required", "POST", docs, doc("customers"))
	reads.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", docs, doc("team"))
	reads.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", docs, nil)
	reads.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", tm.aiPath("/search?q=refunds"), nil)
	reads.expect(http.StatusOK, "GET", tm.aiPath(""), nil)
	var open string
	for _, c := range []*client{tm.owner, admin, publish} {
		open = c.expect(http.StatusCreated, "POST", docs, doc("customers")).str("id")
	}
	ofTeam := manage.expect(http.StatusCreated, "POST", docs, doc("team")).str("id")
	grant.expect(http.StatusCreated, "POST", docs, doc("team"))

	for _, c := range []struct {
		c    *client
		code string
	}{{manage, "insufficient_scope"}, {grant, "member_session_required"}, {tm.agent, "forbidden"}} {
		c.c.expectProblem(http.StatusForbidden, c.code, "PATCH", "/v1/ai/documents/"+open, map[string]any{"body": "Refunds are instant."})
		c.c.expectProblem(http.StatusForbidden, c.code, "PATCH", "/v1/ai/documents/"+open, map[string]any{"audience": "team"})
		c.c.expectProblem(http.StatusForbidden, c.code, "PATCH", "/v1/ai/documents/"+ofTeam, map[string]any{"audience": "customers"})
		c.c.expectProblem(http.StatusForbidden, c.code, "DELETE", "/v1/ai/documents/"+open, nil)
	}
	grant.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+ofTeam, map[string]any{"body": "Ask Ayşe."})
	publish.expect(http.StatusOK, "PATCH", "/v1/ai/documents/"+ofTeam, map[string]any{"audience": "customers", "base_version": tm.documentVersion(ofTeam)})
	manage.expect(http.StatusOK, "GET", "/v1/ai/documents/"+open, nil)
	tm.agent.expect(http.StatusOK, "GET", docs, nil)

	for field, v := range map[string]any{
		"instructions": "Be brief.", "handover_text": "A person answers soon.", "handover_translations": map[string]string{"tr": "Bir kişi yanıtlayacak."},
		"privacy_url": "https://example.com/privacy", "ask_consent": true, "other_languages": true,
	} {
		for _, c := range []*client{manage, publish, grant} {
			c.expectProblem(http.StatusForbidden, "member_session_required", "PATCH", tm.aiPath(""), map[string]any{field: v})
		}
		tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", tm.aiPath(""), map[string]any{field: v})
		if r := admin.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{field: v}); fmt.Sprint(r.body[field]) != strings.ReplaceAll(fmt.Sprint(v), "map[string]string", "map") {
			t.Errorf("%s: %s", field, r.raw)
		}
	}
	for _, c := range []*client{manage, grant} {
		if r := c.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"name": "Yuva helper", "model": "stronger", "use_help_center": false}); r.str("name") != "Yuva helper" || r.str("model") != "stronger" {
			t.Errorf("agent %s", r.raw)
		}
	}
	if r := tm.owner.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"privacy_url": nil}); r.body["privacy_url"] != nil {
		t.Errorf("privacy_url stays: %s", r.raw)
	}
	for _, tc := range []struct {
		body map[string]any
		want string
	}{
		{map[string]any{"name": " "}, "name must be 1 to 40 characters"},
		{map[string]any{"name": strings.Repeat("ş", 41)}, "name must be 1 to 40 characters"},
		{map[string]any{"instructions": strings.Repeat("ş", 4001)}, "instructions must be at most 4000 characters"},
		{map[string]any{"model": "best"}, "model must be economy or stronger"},
		{map[string]any{"handover_text": strings.Repeat("a", 501)}, "handover_text must be at most 500 characters"},
		{map[string]any{"privacy_url": "http://example.com"}, "privacy_url must be an absolute https URL of at most 2000 characters"},
	} {
		if r := tm.owner.expect(http.StatusBadRequest, "PATCH", tm.aiPath(""), tc.body); r.str("code") != "validation_failed" || r.str("detail") != tc.want {
			t.Errorf("%s, want %q", r.raw, tc.want)
		}
	}
	changes := auditOf(auditLog(t, tm.owner, ""), "ai.settings_changed")
	if len(changes) != 8 || strings.Contains(fmt.Sprint(changes), "Be brief") {
		t.Errorf("%d settings changes in the audit log: %v", len(changes), changes)
	}
}

func TestAIInboxIsolation(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	id := tm.aiDocument(tm.owner, "Refunds", "customers", "Refunds take 5 days.")
	h.runAIIndex(tm.ws)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Hidden", "slug": "hidden"}).body["inbox"].(map[string]any)["id"].(string)
	secret := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+hidden+"/ai/documents", map[string]any{"title": "Secret", "audience": "team", "body": "Hidden text."}).str("id")
	mail := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Mail", "slug": "mail", "purpose": "mail"}).body["inbox"].(map[string]any)["id"].(string)

	for _, tc := range []struct {
		c              *client
		inbox, doc     string
		status, writes int
		code           string
	}{
		{other.owner, tm.inbox, id, http.StatusNotFound, http.StatusNotFound, "not_found"},
		{tm.owner, uuid.New().String(), uuid.New().String(), http.StatusNotFound, http.StatusNotFound, "not_found"},
	} {
		path := "/v1/inboxes/" + tc.inbox + "/ai"
		tc.c.expectProblem(tc.status, tc.code, "GET", path, nil)
		tc.c.expectProblem(tc.writes, tc.code, "PATCH", path, map[string]any{"name": "Mine"})
		tc.c.expectProblem(tc.status, tc.code, "GET", path+"/documents", nil)
		tc.c.expectProblem(tc.writes, tc.code, "POST", path+"/documents", map[string]any{"title": "Mine", "audience": "team", "body": "Text."})
		tc.c.expectProblem(tc.status, tc.code, "GET", path+"/search?q=refunds", nil)
		tc.c.expectProblem(tc.status, tc.code, "GET", "/v1/ai/documents/"+tc.doc, nil)
		tc.c.expectProblem(tc.writes, tc.code, "PATCH", "/v1/ai/documents/"+tc.doc, map[string]any{"title": "Mine"})
		tc.c.expectProblem(tc.writes, tc.code, "DELETE", "/v1/ai/documents/"+tc.doc, nil)
	}
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/inboxes/"+hidden+"/ai", nil)
	tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/ai/documents/"+secret, nil)

	for _, r := range []response{
		tm.owner.expect(http.StatusConflict, "GET", "/v1/inboxes/"+mail+"/ai", nil),
		tm.owner.expect(http.StatusConflict, "PATCH", "/v1/inboxes/"+mail+"/ai", map[string]any{"name": "Mine"}),
		tm.owner.expect(http.StatusConflict, "POST", "/v1/inboxes/"+mail+"/ai/documents", map[string]any{"title": "Mine", "audience": "team", "body": "Text."}),
	} {
		if r.str("code") != "purpose_mismatch" || r.str("detail") != "the AI agent works in support inboxes only" {
			t.Errorf("mail inbox: %s", r.raw)
		}
	}
	if r := tm.owner.expect(http.StatusConflict, "PATCH", "/v1/inboxes/"+hidden, map[string]any{"purpose": "mail"}); !strings.Contains(r.str("detail"), "documents for its AI agent") {
		t.Errorf("an inbox with documents becomes mail: %s", r.raw)
	}
	if r := other.owner.expect(http.StatusOK, "GET", other.aiPath(""), nil); r.body["set_up"] != false {
		t.Errorf("the other workspace's agent %s", r.raw)
	}
}

func TestAIOffHidesKnowledge(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.AI.Off = true })
	tm := newTeam(t, h)
	for _, tc := range [][2]string{
		{"GET", tm.aiPath("")}, {"PATCH", tm.aiPath("")}, {"GET", tm.aiPath("/documents")}, {"POST", tm.aiPath("/documents")}, {"GET", tm.aiPath("/search?q=a")},
		{"GET", "/v1/ai/documents/" + tm.inbox}, {"PATCH", "/v1/ai/documents/" + tm.inbox}, {"DELETE", "/v1/ai/documents/" + tm.inbox},
	} {
		var body any
		if tc[0] == "PATCH" || tc[0] == "POST" {
			body = map[string]any{"title": "Text", "body": "Text", "audience": "team"}
		}
		tm.owner.expectProblem(http.StatusNotFound, "not_found", tc[0], tc[1], body)
	}
}
