package pushrelay

import (
	"bytes"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/apppush"
	"github.com/productdevbook/yuva/api/internal/config"
)

const (
	testBundle = "app.example.yuva"
	testDevice = "0198c0de-0000-7000-8000-000000000001"
)

var testPayload = base64.StdEncoding.EncodeToString(bytes.Repeat([]byte("sealed for one device "), 8))

type sent struct {
	service string
	token   string
	header  http.Header
	body    map[string]any
}

type upstream struct {
	srv  *httptest.Server
	mu   sync.Mutex
	sent []sent
}

func validJWT(tok string, iss string, verify func(digest, sig []byte) bool) bool {
	parts := strings.Split(tok, ".")
	if len(parts) != 3 {
		return false
	}
	var claims map[string]any
	raw, _ := base64.RawURLEncoding.DecodeString(parts[1])
	_ = json.Unmarshal(raw, &claims)
	sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	return claims["iss"] == iss && verify(digest[:], sig)
}

func newUpstream(t *testing.T, apns *ecdsa.PublicKey, fcm *rsa.PublicKey) *upstream {
	u := &upstream{}
	refuse := func(w http.ResponseWriter, status int, body string) {
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}
	record := func(service, token string, r *http.Request, body map[string]any) {
		u.mu.Lock()
		defer u.mu.Unlock()
		u.sent = append(u.sent, sent{service, token, r.Header.Clone(), body})
	}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /{environment}/3/device/{token}", func(w http.ResponseWriter, r *http.Request) {
		ok := validJWT(strings.TrimPrefix(r.Header.Get("Authorization"), "bearer "), "TEAM123456", func(digest, sig []byte) bool {
			return len(sig) == 64 && ecdsa.Verify(apns, digest, new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:]))
		})
		switch token := r.PathValue("token"); {
		case !ok:
			refuse(w, http.StatusForbidden, `{"reason":"InvalidProviderToken"}`)
		case token == "ios-gone":
			refuse(w, http.StatusGone, `{"reason":"Unregistered"}`)
		case token == "ios-bad":
			refuse(w, http.StatusBadRequest, `{"reason":"BadDeviceToken"}`)
		case token == "ios-busy":
			refuse(w, http.StatusServiceUnavailable, `{"reason":"ServiceUnavailable"}`)
		default:
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			record("apns "+r.PathValue("environment"), token, r, body)
		}
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		if !validJWT(r.FormValue("assertion"), "push@yuva-test.iam.gserviceaccount.com", func(digest, sig []byte) bool {
			return rsa.VerifyPKCS1v15(fcm, crypto.SHA256, digest, sig) == nil
		}) {
			refuse(w, http.StatusBadRequest, `{"error":"invalid_grant"}`)
			return
		}
		_, _ = w.Write([]byte(`{"access_token":"fcm-access","expires_in":3600}`))
	})
	mux.HandleFunc("POST /v1/projects/yuva-test/messages:send", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		message, _ := body["message"].(map[string]any)
		switch token, _ := message["token"].(string); {
		case r.Header.Get("Authorization") != "Bearer fcm-access":
			refuse(w, http.StatusUnauthorized, `{}`)
		case token == "android-gone":
			refuse(w, http.StatusNotFound, `{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}`)
		case token == "android-other-project":
			refuse(w, http.StatusForbidden, `{"error":{"status":"PERMISSION_DENIED","details":[{"errorCode":"SENDER_ID_MISMATCH"}]}}`)
		case token == "android-busy":
			refuse(w, http.StatusTooManyRequests, `{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"errorCode":"QUOTA_EXCEEDED"}]}}`)
		default:
			record("fcm", token, r, message)
		}
	})
	u.srv = httptest.NewUnstartedServer(mux)
	u.srv.EnableHTTP2 = true
	u.srv.StartTLS()
	t.Cleanup(u.srv.Close)
	return u
}

func (u *upstream) take() []sent {
	u.mu.Lock()
	defer u.mu.Unlock()
	out := u.sent
	u.sent = nil
	return out
}

type relayTest struct {
	t       *testing.T
	relay   *Relay
	handler http.Handler
	up      *upstream
	logs    *bytes.Buffer
	now     time.Time
}

func pemKey(t *testing.T, key any) string {
	t.Helper()
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
}

func newRelayTest(t *testing.T, change func(c *config.Relay)) *relayTest {
	t.Helper()
	ec, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	rk, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(map[string]string{
		"type": "service_account", "project_id": "yuva-test", "private_key_id": "k1",
		"private_key": pemKey(t, rk), "client_email": "push@yuva-test.iam.gserviceaccount.com",
	})
	sa, err := apppush.ParseServiceAccount(raw)
	if err != nil {
		t.Fatal(err)
	}
	cfg := config.Relay{
		Secret: []byte("a relay secret for tests, 32 long"),
		APNs:   &apppush.APNs{KeyID: "KEY1234567", TeamID: "TEAM123456", BundleID: testBundle, Key: ec},
		FCM:    sa,
	}
	if change != nil {
		change(&cfg)
	}
	rt := &relayTest{t: t, up: newUpstream(t, &ec.PublicKey, &rk.PublicKey), logs: &bytes.Buffer{}, now: time.Now()}
	clock := func() time.Time { return rt.now }
	base := rt.up.srv.URL
	rt.relay = New(Deps{
		Config: cfg, Log: slog.New(slog.NewJSONHandler(rt.logs, nil)), Now: clock,
		Push: &apppush.Client{
			HTTP: rt.up.srv.Client(), Now: clock, APNsProduction: base + "/production", APNsSandbox: base + "/sandbox",
			FCM: base, TokenURL: base + "/token",
		},
	})
	rt.handler = rt.relay.Handler()
	return rt
}

func (rt *relayTest) do(path, key, body string, header http.Header) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", path, strings.NewReader(body))
	for k, v := range header {
		req.Header[k] = v
	}
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	w := httptest.NewRecorder()
	rt.handler.ServeHTTP(w, req)
	return w
}

func (rt *relayTest) server() (id, key string) {
	rt.t.Helper()
	w := rt.do("/v1/servers", "", "", nil)
	var got map[string]string
	if w.Code != http.StatusCreated || json.Unmarshal(w.Body.Bytes(), &got) != nil || len(got) != 2 || got["server_id"] == "" || got["key"] == "" {
		rt.t.Fatalf("POST /v1/servers: %d %s", w.Code, w.Body)
	}
	return got["server_id"], got["key"]
}

func push(change map[string]any) string {
	m := map[string]any{
		"platform": "ios", "environment": "production", "app_id": testBundle, "token": "ios-1", "device_id": testDevice,
		"payload": testPayload, "collapse_id": "conversation-1", "urgency": "high", "ttl": 3600,
	}
	for k, v := range change {
		if v == nil {
			delete(m, k)
			continue
		}
		m[k] = v
	}
	b, _ := json.Marshal(m)
	return string(b)
}

func android(token string) map[string]any {
	return map[string]any{"platform": "android", "app_id": "app.example.android", "token": token}
}

func (rt *relayTest) problem(w *httptest.ResponseRecorder, status int, code, detail string) {
	rt.t.Helper()
	var p struct {
		Type, Title, Code, Detail string
		Status                    int
	}
	_ = json.Unmarshal(w.Body.Bytes(), &p)
	if w.Code != status || p.Status != status || p.Code != code || (detail != "" && p.Detail != detail) ||
		p.Type != "about:blank" || p.Title != http.StatusText(status) || w.Header().Get("Content-Type") != "application/problem+json" {
		rt.t.Fatalf("got %d %s, want %d %s %q", w.Code, w.Body, status, code, detail)
	}
}

func (rt *relayTest) ok(w *httptest.ResponseRecorder) {
	rt.t.Helper()
	if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != "{}" {
		rt.t.Fatalf("got %d %s, want 200 {}", w.Code, w.Body)
	}
}

func TestDelivery(t *testing.T) {
	rt := newRelayTest(t, nil)
	id, key := rt.server()
	collapse := collapseID(uuid.MustParse(id), "conversation-1")

	rt.ok(rt.do("/v1/push", key, push(map[string]any{"title": "visible", "body": "visible"}), nil))
	rt.ok(rt.do("/v1/push", key, push(map[string]any{"environment": "sandbox", "urgency": "normal", "ttl": 0, "collapse_id": nil}), nil))
	got := rt.up.take()
	if len(got) != 2 || got[0].service != "apns production" || got[1].service != "apns sandbox" || got[0].token != "ios-1" {
		t.Fatalf("sent %+v", got)
	}
	want := map[string]any{
		"aps": map[string]any{"alert": map[string]any{"loc-key": "push_fallback"}, "sound": "default", "mutable-content": 1.0},
		"y":   testPayload,
		"d":   testDevice,
	}
	for _, s := range got {
		if !reflect.DeepEqual(s.body, want) {
			t.Fatalf("APNs body %v, want %v", s.body, want)
		}
	}
	for name, values := range map[string][2]string{
		"Apns-Topic":       {testBundle, testBundle},
		"Apns-Push-Type":   {"alert", "alert"},
		"Apns-Priority":    {"10", "5"},
		"Apns-Expiration":  {strconv.FormatInt(rt.now.Add(time.Hour).Unix(), 10), "0"},
		"Apns-Collapse-Id": {collapse, ""},
	} {
		if a, b := got[0].header.Get(name), got[1].header.Get(name); a != values[0] || b != values[1] {
			t.Errorf("%s: %q and %q, want %q", name, a, b, values)
		}
	}

	rt.ok(rt.do("/v1/push", key, push(android("android-1")), nil))
	normal := android("android-1")
	normal["urgency"], normal["collapse_id"] = "normal", nil
	rt.ok(rt.do("/v1/push", key, push(normal), nil))
	got = rt.up.take()
	data := map[string]any{"y": testPayload, "d": testDevice}
	for i, options := range []map[string]any{
		{"priority": "HIGH", "ttl": "3600s", "collapse_key": collapse},
		{"priority": "NORMAL", "ttl": "3600s"},
	} {
		if want := map[string]any{"token": "android-1", "data": data, "android": options}; len(got) != 2 || !reflect.DeepEqual(got[i].body, want) {
			t.Fatalf("FCM message %d: %+v, want %v", i, got, want)
		}
	}
}

func TestServersDoNotReplaceEachOther(t *testing.T) {
	rt := newRelayTest(t, nil)
	_, first := rt.server()
	_, second := rt.server()
	longest := strings.Repeat("c", 64)
	for name, sentID := range map[string]func(change map[string]any, key string) string{
		"APNs": func(change map[string]any, key string) string {
			rt.ok(rt.do("/v1/push", key, push(change), nil))
			return rt.up.take()[0].header.Get("Apns-Collapse-Id")
		},
		"FCM": func(change map[string]any, key string) string {
			message := android("android-1")
			message["collapse_id"] = change["collapse_id"]
			rt.ok(rt.do("/v1/push", key, push(message), nil))
			got, _ := rt.up.take()[0].body["android"].(map[string]any)["collapse_key"].(string)
			return got
		},
	} {
		same, other := map[string]any{"collapse_id": longest}, map[string]any{"collapse_id": "conversation-2"}
		id := sentID(same, first)
		if id == "" || len(id) > 64 || id == longest {
			t.Errorf("%s: collapse id %q", name, id)
		}
		if again := sentID(same, first); again != id {
			t.Errorf("%s: one server's id became %q, then %q", name, id, again)
		}
		if sentID(same, second) == id || sentID(other, first) == id {
			t.Errorf("%s: another server or conversation has the same collapse id", name)
		}
	}
}

func TestKeys(t *testing.T) {
	first := newRelayTest(t, nil)
	id, key := first.server()
	otherID, otherKey := first.server()
	if id == otherID {
		t.Fatal("two servers share an id")
	}
	_, signature, _ := strings.Cut(otherKey, ".")
	for name, bad := range map[string]string{
		"none":                       "",
		"not a key":                  "secret",
		"no signature":               keyPrefix + id,
		"another server's signature": keyPrefix + id + "." + signature,
		"another spelling of the id": strings.Replace(key, id, "urn:uuid:"+id, 1),
	} {
		t.Run(name, func(t *testing.T) {
			first.problem(first.do("/v1/push", bad, push(nil), nil), http.StatusUnauthorized, "invalid_key", "unknown relay key")
		})
	}
	first.ok(first.do("/v1/push", key, push(nil), nil))

	newRelayTest(t, func(c *config.Relay) { c.Secret = []byte("another relay secret, also 32 long") }).
		expectUnknown(key)

	blocking := newRelayTest(t, func(c *config.Relay) { c.Blocked = []uuid.UUID{uuid.MustParse(id)} })
	blocking.problem(blocking.do("/v1/push", key, push(nil), nil), http.StatusForbidden, "server_blocked", "this server is blocked")
	blocking.ok(blocking.do("/v1/push", otherKey, push(nil), nil))
	if n := len(blocking.up.take()); n != 1 {
		t.Fatalf("%d pushes sent, want 1", n)
	}
}

func (rt *relayTest) expectUnknown(key string) {
	rt.t.Helper()
	rt.problem(rt.do("/v1/push", key, push(nil), nil), http.StatusUnauthorized, "invalid_key", "unknown relay key")
}

func TestValidation(t *testing.T) {
	rt := newRelayTest(t, nil)
	_, key := rt.server()
	for _, c := range []struct {
		change map[string]any
		detail string
	}{
		{map[string]any{"platform": "web"}, "platform must be ios or android"},
		{map[string]any{"environment": nil}, "environment must be production or sandbox"},
		{map[string]any{"token": ""}, "token must be 1 to 1024 characters"},
		{map[string]any{"token": strings.Repeat("a", 1025)}, "token must be 1 to 1024 characters"},
		{map[string]any{"app_id": nil}, "app_id must be 1 to 155 characters"},
		{map[string]any{"urgency": "low"}, "urgency must be normal or high"},
		{map[string]any{"ttl": nil}, "ttl must be 0 to 2419200 seconds"},
		{map[string]any{"ttl": -1}, "ttl must be 0 to 2419200 seconds"},
		{map[string]any{"collapse_id": strings.Repeat("a", 65)}, "collapse_id must be at most 64 printable ASCII characters without spaces"},
		{map[string]any{"collapse_id": "a\nb"}, "collapse_id must be at most 64 printable ASCII characters without spaces"},
		{map[string]any{"device_id": "phone"}, "device_id must be a UUID"},
		{map[string]any{"payload": nil}, "payload must be base64"},
		{map[string]any{"payload": "Hello, you have a message"}, "payload must be base64"},
	} {
		rt.problem(rt.do("/v1/push", key, push(c.change), nil), http.StatusBadRequest, "validation_failed", c.detail)
	}
	rt.problem(rt.do("/v1/push", key, "{", nil), http.StatusBadRequest, "validation_failed", "")

	const tooLarge = "payload is larger than 3500 characters"
	rt.ok(rt.do("/v1/push", key, push(map[string]any{"payload": strings.Repeat("A", 3500)}), nil))
	rt.problem(rt.do("/v1/push", key, push(map[string]any{"payload": strings.Repeat("A", 3504)}), nil), http.StatusRequestEntityTooLarge, "payload_too_large", tooLarge)
	rt.problem(rt.do("/v1/push", key, push(map[string]any{"payload": strings.Repeat("A", 40_000)}), nil), http.StatusRequestEntityTooLarge, "payload_too_large", tooLarge)
	if n := len(rt.up.take()); n != 1 {
		t.Fatalf("%d pushes sent, want 1", n)
	}
	rt.problem(rt.do("/v1/nothing", key, "", nil), http.StatusNotFound, "not_found", "")
}

func TestOnlyServedApps(t *testing.T) {
	const detail = "this relay does not send to this app"
	rt := newRelayTest(t, nil)
	_, key := rt.server()
	rt.problem(rt.do("/v1/push", key, push(map[string]any{"app_id": "app.example.other"}), nil), http.StatusUnprocessableEntity, "app_not_served", detail)
	rt.problem(rt.do("/v1/push", key, push(android("android-other-project")), nil), http.StatusUnprocessableEntity, "app_not_served", detail)

	noAndroid := newRelayTest(t, func(c *config.Relay) { c.FCM = nil })
	noAndroid.problem(noAndroid.do("/v1/push", key, push(android("android-1")), nil), http.StatusUnprocessableEntity, "app_not_served", detail)
	noIOS := newRelayTest(t, func(c *config.Relay) { c.APNs = nil })
	noIOS.problem(noIOS.do("/v1/push", key, push(nil), nil), http.StatusUnprocessableEntity, "app_not_served", detail)
}

func TestUpstreamAnswers(t *testing.T) {
	const (
		gone = "the device token is no longer valid"
		busy = "APNs or FCM did not accept the message; try again"
	)
	rt := newRelayTest(t, nil)
	_, key := rt.server()
	ios := func(token, environment string) *httptest.ResponseRecorder {
		return rt.do("/v1/push", key, push(map[string]any{"token": token, "environment": environment}), nil)
	}
	rt.problem(ios("ios-gone", "production"), http.StatusGone, "token_gone", gone)
	rt.problem(ios("ios-busy", "production"), http.StatusBadGateway, "upstream_unavailable", busy)
	rt.problem(rt.do("/v1/push", key, push(android("android-gone")), nil), http.StatusGone, "token_gone", gone)
	rt.problem(rt.do("/v1/push", key, push(android("android-busy")), nil), http.StatusBadGateway, "upstream_unavailable", busy)

	rt.problem(ios("ios-bad", "production"), http.StatusBadGateway, "upstream_unavailable", busy)
	rt.ok(ios("ios-1", "production"))
	rt.problem(ios("ios-bad", "production"), http.StatusGone, "token_gone", gone)
	rt.problem(ios("ios-bad", "sandbox"), http.StatusBadGateway, "upstream_unavailable", busy)
}

func TestLimits(t *testing.T) {
	limited := func(rt *relayTest, w *httptest.ResponseRecorder, retryAfter string) {
		rt.t.Helper()
		rt.problem(w, http.StatusTooManyRequests, "rate_limited", "")
		if got := w.Header().Get("Retry-After"); got != retryAfter {
			rt.t.Fatalf("Retry-After %q, want %q", got, retryAfter)
		}
	}

	t.Run("servers per address", func(t *testing.T) {
		rt := newRelayTest(t, func(c *config.Relay) {
			c.ClientIPHeader, c.TrustedProxies = "X-Forwarded-For", []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24")}
		})
		from := func(ip string) *httptest.ResponseRecorder {
			return rt.do("/v1/servers", "", "", http.Header{"X-Forwarded-For": {"203.0.113.250, " + ip}})
		}
		for i := range 10 {
			if w := from("2001:db8::" + strconv.Itoa(i+1)); w.Code != http.StatusCreated {
				t.Fatalf("key %d: %d %s", i+1, w.Code, w.Body)
			}
		}
		limited(rt, from("2001:db8::ffff"), "86400")
		if w := from("203.0.113.7"); w.Code != http.StatusCreated {
			t.Fatalf("another address: %d %s", w.Code, w.Body)
		}
		rt.now = rt.now.Add(24 * time.Hour)
		if w := from("2001:db8::1"); w.Code != http.StatusCreated {
			t.Fatalf("the next day: %d %s", w.Code, w.Body)
		}
	})

	t.Run("forwarded addresses with a port", func(t *testing.T) {
		for name, address := range map[string]func(i int) string{
			"IPv4":             func(i int) string { return "203.0.113.7:" + strconv.Itoa(40_000+i) },
			"IPv6":             func(i int) string { return "[2001:db8::" + strconv.Itoa(i+1) + "]:" + strconv.Itoa(40_000+i) },
			"IPv6 in brackets": func(i int) string { return "[2001:db8::" + strconv.Itoa(i+1) + "]" },
			"behind a proxy":   func(i int) string { return "203.0.113.7:" + strconv.Itoa(40_000+i) + ", 192.0.2.9:443" },
			"unreadable":       func(i int) string { return "client-" + strconv.Itoa(i) },
		} {
			rt := newRelayTest(t, func(c *config.Relay) {
				c.ClientIPHeader, c.TrustedProxies = "X-Forwarded-For", []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24")}
			})
			from := func(ip string) *httptest.ResponseRecorder {
				return rt.do("/v1/servers", "", "", http.Header{"X-Forwarded-For": {ip}})
			}
			for i := range 10 {
				if w := from(address(i)); w.Code != http.StatusCreated {
					t.Fatalf("%s, key %d: %d %s", name, i+1, w.Code, w.Body)
				}
			}
			limited(rt, from(address(10)), "86400")
			if w := from("198.51.100.1:40000, 192.0.2.9:443"); w.Code != http.StatusCreated {
				t.Fatalf("%s, another address: %d %s", name, w.Code, w.Body)
			}
		}
	})

	t.Run("requests per server", func(t *testing.T) {
		rt := newRelayTest(t, nil)
		id, key := rt.server()
		_, other := rt.server()
		for range 600 {
			rt.problem(rt.do("/v1/push", key, "{", nil), http.StatusBadRequest, "validation_failed", "")
		}
		limited(rt, rt.do("/v1/push", key, push(nil), nil), "60")
		rt.ok(rt.do("/v1/push", other, push(nil), nil))
		rt.now = rt.now.Add(time.Minute)
		rt.ok(rt.do("/v1/push", key, push(nil), nil))

		server := uuid.MustParse(id)
		for range 100_000 - 601 - 1 {
			rt.relay.serverDay.count(string(server[:]), rt.now)
		}
		rt.ok(rt.do("/v1/push", key, push(nil), nil))
		limited(rt, rt.do("/v1/push", key, push(nil), nil), strconv.Itoa(24*60*60-60))
	})

	t.Run("pushes per device", func(t *testing.T) {
		rt := newRelayTest(t, nil)
		var keys []string
		for range 5 {
			_, key := rt.server()
			keys = append(keys, key)
		}
		for _, key := range keys[:4] {
			for range 60 {
				rt.ok(rt.do("/v1/push", key, push(nil), nil))
			}
			limited(rt, rt.do("/v1/push", key, push(nil), nil), "60")
			rt.ok(rt.do("/v1/push", key, push(map[string]any{"token": "ios-2"}), nil))
		}
		limited(rt, rt.do("/v1/push", keys[4], push(nil), nil), "60")
		rt.ok(rt.do("/v1/push", keys[4], push(map[string]any{"token": "ios-2"}), nil))
		rt.now = rt.now.Add(time.Minute)
		rt.ok(rt.do("/v1/push", keys[4], push(nil), nil))
	})

	t.Run("a flood of keys is bounded and locks nobody out", func(t *testing.T) {
		w := &windows{lim: limit{1, time.Minute}}
		now := time.Now()
		for i := range maxWindows + 10 {
			key := strconv.Itoa(i)
			if w.wait(key, now) > 0 {
				t.Fatalf("key %d refused", i)
			}
			w.count(key, now)
		}
		if len(w.m) != maxWindows {
			t.Fatalf("%d windows kept, want %d", len(w.m), maxWindows)
		}
	})
}

func TestLogNamesServers(t *testing.T) {
	rt := newRelayTest(t, nil)
	expect := func(want ...map[string]any) {
		t.Helper()
		var got []map[string]any
		for line := range strings.Lines(rt.logs.String()) {
			var entry map[string]any
			if err := json.Unmarshal([]byte(line), &entry); err != nil {
				t.Fatal(err)
			}
			delete(entry, "time")
			got = append(got, entry)
		}
		rt.logs.Reset()
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("logged %v, want %v", got, want)
		}
	}
	given := func(id string) map[string]any {
		return map[string]any{"level": "INFO", "msg": "relay key given out", "server_id": id}
	}
	reached := func(id, limit string) map[string]any {
		return map[string]any{"level": "WARN", "msg": "push limit reached", "server_id": id, "limit": limit}
	}
	send := func(key, body string, times int) {
		for range times {
			rt.do("/v1/push", key, body, nil)
		}
	}

	var ids, keys []string
	for range 6 {
		id, key := rt.server()
		ids, keys = append(ids, id), append(keys, key)
		expect(given(id))
	}

	send(keys[0], push(nil), 60)
	expect()
	send(keys[0], push(nil), 5)
	expect(reached(ids[0], "device per server"))
	send(keys[0], "{", 600)
	expect()
	rt.now = rt.now.Add(time.Minute)
	send(keys[0], "{", 605)
	expect(reached(ids[0], "server per minute"))

	for _, key := range keys[1:5] {
		send(key, push(nil), 60)
	}
	expect()
	send(keys[5], push(nil), 5)
	expect(reached(ids[5], "device from all servers"))

	server := uuid.MustParse(ids[5])
	rt.now = rt.now.Add(time.Minute)
	for range 100_000 {
		rt.relay.serverDay.count(string(server[:]), rt.now)
	}
	send(keys[5], push(nil), 5)
	expect(reached(ids[5], "server per day"))
}

func TestLogsHoldNoPayloadOrToken(t *testing.T) {
	rt := newRelayTest(t, nil)
	_, key := rt.server()
	tokens := []string{"ios-1", "ios-gone", "ios-bad", "ios-busy", "android-1", "android-gone", "android-busy", "android-other-project"}
	all := func() {
		for _, token := range tokens {
			change := map[string]any{"token": token}
			if strings.HasPrefix(token, "android") {
				change = android(token)
			}
			rt.do("/v1/push", key, push(change), nil)
			change["payload"] = testPayload + "!"
			rt.do("/v1/push", key, push(change), nil)
		}
	}
	all()
	rt.up.srv.CloseClientConnections()
	rt.up.srv.Close()
	all()
	logs := rt.logs.String()
	if !strings.Contains(logs, "APNs answered 503 ServiceUnavailable") || strings.Count(logs, "push not accepted") < len(tokens) {
		t.Fatalf("failures are not logged:\n%s", logs)
	}
	for _, secret := range append(tokens, testPayload, testDevice, key, "conversation-1", "fcm-access", "192.0.2.1") {
		if strings.Contains(logs, secret) {
			t.Errorf("the log holds %q:\n%s", secret, logs)
		}
	}
}
