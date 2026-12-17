// Package appstore reads an iOS app's current version from Apple's public lookup service and
// compares version numbers.
package appstore

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	LookupURL = "https://itunes.apple.com/lookup"

	defaultCountry = "us"
	maxVersionLen  = 50
	maxLinkLen     = 500
	maxAnswerBytes = 1 << 20
	timeout        = 8 * time.Second
)

var (
	versionPattern = regexp.MustCompile(`^[0-9]+(\.[0-9]+){0,3}$`)
	idPattern      = regexp.MustCompile(`^id([0-9]{1,20})$`)
	countryPattern = regexp.MustCompile(`^[a-zA-Z]{2}$`)
	bundlePattern  = regexp.MustCompile(`^[A-Za-z0-9.-]{1,155}$`)
)

func ValidVersion(v string) bool { return len(v) <= maxVersionLen && versionPattern.MatchString(v) }

// CompareVersions compares two valid versions number by number; missing parts are 0. The numbers
// are compared as digits, so no length overflows.
func CompareVersions(a, b string) int {
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := range max(len(x), len(y)) {
		var p, q string
		if i < len(x) {
			p = strings.TrimLeft(x[i], "0")
		}
		if i < len(y) {
			q = strings.TrimLeft(y[i], "0")
		}
		if c := cmp.Or(cmp.Compare(len(p), len(q)), strings.Compare(p, q)); c != 0 {
			return c
		}
	}
	return 0
}

// App names one app in one country's store, by its App Store id or else by its bundle id.
type App struct {
	ID       string
	BundleID string
	Country  string
}

func ByBundleID(id string) App { return App{BundleID: id, Country: defaultCountry} }

// Key identifies the app and the store; empty when no app is named.
func (a App) Key() string {
	switch {
	case a.ID != "":
		return "id:" + a.ID + ":" + a.Country
	case a.BundleID != "":
		return "bundle:" + a.BundleID + ":" + a.Country
	}
	return ""
}

// ParseLink reads an App Store link and returns it without query and fragment.
func ParseLink(raw string) (string, App, bool) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || len(raw) > maxLinkLen || u.Scheme != "https" || !strings.EqualFold(u.Host, "apps.apple.com") || u.User != nil {
		return "", App{}, false
	}
	path := strings.TrimRight(u.EscapedPath(), "/")
	parts := strings.Split(strings.TrimPrefix(path, "/"), "/")
	id := idPattern.FindStringSubmatch(parts[len(parts)-1])
	if id == nil {
		return "", App{}, false
	}
	app := App{ID: id[1], Country: defaultCountry}
	if countryPattern.MatchString(parts[0]) {
		app.Country = strings.ToLower(parts[0])
	}
	link := "https://apps.apple.com" + path
	return link, app, len(link) <= maxLinkLen
}

type Release struct {
	Version          string
	MinimumOSVersion string
	StoreURL         string
}

type Client struct {
	HTTP *http.Client
	URL  string
}

type answer struct {
	Results []struct {
		Kind             string `json:"kind"`
		TrackID          int64  `json:"trackId"`
		BundleID         string `json:"bundleId"`
		Version          string `json:"version"`
		MinimumOSVersion string `json:"minimumOsVersion"`
		TrackViewURL     string `json:"trackViewUrl"`
	} `json:"results"`
}

var errUnreadable = errors.New("the App Store's answer could not be read")

// Lookup asks for the app's current version. Its errors are written for the members of the workspace.
func (c *Client) Lookup(ctx context.Context, app App) (Release, error) {
	q := url.Values{"country": {app.Country}, "entity": {"software"}}
	if app.ID != "" {
		q.Set("id", app.ID)
	} else {
		if !bundlePattern.MatchString(app.BundleID) {
			return Release{}, errors.New("the bundle id is not valid")
		}
		q.Set("bundleId", app.BundleID)
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	base := c.URL
	if base == "" {
		base = LookupURL
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+q.Encode(), nil)
	if err != nil {
		return Release{}, err
	}
	hc := http.Client{}
	if c.HTTP != nil {
		hc = *c.HTTP
	}
	hc.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := hc.Do(req)
	if err != nil {
		return Release{}, errors.New("the App Store could not be reached")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return Release{}, fmt.Errorf("the App Store answered with status %d", res.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxAnswerBytes+1))
	if err != nil {
		return Release{}, errors.New("the App Store could not be reached")
	}
	var a answer
	if len(raw) > maxAnswerBytes || json.Unmarshal(raw, &a) != nil {
		return Release{}, errUnreadable
	}
	for _, r := range a.Results {
		id := strconv.FormatInt(r.TrackID, 10)
		if r.Kind != "software" || (app.ID != "" && strings.TrimLeft(app.ID, "0") != id) || (app.ID == "" && !strings.EqualFold(r.BundleID, app.BundleID)) {
			continue
		}
		if !ValidVersion(r.Version) {
			return Release{}, errUnreadable
		}
		out := Release{Version: r.Version, StoreURL: "https://apps.apple.com/" + app.Country + "/app/id" + id}
		if ValidVersion(r.MinimumOSVersion) {
			out.MinimumOSVersion = r.MinimumOSVersion
		}
		if link, named, ok := ParseLink(r.TrackViewURL); ok && named.ID == id {
			out.StoreURL = link
		}
		return out, nil
	}
	if app.ID != "" {
		return Release{}, fmt.Errorf("no app with the id %s in the App Store of %s", app.ID, strings.ToUpper(app.Country))
	}
	return Release{}, fmt.Errorf("no app with the bundle id %s in the App Store of %s; set the App Store link", app.BundleID, strings.ToUpper(app.Country))
}
