package api_test

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
)

type relayDelivery struct {
	path    string
	message map[string]any
	payload map[string]any
	size    int
}

// memberPhone is a member app and the device it registered.
type memberPhone struct {
	app       *client
	id, token string
	key       []byte
}

// fakeRelay is the push relay: it gives keys to servers, checks them, and opens each payload with the
// key the device made.
type fakeRelay struct {
	t      *testing.T
	srv    *httptest.Server
	prefix string

	mu       sync.Mutex
	phones   map[string]*memberPhone
	status   map[string]int
	servers  int
	key      string
	serverUp bool
	// wait is the Retry-After of refusals; giving runs while a server waits for its key.
	wait   string
	giving func()
	got    []relayDelivery
}

var relayCodes = map[int]string{
	http.StatusBadRequest: "validation_failed", http.StatusUnauthorized: "invalid_key", http.StatusForbidden: "server_blocked",
	http.StatusGone: "token_gone", http.StatusRequestEntityTooLarge: "payload_too_large", http.StatusUnprocessableEntity: "app_not_served",
	http.StatusTooManyRequests: "rate_limited", http.StatusBadGateway: "upstream_unavailable", http.StatusServiceUnavailable: "a code of its own",
}

func newFakeRelay(t *testing.T) *fakeRelay {
	f := &fakeRelay{t: t, prefix: "/" + unique("relay"), phones: map[string]*memberPhone{}, status: map[string]int{}, serverUp: true}
	f.srv = httptest.NewTLSServer(http.HandlerFunc(f.serve))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeRelay) url() string { return f.srv.URL + f.prefix }

func (f *fakeRelay) serve(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	f.mu.Lock()
	defer f.mu.Unlock()
	answer := func(status int, v any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(v)
	}
	refuse := func(status int, code string) {
		if f.wait != "" {
			w.Header().Set("Retry-After", f.wait)
		}
		answer(status, map[string]any{"code": code, "detail": "you sent " + r.Header.Get("Authorization") + " " + string(body)})
	}
	if r.Method != http.MethodPost {
		f.t.Errorf("%s %s", r.Method, r.URL.Path)
	}
	switch strings.TrimPrefix(r.URL.Path, f.prefix) {
	case "/v1/servers":
		if !f.serverUp {
			refuse(http.StatusBadGateway, "upstream_unavailable")
			return
		}
		if f.giving != nil {
			f.giving()
		}
		f.servers++
		f.key = fmt.Sprintf("key-%d-%s", f.servers, unique("k"))
		answer(http.StatusCreated, map[string]any{"server_id": fmt.Sprintf("server-%d", f.servers), "key": f.key})
	case "/v1/push":
		if f.key == "" || r.Header.Get("Authorization") != "Bearer "+f.key {
			refuse(http.StatusUnauthorized, "invalid_key")
			return
		}
		var m map[string]any
		if err := json.Unmarshal(body, &m); err != nil {
			f.t.Errorf("push %q: %v", body, err)
			refuse(http.StatusBadRequest, "validation_failed")
			return
		}
		token, _ := m["token"].(string)
		p := f.phones[token]
		if p == nil {
			refuse(http.StatusGone, "token_gone")
			return
		}
		plain, err := p.open(m)
		if err != nil {
			f.t.Errorf("payload does not open: %v", err)
			refuse(http.StatusBadRequest, "validation_failed")
			return
		}
		d := relayDelivery{path: r.URL.Path, message: m, size: len(plain)}
		if err := json.Unmarshal(plain, &d.payload); err != nil {
			f.t.Errorf("payload %q: %v", plain, err)
		}
		f.got = append(f.got, d)
		if s := f.status[token]; s != 0 {
			refuse(s, relayCodes[s])
			return
		}
		answer(http.StatusOK, map[string]any{})
	default:
		f.t.Errorf("unknown path %s", r.URL.Path)
		refuse(http.StatusNotFound, "not_found")
	}
}

func (p *memberPhone) open(m map[string]any) ([]byte, error) {
	sealed, err := base64.StdEncoding.DecodeString(m["payload"].(string))
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(p.key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(sealed) < 12 {
		return nil, fmt.Errorf("%d bytes", len(sealed))
	}
	return aead.Open(nil, sealed[:12], sealed[12:], []byte(m["device_id"].(string)))
}

func (f *fakeRelay) set(change func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change()
}

func (f *fakeRelay) answers(p *memberPhone, status int) {
	f.set(func() { f.status[p.token] = status })
}

func (f *fakeRelay) asked() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.servers
}

func (f *fakeRelay) take() []relayDelivery {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := f.got
	f.got = nil
	return out
}

func (p *memberPhone) body() map[string]any {
	return map[string]any{
		"platform": "ios", "environment": "production", "token": p.token, "app_id": "app.example.support",
		"key": base64.StdEncoding.EncodeToString(p.key),
	}
}

func (f *fakeRelay) phone(app *client) *memberPhone {
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	p := &memberPhone{app: app, token: unique("token"), key: key}
	f.set(func() { f.phones[p.token] = p })
	return p
}

// register signs member in to an app on a new phone, which registers for push.
func (f *fakeRelay) register(member *client, ws, name string) *memberPhone {
	member.h.t.Helper()
	app, _ := member.h.memberAppOn(member, ws, iosClient, name)
	p := f.phone(app)
	p.id = app.expect(http.StatusCreated, "POST", "/v1/me/devices", p.body()).str("id")
	return p
}

func (f *fakeRelay) told(p *memberPhone, got []relayDelivery, want ...string) []relayDelivery {
	f.t.Helper()
	var mine []relayDelivery
	var events []string
	for _, d := range got {
		if d.message["token"] == p.token {
			mine = append(mine, d)
			e, _ := d.payload["event"].(string)
			events = append(events, e)
		}
	}
	if fmt.Sprint(events) != fmt.Sprint(want) {
		f.t.Fatalf("device pushes %v, want %v", events, want)
	}
	return mine
}

// relayHarness is a server that pushes to member apps and has no VAPID keys.
func relayHarness(t *testing.T, more ...func(*api.Deps)) (*harness, *fakeRelay) {
	t.Helper()
	f := newFakeRelay(t)
	h := newHarnessWith(t, func(d *api.Deps) {
		f.deps(d)
		for _, m := range more {
			m(d)
		}
	})
	t.Cleanup(func() {
		_, _ = h.st.Pool.Exec(context.Background(), "DELETE FROM push_relay_keys WHERE relay_url = $1", f.url())
	})
	return h, f
}

func (f *fakeRelay) deps(d *api.Deps) {
	d.Push.Relay, d.Push.RelayClient = f.url(), f.srv.Client()
}

func (h *harness) runDevicePushes(ws string) (retries int) {
	h.t.Helper()
	for _, j := range h.jobs("push_device_send", ws) {
		var a api.DevicePushArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		retry, _, err := h.srv.SendDevicePush(context.Background(), a)
		if err != nil {
			h.t.Fatal(err)
		}
		if retry {
			retries++
		}
		h.dropJob(j.id)
	}
	return retries
}

func (h *harness) notifyDevices(ws string) {
	h.t.Helper()
	h.runNotifyOnly(ws)
	h.runDevicePushes(ws)
}

func myDevices(c *client) []map[string]any {
	c.h.t.Helper()
	var out []map[string]any
	for _, it := range c.expect(http.StatusOK, "GET", "/v1/me/devices", nil).body["items"].([]any) {
		out = append(out, it.(map[string]any))
	}
	return out
}

func TestMemberDeviceRegistration(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	if v := h.client().expect(http.StatusOK, "GET", "/v1/version", nil); mustMarshal(v.body["member_apps"]) != `{"api":1,"push":true}` {
		t.Fatalf("version: %s", v.raw)
	}
	app, _ := h.memberAppOn(tm.agent, tm.ws, iosClient, "Work phone")
	p := f.phone(app)

	for change, detail := range map[string]string{
		"platform=web":                       "platform must be ios or android",
		"environment=staging":                "environment must be production or sandbox",
		"token=":                             "token must be 1 to 1024 characters",
		"token=" + strings.Repeat("x", 1025): "token must be 1 to 1024 characters",
		"app_id=":                            "app_id must be 1 to 155 characters",
		"app_id=" + strings.Repeat("x", 156): "app_id must be 1 to 155 characters",
		"key=c2hvcnQ=":                       "key must be 32 bytes, base64",
		"key=not base64":                     "key must be 32 bytes, base64",
		"name=" + strings.Repeat("x", 101):   "name must be 1 to 100 characters",
	} {
		field, value, _ := strings.Cut(change, "=")
		body := p.body()
		body[field] = value
		r := app.expect(http.StatusBadRequest, "POST", "/v1/me/devices", body)
		if r.str("code") != "validation_failed" || r.str("detail") != detail {
			t.Errorf("%.40s: %s", change, r.raw)
		}
	}
	if r := tm.agent.expect(http.StatusForbidden, "POST", "/v1/me/devices", p.body()); r.str("code") != "member_app_required" || r.str("detail") != "only a member app registers a device" {
		t.Fatalf("a session registers: %s", r.raw)
	}
	tm.apiKey(h).expectProblem(http.StatusForbidden, "member_session_required", "POST", "/v1/me/devices", p.body())
	h.client().expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/me/devices", nil)

	first := app.expect(http.StatusCreated, "POST", "/v1/me/devices", p.body())
	p.id = first.str("id")
	if first.str("name") != "Work phone" || first.str("platform") != "ios" || first.str("app_id") != "app.example.support" || first.body["current"] != true {
		t.Fatalf("registered: %s", first.raw)
	}
	if strings.Contains(string(first.raw), p.token) || strings.Contains(string(first.raw), base64.StdEncoding.EncodeToString(p.key)) {
		t.Fatalf("the answer carries the token or the key: %s", first.raw)
	}
	if n := h.count("SELECT count(*) FROM member_devices WHERE workspace_id = $1 AND position($2::bytea IN key) > 0", tm.ws, p.key); n != 0 {
		t.Fatal("the key is stored in the clear")
	}

	p2 := f.phone(app)
	body := p2.body()
	body["name"] = " Mine "
	again := app.expect(http.StatusCreated, "POST", "/v1/me/devices", body)
	if again.str("id") != p.id || again.str("name") != "Mine" || len(myDevices(tm.agent)) != 1 {
		t.Fatalf("the same app registered twice: %s", again.raw)
	}
	if d := myDevices(tm.agent)[0]; d["current"] != false {
		t.Fatalf("a session's device: %v", d)
	}

	second, _ := h.memberAppOn(tm.owner, tm.ws, iosClient, "Same phone, other member")
	moved := second.expect(http.StatusCreated, "POST", "/v1/me/devices", p2.body()).str("id")
	if n := len(myDevices(tm.agent)); n != 0 || moved == p.id {
		t.Fatalf("the token stayed with the member who left the phone: %d", n)
	}
	elsewhere, _ := h.memberAppOn(other.owner, other.ws, iosClient, "Same phone, other workspace")
	elsewhere.expect(http.StatusCreated, "POST", "/v1/me/devices", p2.body())
	if len(myDevices(second)) != 1 || len(myDevices(elsewhere)) != 1 {
		t.Fatal("one phone cannot be in two workspaces")
	}

	for _, c := range []*client{tm.agent, other.owner} {
		if r := c.expect(http.StatusNotFound, "DELETE", "/v1/me/devices/"+moved, nil); r.str("detail") != "no such device" {
			t.Fatalf("delete: %s", r.raw)
		}
		c.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/me/devices/"+moved+"/test", nil)
	}
	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/me/devices/"+moved, nil)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", "/v1/me/devices/"+moved, nil)
	if f.asked() != 0 {
		t.Fatal("registration asked the relay for a key")
	}
}

func TestMemberDevicesWithoutARelay(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	app, _ := h.memberApp(tm.owner, tm.ws, iosClient)
	f := newFakeRelay(t)
	r := app.expect(http.StatusNotFound, "POST", "/v1/me/devices", f.phone(app).body())
	if r.str("code") != "push_disabled" || r.str("detail") != "this server does not send push to member apps" {
		t.Fatalf("register: %s", r.raw)
	}
	if n := len(myDevices(app)); n != 0 {
		t.Fatalf("%d devices", n)
	}
}

func TestMemberDeviceTestPush(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.owner, nt.ws, "Phone")
	conv := nt.open(h, nt.live, "unread")
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.ownerID})
	h.runNotifyOnly(nt.ws)
	h.runDevicePushes(nt.ws)
	f.take()

	sent := nt.owner.expect(http.StatusAccepted, "POST", "/v1/me/devices/"+p.id+"/test", nil)
	h.runDevicePushes(nt.ws)
	d := f.told(p, f.take(), "test")[0]
	unread := p.app.expect(http.StatusOK, "GET", "/v1/me/feed/counts", nil).body["unread"]
	if d.payload["badge"] != unread || unread != float64(1) || d.payload["title"] != sent.str("title") || d.payload["url"] != "/" {
		t.Fatalf("payload %v, %v unread", d.payload, unread)
	}
	want := map[string]any{"platform": "ios", "environment": "production", "app_id": "app.example.support", "device_id": p.id, "urgency": "normal", "collapse_id": "test"}
	for k, v := range want {
		if d.message[k] != v {
			t.Errorf("%s is %v, want %v", k, d.message[k], v)
		}
	}
	if ttl, _ := d.message["ttl"].(float64); ttl <= 0 {
		t.Errorf("ttl %v", d.message["ttl"])
	}
	if dev := myDevices(nt.owner)[0]; dev["last_success_at"] == nil || dev["last_error"] != nil {
		t.Fatalf("after a push: %v", dev)
	}
	if f.asked() != 1 {
		t.Fatalf("%d keys asked for", f.asked())
	}
}

func TestMemberDevicesFollowNotificationRules(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	owner, agent := f.register(nt.owner, nt.ws, "Owner's phone"), f.register(nt.agent, nt.ws, "Agent's phone")

	conv := nt.open(h, nt.live, "Hello,\n  my order   is late")
	h.notifyDevices(nt.ws)
	got := f.take()
	f.told(owner, got, "new_live_conversation")
	d := f.told(agent, got, "new_live_conversation")[0]
	if d.payload["title"] != "Live · Ayşe Yılmaz" || d.payload["body"] != "Hello, my order is late" || d.payload["conversation_id"] != conv ||
		d.payload["workspace_id"] != nt.ws || d.message["urgency"] != "high" || d.message["ttl"] != float64(14400) ||
		d.message["collapse_id"] != strings.ReplaceAll(conv, "-", "") {
		t.Fatalf("push %v %v", d.message, d.payload)
	}

	nt.open(h, nt.async, "async")
	h.notifyDevices(nt.ws)
	got = f.take()
	f.told(owner, got, "new_async_conversation")
	f.told(agent, got)

	nt.owner.expect(http.StatusOK, "PUT", "/v1/me/notifications/inboxes/"+nt.async, map[string]any{
		"events": map[string]any{"new_async_conversation": map[string]any{"push": false, "email": false}},
	})
	nt.open(h, nt.async, "async again")
	h.notifyDevices(nt.ws)
	f.told(owner, f.take())

	nt.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"})
	nt.open(h, nt.live, "while the owner is away")
	h.notifyDevices(nt.ws)
	got = f.take()
	f.told(owner, got)
	f.told(agent, got, "new_live_conversation")

	nt.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": nt.agentID})
	h.notifyDevices(nt.ws)
	f.told(agent, f.take(), "assigned_to_me")
	ws := nt.agent.dial("")
	ws.ready()
	ws.send(map[string]any{"type": "viewing", "conversation_id": conv})
	h.waitViewing(nt.agentID, conv)
	nt.write(h, conv, "while the agent looks")
	h.notifyDevices(nt.ws)
	f.told(agent, f.take())
	ws.send(map[string]any{"type": "viewing", "conversation_id": nil})
	h.waitViewing(nt.agentID, nil)

	now := h.clock.Now().UTC()
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{
		"time_zone": "UTC",
		"quiet_hours": map[string]any{
			"days": []int{0, 1, 2, 3, 4, 5, 6}, "start": now.Add(-time.Hour).Format("15:04"), "end": now.Add(3 * time.Hour).Format("15:04"),
		},
	})
	nt.write(h, conv, "at night")
	h.notifyDevices(nt.ws)
	f.told(agent, f.take())
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"quiet_hours": nil})
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"notifications_paused_until": now.Add(2 * time.Hour).Format(time.RFC3339)})
	nt.write(h, conv, "while paused")
	h.notifyDevices(nt.ws)
	f.told(agent, f.take())
	nt.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"notifications_paused_until": nil})
	nt.write(h, conv, "and back")
	h.notifyDevices(nt.ws)
	f.told(agent, f.take(), "message_in_my_conversation")
}

func TestBrowsersAndDevicesAreBothTold(t *testing.T) {
	t.Parallel()
	keys := testVAPIDKeys(t)
	fake := newFakePushService(t, keys.PublicKey)
	h, f := relayHarness(t, func(d *api.Deps) {
		d.Webhooks.AllowPrivate = true
		d.Push.Keys, d.Push.HTTPClient = keys, fake.srv.Client()
	})
	nt := newNotifyTeam(t, h)
	b, p := fake.subscribe(nt.owner), f.register(nt.owner, nt.ws, "Phone")
	nt.open(h, nt.live, "hello")
	h.runNotifyOnly(nt.ws)
	h.runPushes(nt.ws)
	h.runDevicePushes(nt.ws)
	browser := expectPushes(t, fake.take(), b, "new_live_conversation")[0]
	device := f.told(p, f.take(), "new_live_conversation")[0]
	if device.payload["badge"] == nil {
		t.Fatalf("no badge: %v", device.payload)
	}
	delete(device.payload, "badge")
	if mustMarshal(browser.payload) != mustMarshal(device.payload) {
		t.Fatalf("browser %v, device %v", browser.payload, device.payload)
	}
}

func TestMemberDevicesGetSLAWarnings(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.policy(map[string]any{"name": "Chat", "first_reply_minutes": 30, "warn_minutes": 5})
	p := f.register(ct.agent, ct.ws, "Phone")
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{
		"sla_warning": map[string]any{"push": true, "email": false},
	}})
	conv := ct.session(h, map[string]any{}).start("Hello")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"assignee_id": ct.agentID})
	h.clock.Advance(26 * time.Minute)
	h.runSLAChecks(ct.ws)
	h.runSLANotifications(ct.ws)
	h.runDevicePushes(ct.ws)
	f.told(p, f.take(), "sla_warning")
}

func TestMemberDevicesHearOfMailThatCouldNotGo(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	et := newEmailTeam(t, h, false)
	owner := memberID(et.owner)
	p := f.register(et.owner, et.ws, "Phone")
	et.owner.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{"events": map[string]any{
		"scheduled_send_failed": map[string]any{"push": true, "email": false},
		"mail_forwarded":        map[string]any{"push": true, "email": false},
		"reply_failed":          map[string]any{"push": true, "email": false},
	}})
	r := h.ingest(et.address, buildMail(mailOpts{from: "ada@example.org", to: et.address, subject: "Order", messageID: newMessageID(), body: "Where is it?"}), nil)
	conv, msg := r.str("conversation_id"), r.str("message_id")
	ws, member, message := uuid.MustParse(et.ws), uuid.MustParse(owner), uuid.MustParse(msg)
	ctx := context.Background()

	if err := h.srv.NotifyScheduledFailed(ctx, api.ScheduledFailedArgs{WorkspaceID: ws, MessageID: message, MemberID: member, Detail: "trashed"}); err != nil {
		t.Fatal(err)
	}
	h.runDevicePushes(et.ws)
	f.told(p, f.take(), "scheduled_send_failed")

	if err := h.srv.NotifyMailForwarded(ctx, api.MailForwardedArgs{WorkspaceID: ws, MessageID: message, MemberID: member}); err != nil {
		t.Fatal(err)
	}
	h.runDevicePushes(et.ws)
	f.told(p, f.take(), "mail_forwarded")

	reply := post(et.owner, conv, map[string]any{"kind": "message", "body": "On its way"})
	h.failing(t, et.ws, reply)
	for _, j := range h.jobs("reply_failed_notify", et.ws) {
		var a api.ReplyFailedArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			t.Fatal(err)
		}
		if err := h.srv.NotifyReplyFailed(ctx, a); err != nil {
			t.Fatal(err)
		}
	}
	h.runDevicePushes(et.ws)
	f.told(p, f.take(), "reply_failed")
}

func TestMemberDevicesHearOfStatusMonitors(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	st := newStatusTeam(t, h)
	p := f.register(st.owner, st.ws, "Phone")
	st.owner.expect(http.StatusOK, "PATCH", "/v1/me/notifications", map[string]any{
		"events": map[string]any{"new_async_conversation": map[string]any{"push": true, "email": false}},
	})
	_, token := st.monitor(t, map[string]any{"kind": "push", "name": "Uptime", "component_id": st.api, "on_failure": "none"})
	ingress(t, h, http.StatusOK, "POST", "/ingress/status/"+token, map[string]any{"state": "partial_outage", "message": "EU workers lag"})
	ctx := context.Background()
	for _, j := range h.jobs("status_monitor_notify", st.ws) {
		var a api.StatusMonitorNotifyArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			t.Fatal(err)
		}
		if err := h.srv.NotifyStatusMonitor(ctx, a); err != nil {
			t.Fatal(err)
		}
	}
	for _, j := range h.jobs("status_monitor_notify_member", st.ws) {
		var a api.StatusMonitorNotifyMemberArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			t.Fatal(err)
		}
		if err := h.srv.NotifyStatusMonitorMember(ctx, a); err != nil {
			t.Fatal(err)
		}
	}
	h.runDevicePushes(st.ws)
	f.told(p, f.take(), "new_async_conversation")
}

func TestMemberDevicesHearOfBroadcastReplies(t *testing.T) {
	t.Parallel()
	f := newFakeRelay(t)
	h, bs := newBroadcastHarness(t, f.deps)
	bt := newBroadcastTeam(t, h, bs)
	p := f.register(bt.owner, bt.ws, "Phone")
	id := bt.draft(t, nil)
	conv := bt.conversation(bt.owner)
	now := h.clock.Now()
	h.exec("UPDATE conversations SET broadcast_id = $2, created_at = $3 WHERE id = $1", conv, id, now)
	if err := h.srv.NotifyBroadcastReplies(context.Background(), api.BroadcastRepliesArgs{
		WorkspaceID: uuid.MustParse(bt.ws), BroadcastID: uuid.MustParse(id), MemberID: uuid.MustParse(memberID(bt.owner)), Until: now.Add(time.Minute),
	}); err != nil {
		t.Fatal(err)
	}
	h.runDevicePushes(bt.ws)
	d := f.told(p, f.take(), "new_async_conversation")[0]
	if d.payload["tag"] != "broadcast-"+id {
		t.Fatalf("payload %v", d.payload)
	}
}

func TestDevicePushStopsWithAccess(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.agent, nt.ws, "Phone")
	queued := func() string {
		t.Helper()
		conv := nt.open(h, nt.live, "hello")
		h.runNotifyOnly(nt.ws)
		if n := len(h.jobs("push_device_send", nt.ws)); n != 1 {
			t.Fatalf("%d jobs", n)
		}
		return conv
	}
	silent := func(why string) {
		t.Helper()
		if retries := h.runDevicePushes(nt.ws); retries != 0 || len(f.take()) != 0 {
			t.Fatalf("%s: a push went out or is tried again (%d)", why, retries)
		}
	}

	queued()
	nt.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+nt.live+"/members/"+nt.agentID, nil)
	silent("no access to the inbox")
	nt.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+nt.live+"/members/"+nt.agentID, nil)

	id := lastOf(messages(nt.owner, queued()), "message")["id"].(string)
	nt.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/redact", nil)
	if n := len(h.jobs("push_device_send", nt.ws)); n != 0 {
		t.Fatalf("%d pushes quote a redacted message", n)
	}

	queued()
	h.exec("UPDATE oauth_tokens SET expires_at = $2 WHERE kind = 'refresh' AND grant_id = (SELECT grant_id FROM member_devices WHERE id = $1)", p.id, h.clock.Now())
	silent("the app's sign-in ended")
	h.exec("UPDATE oauth_tokens SET expires_at = $2 WHERE kind = 'refresh' AND grant_id = (SELECT grant_id FROM member_devices WHERE id = $1)", p.id, h.clock.Now().Add(24*time.Hour))

	queued()
	off := newHarnessWith(t, func(d *api.Deps) {
		f.deps(d)
		d.Auth.MemberAppsOff = true
	})
	for _, j := range h.jobs("push_device_send", nt.ws) {
		var a api.DevicePushArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			t.Fatal(err)
		}
		if retry, _, err := off.srv.SendDevicePush(context.Background(), a); retry || err != nil || len(f.take()) != 0 {
			t.Fatalf("member apps are off: %v %v", retry, err)
		}
	}
	h.runDevicePushes(nt.ws)
	f.told(p, f.take(), "new_live_conversation")

	queued()
	nt.agent.expect(http.StatusNoContent, "DELETE", "/v1/me/apps/"+appOn(t, myApps(nt.agent), "Phone")["id"].(string), nil)
	if n := h.count("SELECT count(*) FROM member_devices WHERE id = $1", p.id); n != 0 {
		t.Fatal("a signed-out app kept its device")
	}
	silent("the app is signed out")
}

func TestDevicePushStopsWhenSingleSignOnIsRequired(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.agent, nt.ws, "Phone")
	nt.open(h, nt.live, "hello")
	h.runNotifyOnly(nt.ws)
	domain := unique("sso") + ".example"
	h.exec("UPDATE people SET email = $2 WHERE id = (SELECT person_id FROM members WHERE id = $1)", nt.agentID, "agent@"+domain)
	h.exec("INSERT INTO sso_domains (id, workspace_id, domain, token, verified_at, created_at) VALUES ($1, $2, $3, 'token', now(), now())", uuid.New(), nt.ws, domain)
	h.exec(`INSERT INTO sso_settings (id, workspace_id, protocol, oidc_issuer, oidc_client_id, oidc_client_secret, sso_required, created_at, updated_at)
		VALUES ($1, $2, 'oidc', 'https://idp.example', 'yuva', '\x00', true, now(), now())`, uuid.New(), nt.ws)
	p.app.expectProblem(http.StatusForbidden, "sso_required", "GET", "/v1/me/feed", nil)
	if retries := h.runDevicePushes(nt.ws); retries != 0 || len(f.take()) != 0 {
		t.Fatal("a push reached an app that single sign-on keeps out")
	}
}

func TestDevicePushFollowsTheRelay(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.owner, nt.ws, "Phone")
	push := func() int {
		t.Helper()
		nt.owner.expect(http.StatusAccepted, "POST", "/v1/me/devices/"+p.id+"/test", nil)
		return h.runDevicePushes(nt.ws)
	}
	lastError := func() string {
		t.Helper()
		e, _ := myDevices(nt.owner)[0]["last_error"].(string)
		return e
	}

	f.set(func() { f.serverUp = false })
	if retries := push(); retries != 1 || !strings.Contains(lastError(), "502") {
		t.Fatalf("no key to be had: %d retries, %q", retries, lastError())
	}
	f.set(func() { f.serverUp = true })

	if retries := push(); retries != 0 || lastError() != "" {
		t.Fatalf("first push: %d retries, %q", retries, lastError())
	}
	f.told(p, f.take(), "test")
	if n := h.count("SELECT count(*) FROM push_relay_keys WHERE relay_url = $1", f.url()); n != 1 {
		t.Fatalf("%d keys", n)
	}

	f.set(func() { f.key = "another" })
	if retries := push(); retries != 0 || f.asked() != 2 {
		t.Fatalf("after the relay forgot the key: %d retries, %d keys asked for", retries, f.asked())
	}
	f.told(p, f.take(), "test")

	for status, again := range map[int]int{
		http.StatusServiceUnavailable: 1, http.StatusTooManyRequests: 1, http.StatusBadGateway: 1, http.StatusForbidden: 0, http.StatusUnprocessableEntity: 0, http.StatusRequestEntityTooLarge: 0,
	} {
		f.answers(p, status)
		retries, e := push(), lastError()
		if retries != again || !strings.HasPrefix(e, fmt.Sprintf("the push relay answered %d", status)) {
			t.Errorf("%d: %d retries, %q", status, retries, e)
		}
		if known := status != http.StatusServiceUnavailable; known != strings.Contains(e, relayCodes[status]) {
			t.Errorf("%d: %q", status, e)
		}
		if strings.Contains(e, "you sent") || strings.Contains(e, p.token) || strings.Contains(e, "Bearer") {
			t.Errorf("%d: the relay's words are kept: %q", status, e)
		}
	}
	if dev := myDevices(nt.owner)[0]; dev["last_failure_at"] == nil {
		t.Errorf("no failure time: %v", dev)
	}

	f.answers(p, http.StatusUnauthorized)
	before := f.asked()
	if retries := push(); retries != 0 || f.asked() != before+1 {
		t.Errorf("a relay that refuses every key: %d retries, %d more keys", retries, f.asked()-before)
	}

	f.answers(p, http.StatusGone)
	if retries := push(); retries != 0 || len(myDevices(nt.owner)) != 0 {
		t.Fatalf("a gone token: %d retries, devices %v", retries, myDevices(nt.owner))
	}
}

// takeDevicePushes empties the queue of device pushes, as if the jobs were running.
func (h *harness) takeDevicePushes(ws string) []api.DevicePushArgs {
	h.t.Helper()
	var out []api.DevicePushArgs
	for _, j := range h.jobs("push_device_send", ws) {
		var a api.DevicePushArgs
		if err := json.Unmarshal(j.args, &a); err != nil {
			h.t.Fatal(err)
		}
		out = append(out, a)
		h.dropJob(j.id)
	}
	return out
}

func TestDevicePushWaitsAsTheRelayAsks(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.owner, nt.ws, "Phone")
	f.answers(p, http.StatusTooManyRequests)
	for header, want := range map[string]time.Duration{"90": 90 * time.Second, "": 0, "-5": 0, "soon": 0} {
		f.set(func() { f.wait = header })
		nt.owner.expect(http.StatusAccepted, "POST", "/v1/me/devices/"+p.id+"/test", nil)
		for _, a := range h.takeDevicePushes(nt.ws) {
			if retry, wait, err := h.srv.SendDevicePush(context.Background(), a); err != nil || !retry || wait != want {
				t.Errorf("Retry-After %q: %v %v %v", header, retry, wait, err)
			}
		}
	}
}

func TestDevicePushNeedsConversationsRead(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.owner, nt.ws, "Phone")
	nt.open(h, nt.live, "hello")
	h.runNotifyOnly(nt.ws)
	if n := len(h.jobs("push_device_send", nt.ws)); n != 1 {
		t.Fatalf("%d jobs", n)
	}
	h.exec("UPDATE oauth_grants SET scopes = '{contacts:read}' WHERE id = (SELECT grant_id FROM member_devices WHERE id = $1)", p.id)
	if retries := h.runDevicePushes(nt.ws); retries != 0 || len(f.take()) != 0 {
		t.Fatal("an app that may not read conversations was pushed one")
	}
	nt.open(h, nt.live, "hello again")
	h.runNotifyOnly(nt.ws)
	if n := len(h.jobs("push_device_send", nt.ws)); n != 0 {
		t.Fatalf("%d jobs for an app that may not read conversations", n)
	}
	nt.owner.expectProblem(http.StatusNotFound, "push_disabled", "POST", "/v1/me/devices/"+p.id+"/test", nil)
}

func TestListedAppNeedsStatusReadForMonitors(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	tm := newTeam(t, h)
	h.oauthToken(tm.owner, tm.ws, "Our app", testOrigin+"/mcp", []string{"conversations:read"})
	var clientID string
	if err := h.st.Pool.QueryRow(context.Background(),
		"SELECT c.client_id FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id WHERE g.workspace_id = $1", tm.ws).Scan(&clientID); err != nil {
		t.Fatal(err)
	}
	h.firstParty.Store(clientID, true)
	app, _ := h.memberListedApp(tm.owner, tm.ws, clientID)
	p := f.phone(app)
	p.id = app.expect(http.StatusCreated, "POST", "/v1/me/devices", p.body()).str("id")
	raw, _ := json.Marshal(map[string]any{"event": "new_async_conversation", "title": "API is down", "body": "Lag", "url": "/", "tag": "status-monitor-1", "inbox_id": tm.inbox})
	args := api.DevicePushArgs{WorkspaceID: uuid.MustParse(tm.ws), DeviceID: uuid.MustParse(p.id), Payload: raw, TTL: 60, Urgency: "high", Scope: "status:read"}
	send := func() []relayDelivery {
		t.Helper()
		if retry, _, err := h.srv.SendDevicePush(context.Background(), args); err != nil || retry {
			t.Fatalf("send: %v %v", retry, err)
		}
		return f.take()
	}
	if len(send()) != 0 {
		t.Fatal("a listed app without status:read heard of a monitor")
	}
	h.exec("UPDATE oauth_grants SET scopes = '{conversations:read,status:read}' WHERE id = (SELECT grant_id FROM member_devices WHERE id = $1)", p.id)
	f.told(p, send(), "new_async_conversation")
}

func TestPushesReadAgainWhatTheyShow(t *testing.T) {
	t.Parallel()
	keys := testVAPIDKeys(t)
	fake := newFakePushService(t, keys.PublicKey)
	h, f := relayHarness(t, func(d *api.Deps) {
		d.Webhooks.AllowPrivate = true
		d.Push.Keys, d.Push.HTTPClient = keys, fake.srv.Client()
	})
	nt := newNotifyTeam(t, h)
	b := fake.subscribe(nt.agent)
	f.register(nt.agent, nt.ws, "Phone")
	second := nt.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second"), "mode": "live"}).body["inbox"].(map[string]any)["id"].(string)
	target := nt.open(h, nt.live, "the target")
	h.runNotifyOnly(nt.ws)
	h.runPushes(nt.ws)
	h.runDevicePushes(nt.ws)
	fake.take()
	f.take()
	trash := func(conv string) { nt.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil) }
	for _, tc := range []struct {
		name string
		then func(conv string)
		want int
	}{
		{"nothing", func(string) {}, 1},
		{"redaction", func(conv string) {
			id := lastOf(messages(nt.owner, conv), "message")["id"].(string)
			nt.owner.expect(http.StatusOK, "POST", "/v1/messages/"+id+"/redact", nil)
		}, 0},
		{"trash", trash, 0},
		{"deletion", func(conv string) {
			trash(conv)
			nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/delete", map[string]any{"ids": []string{conv}})
		}, 0},
		{"merge", func(conv string) {
			nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{conv}})
		}, 0},
		{"move out of sight", func(conv string) {
			nt.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/move", map[string]any{"inbox_id": second})
		}, 0},
	} {
		conv := nt.open(h, nt.live, "hello")
		h.runNotifyOnly(nt.ws)
		var browsers []api.PushArgs
		for _, j := range h.jobs("push_send", nt.ws) {
			var a api.PushArgs
			if err := json.Unmarshal(j.args, &a); err != nil {
				t.Fatal(err)
			}
			browsers = append(browsers, a)
			h.dropJob(j.id)
		}
		devices := h.takeDevicePushes(nt.ws)
		if len(browsers) != 1 || len(devices) != 1 {
			t.Fatalf("%s: %d browser and %d device pushes", tc.name, len(browsers), len(devices))
		}
		tc.then(conv)
		for _, j := range h.jobs("notify", nt.ws) {
			h.dropJob(j.id)
		}
		if retry, err := h.srv.SendPush(context.Background(), browsers[0]); err != nil || retry {
			t.Fatalf("%s: %v %v", tc.name, retry, err)
		}
		if retry, _, err := h.srv.SendDevicePush(context.Background(), devices[0]); err != nil || retry {
			t.Fatalf("%s: %v %v", tc.name, retry, err)
		}
		if toBrowser, toDevice := fake.to(fake.take(), b), f.take(); len(toBrowser) != tc.want || len(toDevice) != tc.want {
			t.Errorf("after %s: %d browser and %d device pushes, want %d", tc.name, len(toBrowser), len(toDevice), tc.want)
		}
	}
}

func TestDevicePushChecksAccessAfterTheKey(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.agent, nt.ws, "Phone")
	hide := func() {
		if _, err := h.st.Pool.Exec(context.Background(), "UPDATE conversations SET trashed_at = now() WHERE workspace_id = $1", nt.ws); err != nil {
			t.Error(err)
		}
	}
	for _, name := range []string{"first key", "key after a 401"} {
		nt.open(h, nt.live, "hello")
		h.runNotifyOnly(nt.ws)
		asked := f.asked()
		f.set(func() { f.key, f.giving = "forgotten", hide })
		if retries := h.runDevicePushes(nt.ws); retries != 0 || len(f.take()) != 0 || f.asked() != asked+1 {
			t.Fatalf("%s: a push went out for a conversation trashed meanwhile (%d retries, %d keys)", name, retries, f.asked()-asked)
		}
	}
	f.set(func() { f.giving = nil })
	nt.open(h, nt.live, "hello")
	h.runNotifyOnly(nt.ws)
	h.runDevicePushes(nt.ws)
	f.told(p, f.take(), "new_live_conversation")
}

func TestDevicePushFitsWhatPhonesTake(t *testing.T) {
	t.Parallel()
	h, f := relayHarness(t)
	nt := newNotifyTeam(t, h)
	p := f.register(nt.owner, nt.ws, "Phone")
	send := func(title, body string) relayDelivery {
		t.Helper()
		raw, _ := json.Marshal(map[string]any{"event": "test", "title": title, "body": body, "url": "/", "tag": "test"})
		retry, _, err := h.srv.SendDevicePush(context.Background(), api.DevicePushArgs{
			WorkspaceID: uuid.MustParse(nt.ws), DeviceID: uuid.MustParse(p.id), Payload: raw, TTL: 60, Urgency: "normal",
		})
		if err != nil || retry {
			t.Fatalf("send: %v %v", retry, err)
		}
		d := f.told(p, f.take(), "test")[0]
		if d.size > 2500 {
			t.Fatalf("%d bytes", d.size)
		}
		return d
	}
	if d := send("Title", "a <b> & c"); d.payload["body"] != "a <b> & c" {
		t.Fatalf("short text changed: %v", d.payload)
	}
	d := send("Title", strings.Repeat("ş\"", 2000))
	if body := d.payload["body"].(string); d.payload["title"] != "Title" || !strings.HasSuffix(body, "…") || !strings.HasPrefix(body, "ş\"ş") || d.size < 2490 {
		t.Fatalf("cut to %d bytes: %v", d.size, d.payload)
	}
	d = send(strings.Repeat("ü", 3000), "body")
	if title := d.payload["title"].(string); !strings.HasSuffix(title, "…") || d.size < 2490 {
		t.Fatalf("cut to %d bytes: %v", d.size, d.payload)
	}
}
