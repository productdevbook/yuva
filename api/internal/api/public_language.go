package api

import (
	"maps"
	"net/http"
	"slices"
	"strings"
)

var publicLanguageCodes = func() map[string]string {
	out := make(map[string]string, len(statusLanguages))
	for code := range statusLanguages {
		out[strings.ToLower(code)] = code
	}
	return out
}()

var publicLanguageAliases = map[string]string{
	"zh": "zh-Hans", "zh-cn": "zh-Hans", "zh-sg": "zh-Hans", "zh-tw": "zh-Hant", "zh-hk": "zh-Hant", "zh-mo": "zh-Hant",
	"pt": "pt-BR", "no": "nb", "nn": "nb", "iw": "he", "in": "id",
}

var rightToLeftLanguages = map[string]bool{
	"ar": true, "he": true, "iw": true, "ur": true, "fa": true, "ps": true, "sd": true, "ug": true, "yi": true, "dv": true, "ckb": true,
}

func normalLanguageTag(tag string) string {
	return strings.ToLower(strings.ReplaceAll(tag, "_", "-"))
}

// publicLanguage finds the language of a public page's own words for a tag: exactly, by alias, then
// the same without its last subtags; false when there is none and English is used.
func publicLanguage(tag string) (string, bool) {
	t := normalLanguageTag(tag)
	for {
		if code, ok := publicLanguageCodes[t]; ok {
			return code, true
		}
		if code, ok := publicLanguageAliases[t]; ok {
			return code, true
		}
		i := strings.LastIndexByte(t, '-')
		if i < 0 {
			return "en", false
		}
		t = t[:i]
	}
}

// publicDirection follows the language of the content, also when the page has no words in it.
func publicDirection(tag string) string {
	base, _, _ := strings.Cut(normalLanguageTag(tag), "-")
	if rightToLeftLanguages[base] {
		return "rtl"
	}
	return "ltr"
}

// readerLanguage picks the language of a page one person opens from a link: their contact's locale,
// else ?lang=, else fallback. keep is what the page's own links carry in ?lang=: "" when none was
// given, the page has no words in it or the page is in that language without it.
func readerLanguage(r *http.Request, contact *string, fallback string) (code, keep string) {
	own, _ := publicLanguage(fallback)
	asked, ok := publicLanguage(r.URL.Query().Get("lang"))
	if ok && asked != own {
		keep = asked
	}
	if contact != nil && *contact != "" {
		c, known := publicLanguage(*contact)
		if known || !ok {
			return c, keep
		}
		if asked != c {
			keep = asked
		}
	}
	if ok {
		return asked, keep
	}
	return own, keep
}

// withLanguage adds ?lang= to an address without a query.
func withLanguage(address, lang string) string {
	if lang == "" {
		return address
	}
	return address + "?lang=" + lang
}

func languageViews(current string) []langView {
	codes := slices.Sorted(maps.Keys(statusLanguages))
	out := make([]langView, len(codes))
	for i, code := range codes {
		out[i] = langView{Code: code, Name: statusLanguages[code].Name, On: code == current}
	}
	return out
}

const languageSelectScript = `document.querySelectorAll("select[data-lang]").forEach(function(s){var b=s.form.querySelector("button");if(b)b.hidden=true;s.addEventListener("change",function(){s.form.submit()})});`

// languageSelect is the form that reloads the page with ?lang=; words names the view's statusWords.
func languageSelect(words string) string {
	return `{{if and .Self (gt (len .Langs) 1)}}<form class="lang" method="get" action="{{.Self}}">{{range .Keep}}<input type="hidden" name="{{.Name}}" value="{{.Value}}">{{end}}<label><span class="sr">{{.` + words + `.Language}}</span><svg class="globe" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="6.3"/><path d="M1.7 8h12.6M8 1.7c1.8 1.8 2.6 3.9 2.6 6.3S9.8 12.5 8 14.3M8 1.7C6.2 3.5 5.4 5.6 5.4 8s.8 4.5 2.6 6.3"/></svg><select name="lang" data-lang>{{range .Langs}}<option value="{{.Code}}" lang="{{.Code}}"{{if .On}} selected{{end}}>{{.Name}}</option>{{end}}</select><svg class="chev" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></label><button class="go" type="submit">{{.` + words + `.Apply}}</button></form>{{end}}`
}
