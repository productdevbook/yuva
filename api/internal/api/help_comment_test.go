package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
)

type commentTeam struct {
	listTeam
	h                     *harness
	center, slug          string
	article, unpublished  string
	articlePath, draftURL string
}

func newCommentTeam(t *testing.T, h *harness) commentTeam {
	t.Helper()
	lt := newListTeam(t, h)
	slug := unique("help")
	c := lt.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{
		"inbox_id": lt.chatInbox, "name": "Acme help", "slug": slug, "default_locale": "en", "locales": []string{"en", "de"}, "published": true,
	})
	if c.body["article_comments"] != true {
		t.Fatalf("comments of a new center: %s", c.raw)
	}
	out := commentTeam{listTeam: lt, h: h, center: c.str("id"), slug: slug}
	base := "/v1/help-centers/" + out.center + "/articles"
	out.article = lt.owner.expect(http.StatusCreated, "POST", base, map[string]any{"locale": "en", "title": "Reset your password", "body": "Open settings."}).str("id")
	lt.owner.expect(http.StatusCreated, "PUT", base+"/"+out.article+"/translations/de", map[string]any{"base_version": 0, "title": "Passwort ändern", "body": "Einstellungen."})
	for _, l := range []string{"en", "de"} {
		lt.owner.expect(http.StatusOK, "POST", base+"/"+out.article+"/translations/"+l+"/publish", nil)
	}
	out.unpublished = lt.owner.expect(http.StatusCreated, "POST", base, map[string]any{"locale": "en", "title": "Not ready", "body": "Soon."}).str("id")
	out.articlePath, out.draftURL = "/help/"+slug+"/en/articles/1-reset-your-password", "/help/"+slug+"/en/articles/2-not-ready"
	return out
}

func (ct commentTeam) send(path, host, ip, body string, header map[string]string) hostedAnswer {
	ct.h.t.Helper()
	req, err := http.NewRequest("POST", ct.h.url+path, strings.NewReader(body))
	if err != nil {
		ct.h.t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("X-Forwarded-For", ip)
	if host != "" {
		req.Host = host
	}
	for k, v := range header {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultTransport.RoundTrip(req)
	if err != nil {
		ct.h.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return hostedAnswer{res.StatusCode, string(b), res.Header}
}

func (ct commentTeam) comment(ip string, form url.Values) hostedAnswer {
	ct.h.t.Helper()
	return ct.send(ct.articlePath+"/comment", "", ip, form.Encode(), nil)
}

func (ct commentTeam) accepted(a hostedAnswer) {
	ct.h.t.Helper()
	if want := ct.articlePath + "?thanks=down&sent=1#helpful"; a.status != http.StatusSeeOther || !strings.HasSuffix(a.header.Get("Location"), want) || a.header.Get("Cache-Control") != "no-store" {
		ct.h.t.Fatalf("want 303 to %s, got %d %v %s", want, a.status, a.header, a.body)
	}
}

func (ct commentTeam) listed(c *client, query string) []map[string]any {
	ct.h.t.Helper()
	var out []map[string]any
	for _, it := range c.expect(http.StatusOK, "GET", "/v1/conversations?help_article_id="+ct.article+query, nil).body["items"].([]any) {
		out = append(out, it.(map[string]any))
	}
	return out
}

func TestHelpCommentForm(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	other := newTeam(t, h)
	visitor := h.client()
	page := func(query string) string { t.Helper(); return string(visitor.page(ct.articlePath + query).raw) }

	if p := page(""); strings.Contains(p, "<textarea") || !strings.Contains(p, "Was this article helpful?") {
		t.Fatal("the form shows before an answer")
	}
	if p := page("?thanks=up"); strings.Contains(p, "<textarea") || !strings.Contains(p, "Thanks for your feedback.") {
		t.Fatal("the form shows after Yes")
	}
	no := page("?thanks=down")
	for _, want := range []string{"What was missing?", "Do not include passwords or card numbers.", "Your e-mail, if you want an answer", `name="website"`, ct.articlePath + "/comment#helpful", "Change your answer: Yes", `value=="down")return`} {
		if !strings.Contains(no, want) {
			t.Errorf("the page after No lacks %q", want)
		}
	}
	if p := page("?thanks=down&sent=1"); strings.Contains(p, "<textarea") || !strings.Contains(p, "Thank you. The team will read it.") {
		t.Fatal("the sent page")
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1", ct.ws); n != 0 {
		t.Fatalf("%d conversations before a comment", n)
	}

	contacts := h.count("SELECT count(*) FROM contacts WHERE workspace_id = $1", ct.ws)
	ct.accepted(ct.comment("198.51.100.1", url.Values{"comment": {"  Nothing about\r\nsingle sign-on \n"}}))
	got := ct.listed(ct.agent, "")
	if len(got) != 1 {
		t.Fatalf("listed %v", got)
	}
	conv := got[0]
	fb := conv["feedback"].(map[string]any)
	art, _ := fb["article"].(map[string]any)
	if conv["kind"] != "feedback" || conv["subject"] != "Reset your password" || conv["channel_kind"] != "api" || conv["inbox_id"] != ct.chatInbox || conv["help_article_id"] != ct.article ||
		fb["category"] != "other" || fb["rating"] != "down" || fb["allow_email"] != false || fb["locale"] != "en" || fb["text"] != "Nothing about" ||
		art["id"] != ct.article || art["number"] != 1.0 || art["title"] != "Reset your password" || art["locale"] != "en" || !strings.HasSuffix(art["url"].(string), ct.articlePath) {
		t.Fatalf("comment stored as %v", conv)
	}
	if m := messages(ct.owner, conv["id"].(string)); len(m) != 1 || m[0]["body"] != "Nothing about\nsingle sign-on" {
		t.Fatalf("messages %v", m)
	}
	if n := h.count("SELECT count(*) FROM contacts WHERE workspace_id = $1", ct.ws); n != contacts+1 {
		t.Fatalf("%d contacts, had %d", n, contacts)
	}
	created := 0
	for _, e := range ct.owner.expect(http.StatusOK, "GET", "/v1/events?after=0&limit=500", nil).body["events"].([]any) {
		if e.(map[string]any)["type"] == "conversation.created" {
			created++
		}
	}
	if created != 1 {
		t.Fatalf("%d conversation.created events", created)
	}

	de := "/help/" + ct.slug + "/de/articles/1-passwort-ndern"
	if a := ct.send(de+"/comment", "", "198.51.100.1", url.Values{"comment": {"Zu kurz"}}.Encode(), nil); a.status != http.StatusSeeOther {
		t.Fatalf("German comment: %d %s", a.status, a.body)
	}
	if fb := ct.listed(ct.owner, "")[0]["feedback"].(map[string]any); fb["locale"] != "de" || fb["article"].(map[string]any)["title"] != "Passwort ändern" {
		t.Fatalf("German comment stored as %v", fb)
	}

	ct.accepted(ct.comment("198.51.100.1", url.Values{"comment": {"Buy now"}, "website": {"https://spam.example"}}))
	if n := len(ct.listed(ct.owner, "")); n != 2 {
		t.Fatalf("the honeypot stored a comment: %d", n)
	}
	if got := ct.listed(other.owner, ""); len(got) != 0 {
		t.Fatalf("another workspace lists %v", got)
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+ct.chatInbox+"/members/"+ct.agentID, nil)
	if got := ct.listed(ct.agent, ""); len(got) != 0 {
		t.Fatalf("an agent without the inbox lists %v", got)
	}
	ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?help_article_id=nope", nil)
}

func TestHelpCommentRefusals(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	long := strings.Repeat("é", 2001)
	for _, tc := range []struct {
		name, body, message, keeps string
	}{
		{"empty", url.Values{"comment": {" \r\n "}, "email": {"ada@example.com"}}.Encode(), "Write a few words first.", `value="ada@example.com"`},
		{"too long", url.Values{"comment": {long}}.Encode(), "Keep it under 2,000 characters.", long},
		{"bad address", url.Values{"comment": {"<b>No screenshots</b>"}, "email": {"ada@"}}.Encode(), "Enter a valid e-mail address.", "&lt;b&gt;No screenshots&lt;/b&gt;</textarea>"},
		{"broken form", "comment=%zz", "The form could not be read. Please send it again.", "<textarea"},
		{"nul", "comment=a%00b", "The form could not be read. Please send it again.", "<textarea"},
		{"not utf-8", "comment=%ff%fe", "The form could not be read. Please send it again.", "<textarea"},
		{"too big", "comment=" + strings.Repeat("a", 33<<10), "The form could not be read. Please send it again.", "<textarea"},
	} {
		a := ct.send(ct.articlePath+"/comment", "", "198.51.100.1", tc.body, nil)
		if a.status != http.StatusBadRequest || !strings.Contains(a.body, tc.message) || !strings.Contains(a.body, tc.keeps) || !strings.Contains(a.body, "Open settings.") ||
			a.header.Get("Cache-Control") != "no-store" || !strings.HasPrefix(a.header.Get("Content-Type"), "text/html") || a.header.Get("Content-Security-Policy") == "" {
			t.Errorf("%s: %d %v", tc.name, a.status, a.header)
		}
	}
	if a := ct.send(ct.articlePath+"/comment", "", "198.51.100.1", `{"comment":"x"}`, map[string]string{"Content-Type": "application/json"}); a.status != http.StatusBadRequest || !strings.Contains(a.body, "could not be read") {
		t.Errorf("JSON body: %d", a.status)
	}
	de := ct.send("/help/"+ct.slug+"/de/articles/1-passwort-ndern/comment", "", "198.51.100.1", "comment=", nil)
	if de.status != http.StatusBadRequest || !strings.Contains(de.body, "Schreiben Sie zuerst ein paar Worte.") || !strings.Contains(de.body, "Was hat gefehlt?") {
		t.Errorf("German refusal: %d", de.status)
	}
	form := url.Values{"comment": {"Hello"}}.Encode()
	if a := ct.send(ct.articlePath+"/comment", "", "198.51.100.1", form, map[string]string{"Sec-Fetch-Site": "cross-site"}); a.status != http.StatusForbidden || !strings.Contains(a.body, "origin_not_allowed") {
		t.Errorf("cross-site: %d %s", a.status, a.body)
	}
	base := "/help/" + ct.slug
	for _, path := range []string{ct.draftURL, base + "/en/articles/99-none", base + "/fr/articles/1-reset-your-password", base + "/en/collections/1-x", "/help/" + unique("none") + "/en/articles/1-x"} {
		if a := ct.send(path+"/comment", "", "198.51.100.1", form, nil); a.status != http.StatusNotFound {
			t.Errorf("%s: %d", path, a.status)
		}
	}

	center := "/v1/help-centers/" + ct.center
	ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", center, map[string]any{"article_comments": false})
	if c := ct.owner.expect(http.StatusOK, "PATCH", center, map[string]any{"article_comments": false}); c.body["article_comments"] != false {
		t.Fatalf("comments turned off: %s", c.raw)
	}
	if c := ct.owner.expect(http.StatusOK, "PATCH", center, map[string]any{"name": "Acme"}); c.body["article_comments"] != false {
		t.Fatalf("another change turned comments on: %s", c.raw)
	}
	if a := ct.send(ct.articlePath+"/comment", "", "198.51.100.1", form, nil); a.status != http.StatusForbidden || !strings.Contains(a.body, "comments_off") || !strings.Contains(a.body, "this help center takes no article comments") {
		t.Errorf("comments off: %d %s", a.status, a.body)
	}
	v := h.client()
	for _, q := range []string{"?thanks=down", "?thanks=down&sent=1"} {
		if p := string(v.page(ct.articlePath + q).raw); strings.Contains(p, "<textarea") || !strings.Contains(p, "Thanks for your feedback.") {
			t.Errorf("%s with comments off", q)
		}
	}
	ct.owner.expect(http.StatusOK, "PATCH", center, map[string]any{"article_comments": true, "published": false})
	if a := ct.send(ct.articlePath+"/comment", "", "198.51.100.1", form, nil); a.status != http.StatusNotFound {
		t.Errorf("unpublished center: %d", a.status)
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1", ct.ws); n != 0 {
		t.Fatalf("refusals stored %d conversations", n)
	}
}

func TestHelpCommentLimits(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	form := func(s string) url.Values { return url.Values{"comment": {s}} }
	refused := func(where string, a hostedAnswer) {
		t.Helper()
		wait, _ := strconv.Atoi(a.header.Get("Retry-After"))
		if a.status != http.StatusTooManyRequests || wait < 1 || !strings.Contains(a.body, "Too many requests from here. Try again in a while.") || !strings.Contains(a.body, "one more</textarea>") {
			t.Fatalf("%s: %d %v", where, a.status, a.header)
		}
	}
	for range 7 {
		if a := ct.comment("192.0.2.1", form("")); a.status != http.StatusBadRequest {
			t.Fatalf("an empty comment: %d", a.status)
		}
	}
	for range 5 {
		ct.accepted(ct.comment("192.0.2.1", form("hello")))
	}
	refused("the address", ct.comment("192.0.2.1", form("one more")))
	for i := range 25 {
		ct.accepted(ct.comment("192.0.2."+strconv.Itoa(10+i/5), form("hello")))
	}
	refused("the network", ct.comment("192.0.2.200", form("one more")))
	ct.accepted(ct.comment("198.51.100.1", form("hello")))
	h.clock.Advance(time.Hour + time.Second)
	ct.accepted(ct.comment("192.0.2.1", form("hello")))

	var wg sync.WaitGroup
	statuses := make([]int, 10)
	for i := range statuses {
		wg.Go(func() { statuses[i] = ct.comment("203.0.113."+strconv.Itoa(i+1), form("at once")).status })
	}
	wg.Wait()
	for i, s := range statuses {
		if s != http.StatusSeeOther {
			t.Errorf("comment %d sent at once: %d", i, s)
		}
	}
	if n := h.count("SELECT count(*) FROM channels WHERE workspace_id = $1 AND inbox_id = $2 AND kind = 'api'", ct.ws, ct.chatInbox); n != 1 {
		t.Errorf("%d api channels", n)
	}
}

func TestHelpCommentTypedEmail(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	typed := unique("reader") + "@example.com"
	ws := uuid.MustParse(ct.ws)
	reply := func(conv map[string]any, body string) {
		t.Helper()
		ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv["id"].(string)+"/messages", map[string]any{"kind": "message", "body": body})
	}
	runContinuity := func() (checks, mails int) {
		t.Helper()
		before := h.smtp.count()
		for _, j := range h.jobs("chat_continuity", ct.ws) {
			var a api.ContinuityArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				t.Fatal(err)
			}
			if next, err := h.srv.CheckContinuity(t.Context(), a.WorkspaceID, a.ConversationID); err != nil || next != nil {
				t.Fatalf("continuity: next %v, %v", next, err)
			}
			h.dropJob(j.id)
			checks++
		}
		for _, j := range h.jobs("email_send", ct.ws) {
			var a api.EmailSendArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				t.Fatal(err)
			}
			if err := h.srv.SendEmails(t.Context(), ws, a.Batch, false); err != nil {
				t.Fatal(err)
			}
			h.dropJob(j.id)
		}
		return checks, h.smtp.count() - before
	}
	ct.accepted(ct.comment("198.51.100.1", url.Values{"comment": {"Where is SSO?"}, "email": {typed}}))
	conv := ct.listed(ct.owner, "")[0]
	if conv["feedback"].(map[string]any)["allow_email"] != true {
		t.Fatalf("allow_email: %v", conv)
	}
	contact := "/v1/contacts/" + conv["contact"].(map[string]any)["id"].(string)
	if c := ct.owner.expect(http.StatusOK, "GET", contact, nil); len(c.body["emails"].([]any)) != 0 || c.body["locale"] != "en" {
		t.Fatalf("contact before confirming: %s", c.raw)
	}
	if n := h.count("SELECT count(*) FROM contacts WHERE workspace_id = $1 AND typed_email = $2", ct.ws, typed); n != 1 {
		t.Fatalf("%d contacts typed the address", n)
	}
	reply(conv, "Under Security")
	h.clock.Advance(5*time.Minute + time.Second)
	if checks, mails := runContinuity(); checks != 1 || mails != 0 {
		t.Fatalf("before confirming: %d checks, %d mails", checks, mails)
	}
	confirmTypedEmail(t, h, confirmLink(t, h.mail.wait(t, typed, 1)[0].Text))
	h.clock.Advance(5*time.Minute + time.Second)
	if checks, mails := runContinuity(); checks != 1 || mails != 1 {
		t.Fatalf("after confirming: %d checks, %d mails", checks, mails)
	}
	if sent, _ := h.smtp.last(t); len(sent.to) != 1 || sent.to[0] != typed || !strings.Contains(string(sent.raw), "Under Security") {
		t.Fatalf("reply mailed to %v:\n%s", sent.to, sent.raw)
	}
	if c := ct.owner.expect(http.StatusOK, "GET", contact, nil); len(c.body["emails"].([]any)) != 1 {
		t.Fatalf("contact after confirming: %s", c.raw)
	}

	ct.accepted(ct.comment("198.51.100.1", url.Values{"comment": {"Me again"}, "email": {typed}}))
	again := ct.listed(ct.owner, "")
	if len(again) != 2 || again[0]["contact"].(map[string]any)["id"] == again[1]["contact"].(map[string]any)["id"] {
		t.Fatalf("a typed address was matched to its contact: %v", again)
	}
	if again[0]["feedback"].(map[string]any)["allow_email"] != false || again[1]["feedback"].(map[string]any)["allow_email"] != true {
		t.Fatalf("allow_email of an address a contact has: %v", again)
	}
	reply(again[0], "Still under Security")
	h.clock.Advance(5*time.Minute + time.Second)
	if checks, mails := runContinuity(); checks != 0 || mails != 0 {
		t.Fatalf("an address a contact has: %d checks, %d mails", checks, mails)
	}

	bare := newTeam(t, h)
	slug := unique("bare")
	center := bare.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{"inbox_id": bare.inbox, "name": "Bare", "slug": slug, "default_locale": "en", "published": true}).str("id")
	art := bare.owner.expect(http.StatusCreated, "POST", "/v1/help-centers/"+center+"/articles", map[string]any{"locale": "en", "title": "Hello there", "body": "Hi"}).str("id")
	bare.owner.expect(http.StatusOK, "POST", "/v1/help-centers/"+center+"/articles/"+art+"/translations/en/publish", nil)
	if p := string(h.client().page("/help/" + slug + "/en/articles/1-hello-there?thanks=down").raw); !strings.Contains(p, "<textarea") || strings.Contains(p, "Your e-mail") {
		t.Fatal("an inbox that cannot send mail asks for an address")
	}
}

func TestHelpCommentOnTheHelpHost(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.Help.URL = "https://help.example.test" })
	ct := newCommentTeam(t, h)
	path := strings.TrimPrefix(ct.articlePath, "/help")
	a := ct.send(path+"/comment", "help.example.test", "198.51.100.1", "comment=Hello", nil)
	if a.status != http.StatusSeeOther || a.header.Get("Location") != "https://help.example.test"+path+"?thanks=down&sent=1#helpful" {
		t.Fatalf("%d %v", a.status, a.header)
	}
	if n := len(ct.listed(ct.owner, "")); n != 1 {
		t.Fatalf("%d comments", n)
	}
}

func TestHelpCommentFromClientAndKey(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	other := newCommentTeam(t, h)
	cs := ct.session(h, map[string]any{})
	if c := cs.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key+"/help", nil).body["center"].(map[string]any); c["comments"] != true {
		t.Fatalf("client center %v", c)
	}
	feedback := func(r response) map[string]any {
		t.Helper()
		id := r.body["conversation"].(map[string]any)["id"].(string)
		c := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+id, nil).body
		fb := c["feedback"].(map[string]any)
		if (fb["article"] != nil) != (c["help_article_id"] == ct.article) {
			t.Fatalf("article and help_article_id differ: %v", c)
		}
		return fb
	}
	post := func(body map[string]any) map[string]any {
		t.Helper()
		body["body"] = "No screenshots"
		return feedback(cs.expect(http.StatusCreated, "POST", "/client/v1/feedback", body))
	}
	if fb := post(map[string]any{"help_article_id": ct.article, "locale": "de"}); fb["rating"] != "down" || fb["article"].(map[string]any)["title"] != "Passwort ändern" {
		t.Fatalf("client comment %v", fb)
	}
	if fb := post(map[string]any{"help_article_id": ct.article, "locale": "fr", "rating": "up"}); fb["rating"] != "up" || fb["article"].(map[string]any)["locale"] != "en" {
		t.Fatalf("client comment after Yes %v", fb)
	}
	for name, id := range map[string]string{"draft": ct.unpublished, "another workspace's": other.article, "unknown": uuid.NewV7().String()} {
		if fb := post(map[string]any{"help_article_id": id, "rating": "down"}); fb["article"] != nil || fb["rating"] != nil {
			t.Fatalf("%s article kept: %v", name, fb)
		}
	}
	cs.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/client/v1/feedback", map[string]any{"body": "x", "rating": "down"})
	cs.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/client/v1/feedback", map[string]any{"body": "x", "rating": "sideways", "help_article_id": ct.article})
	multipartFeedback := func(id string) map[string]any {
		t.Helper()
		r := cs.upload("/client/v1/feedback", map[string]string{"body": "In a form", "help_article_id": id}, nil)
		if r.status != http.StatusCreated {
			t.Fatalf("multipart: %d %s", r.status, r.raw)
		}
		return feedback(r)
	}
	if fb := multipartFeedback(ct.article); fb["rating"] != "down" || fb["article"] == nil {
		t.Fatalf("multipart comment %v", fb)
	}
	if fb := multipartFeedback("nope"); fb["article"] != nil {
		t.Fatalf("multipart comment with a broken id %v", fb)
	}

	key := h.client()
	key.bearer = ct.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "site"}).str("secret")
	body := func(id string) map[string]any {
		return map[string]any{"inbox_id": ct.chatInbox, "contact": map[string]any{"external_id": "user-1"}, "category": "other", "body": "From our site", "help_article_id": id}
	}
	if fb := feedback(key.expect(http.StatusCreated, "POST", "/v1/feedback", body(ct.article))); fb["rating"] != "down" || fb["article"] == nil {
		t.Fatalf("key comment %v", fb)
	}
	for _, id := range []string{ct.unpublished, other.article, uuid.NewV7().String()} {
		r := key.expect(http.StatusBadRequest, "POST", "/v1/feedback", body(id))
		if r.str("code") != "validation_failed" || r.str("detail") != "help_article_id must be a published article of the inbox's help center" {
			t.Fatalf("refused article: %s", r.raw)
		}
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/help-centers/"+ct.center, map[string]any{"article_comments": false})
	if c := cs.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key+"/help", nil).body["center"].(map[string]any); c["comments"] != false {
		t.Fatalf("client center with comments off %v", c)
	}
}

func TestHelpCommentReport(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	other := newCommentTeam(t, h)
	report := func(tm commentTeam) (total, onArticle, conversations any) {
		t.Helper()
		if err := h.srv.FlushHelpCounters(t.Context()); err != nil {
			t.Fatal(err)
		}
		r := tm.owner.expect(http.StatusOK, "GET", "/v1/help-centers/"+tm.center+"/report", nil).body
		for _, a := range r["most_down"].([]any) {
			if m := a.(map[string]any); m["article_id"] == tm.article {
				onArticle, conversations = m["comments"], m["conversations"]
			}
		}
		return r["comments"], onArticle, conversations
	}
	for _, tm := range []commentTeam{ct, other} {
		if a := tm.send(tm.articlePath+"/helpful", "", "198.51.100.1", "rating=down", nil); a.status != http.StatusSeeOther {
			t.Fatalf("No: %d", a.status)
		}
	}
	if total, one, _ := report(ct); total != 0.0 || one != 0.0 {
		t.Fatalf("before a comment: %v %v", total, one)
	}
	for range 3 {
		ct.accepted(ct.comment("198.51.100.1", url.Values{"comment": {"hello"}}))
	}
	cs := ct.session(h, map[string]any{})
	cs.expect(http.StatusCreated, "POST", "/client/v1/feedback", map[string]any{"body": "Great", "rating": "up", "help_article_id": ct.article})
	if total, one, convs := report(ct); total != 3.0 || one != 3.0 || convs != 0.0 {
		t.Fatalf("after three comments: %v %v, %v conversations", total, one, convs)
	}
	comments := ct.listed(ct.owner, "")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+comments[1]["id"].(string), map[string]any{"spam": true})
	if _, err := h.st.Pool.Exec(t.Context(), "UPDATE conversations SET trashed_at = now() WHERE id = $1", uuid.MustParse(comments[2]["id"].(string))); err != nil {
		t.Fatal(err)
	}
	if total, one, _ := report(ct); total != 1.0 || one != 1.0 {
		t.Fatalf("without spam and trash: %v %v", total, one)
	}
	if total, one, _ := report(other); total != 0.0 || one != 0.0 {
		t.Fatalf("another workspace's report: %v %v", total, one)
	}
	h.clock.Advance(8 * 24 * time.Hour)
	if total := ct.owner.expect(http.StatusOK, "GET", "/v1/help-centers/"+ct.center+"/report?days=7", nil).body["comments"]; total != 0.0 {
		t.Fatalf("comments after the window: %v", total)
	}
}
