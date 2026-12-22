package api

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"
)

func verbs(s string) string {
	var out []string
	for i := 0; i+1 < len(s); i++ {
		if s[i] == '%' && (s[i+1] == 's' || s[i+1] == 'd') {
			out = append(out, s[i:i+2])
		}
	}
	return strings.Join(out, ",")
}

func TestStatusLanguagesCoverEveryLocale(t *testing.T) {
	en := statusLanguages["en"]
	for _, l := range homeLocales {
		w, ok := statusLanguages[l.Code]
		if !ok {
			t.Errorf("%s: no statusLanguages entry", l.Code)
			continue
		}
		if w.Lang != l.Code {
			t.Errorf("%s: Lang is %q", l.Code, w.Lang)
		}
		if dir := publicDirection(l.Code); (dir == "rtl") != l.RTL {
			t.Errorf("%s: direction %q does not match RTL=%v", l.Code, dir, l.RTL)
		}
		wv, ev := reflect.ValueOf(w), reflect.ValueOf(en)
		for i := range wv.NumField() {
			name := wv.Type().Field(i).Name
			if name == "DateUnits" {
				continue
			}
			switch f := wv.Field(i); f.Kind() {
			case reflect.String:
				if f.String() == "" {
					t.Errorf("%s: %s is empty", l.Code, name)
				} else if verbs(f.String()) != verbs(ev.Field(i).String()) {
					t.Errorf("%s: %s has verbs %q, English %q", l.Code, name, verbs(f.String()), verbs(ev.Field(i).String()))
				}
			case reflect.Map:
				for _, k := range ev.Field(i).MapKeys() {
					if f.MapIndex(k).String() == "" {
						t.Errorf("%s: %s[%s] is empty", l.Code, name, k)
					}
				}
			case reflect.Array:
				for j := range f.Len() {
					if f.Index(j).String() == "" {
						t.Errorf("%s: %s[%d] is empty", l.Code, name, j)
					}
				}
			}
		}
	}
}

func TestHomeCatalogCoversEveryLocale(t *testing.T) {
	en := reflect.ValueOf(homeWordsEN)
	optional := map[string]bool{"SiteName": true, "LinkSite": true, "LinkGitHub": true, "ViaApp": true}
	for _, l := range homeLocales {
		w, ok := homeCatalog[l.Code]
		if !ok {
			t.Errorf("%s: no homeCatalog entry", l.Code)
			continue
		}
		wv := reflect.ValueOf(w)
		for i := range wv.NumField() {
			name := wv.Type().Field(i).Name
			switch f := wv.Field(i); f.Kind() {
			case reflect.String:
				if f.String() == "" && !optional[name] && l.Code != "en" {
					t.Errorf("%s: %s is empty", l.Code, name)
				}
			case reflect.Slice:
				if f.Len() != en.Field(i).Len() {
					t.Errorf("%s: %s has %d entries, English %d", l.Code, name, f.Len(), en.Field(i).Len())
				}
			}
		}
	}
}

func TestStatusBadgeInTheLanguageOfTheValue(t *testing.T) {
	for _, c := range []struct {
		lang, label, value string
		width              int
	}{
		{"en", "status", "Degraded performance", 54 + 152},
		{"de", "Status", "Eingeschränkte Leistung", 54 + 173},
		{"ja", "ステータス", "パフォーマンス低下", 67 + 111},
		{"ar", "الحالة", "أداء متدهور", 54 + 89},
	} {
		snap := &statusSnap{words: statusLanguages[c.lang]}
		snap.out.State = "degraded"
		snap.words.States = map[string]string{"degraded": c.value}
		svg := string(statusBadge(snap))
		for _, want := range []string{fmt.Sprintf(`width="%d" height="20" role="img" aria-label="%s: %s"`, c.width, c.label, c.value), ">" + c.label + "</text>", ">" + c.value + "</text>"} {
			if !strings.Contains(svg, want) {
				t.Errorf("%s: no %s in %s", c.lang, want, svg)
			}
		}
	}
}

func TestStatusDaysAgoFitsEveryCount(t *testing.T) {
	for code, want := range map[string]string{"ar": "الأيام الماضية: 59", "ro": "zile în urmă: 59", "hr": "prije (dana): 59"} {
		if got := fill1(statusLanguages[code].DaysAgo, 59); got != want {
			t.Errorf("%s: %q, want %q", code, got, want)
		}
	}
}

func TestStatusDatesInEastAsianOrder(t *testing.T) {
	d := time.Date(2026, 10, 19, 14, 5, 0, 0, time.UTC)
	for code, want := range map[string]string{"ja": "2026年10月19日", "zh-Hans": "2026年10月19日", "zh-Hant": "2026年10月19日", "ko": "2026년 10월 19일", "en": "19 Oct 2026"} {
		if got := statusLanguages[code].day(d); got != want {
			t.Errorf("%s: %q, want %q", code, got, want)
		}
	}
	if got := statusLanguages["ko"].longMonth(d); got != "2026년 10월" {
		t.Errorf("ko month %q", got)
	}
	if got := statusLanguages["ja"].shortDay(d); got != "10月19日" {
		t.Errorf("ja short day %q", got)
	}
}
