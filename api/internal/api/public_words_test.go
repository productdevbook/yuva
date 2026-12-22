package api_test

import (
	"net/http"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"

	"golang.org/x/net/html"

	"github.com/productdevbook/yuva/api/internal/api"
)

var formatVerb = regexp.MustCompile("%[a-z]")

func wordFields(w any) map[string]string {
	out := map[string]string{}
	v := reflect.ValueOf(w)
	for i := range v.NumField() {
		if f := v.Field(i); f.Kind() == reflect.String {
			out[v.Type().Field(i).Name] = f.String()
		}
	}
	return out
}

func TestPublicWordsCoverEveryLanguage(t *testing.T) {
	codes := api.PublicLanguageCodes()
	if len(codes) != 47 {
		t.Fatalf("%d languages", len(codes))
	}
	for name, table := range api.PublicWordTables() {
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
				if got, want := strings.Join(formatVerb.FindAllString(text, -1), ""), strings.Join(formatVerb.FindAllString(en[field], -1), ""); got != want {
					t.Errorf("%s: %s.%s has verbs %q, English %q", name, code, field, got, want)
				}
			}
		}
	}
}

func TestPublicLanguageAliasesAndDirection(t *testing.T) {
	for tag, want := range map[string]string{
		"en": "en", "fr-ca": "fr-CA", "fr_CA": "fr-CA", "ES-mx": "es-MX", "de-AT": "de", "es-AR": "es",
		"zh": "zh-Hans", "zh-CN": "zh-Hans", "zh-SG": "zh-Hans", "zh-TW": "zh-Hant", "zh-HK": "zh-Hant", "zh-MO": "zh-Hant", "zh-Hant-HK": "zh-Hant",
		"pt": "pt-BR", "pt-AO": "pt-BR", "pt-PT": "pt-PT", "no": "nb", "nn": "nb", "nn-NO": "nb", "iw": "he", "in": "id",
	} {
		if got, ok := api.PublicLanguage(tag); got != want || !ok {
			t.Errorf("%s: %s %v, want %s", tag, got, ok, want)
		}
		if got, ok := api.StatusLanguageOf(tag); got != want || !ok {
			t.Errorf("status %s: %s %v, want %s", tag, got, ok, want)
		}
	}
	for _, tag := range []string{"fa", "xx", "", "sr-Latn"} {
		if got, ok := api.PublicLanguage(tag); got != "en" || ok {
			t.Errorf("%q: %s %v, want English and false", tag, got, ok)
		}
	}
	for _, tag := range []string{"ar", "he", "iw", "ur", "fa", "ps", "sd", "ug", "yi", "dv", "ckb", "fa-IR", "AR_eg"} {
		if api.PublicDirection(tag) != "rtl" {
			t.Errorf("%s is not right to left", tag)
		}
	}
	for _, tag := range []string{"en", "tr", "ja", "pa", "xx", ""} {
		if api.PublicDirection(tag) != "ltr" {
			t.Errorf("%q is not left to right", tag)
		}
	}
	for tag, want := range map[string]string{"pt": "Português", "pt-PT": "Português (Portugal)", "nn": "Norsk nynorsk", "zh-TW": "繁體中文", "fa": "fa"} {
		if got := api.HelpLanguageName(tag); got != want {
			t.Errorf("name of %s: %q, want %q", tag, got, want)
		}
	}
}

// interfaceTexts are the texts a reader meets on a page: text nodes and spoken or shown attributes,
// without scripts, styles and the names of languages.
func interfaceTexts(t *testing.T, page string) []string {
	t.Helper()
	root, err := html.Parse(strings.NewReader(page))
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	add := func(s string) {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	var walk func(n *html.Node)
	walk = func(n *html.Node) {
		if n.Data == "a" && slices.ContainsFunc(n.Attr, func(a html.Attribute) bool { return a.Key == "hreflang" }) {
			return
		}
		if n.Type == html.TextNode {
			add(n.Data)
		}
		if n.Type == html.ElementNode {
			switch n.Data {
			case "script", "style", "option", "svg":
				return
			}
			for _, a := range n.Attr {
				switch a.Key {
				case "aria-label", "placeholder", "title", "alt", "data-thanks":
					add(a.Val)
				}
			}
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(root)
	return out
}

func checkNoEnglish(t *testing.T, where, locale, page string) {
	t.Helper()
	english := map[string]string{}
	for _, table := range api.PublicWordTables() {
		en, own := wordFields(table["en"]), wordFields(table[locale])
		for field, text := range en {
			if own[field] != text {
				english[strings.TrimSpace(formatVerb.ReplaceAllString(text, ""))] = field
			}
		}
	}
	for _, table := range api.PublicWordTables() {
		for _, text := range wordFields(table[locale]) {
			delete(english, strings.TrimSpace(formatVerb.ReplaceAllString(text, "")))
		}
	}
	digits := regexp.MustCompile("[0-9]+")
	latin := regexp.MustCompile("[A-Za-z]{2,}")
	for _, text := range interfaceTexts(t, page) {
		for _, part := range strings.Split(text, " — ") {
			for _, bare := range []string{part, digits.ReplaceAllString(part, "")} {
				if field, ok := english[strings.TrimSpace(bare)]; ok {
					t.Errorf("%s in %s: %q is English (%s)", where, locale, text, field)
				}
			}
		}
		if locale == "ar" || locale == "ja" {
			if rest := latin.FindString(strings.NewReplacer("Yuva", "", "Atom", "").Replace(text)); rest != "" {
				t.Errorf("%s in %s: %q has the word %q", where, locale, text, rest)
			}
		}
	}
}

func TestPublicPagesSpeakTheReadersLanguage(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	locales := []string{"fr", "es", "ar", "ja", "fa", "pt"}
	articlePath, entryPath := "/articles/1-4712", "/entries/1-4712"

	rt := newRoadmapTeam(t, h, true)
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/roadmap-boards/"+rt.board, map[string]any{"name": "4711"})
	idea := rt.owner.expect(http.StatusCreated, "POST", "/v1/discussions", map[string]any{"kind": "idea", "board_id": rt.board, "title": "4712", "body": "4713"}).str("id")
	rt.owner.expect(http.StatusOK, "POST", "/v1/discussions/"+idea+"/stage", map[string]any{"stage": "shipped"})

	helpSlug := unique("acme")
	center := rt.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{
		"inbox_id": rt.chatInbox, "name": "4711", "slug": helpSlug, "default_locale": "fr", "locales": locales, "chat_channel_id": rt.channel, "published": true, "site_url": "https://example.com",
	}).str("id")
	collection := rt.owner.expect(http.StatusCreated, "POST", "/v1/help-centers/"+center+"/collections", map[string]any{"translations": map[string]any{
		"fr": map[string]any{"name": "4714"}, "es": map[string]any{"name": "4714"}, "ar": map[string]any{"name": "4714"}, "ja": map[string]any{"name": "4714"}, "fa": map[string]any{"name": "4714"}, "pt": map[string]any{"name": "4714"},
	}}).str("id")
	logSlug := unique("news")
	log := rt.owner.expect(http.StatusCreated, "POST", "/v1/changelogs", map[string]any{
		"inbox_id": rt.chatInbox, "name": "4711", "slug": logSlug, "default_locale": "fr", "locales": locales, "published": true,
	}).str("id")
	text := map[string]any{"title": "4712", "body": "## 1\n\n4713\n\n## 2\n\n4713"}
	article := rt.owner.expect(http.StatusCreated, "POST", "/v1/help-centers/"+center+"/articles", map[string]any{"locale": "fr", "title": text["title"], "body": text["body"], "collection_id": collection})
	entry := rt.owner.expect(http.StatusCreated, "POST", "/v1/changelogs/"+log+"/entries", map[string]any{"locale": "fr", "title": text["title"], "body": text["body"], "labels": []string{"new", "improved", "fixed"}})
	for _, l := range locales {
		if l != "fr" {
			put := map[string]any{"base_version": 0, "title": text["title"], "body": text["body"]}
			rt.owner.expect(http.StatusCreated, "PUT", "/v1/help-centers/"+center+"/articles/"+article.str("id")+"/translations/"+l, put)
			rt.owner.expect(http.StatusCreated, "PUT", "/v1/changelogs/"+log+"/entries/"+entry.str("id")+"/translations/"+l, put)
		}
		rt.owner.expect(http.StatusOK, "POST", "/v1/help-centers/"+center+"/articles/"+article.str("id")+"/translations/"+l+"/publish", nil)
	}
	rt.owner.expect(http.StatusOK, "POST", "/v1/changelogs/"+log+"/entries/"+entry.str("id")+"/publish", nil)

	v := h.client()
	get := func(path string) string {
		t.Helper()
		r := v.page(path)
		if r.status != http.StatusOK {
			t.Fatalf("%s: %d %s", path, r.status, r.raw)
		}
		return string(r.raw)
	}
	collectionPath := regexp.MustCompile(`/collections/[^"?]*`).FindString(get("/help/" + helpSlug + "/fr/"))
	if collectionPath == "" {
		t.Fatal("no collection link on the help home page")
	}
	for _, l := range []string{"fr", "es", "ar", "ja"} {
		for _, path := range []string{
			"/help/" + helpSlug + "/" + l + "/", "/help/" + helpSlug + "/" + l + collectionPath, "/help/" + helpSlug + "/" + l + articlePath, "/help/" + helpSlug + "/" + l + articlePath + "?thanks=down", "/help/" + helpSlug + "/" + l + "/search?q=9999",
			"/changelog/" + logSlug + "/" + l + "/", "/changelog/" + logSlug + "/" + l + entryPath,
			"/roadmap/" + rt.slug + "?lang=" + l, "/roadmap/" + rt.slug + "?stage=shipped&lang=" + l, "/roadmap/" + rt.slug + "/ideas/" + idea + "?lang=" + l,
		} {
			page := get(path)
			checkNoEnglish(t, path, l, page)
			dir := map[bool]string{true: "rtl", false: "ltr"}[l == "ar"]
			if !strings.Contains(page, `<html lang="`+l+`" dir="`+dir+`">`) {
				t.Errorf("%s: html tag", path)
			}
			if chat := strings.Contains(page, `<yuva-chat channel="`); chat != !strings.HasPrefix(path, "/changelog/") || chat && !strings.Contains(page, `locale="`+l+`"`) {
				t.Errorf("%s: chat element", path)
			}
		}
	}
	if page := get("/help/" + helpSlug + "/fa" + articlePath); !strings.Contains(page, `<html lang="fa" dir="rtl">`) || !strings.Contains(page, "Was this article helpful?") {
		t.Error("an article in a language without words is not right to left in English")
	}
	if page := get("/changelog/" + logSlug + "/pt/"); !strings.Contains(page, `<html lang="pt" dir="ltr">`) || !strings.Contains(page, "Novidades") {
		t.Error("a page in pt has no Portuguese words")
	}
}

func TestRoadmapKeepsTheChosenLanguage(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	idea := rt.idea(rt.owner, "Dark mode")
	v := h.client()
	site, base := "http://localhost:8080", "/roadmap/"+rt.slug
	page := func(path string) string { return string(v.page(path).raw) }

	home := page(base + "?lang=zh-TW")
	for _, want := range []string{"/ideas/" + idea + "?lang=zh-Hant", base + "?lang=zh-Hant&amp;stage=shipped", `<a class="brandmark" href="` + site + base + `?lang=zh-Hant"`, `<option value="zh-Hant" lang="zh-Hant" selected>`} {
		if !strings.Contains(home, want) {
			t.Errorf("home lacks %q", want)
		}
	}
	if n := strings.Count(home, "<option "); n != 47 {
		t.Errorf("%d languages in the select", n)
	}
	stage := page(base + "?stage=shipped&lang=fr")
	if !strings.Contains(stage, `<input type="hidden" name="stage" value="shipped">`) || !strings.Contains(stage, base+`?lang=fr">Feuille de route</a>`) || !strings.Contains(stage, `rel="canonical" href="`+site+base+`?stage=shipped"`) {
		t.Error("the stage page does not keep the language on its links alone")
	}
	one := page(base + "/ideas/" + idea + "?lang=fr")
	if !strings.Contains(one, base+`?lang=fr">Feuille de route</a>`) || !strings.Contains(one, `rel="canonical" href="`+site+base+"/ideas/"+idea+`"`) || strings.Contains(one, `"item":"`+site+base+"?") {
		t.Error("the idea page does not keep the language on its links alone")
	}
	for _, path := range []string{base, base + "?lang=xx", base + "?lang=en"} {
		if p := page(path); strings.Contains(p, "?lang=") || !strings.Contains(p, `<html lang="en" dir="ltr">`) {
			t.Errorf("%s does not show the inbox's language with plain links", path)
		}
	}
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+rt.chatInbox, map[string]any{"default_locale": "fa"})
	if p := page(base); !strings.Contains(p, `<html lang="fa" dir="rtl">`) {
		t.Error("a board of a Persian inbox is not right to left")
	}
}
