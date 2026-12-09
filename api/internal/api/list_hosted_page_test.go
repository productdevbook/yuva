package api_test

import (
	"context"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

const testLinkHost = "links.example.test"

var hostedFormToken = regexp.MustCompile(`name="token" value="([^"]+)"`)

type hostedAnswer struct {
	status int
	body   string
	header http.Header
}

func hostedRequest(t *testing.T, h *harness, method, path, host, ip string, form url.Values) hostedAnswer {
	t.Helper()
	var body io.Reader
	if form != nil {
		body = strings.NewReader(form.Encode())
	}
	req, err := http.NewRequest(method, h.url+path, body)
	if err != nil {
		t.Fatal(err)
	}
	if form != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	if host != "" {
		req.Host = host
	}
	if ip != "" {
		req.Header.Set("X-Forwarded-For", ip)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return hostedAnswer{res.StatusCode, string(b), res.Header}
}

func TestHostedSignupPage(t *testing.T) {
	h := newHarnessWith(t, func(d *api.Deps) { d.Broadcasts.LinkURL = "http://" + testLinkHost })
	lt := newListTeam(t, h)
	ctx := context.Background()
	base := "/v1/lists/" + lt.list

	off := lt.owner.expect(http.StatusOK, "GET", base, nil).body["hosted_page"].(map[string]any)
	if off["enabled"] != false || off["url"] != nil {
		t.Fatalf("hosted page of a new list: %v", off)
	}
	on := lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"hosted_page": true}).body["hosted_page"].(map[string]any)
	pageURL, _ := on["url"].(string)
	if on["enabled"] != true || !regexp.MustCompile(`^http://`+regexp.QuoteMeta(testLinkHost)+`/l/[0-9a-f]{20}$`).MatchString(pageURL) {
		t.Fatalf("hosted page turned on: %v", on)
	}
	u, _ := url.Parse(pageURL)
	path := u.Path

	lt.owner.expectProblem(http.StatusConflict, "hosted_page_unavailable", "POST", "/v1/lists", map[string]any{
		"inbox_id": lt.chatInbox, "name": "Private", "public": false, "channel_id": lt.emailChannel, "hosted_page": true,
	})
	lt.owner.expectProblem(http.StatusConflict, "hosted_page_unavailable", "POST", "/v1/lists", map[string]any{
		"inbox_id": lt.chatInbox, "name": "No sender", "hosted_page": true,
	})
	lt.owner.expectProblem(http.StatusConflict, "hosted_page_unavailable", "PATCH", base, map[string]any{"public": false, "hosted_page": true})
	lt.owner.expectProblem(http.StatusConflict, "hosted_page_unavailable", "PATCH", base, map[string]any{"archived": true, "hosted_page": true})
	lt.owner.expectProblem(http.StatusConflict, "hosted_page_unavailable", "PATCH", base, map[string]any{"channel_id": nil, "hosted_page": true})
	lt.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", base, map[string]any{"hosted_page": false})

	form := func() string {
		t.Helper()
		a := hostedRequest(t, h, "GET", path, "", "", nil)
		m := hostedFormToken.FindStringSubmatch(a.body)
		if a.status != http.StatusOK || m == nil {
			t.Fatalf("form: %d %s", a.status, a.body)
		}
		return html.UnescapeString(m[1])
	}
	page := hostedRequest(t, h, "GET", path, "", "", nil)
	consentText := "I want to receive e-mails about Product news from " + lt.chatInboxName(t) + ". I can unsubscribe at any time."
	if page.header.Get("X-Robots-Tag") != "noindex" || page.header.Get("Cache-Control") != "no-store" ||
		!strings.Contains(page.header.Get("Content-Security-Policy"), "default-src 'none'") ||
		!strings.Contains(page.body, "<h1>Product news</h1>") || !strings.Contains(page.body, "One mail a month.") ||
		!strings.Contains(page.body, html.EscapeString(consentText)) ||
		!strings.Contains(page.body, `<input type="checkbox" name="consent" value="yes" required>`) ||
		!strings.Contains(page.body, `name="name" value="" autocomplete="name">`) ||
		strings.Contains(page.body, "<script") || strings.Contains(page.body, "http://") {
		t.Fatalf("page: %v\n%s", page.header, page.body)
	}

	ip := "192.0.2.10"
	send := func(token, addr string, extra url.Values) hostedAnswer {
		t.Helper()
		v := url.Values{"token": {token}, "email": {addr}, "name": {"Ada <Lovelace>"}, "consent": {"yes"}}
		for k, vs := range extra {
			v[k] = vs
		}
		return hostedRequest(t, h, "POST", path, "", ip, v)
	}
	token := form()
	addr := unique("ada") + "@example.test"
	if a := send(token, addr, nil); a.status != http.StatusBadRequest || !strings.Contains(a.body, "out of date") {
		t.Fatalf("a form sent too fast: %d %s", a.status, a.body)
	}
	h.clock.Advance(3 * time.Second)
	if a := send(token, addr, url.Values{"consent": nil}); a.status != http.StatusBadRequest || !strings.Contains(a.body, "Tick the box") || !strings.Contains(a.body, html.EscapeString(addr)) {
		t.Fatalf("without consent: %d %s", a.status, a.body)
	}
	if a := send(token, "not-an-address", nil); a.status != http.StatusBadRequest || !strings.Contains(a.body, "valid e-mail") {
		t.Fatalf("bad address: %d %s", a.status, a.body)
	}
	if lt.subscription(t, addr) != nil {
		t.Fatal("a refused form subscribed")
	}
	done := send(token, addr, nil)
	if done.status != http.StatusOK || !strings.Contains(done.body, "confirmation is on its way") {
		t.Fatalf("sign-up: %d %s", done.status, done.body)
	}
	sub := lt.subscription(t, addr)
	if sub["state"] != "pending" || sub["source"] != "form" {
		t.Fatalf("subscription: %v", sub)
	}
	ev := sub["events"].([]any)[0].(map[string]any)
	if ev["kind"] != "requested" || ev["consent_text"] != consentText || ev["page_url"] != pageURL || ev["ip"] != ip {
		t.Fatalf("consent event: %v", ev)
	}
	mails := h.runListMail(lt.ws)
	if len(mails) != 1 || !strings.Contains(mails[0].GetHeader("To"), addr) {
		t.Fatalf("confirmation mails: %d", len(mails))
	}
	confirm := linkIn(t, mails[0], "s")
	pageAt(t, h, "POST", confirm, url.Values{"action": {"confirm"}})
	if sub := lt.subscription(t, addr); sub["state"] != "subscribed" {
		t.Fatalf("after confirming: %v", sub["state"])
	}
	if welcome := h.runListMail(lt.ws); len(welcome) != 1 {
		t.Fatalf("welcome mails: %d", len(welcome))
	}

	trap := unique("bot") + "@example.test"
	if a := send(token, trap, url.Values{"website": {"https://spam.example"}}); a.status != http.StatusOK || a.body != done.body {
		t.Fatalf("honeypot: %d %s", a.status, a.body)
	}
	if lt.subscription(t, trap) != nil {
		t.Fatal("the honeypot subscribed")
	}

	suppressed := unique("bounced") + "@example.test"
	if _, err := h.st.Pool.Exec(ctx, "INSERT INTO email_suppressions (workspace_id, email, reason, scope, created_at) VALUES ($1, $2, 'bounce', 'all', now())", lt.ws, suppressed); err != nil {
		t.Fatal(err)
	}
	if a := send(token, suppressed, nil); a.status != http.StatusOK || a.body != done.body {
		t.Fatalf("suppressed address: %d %s", a.status, a.body)
	}
	if a := send(token, addr, nil); a.status != http.StatusOK || a.body != done.body {
		t.Fatalf("subscribed address: %d %s", a.status, a.body)
	}
	if mails := h.runListMail(lt.ws); len(mails) != 0 || lt.subscription(t, suppressed) != nil {
		t.Fatalf("a suppressed or subscribed address got mail: %d", len(mails))
	}

	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"double_opt_in": false})
	single := unique("single") + "@example.test"
	send(token, single, nil)
	if sub := lt.subscription(t, single); sub["state"] != "pending" {
		t.Fatalf("a list without double opt-in subscribed from the hosted page: %v", sub["state"])
	}

	h.clock.Advance(2*time.Hour + time.Minute)
	if a := send(token, unique("late")+"@example.test", nil); a.status != http.StatusBadRequest || !strings.Contains(a.body, "out of date") {
		t.Fatalf("an old form: %d %s", a.status, a.body)
	}

	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"name": `<b>News & "more"</b>`, "description": `<script>alert(1)</script><img src=x onerror=alert(2)>`})
	escaped := hostedRequest(t, h, "GET", path, "", "", nil).body
	if strings.Contains(escaped, "<script>alert") || strings.Contains(escaped, "<img") || strings.Contains(escaped, "<b>News") ||
		!strings.Contains(escaped, "&lt;script&gt;alert(1)&lt;/script&gt;") || !strings.Contains(escaped, "&lt;b&gt;News &amp; &#34;more&#34;&lt;/b&gt;") {
		t.Fatalf("owner text not escaped: %s", escaped)
	}

	link := func(p string) int { return hostedRequest(t, h, "GET", p, testLinkHost, "", nil).status }
	if link(path) != http.StatusOK || link(path+"/sent") != http.StatusOK {
		t.Fatal("the link domain does not serve the hosted page")
	}
	for _, p := range []string{"/v1/lists", "/", "/login", "/client/v1/channels/" + lt.key + "/lists", "/l", "/l/", path + "/x", "/l/a/b"} {
		if got := link(p); got != http.StatusNotFound {
			t.Fatalf("the link domain answers %s with %d", p, got)
		}
	}
	if a := hostedRequest(t, h, "POST", path, testLinkHost, "192.0.2.11", url.Values{"token": {form()}, "email": {"x@example.test"}}); a.status != http.StatusBadRequest {
		t.Fatalf("POST on the link domain: %d", a.status)
	}

	gone := hostedRequest(t, h, "GET", "/l/0123456789abcdef0123", "", "", nil)
	if gone.status != http.StatusNotFound || gone.header.Get("X-Robots-Tag") != "noindex" {
		t.Fatalf("unknown token: %d", gone.status)
	}
	same := func(name string) {
		t.Helper()
		for _, p := range []string{path, path + "/sent"} {
			if a := hostedRequest(t, h, "GET", p, "", "", nil); a.status != http.StatusNotFound || a.body != gone.body {
				t.Fatalf("%s %s: %d %s", name, p, a.status, a.body)
			}
		}
		if a := hostedRequest(t, h, "POST", path, "", "192.0.2.12", url.Values{"token": {token}, "email": {"y@example.test"}, "consent": {"yes"}}); a.status != http.StatusNotFound || a.body != gone.body {
			t.Fatalf("%s POST: %d %s", name, a.status, a.body)
		}
	}
	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"hosted_page": false})
	same("turned off")
	if l := lt.owner.expect(http.StatusOK, "GET", base, nil).body["hosted_page"].(map[string]any); l["url"] != nil {
		t.Fatalf("url while off: %v", l)
	}
	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"hosted_page": true})
	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"archived": true})
	same("archived")
	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"archived": false, "public": false})
	same("private")
	lt.owner.expect(http.StatusOK, "PATCH", base, map[string]any{"public": true})
	if a := hostedRequest(t, h, "GET", path, "", "", nil); a.status != http.StatusOK {
		t.Fatalf("public again: %d", a.status)
	}
	if again := lt.owner.expect(http.StatusOK, "GET", base, nil).body["hosted_page"].(map[string]any); again["url"] != pageURL {
		t.Fatalf("the address changed: %v", again)
	}

	other := newListTeam(t, h)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", base, map[string]any{"hosted_page": false})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", base, nil)
	otherOn := other.owner.expect(http.StatusOK, "PATCH", "/v1/lists/"+other.list, map[string]any{"hosted_page": true}).body["hosted_page"].(map[string]any)["url"].(string)
	if otherOn == pageURL {
		t.Fatal("two lists share a page")
	}

	rl := unique("limit") + "@example.test"
	for i := range 10 {
		if a := hostedRequest(t, h, "POST", path, "", "198.51.100.7", url.Values{"token": {"x"}, "email": {rl}}); a.status != http.StatusBadRequest {
			t.Fatalf("request %d within the per-address limit: %d", i+1, a.status)
		}
	}
	if a := hostedRequest(t, h, "POST", path, "", "198.51.100.7", url.Values{"token": {"x"}, "email": {rl}}); a.status != http.StatusTooManyRequests || !strings.Contains(a.body, "Too many requests") || a.header.Get("Retry-After") == "" {
		t.Fatalf("11th request from one address: %d %s", a.status, a.body)
	}
	n := 0
	for host := 1; host <= 5; host++ {
		for range 9 {
			n++
			a := hostedRequest(t, h, "POST", path, "", "203.0.113."+strconv.Itoa(host), url.Values{"token": {"x"}, "email": {rl}})
			if n <= 40 && a.status != http.StatusBadRequest {
				t.Fatalf("request %d to the list within its budget: %d", n, a.status)
			}
			if n > 40 && a.status != http.StatusTooManyRequests {
				t.Fatalf("request %d to the list over its budget: %d", n, a.status)
			}
		}
	}
	if a := hostedRequest(t, h, "POST", "/l/"+strings.TrimPrefix(mustURLPath(t, otherOn), "/l/"), "", "203.0.113.9", url.Values{"token": {"x"}, "email": {rl}}); a.status != http.StatusBadRequest {
		t.Fatalf("another list from the same network: %d", a.status)
	}
}

func mustURLPath(t *testing.T, raw string) string {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return u.Path
}

func (lt listTeam) chatInboxName(t *testing.T) string {
	t.Helper()
	return lt.owner.expect(http.StatusOK, "GET", "/v1/inboxes/"+lt.chatInbox, nil).str("name")
}
