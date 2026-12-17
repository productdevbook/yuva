package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

type storeApp struct {
	id       int64
	bundle   string
	version  string
	os       string
	country  string
	slug     string
	status   int
	onLookup func()
}

type fakeAppStore struct {
	srv   *httptest.Server
	mu    sync.Mutex
	apps  map[string]*storeApp
	calls []string
}

func newFakeAppStore(t *testing.T) *fakeAppStore {
	f := &fakeAppStore{apps: map[string]*storeApp{}}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		key := q.Get("id") + q.Get("bundleId")
		f.mu.Lock()
		f.calls = append(f.calls, key+":"+q.Get("country"))
		var a storeApp
		if p := f.apps[key]; p != nil {
			a = *p
		}
		f.mu.Unlock()
		if a.onLookup != nil {
			a.onLookup()
		}
		if a.status != 0 {
			w.WriteHeader(a.status)
			return
		}
		results := []any{}
		if a.version != "" && (a.country == "" || a.country == q.Get("country")) {
			results = append(results, map[string]any{
				"kind": "software", "trackId": a.id, "bundleId": a.bundle, "version": a.version, "minimumOsVersion": a.os,
				"trackViewUrl": fmt.Sprintf("https://apps.apple.com/%s/app/%s/id%d?uo=4", q.Get("country"), a.slug, a.id),
			})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"resultCount": len(results), "results": results})
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeAppStore) set(key string, a storeApp) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.apps[key] = &a
}

func (f *fakeAppStore) count(call string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, c := range f.calls {
		if c == call {
			n++
		}
	}
	return n
}

func newUpdatesHarness(t *testing.T) (*harness, *fakeAppStore) {
	f := newFakeAppStore(t)
	return newHarnessWith(t, func(d *api.Deps) {
		d.AppStore = api.AppStoreSettings{LookupURL: f.srv.URL + "/lookup", HTTPClient: f.srv.Client()}
	}), f
}

func (h *harness) sweepAppStore() {
	h.t.Helper()
	for {
		n, err := h.srv.SweepAppStore(context.Background())
		if err != nil {
			h.t.Fatal(err)
		}
		if n == 0 {
			return
		}
	}
}

func updatesPatch(v map[string]any) map[string]any {
	return map[string]any{"app": map[string]any{"updates": v}}
}

func (at appTeam) updates(t *testing.T) map[string]any {
	t.Helper()
	return at.owner.expect(http.StatusOK, "GET", "/v1/channels/"+at.channel, nil).body["app"].(map[string]any)["updates"].(map[string]any)
}

func (at appTeam) setUpdates(t *testing.T, v map[string]any) map[string]any {
	t.Helper()
	return at.owner.expect(http.StatusOK, "PATCH", "/v1/channels/"+at.channel, updatesPatch(v)).body["app"].(map[string]any)["updates"].(map[string]any)
}

func (at appTeam) clientUpdate(h *harness, language string) map[string]any {
	h.t.Helper()
	c := h.client()
	c.language = language
	return c.expect(http.StatusOK, "GET", "/client/v1/channels/"+at.key, nil).body["app_update"].(map[string]any)
}

func part(v map[string]any, name string) map[string]any {
	p, _ := v[name].(map[string]any)
	return p
}

func TestAppUpdatesDefaults(t *testing.T) {
	h, _ := newUpdatesHarness(t)
	at := newAppTeam(t, h, false)
	if n := h.count("SELECT count(*) FROM app_update_settings WHERE workspace_id = $1", at.ws); n != 0 {
		t.Fatalf("%d rows: the channel must look like one created before the table", n)
	}
	want := map[string]any{"prompt": true, "message": map[string]any{}, "ios": map[string]any{}, "android": map[string]any{}}
	if got := at.updates(t); !reflect.DeepEqual(got, want) {
		t.Fatalf("defaults: %v", got)
	}
	list := at.owner.expect(http.StatusOK, "GET", "/v1/inboxes/"+at.appInbox+"/channels", nil)
	if got := list.body["items"].([]any)[0].(map[string]any)["app"].(map[string]any)["updates"]; !reflect.DeepEqual(got, want) {
		t.Fatalf("listed: %v", got)
	}
	client := map[string]any{"prompt": true}
	if got := at.clientUpdate(h, ""); !reflect.DeepEqual(got, client) {
		t.Fatalf("channel answer: %v", got)
	}
	if got := at.session(h, "u1").body["inbox"].(map[string]any)["app_update"]; !reflect.DeepEqual(got, client) {
		t.Fatalf("session answer: %v", got)
	}

	ct := newChatTeam(t, h, "live", true)
	c := h.client()
	c.origin = ct.origin
	if _, ok := c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body["app_update"]; ok {
		t.Fatal("a chat channel has app_update")
	}
	if _, ok := ct.session(h, map[string]any{}).body["inbox"].(map[string]any)["app_update"]; ok {
		t.Fatal("a chat session has app_update")
	}
}

func TestAppUpdatesAppStoreLink(t *testing.T) {
	h, f := newUpdatesHarness(t)
	at := newAppTeam(t, h, false)
	f.set("101", storeApp{id: 101, version: "2.4.0", os: "17.0", country: "tr", slug: "ornek"})
	ios := part(at.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": "https://apps.apple.com/tr/app/ornek/id101?l=tr"}}), "ios")
	if ios["latest_version"] != "2.4.0" || ios["minimum_os_version"] != "17.0" || ios["store_url"] != "https://apps.apple.com/tr/app/ornek/id101" ||
		ios["app_store_url"] != "https://apps.apple.com/tr/app/ornek/id101" || ios["checked_at"] == nil || ios["last_error"] != nil {
		t.Fatalf("saved link: %v", ios)
	}
	want := map[string]any{"prompt": true, "ios": map[string]any{"latest_version": "2.4.0", "minimum_os_version": "17.0", "store_url": "https://apps.apple.com/tr/app/ornek/id101"}}
	if got := at.clientUpdate(h, ""); !reflect.DeepEqual(got, want) {
		t.Fatalf("client: %v", got)
	}

	at.setUpdates(t, map[string]any{"prompt": false})
	at.owner.expect(http.StatusOK, "PATCH", "/v1/channels/"+at.channel, map[string]any{"app": map[string]any{"allow_anonymous": true}})
	if n := f.count("101:tr"); n != 1 {
		t.Fatalf("%d lookups for an unchanged link", n)
	}
	if got := at.updates(t); got["prompt"] != false || part(got, "ios")["latest_version"] != "2.4.0" {
		t.Fatalf("absent fields changed: %v", got)
	}

	ios = part(at.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": "https://apps.apple.com/tr/app/x/id102"}}), "ios")
	if ios["latest_version"] != nil || ios["store_url"] != nil || !strings.Contains(ios["last_error"].(string), "no app with the id 102") {
		t.Fatalf("wrong link: %v", ios)
	}
	if got := at.clientUpdate(h, ""); got["ios"] != nil {
		t.Fatalf("client after a wrong link: %v", got)
	}
	for _, bad := range []string{"https://example.com/app/id101", "http://apps.apple.com/app/id101", "https://apps.apple.com/app/x", "id101"} {
		at.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/channels/"+at.channel, updatesPatch(map[string]any{"ios": map[string]any{"app_store_url": bad}}))
	}
	if got := at.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": ""}}); len(part(got, "ios")) != 0 {
		t.Fatalf("removed link: %v", got)
	}

	created := at.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+at.appInbox+"/channels", map[string]any{"kind": "app", "name": "Second", "app": map[string]any{
		"updates": map[string]any{"ios": map[string]any{"app_store_url": "https://apps.apple.com/tr/app/ornek/id101", "minimum_version": "2.0"}},
	}})
	if ios := part(part(created.body, "app")["updates"].(map[string]any), "ios"); ios["latest_version"] != "2.4.0" || ios["minimum_version"] != "2.0" {
		t.Fatalf("created: %s", created.raw)
	}

	other := newAppTeam(t, h, false)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/channels/"+at.channel, updatesPatch(map[string]any{"prompt": true}))
	if n := f.count("101:tr"); n != 2 {
		t.Fatalf("%d lookups", n)
	}
}

func TestAppUpdatesBundleID(t *testing.T) {
	h, f := newUpdatesHarness(t)
	at := newAppTeam(t, h, false)
	_, p8, _, _ := testAppPushKeys(t)
	f.set("com.example.bundle", storeApp{id: 201, bundle: "com.example.bundle", version: "3.1", slug: "b"})
	apns := func(bundle, key string) map[string]any {
		return map[string]any{"app": map[string]any{"push": map[string]any{"apns": map[string]any{"key_id": "ABCDEFGHIJ", "team_id": "TEAM123456", "bundle_id": bundle, "private_key": key}}}}
	}
	path := "/v1/channels/" + at.channel
	at.owner.expect(http.StatusOK, "PATCH", path, apns("com.example.bundle", p8))
	if ios := part(at.updates(t), "ios"); ios["latest_version"] != "3.1" || f.count("com.example.bundle:us") != 1 {
		t.Fatalf("looked up by bundle id: %v", ios)
	}
	at.setUpdates(t, map[string]any{"ios": map[string]any{"minimum_version": "3.0"}})
	at.owner.expectProblem(http.StatusBadRequest, "latest_version_unknown", "PATCH", path, apns("com.example.other", p8))
	if ios := part(at.updates(t), "ios"); ios["latest_version"] != "3.1" || ios["minimum_version"] != "3.0" {
		t.Fatalf("a refused save changed something: %v", ios)
	}
	at.setUpdates(t, map[string]any{"ios": map[string]any{"minimum_version": ""}})
	at.owner.expect(http.StatusOK, "PATCH", path, apns("", ""))
	if ios := part(at.updates(t), "ios"); len(ios) != 0 {
		t.Fatalf("no app is named any more: %v", ios)
	}
}

func TestAppUpdatesMinimumVersions(t *testing.T) {
	h, f := newUpdatesHarness(t)
	at := newAppTeam(t, h, false)
	f.set("301", storeApp{id: 301, version: "1.10", slug: "a"})
	f.set("302", storeApp{id: 302, version: "1.2", slug: "b"})
	link := func(id string) string { return "https://apps.apple.com/app/id" + id }
	refused := func(code string, v map[string]any) {
		t.Helper()
		at.owner.expectProblem(http.StatusBadRequest, code, "PATCH", "/v1/channels/"+at.channel, updatesPatch(v))
	}
	refused("latest_version_unknown", map[string]any{"ios": map[string]any{"minimum_version": "1.0"}})
	refused("latest_version_unknown", map[string]any{"android": map[string]any{"minimum_version": "1.0"}})
	refused("minimum_above_latest", map[string]any{"android": map[string]any{"minimum_version": "1.10", "latest_version": "1.9"}})
	at.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": link("301"), "minimum_version": "1.9"}})
	refused("minimum_above_latest", map[string]any{"ios": map[string]any{"minimum_version": "1.11"}})
	refused("minimum_above_latest", map[string]any{"ios": map[string]any{"app_store_url": link("302")}})
	h.clock.Advance(2 * time.Minute)
	refused("latest_version_unknown", map[string]any{"ios": map[string]any{"app_store_url": link("399")}})
	refused("latest_version_unknown", map[string]any{"ios": map[string]any{"app_store_url": ""}})

	at.setUpdates(t, map[string]any{"android": map[string]any{"latest_version": "2.4", "minimum_version": "2.4.0"}})
	refused("minimum_above_latest", map[string]any{"android": map[string]any{"latest_version": "2.3.9"}})
	refused("latest_version_unknown", map[string]any{"android": map[string]any{"latest_version": ""}})
	for _, bad := range []string{"1.2.3.4.5", "v2", "2.4-beta", strings.Repeat("9", 51)} {
		refused("validation_failed", map[string]any{"android": map[string]any{"latest_version": bad}})
	}
	long := strings.Repeat("9", 50)
	at.setUpdates(t, map[string]any{"android": map[string]any{"latest_version": long}})
	want := map[string]any{"prompt": true,
		"ios":     map[string]any{"latest_version": "1.10", "minimum_version": "1.9", "store_url": "https://apps.apple.com/us/app/a/id301"},
		"android": map[string]any{"latest_version": long, "minimum_version": "2.4.0"}}
	if got := at.clientUpdate(h, ""); !reflect.DeepEqual(got, want) {
		t.Fatalf("client: %v", got)
	}

	f.set("301", storeApp{id: 301, version: "1.12", slug: "a"})
	if ios := part(at.setUpdates(t, map[string]any{"ios": map[string]any{"minimum_version": "1.12"}}), "ios"); ios["latest_version"] != "1.12" || ios["minimum_version"] != "1.12" {
		t.Fatalf("a release newer than the last check: %v", ios)
	}

	var entries []string
	for _, e := range at.owner.expect(http.StatusOK, "GET", "/v1/audit-log", nil).body["items"].([]any) {
		if e := e.(map[string]any); e["action"] == "channel.minimum_version_changed" {
			entries = append(entries, fmt.Sprint(e["details"]))
		}
	}
	if got := strings.Join(entries, "|"); got != "map[from:1.9 platform:ios to:1.12]|map[platform:android to:2.4.0]|map[platform:ios to:1.9]" {
		t.Fatalf("audit: %s", got)
	}

	at.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+at.appInbox+"/members/"+at.agentID, nil)
	at.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", "/v1/channels/"+at.channel, updatesPatch(map[string]any{"prompt": false}))
}

func TestAppUpdatesMessageLanguage(t *testing.T) {
	h, _ := newUpdatesHarness(t)
	at := newAppTeam(t, h, false)
	at.setUpdates(t, map[string]any{"message": map[string]any{"en": "Update now", "tr": " Güncelle ", "pt-BR": "Atualize"}})
	for accept, want := range map[string]string{"tr-TR,tr;q=0.9": "Güncelle", "pt-BR": "Atualize", "fr": "Update now", "": "Update now"} {
		if got := at.clientUpdate(h, accept)["message"]; got != want {
			t.Errorf("%q: %v", accept, got)
		}
	}
	at.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+at.appInbox, map[string]any{"default_locale": "pt-BR"})
	if got := at.clientUpdate(h, "fr")["message"]; got != "Atualize" {
		t.Errorf("default locale: %v", got)
	}
	chinese := map[string]any{"en": "Update", "zh": "更新", "zh-Hans": "立即更新"}
	at.setUpdates(t, map[string]any{"message": chinese})
	cats := at.owner.expect(http.StatusOK, "GET", "/v1/inboxes/"+at.appInbox, nil).body["feedback_categories"].([]any)
	cats[0].(map[string]any)["names"] = chinese
	at.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+at.appInbox, map[string]any{"feedback_categories": cats})
	for accept, want := range map[string]string{"zh-Hans-CN": "立即更新", "zh-Hant-TW": "更新", "zh-Hans": "立即更新"} {
		if got := at.clientUpdate(h, accept)["message"]; got != want {
			t.Errorf("%q: message %v", accept, got)
		}
		c := h.client()
		c.language = accept
		items := c.expect(http.StatusOK, "GET", "/client/v1/channels/"+at.key, nil).body["feedback_category_items"].([]any)
		if got := items[0].(map[string]any)["name"]; got != want {
			t.Errorf("%q: category %v", accept, got)
		}
	}
	for _, bad := range []map[string]any{{"en": strings.Repeat("ü", 301)}, {"en": " "}, {"English!": "x"}} {
		at.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/channels/"+at.channel, updatesPatch(map[string]any{"message": bad}))
	}
	at.setUpdates(t, map[string]any{"message": map[string]any{"en": strings.Repeat("ü", 300)}})
	at.setUpdates(t, map[string]any{"message": map[string]any{}})
	if got, ok := at.clientUpdate(h, "tr")["message"]; ok {
		t.Fatalf("message after {}: %v", got)
	}
}

func TestAppStoreSweep(t *testing.T) {
	h, f := newUpdatesHarness(t)
	at, broken := newAppTeam(t, h, false), newAppTeam(t, h, false)
	f.set("401", storeApp{id: 401, version: "2.0", os: "17.0", slug: "a"})
	f.set("402", storeApp{id: 402, version: "5.0", slug: "b"})
	broken.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": "https://apps.apple.com/app/id402"}})
	at.setUpdates(t, map[string]any{
		"message": map[string]any{"en": "Update", "tr": "Güncelle"},
		"ios":     map[string]any{"app_store_url": "https://apps.apple.com/app/id401", "minimum_version": "2.0"},
	})
	cs := at.session(h, "sweep")
	ws, _, err := dialContactWith(h, cs.token, http.Header{"Accept-Language": {"tr"}}, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	frame := func() map[string]any {
		t.Helper()
		m := ws.nextNot("presence")
		var data map[string]any
		if err := json.Unmarshal(m.Data, &data); err != nil || m.Type != "inbox.updated" {
			t.Fatalf("frame %s %s: %v", m.Type, m.Data, err)
		}
		return data["app_update"].(map[string]any)
	}
	row := func() (checked time.Time, rest string) {
		t.Helper()
		if err := h.st.Pool.QueryRow(context.Background(), "SELECT ios_checked_at, (to_jsonb(s) - 'ios_checked_at')::text FROM app_update_settings s WHERE workspace_id = $1", at.ws).Scan(&checked, &rest); err != nil {
			t.Fatal(err)
		}
		return checked, rest
	}

	h.clock.Advance(5 * time.Hour)
	h.sweepAppStore()
	if n := f.count("401:us"); n != 1 {
		t.Fatalf("%d lookups before 6 hours", n)
	}
	checked, rest := row()
	events := h.count("SELECT count(*) FROM events WHERE workspace_id = $1", at.ws)
	h.clock.Advance(time.Hour)
	f.set("402", storeApp{status: http.StatusForbidden})
	h.sweepAppStore()
	later, same := row()
	if f.count("401:us") != 2 || !later.After(checked) || same != rest {
		t.Fatalf("an unchanged answer wrote more than checked_at: %v %v\n%s\n%s", checked, later, rest, same)
	}
	if ios := part(broken.updates(t), "ios"); ios["latest_version"] != "5.0" || !strings.Contains(ios["last_error"].(string), "403") {
		t.Fatalf("a failed lookup: %v", ios)
	}

	h.clock.Advance(6 * time.Hour)
	f.set("401", storeApp{id: 401, version: "2.1", os: "18.0", slug: "a"})
	h.sweepAppStore()
	want := map[string]any{"prompt": true, "message": "Güncelle", "ios": map[string]any{
		"latest_version": "2.1", "minimum_version": "2.0", "minimum_os_version": "18.0", "store_url": "https://apps.apple.com/us/app/a/id401"}}
	if got := frame(); !reflect.DeepEqual(got, want) {
		t.Fatalf("the first frame must be the new version: %v", got)
	}
	if n := h.count("SELECT count(*) FROM events WHERE workspace_id = $1", at.ws); n != events {
		t.Fatalf("%d stored events, had %d", n, events)
	}

	h.clock.Advance(6 * time.Hour)
	f.set("401", storeApp{id: 401, version: "1.9", os: "18.0", slug: "a"})
	h.sweepAppStore()
	if ios := part(frame(), "ios"); ios["latest_version"] != "1.9" || ios["minimum_version"] != nil {
		t.Fatalf("a version that dropped below the minimum: %v", ios)
	}
	if ios := part(at.updates(t), "ios"); ios["minimum_version"] != "2.0" {
		t.Fatalf("the member's minimum: %v", ios)
	}
	at.setUpdates(t, map[string]any{"prompt": false})
	if got := frame(); got["prompt"] != false {
		t.Fatalf("another setting with a dropped version: %v", got)
	}

	h.clock.Advance(6 * time.Hour)
	f.set("403", storeApp{id: 403, version: "7.0", slug: "c"})
	var once sync.Once
	f.set("401", storeApp{id: 401, version: "9.9", slug: "a", onLookup: func() {
		once.Do(func() {
			at.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": "https://apps.apple.com/app/id403"}})
		})
	}})
	h.sweepAppStore()
	if ios := part(at.updates(t), "ios"); ios["latest_version"] != "7.0" {
		t.Fatalf("an answer about the app named before overwrote the new one: %v", ios)
	}
}

func TestAppStoreLookupLimit(t *testing.T) {
	h, f := newUpdatesHarness(t)
	at := newAppTeam(t, h, false)
	for i := range 5 {
		id := 501 + i
		f.set(fmt.Sprint(id), storeApp{id: int64(id), version: "1.0", slug: "a"})
	}
	save := func(id int) map[string]any {
		t.Helper()
		return part(at.setUpdates(t, map[string]any{"ios": map[string]any{"app_store_url": fmt.Sprintf("https://apps.apple.com/app/id%d", id)}}), "ios")
	}
	for id := 501; id <= 503; id++ {
		if ios := save(id); ios["latest_version"] != "1.0" {
			t.Fatalf("%d: %v", id, ios)
		}
	}
	if ios := save(504); ios["latest_version"] != nil || ios["checked_at"] != nil || ios["last_error"] == nil || f.count("504:us") != 0 {
		t.Fatalf("over the limit: %v", ios)
	}
	at.owner.expectProblem(http.StatusTooManyRequests, "rate_limited", "PATCH", "/v1/channels/"+at.channel,
		updatesPatch(map[string]any{"ios": map[string]any{"app_store_url": "https://apps.apple.com/app/id505", "minimum_version": "1.0"}}))
	h.sweepAppStore()
	if ios := part(at.updates(t), "ios"); ios["latest_version"] != "1.0" || ios["last_error"] != nil || f.count("504:us") != 1 {
		t.Fatalf("after the sweep: %v", ios)
	}
}

func TestAppUpdatesMCP(t *testing.T) {
	h, f := newUpdatesHarness(t)
	tm := newTeam(t, h)
	f.set("601", storeApp{id: 601, version: "4.2", slug: "m"})
	cs := h.mcpSession(h.oauthToken(tm.owner, tm.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read", "inboxes:manage"}))
	ch, errText := callTool(t, cs, "create_app_channel", map[string]any{"inbox_id": tm.inbox, "name": "Mobile", "updates": map[string]any{
		"message": map[string]any{"en": "New"}, "ios": map[string]any{"app_store_url": "https://apps.apple.com/app/id601"},
	}})
	if errText != "" {
		t.Fatal(errText)
	}
	up := ch["updates"].(map[string]any)
	if up["prompt"] != true || part(up, "ios")["latest_version"] != "4.2" || part(up, "message")["en"] != "New" {
		t.Fatalf("created: %v", up)
	}
	args := map[string]any{"channel_id": ch["id"], "updates": map[string]any{"message": map[string]any{}, "android": map[string]any{"latest_version": "4.0", "minimum_version": "3.0"}}}
	ch, errText = callTool(t, cs, "update_app_channel", args)
	if errText != "" {
		t.Fatal(errText)
	}
	up = ch["updates"].(map[string]any)
	if len(part(up, "message")) != 0 || part(up, "android")["minimum_version"] != "3.0" || part(up, "ios")["latest_version"] != "4.2" {
		t.Fatalf("updated: %v", up)
	}
	state, errText := callTool(t, cs, "get_setup_state", map[string]any{})
	if errText != "" {
		t.Fatal(errText)
	}
	found := false
	for _, in := range state["inboxes"].([]any) {
		for _, c := range in.(map[string]any)["channels"].([]any) {
			if c := c.(map[string]any); c["id"] == ch["id"] {
				found = reflect.DeepEqual(c["updates"], ch["updates"])
			}
		}
	}
	if !found {
		t.Fatalf("setup state: %v", state["inboxes"])
	}
	args["updates"] = map[string]any{"ios": map[string]any{"minimum_version": "5"}}
	if _, errText = callTool(t, cs, "update_app_channel", args); !strings.Contains(errText, "minimum_above_latest") {
		t.Fatalf("minimum above the store: %q", errText)
	}
}
