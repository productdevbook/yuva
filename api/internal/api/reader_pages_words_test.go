package api_test

import (
	"context"
	"html"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
)

func sortedVerbs(text string) string {
	v := formatVerb.FindAllString(text, -1)
	slices.Sort(v)
	return strings.Join(v, "")
}

func TestReaderPageWordsCoverEveryLanguage(t *testing.T) {
	codes := api.PublicLanguageCodes()
	for name, table := range api.ReaderWordTables() {
		if len(table) != len(codes) {
			t.Errorf("%s: %d languages, want %d", name, len(table), len(codes))
		}
		en := wordFields(table["en"])
		for _, code := range codes {
			w, ok := table[code]
			if !ok {
				t.Errorf("%s: no words in %s", name, code)
				continue
			}
			for field, text := range wordFields(w) {
				if strings.TrimSpace(text) == "" {
					t.Errorf("%s: %s.%s is empty", name, code, field)
				}
				if field == "Lang" && text != code {
					t.Errorf("%s: %s has Lang %s", name, code, text)
				}
				if got, want := sortedVerbs(text), sortedVerbs(en[field]); got != want {
					t.Errorf("%s: %s.%s has verbs %q, English %q", name, code, field, got, want)
				}
			}
		}
	}
}

var (
	readerTrap    = regexp.MustCompile(`(?s)<div class="trap".*?</div>`)
	readerAddress = regexp.MustCompile(`[^\s"]+@[^\s"]+`)
	latinWord     = regexp.MustCompile("[A-Za-z]{2,}")
)

func checkReaderPage(t *testing.T, where, locale, page string) {
	t.Helper()
	dir := map[bool]string{true: "rtl", false: "ltr"}[locale == "ar"]
	if !strings.Contains(page, `<html lang="`+locale+`" dir="`+dir+`">`) {
		t.Errorf("%s in %s: html tag of %.120s", where, locale, page)
	}
	texts := interfaceTexts(t, readerTrap.ReplaceAllString(page, ""))
	for _, table := range api.ReaderWordTables() {
		own := wordFields(table[locale])
		for field, en := range wordFields(table["en"]) {
			if own[field] == en {
				continue
			}
			for _, part := range formatVerb.Split(en, -1) {
				part = strings.Trim(part, " “”.")
				for _, text := range texts {
					if part != "" && (text == part || len(part) > 9 && strings.Contains(text, part)) {
						t.Errorf("%s in %s: %q is English (%s)", where, locale, text, field)
					}
				}
			}
		}
	}
	if locale == "ar" || locale == "ja" {
		for _, text := range texts {
			if rest := latinWord.FindString(readerAddress.ReplaceAllString(text, "")); rest != "" {
				t.Errorf("%s in %s: %q has the word %q", where, locale, text, rest)
			}
		}
	}
}

func setContactLocale(t *testing.T, h *harness, ws, contact string, locale *string) {
	t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE contacts SET locale = $3 WHERE workspace_id = $1 AND id = $2", ws, contact, locale); err != nil {
		t.Fatal(err)
	}
}

func TestReaderPagesSpeakTheReadersLanguage(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	st := newStatusListTeam(t, h)
	st.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+st.chatInbox, map[string]any{"name": "4711", "ask_for_rating": true})
	st.owner.expect(http.StatusOK, "PATCH", "/v1/status-pages/"+st.page, map[string]any{"name": "4712", "published": true})
	st.owner.expect(http.StatusOK, "PATCH", "/v1/status-pages/"+st.page+"/components/"+st.api, map[string]any{"name": "4713"})
	st.owner.expect(http.StatusOK, "PATCH", "/v1/status-pages/"+st.page+"/components/"+st.web, map[string]any{"name": "4714"})
	hosted := st.owner.expect(http.StatusOK, "PATCH", "/v1/lists/"+st.list, map[string]any{"name": "4715", "description": "4716", "hosted_page": true}).body["hosted_page"].(map[string]any)["url"].(string)
	h.clock.Advance(time.Second)

	typed := unique("reader") + "@example.com"
	cs, _ := typeEmail(t, h, st.chatTeam, typed)
	conv := cs.start("4717")
	contact := cs.body["contact"].(map[string]any)["id"].(string)
	post(st.owner, conv, map[string]any{"kind": "message", "body": "4718"})
	st.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	ws, contactID, convID := uuid.MustParse(st.ws), uuid.MustParse(contact), uuid.MustParse(conv)
	rating, err := h.srv.RatingURL(ctx, ws, convID)
	if err != nil {
		t.Fatal(err)
	}
	outreach, err := h.srv.OutreachURL(ctx, ws, convID)
	if err != nil {
		t.Fatal(err)
	}
	sub := unique("subscriber") + "@example.com"
	added := st.owner.expect(http.StatusCreated, "POST", "/v1/lists/"+st.list+"/subscriptions", map[string]any{"email": sub, "consent": map[string]any{"confirmed": false}})
	mails := h.runListMail(st.ws)
	if len(mails) != 1 {
		t.Fatalf("%d confirmation mails", len(mails))
	}
	subscriber := added.body["contact"].(map[string]any)["id"].(string)

	rt := newRoadmapTeam(t, h, true)
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+rt.chatInbox, map[string]any{"name": "4711"})
	idea := rt.idea(rt.owner, "4719")
	follower := rt.session(h, map[string]any{}).body["contact"].(map[string]any)["id"].(string)

	local := func(u string) string { return strings.TrimPrefix(u, testOrigin) }
	pages := map[string]string{
		"hosted sign-up": local(hosted), "status subscribe": "/status/" + st.slug + "/subscribe",
		"list confirm": linkIn(t, mails[0], "s"), "preferences": local(h.srv.ManageURL(ws, uuid.MustParse(st.list), contactID)),
		"status preferences": local(h.srv.ManageURL(ws, uuid.MustParse(st.statusList), contactID)),
		"outreach stop":      local(outreach), "rating": local(rating),
		"thread unsubscribe": local(h.srv.UnsubscribeURL(digestArgs(t, rt.chatTeam, idea, follower))),
		"e-mail confirm":     "/email/confirm?token=" + url.QueryEscape(confirmLink(t, h.mail.wait(t, typed, 1)[0].Text)),
	}
	at := func(path, lang string) string {
		if lang == "" {
			return path
		}
		if strings.Contains(path, "?") {
			return path + "&lang=" + lang
		}
		return path + "?lang=" + lang
	}
	get := func(name, path string, want int) string {
		t.Helper()
		status, page := pageAt(t, h, "GET", path, nil)
		if status != want {
			t.Fatalf("%s: %d %s", name, status, page)
		}
		return page
	}
	everyone := func(locale *string) {
		t.Helper()
		setContactLocale(t, h, st.ws, contact, locale)
		setContactLocale(t, h, st.ws, subscriber, locale)
		setContactLocale(t, h, rt.ws, follower, locale)
	}
	everyone(nil)
	for _, l := range []string{"fr", "es", "ar", "ja"} {
		for name, path := range pages {
			page := get(name, at(path, l), http.StatusOK)
			checkReaderPage(t, name, l, page)
			if name != "status preferences" && !regexp.MustCompile(`<form method="post" action="[^"?]*\?lang=`+l+`"`).MatchString(page) {
				t.Errorf("%s: the form drops ?lang=%s", name, l)
			}
			if back := testOrigin + "/status/" + st.slug + "?lang=" + l; strings.HasPrefix(name, "status") && !strings.Contains(page, `href="`+back+`"`) {
				t.Errorf("%s: no link back with ?lang=%s", name, l)
			}
		}
		for _, path := range []string{"/s/x", "/m/x", "/r/x", "/u/x", "/l/x", "/email/confirm"} {
			checkReaderPage(t, path, l, get(path, at(path, l), http.StatusNotFound))
		}
		for _, path := range []string{pages["hosted sign-up"], pages["status subscribe"]} {
			checkReaderPage(t, path+"/sent", l, get(path, at(path+"/sent", l), http.StatusOK))
		}
	}

	everyone(new("ar"))
	named := []string{"list confirm", "preferences", "status preferences", "outreach stop", "rating", "thread unsubscribe", "e-mail confirm"}
	for _, name := range named {
		page := get(name, at(pages[name], "fr"), http.StatusOK)
		checkReaderPage(t, name, "ar", page)
		if !strings.Contains(page, "?lang=fr") {
			t.Errorf("%s: ?lang= is lost where the contact's language is shown", name)
		}
	}
	everyone(new("fa"))
	for _, name := range named {
		checkReaderPage(t, name, "fr", get(name, at(pages[name], "fr"), http.StatusOK))
	}

	everyone(nil)
	for _, inbox := range []struct {
		c  *client
		id string
	}{{st.owner, st.chatInbox}, {rt.owner, rt.chatInbox}} {
		inbox.c.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+inbox.id, map[string]any{"default_locale": "pt"})
	}
	st.owner.expect(http.StatusOK, "PATCH", "/v1/status-pages/"+st.page, map[string]any{"locale": "pt"})
	for name, path := range pages {
		for _, lang := range []string{"", "xx", "pt-BR"} {
			page := get(name, at(path, lang), http.StatusOK)
			checkReaderPage(t, name, "pt-BR", page)
			if strings.Contains(page, "?lang=") {
				t.Errorf("%s with ?lang=%s: the page's own language is on its links", name, lang)
			}
		}
	}
	everyone(new("fa"))
	for _, name := range named {
		page := get(name, at(pages[name], "pt-BR"), http.StatusOK)
		checkReaderPage(t, name, "pt-BR", page)
		if !strings.Contains(page, "?lang=pt-BR") {
			t.Errorf("%s: ?lang= is lost where the contact's language has no words and the page would be in English", name)
		}
	}

	everyone(new("fr"))
	posts := map[string]url.Values{
		"list confirm": {"action": {"confirm"}}, "preferences": {"action": {"all"}}, "status preferences": {"action": {"undo"}},
		"outreach stop": {"action": {"stop"}}, "rating": {"rating": {"good"}}, "thread unsubscribe": {},
	}
	for name, form := range posts {
		status, page := pageAt(t, h, "POST", pages[name], form)
		if status != http.StatusOK {
			t.Fatalf("%s: POST %d %s", name, status, page)
		}
		checkReaderPage(t, "POST "+name, "fr", page)
	}
	h.clock.Advance(25 * time.Hour)
	checkReaderPage(t, "expired e-mail confirm", "fr", get("expired e-mail confirm", pages["e-mail confirm"], http.StatusNotFound))
}

func TestSubscribeFormsKeepTheChosenLanguage(t *testing.T) {
	h := newHarness(t)
	st := newStatusListTeam(t, h)
	st.owner.expect(http.StatusOK, "PATCH", "/v1/status-pages/"+st.page, map[string]any{"published": true})
	hosted := strings.TrimPrefix(st.owner.expect(http.StatusOK, "PATCH", "/v1/lists/"+st.list, map[string]any{"hosted_page": true}).body["hosted_page"].(map[string]any)["url"].(string), testOrigin)
	statusPath := "/status/" + st.slug + "/subscribe"

	if page := string(publicStatus(t, h, "/status/"+st.slug+"?lang=fr").raw); !strings.Contains(page, statusPath+`?lang=fr"`) || !strings.Contains(page, `<input type="hidden" name="lang" value="fr">`) {
		t.Error("the status page's Subscribe link drops ?lang=")
	}
	if page := string(publicStatus(t, h, "/status/"+st.slug).raw); strings.Contains(page, "/subscribe?lang=") || strings.Contains(page, `<input type="hidden" name="lang"`) {
		t.Error("the status page in its own language puts ?lang= on its Subscribe link")
	}

	localeOf := func(addr string) string {
		t.Helper()
		var locale string
		if err := h.st.Pool.QueryRow(context.Background(), "SELECT coalesce(locale, '') FROM contacts WHERE workspace_id = $1 AND typed_email = $2", st.ws, addr).Scan(&locale); err != nil {
			t.Fatal(err)
		}
		return locale
	}
	for _, form := range []struct {
		path, consent string
		extra         url.Values
		sub           func(*testing.T, string) map[string]any
	}{
		{statusPath, "Envoyez-moi les avis d’incident et de maintenance de Product news.", url.Values{"components": {st.api}}, st.statusSubscription},
		{hosted, "Je souhaite recevoir des e-mails sur Product news", url.Values{"consent": {"yes"}}, st.subscription},
	} {
		for lang, want := range map[string]string{"fr": "fr", "": "en"} {
			path := form.path
			if lang != "" {
				path += "?lang=" + lang
			}
			_, page := pageAt(t, h, "GET", path, nil)
			m := statusFormToken.FindStringSubmatch(page)
			if m == nil {
				t.Fatalf("%s: no form in %s", path, page)
			}
			addr := unique("visitor") + "@example.org"
			body := url.Values{"token": {html.UnescapeString(m[1])}, "email": {"nobody"}}
			for k, v := range form.extra {
				body[k] = v
			}
			h.clock.Advance(3 * time.Second)
			status, page := pageAt(t, h, "POST", path, body)
			if status != http.StatusBadRequest {
				t.Fatalf("%s: a bad address: %d", path, status)
			}
			checkReaderPageTag(t, path, want, page)
			body.Set("email", addr)
			res, err := (&http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}).PostForm(h.url+path, body)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			sent := form.path + "/sent" + strings.TrimPrefix(path, form.path)
			if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != sent {
				t.Fatalf("%s: %d to %q, want %q", path, res.StatusCode, res.Header.Get("Location"), sent)
			}
			if got := localeOf(addr); got != want {
				t.Errorf("%s: the subscriber's language is %q, want %q", path, got, want)
			}
			consent := form.sub(t, addr)["events"].([]any)[0].(map[string]any)["consent_text"].(string)
			if strings.HasPrefix(consent, form.consent) != (lang == "fr") {
				t.Errorf("%s: consent text %q", path, consent)
			}
			mails := h.runListMail(st.ws)
			if len(mails) != 1 {
				t.Fatalf("%s: %d confirmation mails", path, len(mails))
			}
			_, page = pageAt(t, h, "GET", linkIn(t, mails[0], "s"), nil)
			checkReaderPageTag(t, "confirmation after "+path, want, page)
		}
	}
}

func checkReaderPageTag(t *testing.T, where, locale, page string) {
	t.Helper()
	if !strings.Contains(page, `<html lang="`+locale+`" dir="ltr">`) {
		t.Errorf("%s: not in %s: %.120s", where, locale, page)
	}
}
