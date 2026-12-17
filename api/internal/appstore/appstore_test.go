package appstore

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCompareVersions(t *testing.T) {
	long := strings.Repeat("9", 40)
	for _, c := range []struct {
		a, b string
		want int
	}{
		{"1.10", "1.9", 1}, {"1.2", "1.2.0", 0}, {"1.2", "1.2.0.1", -1}, {"2", "1.99.99", 1}, {"1.02", "1.2", 0},
		{"0.0", "0", 0}, {long, "1", 1}, {"1." + long, "1." + long + ".1", -1}, {"18446744073709551617", "1", 1},
	} {
		if got := CompareVersions(c.a, c.b); got != c.want {
			t.Errorf("%s ? %s = %d, want %d", c.a, c.b, got, c.want)
		}
		if got := CompareVersions(c.b, c.a); got != -c.want {
			t.Errorf("%s ? %s = %d, want %d", c.b, c.a, got, -c.want)
		}
	}
}

func TestValidVersion(t *testing.T) {
	for v, want := range map[string]bool{
		"1": true, "1.12.0": true, "1.2.3.4": true, "": false, "1.2.3.4.5": false, "1.": false, "v1": false, "1.0-beta": false,
		"1.2\n": false, "١.٢": false, strings.Repeat("1", 50): true, strings.Repeat("1", 51): false,
	} {
		if ValidVersion(v) != want {
			t.Errorf("%q valid: %v", v, !want)
		}
	}
}

func TestParseLink(t *testing.T) {
	for raw, want := range map[string]struct {
		link, key string
	}{
		"https://apps.apple.com/tr/app/example/id123?l=tr#x": {"https://apps.apple.com/tr/app/example/id123", "id:123:tr"},
		"https://apps.apple.com/app/id123/":                  {"https://apps.apple.com/app/id123", "id:123:us"},
		"https://apps.apple.com/JP/app/%E3%81%82/id9":        {"https://apps.apple.com/JP/app/%E3%81%82/id9", "id:9:jp"},
		"http://apps.apple.com/app/id123":                    {},
		"https://apps.apple.com.evil.example/app/id123":      {},
		"https://evil@apps.apple.com/app/id123":              {},
		"https://apps.apple.com:444/app/id123":               {},
		"https://itunes.apple.com/app/id123":                 {},
		"https://apps.apple.com/app/id123x":                  {},
		"https://apps.apple.com/app/example":                 {},
		"https://apps.apple.com":                             {},
		"":                                                   {},
	} {
		link, app, ok := ParseLink(raw)
		if ok != (want.key != "") || link != want.link || app.Key() != want.key {
			t.Errorf("%q: %q %q %v", raw, link, app.Key(), ok)
		}
	}
}

func TestLookupRefusesWhatIsNotTheApp(t *testing.T) {
	var body string
	status := http.StatusOK
	followed := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/elsewhere" {
			followed = true
			return
		}
		w.Header().Set("Location", "/elsewhere")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	defer srv.Close()
	c := &Client{HTTP: srv.Client(), URL: srv.URL + "/lookup"}
	app := App{ID: "7", Country: "tr"}
	for name, b := range map[string]string{
		"another app": `{"results":[{"kind":"software","trackId":8,"version":"1.0"}]}`,
		"a Mac app":   `{"results":[{"kind":"mac-software","trackId":7,"version":"1.0"}]}`,
		"nothing":     `{"resultCount":0,"results":[]}`,
		"not JSON":    `<html>`,
		"no version":  `{"results":[{"kind":"software","trackId":7,"version":"soon"}]}`,
		"too large":   `{"pad":"` + strings.Repeat("x", maxAnswerBytes) + `","results":[{"kind":"software","trackId":7,"version":"1.0"}]}`,
	} {
		body = b
		if r, err := c.Lookup(context.Background(), app); err == nil {
			t.Errorf("%s: %+v", name, r)
		}
	}
	body = `{"results":[{"kind":"software","trackId":7,"version":"1.0","minimumOsVersion":"17.0","trackViewUrl":"https://evil.example/app/id7"}]}`
	r, err := c.Lookup(context.Background(), app)
	if err != nil || r != (Release{Version: "1.0", MinimumOSVersion: "17.0", StoreURL: "https://apps.apple.com/tr/app/id7"}) {
		t.Fatalf("%+v %v", r, err)
	}
	status = http.StatusFound
	if _, err := c.Lookup(context.Background(), app); err == nil || followed {
		t.Fatalf("redirect: followed %v, %v", followed, err)
	}
}
