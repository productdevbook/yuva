package api_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/coder/websocket"
)

type chatTeam struct {
	team
	chatInbox string
	secret    string
	channel   string
	key       string
	origin    string
}

func newChatTeam(t *testing.T, h *harness, mode string, anonymous bool) chatTeam {
	t.Helper()
	tm := newTeam(t, h)
	in := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{
		"name": "Chat", "slug": "chat", "mode": mode, "expected_reply_minutes": 30,
	})
	inbox := in.body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+inbox+"/members/"+tm.agentID, nil)
	origin := "https://" + unique("site") + ".example"
	ch := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+inbox+"/channels", map[string]any{
		"kind": "chat", "name": "Website",
		"chat": map[string]any{"allowed_origins": []string{origin + "/"}, "allow_anonymous": anonymous, "greeting": "Hi there"},
	})
	chat := ch.body["chat"].(map[string]any)
	if got := chat["allowed_origins"].([]any)[0]; got != origin {
		t.Fatalf("allowed origin stored as %v, want %s", got, origin)
	}
	return chatTeam{team: tm, chatInbox: inbox, secret: in.str("identity_secret"), channel: ch.str("id"), key: chat["public_key"].(string), origin: origin}
}

func jwtPart(v any) string {
	b, _ := json.Marshal(v)
	return base64.RawURLEncoding.EncodeToString(b)
}

func signToken(secret string, header, claims map[string]any) string {
	s := jwtPart(header) + "." + jwtPart(claims)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(s))
	return s + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (ct chatTeam) token(h *harness, claims map[string]any) string {
	if _, ok := claims["exp"]; !ok {
		claims["exp"] = h.clock.Now().Add(5 * time.Minute).Unix()
	}
	return signToken(ct.secret, map[string]any{"alg": "HS256", "typ": "JWT"}, claims)
}

type contactSession struct {
	*client
	token     string
	visitor   string
	contactID string
	body      map[string]any
}

func (ct chatTeam) session(h *harness, req map[string]any, origin ...string) contactSession {
	h.t.Helper()
	c := h.client()
	c.origin = ct.origin
	if len(origin) > 0 {
		c.origin = origin[0]
	}
	req["channel_key"] = ct.key
	r := c.expect(http.StatusCreated, "POST", "/client/v1/session", req)
	c.bearer = r.str("token")
	return contactSession{client: c, token: r.str("token"), visitor: r.str("visitor_id"), contactID: r.body["contact"].(map[string]any)["id"].(string), body: r.body}
}

func (ct chatTeam) sessionStatus(h *harness, origin string, req map[string]any) response {
	c := h.client()
	c.origin = origin
	req["channel_key"] = ct.key
	return c.do("POST", "/client/v1/session", req)
}

func (cs contactSession) start(body string) string {
	r := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": body, "client_id": unique("c")})
	return r.body["conversation"].(map[string]any)["id"].(string)
}

func TestChatReplyNotifications(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel
	pair := func(chat any) string {
		m := chat.(map[string]any)
		return fmt.Sprint(m["reply_preview"], " ", m["reply_sound"])
	}
	check := func(when, want string) {
		t.Helper()
		member := pair(ct.owner.expect(http.StatusOK, "GET", path, nil).body["chat"])
		c := h.client()
		c.origin = ct.origin
		client := pair(c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body["chat"])
		if member != want || client != want {
			t.Fatalf("%s: member %s, client %s, want %s", when, member, client, want)
		}
	}
	input := func(fields map[string]any) map[string]any {
		chat := map[string]any{"allowed_origins": []string{ct.origin}, "allow_anonymous": true}
		for k, v := range fields {
			chat[k] = v
		}
		return map[string]any{"chat": chat}
	}
	check("default", "true false")

	cs := ct.session(h, map[string]any{})
	if got := pair(cs.body["inbox"].(map[string]any)["chat"]); got != "true false" {
		t.Fatalf("session: %s", got)
	}
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	frame := func(want string) {
		t.Helper()
		m := ws.nextNot("presence")
		var data map[string]any
		if err := json.Unmarshal(m.Data, &data); err != nil || m.Type != "inbox.updated" {
			t.Fatalf("frame %s: %s %v", m.Type, m.Data, err)
		}
		if got := pair(data["chat"]); got != want {
			t.Fatalf("inbox.updated carries %s, want %s", got, want)
		}
	}

	if got := pair(ct.owner.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Hi there", "reply_preview": false, "reply_sound": true})).body["chat"]); got != "false true" {
		t.Fatalf("PATCH answers %s", got)
	}
	frame("false true")
	check("changed", "false true")

	ct.owner.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Hello"}))
	frame("false true")
	check("absent keeps", "false true")

	key := h.client()
	key.bearer = ct.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "setup", "scopes": []string{"inboxes:read", "inboxes:manage"}}).str("secret")
	key.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Hello", "reply_sound": false}))
	frame("false false")
	check("a key with inboxes:manage", "false false")

	oauth := h.client()
	oauth.bearer = h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin, []string{"inboxes:read", "inboxes:manage"})
	oauth.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Hello", "reply_preview": true}))
	frame("true false")
	oauth.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Hello", "reply_preview": false}))
	frame("false false")

	mcp := h.mcpSession(h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read", "inboxes:manage"}))
	up, errText := callTool(t, mcp, "update_chat_channel", map[string]any{"channel_id": ct.channel, "reply_sound": true})
	if errText != "" || pair(up) != "false true" {
		t.Fatalf("update_chat_channel: %v %s", up, errText)
	}
	frame("false true")
	if up, errText = callTool(t, mcp, "update_chat_channel", map[string]any{"channel_id": ct.channel, "greeting": "Welcome"}); errText != "" || pair(up) != "false true" {
		t.Fatalf("update_chat_channel without the fields: %v %s", up, errText)
	}
	frame("false true")
	check("MCP", "false true")

	if r := ct.agent.expect(http.StatusForbidden, "PATCH", path, input(map[string]any{"reply_sound": false})); r.str("code") != "forbidden" {
		t.Fatalf("agent: %v", r.body)
	}
	if r := other.owner.expect(http.StatusNotFound, "PATCH", path, input(map[string]any{"reply_sound": false})); r.str("code") != "not_found" {
		t.Fatalf("another workspace: %v", r.body)
	}
	check("refused writes", "false true")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/members/"+ct.agentID, map[string]any{"role": "admin"})
	ct.agent.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Welcome", "reply_preview": true}))
	check("an admin", "true true")

	for want, fields := range map[string]map[string]any{"true false": {}, "false true": {"reply_preview": false, "reply_sound": true}} {
		args := map[string]any{"inbox_id": ct.chatInbox, "name": "Docs", "origins": []string{"https://docs.example"}}
		for k, v := range fields {
			args[k] = v
		}
		if ch, errText := callTool(t, mcp, "create_chat_channel", args); errText != "" || pair(ch) != want {
			t.Fatalf("create_chat_channel with %v: %v %s", fields, ch, errText)
		}
	}

	app := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "app", "name": "App"})
	if got := pair(h.client().expect(http.StatusOK, "GET", "/client/v1/channels/"+app.body["app"].(map[string]any)["public_key"].(string), nil).body["chat"]); got != "false false" {
		t.Fatalf("an app channel: %s", got)
	}
}

func TestPreChatSettings(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	path := "/v1/channels/" + ct.channel
	form := func(chat any) string {
		f, ok := chat.(map[string]any)["pre_chat"].(map[string]any)
		if !ok {
			return "absent"
		}
		return fmt.Sprint(f["name"], " ", f["email"], " ", f["timing"])
	}
	pre := func(name, email, timing string) map[string]any {
		return map[string]any{"name": name, "email": email, "timing": timing}
	}
	input := func(fields map[string]any) map[string]any {
		chat := map[string]any{"allowed_origins": []string{ct.origin}, "allow_anonymous": true}
		for k, v := range fields {
			chat[k] = v
		}
		return map[string]any{"chat": chat}
	}
	check := func(when, member, client string) {
		t.Helper()
		c := h.client()
		c.origin = ct.origin
		gotMember := form(ct.owner.expect(http.StatusOK, "GET", path, nil).body["chat"])
		gotClient := form(c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil).body["chat"])
		if gotMember != member || gotClient != client {
			t.Fatalf("%s: member %s, client %s, want %s and %s", when, gotMember, gotClient, member, client)
		}
	}
	const off = "off off before_first_message"
	check("default", off, "absent")

	cs := ct.session(h, map[string]any{})
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	const after = "required optional after_first_message"
	ct.owner.expect(http.StatusOK, "PATCH", path, input(map[string]any{"pre_chat": pre("required", "optional", "after_first_message")}))
	m := ws.nextNot("presence")
	var data map[string]any
	if err := json.Unmarshal(m.Data, &data); err != nil || m.Type != "inbox.updated" || form(data["chat"]) != after {
		t.Fatalf("frame %s: %s %v", m.Type, m.Data, err)
	}
	check("changed", after, after)
	ct.owner.expect(http.StatusOK, "PATCH", path, input(map[string]any{"greeting": "Hello"}))
	check("absent keeps", after, after)

	for want, bad := range map[string]map[string]any{
		"chat.pre_chat.name must be off, optional or required":                     pre("always", "off", "before_first_message"),
		"chat.pre_chat.email must be off, optional or required":                    pre("off", "", "before_first_message"),
		"chat.pre_chat.timing must be before_first_message or after_first_message": pre("off", "off", "never"),
	} {
		r := ct.owner.expect(http.StatusBadRequest, "PATCH", path, input(map[string]any{"pre_chat": bad}))
		if r.str("code") != "validation_failed" || r.str("detail") != want {
			t.Fatalf("%v: %s", bad, r.raw)
		}
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/inboxes/"+ct.chatInbox+"/channels",
			map[string]any{"kind": "chat", "name": "Docs", "chat": input(map[string]any{"pre_chat": bad})["chat"]})
	}
	ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", path, input(map[string]any{"pre_chat": pre("off", "off", "before_first_message")}))
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", path, input(map[string]any{"pre_chat": pre("off", "off", "before_first_message")}))
	check("refused writes", after, after)

	key := h.client()
	key.bearer = ct.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "setup", "scopes": []string{"inboxes:read", "inboxes:manage"}}).str("secret")
	key.expect(http.StatusOK, "PATCH", path, input(map[string]any{"pre_chat": pre("off", "off", "after_first_message")}))
	check("both off", "off off after_first_message", "absent")

	mcp := h.mcpSession(h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read", "inboxes:manage"}))
	for _, args := range []map[string]any{{"pre_chat": pre("off", "required", "before_first_message")}, {"greeting": "Welcome"}} {
		args["channel_id"] = ct.channel
		if up, errText := callTool(t, mcp, "update_chat_channel", args); errText != "" || form(up) != "off required before_first_message" {
			t.Fatalf("update_chat_channel with %v: %v %s", args, up, errText)
		}
	}
	check("MCP", "off required before_first_message", "off required before_first_message")
	if _, errText := callTool(t, mcp, "update_chat_channel", map[string]any{"channel_id": ct.channel, "pre_chat": pre("always", "off", "before_first_message")}); errText == "" {
		t.Fatal("update_chat_channel took an unknown value")
	}
	for want, fields := range map[string]map[string]any{off: {}, after: {"pre_chat": pre("required", "optional", "after_first_message")}} {
		args := map[string]any{"inbox_id": ct.chatInbox, "name": "Docs", "origins": []string{"https://docs.example"}}
		for k, v := range fields {
			args[k] = v
		}
		if ch, errText := callTool(t, mcp, "create_chat_channel", args); errText != "" || form(ch) != want {
			t.Fatalf("create_chat_channel with %v: %v %s", fields, ch, errText)
		}
	}
}

func TestGreetingTranslations(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	channel, inbox := "/v1/channels/"+ct.channel, "/v1/inboxes/"+ct.chatInbox
	chat := func(fields map[string]any) map[string]any {
		body := map[string]any{"allowed_origins": []string{ct.origin}, "allow_anonymous": true}
		for k, v := range fields {
			body[k] = v
		}
		return map[string]any{"chat": body}
	}
	branding := func(fields map[string]any) map[string]any { return map[string]any{"branding": fields} }
	texts := func(at any) string {
		b, _ := json.Marshal(at.(map[string]any)["greeting_translations"])
		return string(b)
	}
	greetings := func(in map[string]any) string {
		return fmt.Sprint(in["chat"].(map[string]any)["greeting"], " / ", in["branding"].(map[string]any)["greeting"])
	}
	visitor := func(language string) *client {
		c := h.client()
		c.origin = ct.origin
		c.language = language
		return c
	}
	check := func(when, language, want string) {
		t.Helper()
		c := visitor(language)
		public := c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
		started := c.expect(http.StatusCreated, "POST", "/client/v1/session", map[string]any{"channel_key": ct.key})
		c.bearer = started.str("token")
		current := c.expect(http.StatusOK, "GET", "/client/v1/session", nil)
		for _, r := range []response{public, started, current} {
			in, ok := r.body["inbox"].(map[string]any)
			if !ok {
				in = r.body
			}
			if got := greetings(in); got != want {
				t.Fatalf("%s, %q: %s, want %s", when, language, got, want)
			}
			if strings.Contains(string(r.raw), "greeting_translations") {
				t.Fatalf("%s: the client API sends the texts of every language: %s", when, r.raw)
			}
		}
	}

	ct.owner.expect(http.StatusOK, "PATCH", inbox, branding(map[string]any{"greeting": "Inbox"}))
	check("no translations", "tr", "Hi there / Inbox")
	if got := texts(ct.owner.expect(http.StatusOK, "GET", channel, nil).body["chat"]); got != "{}" {
		t.Fatalf("a channel without texts answers %s", got)
	}

	in := ct.owner.expect(http.StatusOK, "PATCH", inbox, branding(map[string]any{"greeting": "Inbox", "greeting_translations": map[string]string{"tr": "Kutu", "de": "Postfach"}}))
	if got := texts(in.body["branding"]); got != `{"de":"Postfach","tr":"Kutu"}` {
		t.Fatalf("branding stored %s", got)
	}
	check("only the inbox has texts", "tr", "Hi there / Kutu")
	ch := ct.owner.expect(http.StatusOK, "PATCH", channel, chat(map[string]any{"greeting": "Hello", "greeting_translations": map[string]string{"tr": " Merhaba ", "pt-BR": "Oi", "zh-Hant": "您好"}}))
	if got := texts(ch.body["chat"]); got != `{"pt-br":"Oi","tr":"Merhaba","zh-hant":"您好"}` {
		t.Fatalf("channel stored %s", got)
	}
	for language, want := range map[string]string{
		"":                          "Hello / Inbox",
		"tr":                        "Merhaba / Kutu",
		"TR-tr":                     "Merhaba / Kutu",
		"pt-br":                     "Oi / Inbox",
		"pt":                        "Hello / Inbox",
		"zh-Hant-HK":                "您好 / Inbox",
		"de-AT":                     "Hello / Postfach",
		"fr, en;q=0.9":              "Hello / Inbox",
		"fr, pt-BR;q=0.4, tr;q=0.8": "Merhaba / Kutu",
		"*":                         "Hello / Inbox",
	} {
		check("both have texts", language, want)
	}

	ct.owner.expect(http.StatusOK, "PATCH", channel, chat(map[string]any{"greeting": "Hello again"}))
	ct.owner.expect(http.StatusOK, "PATCH", inbox, branding(map[string]any{"greeting": "Inbox", "color": "#112233"}))
	ct.owner.expect(http.StatusOK, "PATCH", inbox, map[string]any{"ask_for_rating": true})
	check("payloads without the field keep the texts", "tr", "Merhaba / Kutu")
	check("payloads without the field keep the texts", "fr", "Hello again / Inbox")

	many, full := map[string]string{}, map[string]string{}
	for i := range 51 {
		tag := "x" + string(rune('a'+i/26)) + string(rune('a'+i%26))
		many[tag] = "x"
		if i < 50 {
			full[tag] = strings.Repeat("ş", 500)
		}
	}
	for want, bad := range map[string]map[string]any{
		"greeting_translations has at most 50 languages":                       {"greeting": "Hello", "greeting_translations": many},
		"greeting_translations.pt-BR must be 1 to 500 characters":              {"greeting": "Hello", "greeting_translations": map[string]string{"pt-BR": " "}},
		"greeting_translations.tr must be 1 to 500 characters":                 {"greeting": "Hello", "greeting_translations": map[string]string{"tr": strings.Repeat("x", 501)}},
		"greeting_translations.tr must be plain text":                          {"greeting": "Hello", "greeting_translations": map[string]string{"tr": "a\x00b"}},
		"greeting_translations keys must be language tags such as tr or pt-BR": {"greeting": "Hello", "greeting_translations": map[string]string{"tr_TR": "x"}},
		"greeting_translations keys must be unique: pt-br":                     {"greeting": "Hello", "greeting_translations": map[string]string{"pt-BR": "x", "pt-br": "y"}},
		"greeting is required when greeting_translations is set":               {"greeting": " ", "greeting_translations": map[string]string{"tr": "x"}},
	} {
		for path, body := range map[string]map[string]any{channel: chat(bad), inbox: branding(bad)} {
			field := "chat."
			if path == inbox {
				field = "branding."
			}
			if r := ct.owner.expect(http.StatusBadRequest, "PATCH", path, body); r.str("code") != "validation_failed" || r.str("detail") != field+want {
				t.Fatalf("%s: %s, want %s", path, r.raw, field+want)
			}
		}
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", inbox+"/channels", map[string]any{"kind": "chat", "name": "Docs", "chat": chat(bad)["chat"]})
		ct.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/inboxes", map[string]any{"name": "Docs", "slug": "docs", "branding": bad})
	}
	for _, body := range []map[string]any{{}, {"greeting": ""}} {
		if r := ct.owner.expect(http.StatusBadRequest, "PATCH", channel, chat(body)); r.str("detail") != "chat.greeting is required when greeting_translations is set" {
			t.Fatalf("emptying a translated greeting: %s", r.raw)
		}
		if r := ct.owner.expect(http.StatusBadRequest, "PATCH", inbox, branding(body)); r.str("detail") != "branding.greeting is required when greeting_translations is set" {
			t.Fatalf("emptying a translated greeting: %s", r.raw)
		}
	}
	set := map[string]any{"greeting": "Hello", "greeting_translations": map[string]string{"tr": "Selam"}}
	ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", channel, chat(set))
	ct.agent.expectProblem(http.StatusForbidden, "forbidden", "PATCH", inbox, branding(set))
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", channel, chat(set))
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", inbox, branding(set))
	check("refused writes", "tr", "Merhaba / Kutu")

	cs := ct.session(h, map[string]any{})
	if _, status, err := dialContact(h, cs.token, ct.origin, "?locale=tr_TR"); err == nil || status != http.StatusBadRequest {
		t.Fatalf("locale=tr_TR: %d %v", status, err)
	}
	dial := func(query, language string) *wsClient {
		t.Helper()
		ws, _, err := dialContactWith(h, cs.token, http.Header{"Origin": {ct.origin}, "Accept-Language": {language}}, query)
		if err != nil {
			t.Fatal(err)
		}
		ws.ready()
		return ws
	}
	turkish, german, header := dial("?locale=tr-TR", "de"), dial("?locale=de", "tr"), dial("", "tr")
	frame := func(ws *wsClient, want string) {
		t.Helper()
		m := ws.nextNot("presence")
		var data map[string]any
		if err := json.Unmarshal(m.Data, &data); err != nil || m.Type != "inbox.updated" || greetings(data) != want || strings.Contains(string(m.Data), "greeting_translations") {
			t.Fatalf("frame %s: %s %v, want %s", m.Type, m.Data, err, want)
		}
	}
	ct.owner.expect(http.StatusOK, "PATCH", channel, chat(map[string]any{"greeting": "Hello again", "greeting_translations": map[string]string{"tr": "Selam"}}))
	frame(turkish, "Selam / Kutu")
	frame(header, "Selam / Kutu")
	german.quiet(300*time.Millisecond, "presence")
	ct.owner.expect(http.StatusOK, "PATCH", channel, chat(map[string]any{"greeting": "", "greeting_translations": map[string]string{}}))
	frame(turkish, "Kutu / Kutu")
	frame(header, "Kutu / Kutu")
	frame(german, "Postfach / Postfach")
	check("the inbox's greeting stands in", "de", "Postfach / Postfach")
	ct.owner.expect(http.StatusOK, "PATCH", inbox, branding(map[string]any{"greeting": "Inbox", "greeting_translations": map[string]string{}}))
	frame(turkish, "Inbox / Inbox")
	frame(german, "Inbox / Inbox")
	if got := texts(ct.owner.expect(http.StatusOK, "GET", inbox, nil).body["branding"]); got != "null" {
		t.Fatalf("cleared branding answers %s", got)
	}
	ct.owner.expect(http.StatusOK, "PATCH", channel, chat(map[string]any{"greeting": "Hello", "greeting_translations": full}))

	mcp := h.mcpSession(h.oauthToken(ct.owner, ct.ws, "Claude Code", testOrigin+"/mcp", []string{"inboxes:read", "inboxes:manage"}))
	for _, step := range []struct {
		args map[string]any
		want string
	}{
		{map[string]any{"greeting_translations": map[string]string{"pt-BR": "Oi"}}, `{"pt-br":"Oi"}`},
		{map[string]any{"greeting": "Welcome"}, `{"pt-br":"Oi"}`},
		{map[string]any{"greeting": "", "greeting_translations": map[string]string{}}, "null"},
	} {
		step.args["channel_id"] = ct.channel
		if up, errText := callTool(t, mcp, "update_chat_channel", step.args); errText != "" || texts(up) != step.want {
			t.Fatalf("update_chat_channel with %v: %v %s", step.args, up, errText)
		}
	}
	create := map[string]any{"inbox_id": ct.chatInbox, "name": "Docs", "origins": []string{"https://docs.example"}, "greeting_translations": map[string]string{"tr": "Selam"}}
	if _, errText := callTool(t, mcp, "create_chat_channel", create); !strings.Contains(errText, "chat.greeting is required when greeting_translations is set") {
		t.Fatalf("create_chat_channel without a greeting: %q", errText)
	}
	create["greeting"] = "Hello"
	if made, errText := callTool(t, mcp, "create_chat_channel", create); errText != "" || texts(made) != `{"tr":"Selam"}` {
		t.Fatalf("create_chat_channel: %v %s", made, errText)
	}
}

func TestLatestPage(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)
	rcv := newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"conversation.updated"}})
	cs := ct.session(h, map[string]any{})
	path := func(conv string) string { return "/client/v1/conversations/" + conv + "/messages" }
	start := func(cs contactSession, fields map[string]any) string {
		t.Helper()
		fields["body"], fields["client_id"] = "Hi", unique("c")
		r := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", fields)
		if strings.Contains(string(r.raw), "latest_page") {
			t.Fatalf("the contact sees the latest page: %s", r.raw)
		}
		return r.body["conversation"].(map[string]any)["id"].(string)
	}
	say := func(conv string, fields map[string]any) string {
		t.Helper()
		fields["body"], fields["client_id"] = "More", unique("c")
		return cs.expect(http.StatusCreated, "POST", path(conv), fields).str("conversation_id")
	}
	check := func(when, conv, url, title string, at time.Time) {
		t.Helper()
		r := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil)
		got, _ := r.body["latest_page"].(map[string]any)
		if url == "" {
			if r.body["latest_page"] != nil {
				t.Fatalf("%s: latest page %v, want none", when, got)
			}
			return
		}
		seen, err := time.Parse(time.RFC3339Nano, fmt.Sprint(got["seen_at"]))
		gotTitle, _ := got["title"].(string)
		if err != nil || got["url"] != url || gotTitle != title || !seen.Equal(at.Truncate(time.Microsecond)) {
			t.Fatalf("%s: latest page %v, want %s %q at %s", when, got, url, title, at)
		}
	}
	after := lastEvent(ct.owner)
	events := func(when string, want ...string) {
		t.Helper()
		var urls []string
		for _, e := range eventsOf(ct.owner, after, "conversation.updated") {
			p, _ := e["data"].(map[string]any)["latest_page"].(map[string]any)
			urls = append(urls, fmt.Sprint(p["url"]))
		}
		if !slices.Equal(urls, want) {
			t.Fatalf("%s: conversation.updated with %v, want %v", when, urls, want)
		}
		after = lastEvent(ct.owner)
	}

	pricing, billing := ct.origin+"/pricing", ct.origin+"/docs/billing"
	conv := start(cs, map[string]any{"page_url": pricing + "?plan=pro#faq", "page_title": "Pricing"})
	first := h.clock.Now()
	check("start", conv, pricing, "Pricing", first)
	if it := listed(ct.owner.expect(http.StatusOK, "GET", "/v1/conversations", nil), conv); it["latest_page"] == nil || it["latest_page"].(map[string]any)["url"] != pricing {
		t.Fatalf("list item: %v", it["latest_page"])
	}
	members := ct.owner.dial("")
	defer members.close()

	h.clock.Advance(time.Minute)
	for name, fields := range map[string]map[string]any{
		"no page":        {},
		"title alone":    {"page_title": "Billing"},
		"foreign origin": {"page_url": "https://elsewhere.example/docs", "page_title": "Elsewhere"},
		"no address":     {"page_url": "docs/billing"},
		"long address":   {"page_url": ct.origin + "/" + strings.Repeat("a", 2000)},
	} {
		say(conv, fields)
		check(name, conv, pricing, "Pricing", first)
	}
	events("dropped pages")
	say(conv, map[string]any{"page_url": pricing + "?plan=team", "page_title": "Plans"})
	check("same page", conv, pricing, "Plans", h.clock.Now())
	events("same page")

	h.clock.Advance(time.Minute)
	say(conv, map[string]any{"page_url": billing + "#vat", "page_title": "Billing"})
	check("another page", conv, billing, "Billing", h.clock.Now())
	events("another page", billing)
	if m := members.nextOf("conversation.updated"); !strings.Contains(string(m.Data), billing) {
		t.Fatalf("realtime: %s", m.Data)
	}
	h.runWebhooks(ct.ws)
	if hooks := rcv.take(); len(hooks) != 1 || !strings.Contains(string(hooks[0].body), `"latest_page":{`) || !strings.Contains(string(hooks[0].body), billing) {
		t.Fatalf("webhooks: %v", hooks)
	}
	origin := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["page"].(map[string]any)
	if origin["page_url"] != pricing || origin["page_title"] != "Pricing" {
		t.Fatalf("the start page moved: %v", origin)
	}

	h.clock.Advance(time.Minute)
	for _, title := range []string{strings.Repeat("a", 301), "Bil\x00ling"} {
		say(conv, map[string]any{"page_url": billing, "page_title": title})
		check("unusable title", conv, billing, "", h.clock.Now())
	}
	withFile := cs.upload(path(conv), map[string]string{"body": "A file", "client_id": "file-1", "page_url": pricing + "?a=1", "page_title": "Pricing"}, []file{{"a.txt", "text/plain", []byte("a")}})
	if withFile.status != http.StatusCreated {
		t.Fatalf("multipart: %d %s", withFile.status, withFile.raw)
	}
	sent := h.clock.Now()
	check("multipart", conv, pricing, "Pricing", sent)
	h.clock.Advance(time.Minute)
	cs.expect(http.StatusOK, "POST", path(conv), map[string]any{"body": "A file", "client_id": "file-1", "page_url": billing})
	check("repeated client_id", conv, pricing, "Pricing", sent)
	events("multipart and its retry", pricing)
	for _, p := range []string{"/client/v1/conversations", "/client/v1/conversations/" + conv, path(conv)} {
		if r := cs.expect(http.StatusOK, "GET", p, nil); strings.Contains(string(r.raw), "latest_page") {
			t.Fatalf("GET %s shows the latest page: %s", p, r.raw)
		}
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/conversations/"+conv, nil)
	stranger := other.session(h, map[string]any{})
	stranger.expectProblem(http.StatusNotFound, "not_found", "POST", path(conv), map[string]any{"body": "x", "client_id": unique("c"), "page_url": other.origin + "/x"})

	second := start(cs, map[string]any{"page_url": billing, "page_title": "Billing"})
	newer := h.clock.Now()
	h.clock.Advance(time.Minute)
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/merge", map[string]any{"source_ids": []string{second}})
	check("merge of a newer page", conv, billing, "Billing", newer)
	bare := start(cs, map[string]any{})
	check("start without a page", bare, "", "", newer)
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/merge", map[string]any{"source_ids": []string{bare}})
	check("merge of none", conv, billing, "Billing", newer)
	target := start(cs, map[string]any{"page_url": pricing})
	later := h.clock.Now()
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+target+"/merge", map[string]any{"source_ids": []string{conv}})
	check("merge of an older page", target, pricing, "", later)

	h.clock.Advance(time.Minute)
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+target, nil)
	fresh := say(target, map[string]any{"page_url": billing, "page_title": "Billing"})
	check("replaced trashed conversation", fresh, billing, "Billing", h.clock.Now())
	check("trashed conversation", target, pricing, "", later)
	created := eventsOf(ct.owner, after, "conversation.created")
	if p, _ := created[len(created)-1]["data"].(map[string]any)["latest_page"].(map[string]any); p["url"] != billing {
		t.Fatalf("conversation.created of the replacement: %v", created[len(created)-1])
	}
	replaced := h.clock.Now()
	h.clock.Advance(time.Minute)
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+fresh, nil)
	check("replacement without a page", say(fresh, map[string]any{}), billing, "Billing", replaced)

	fb := cs.expect(http.StatusCreated, "POST", "/client/v1/feedback", map[string]any{"category": "bug", "body": "It breaks", "page_url": pricing, "page_title": "Pricing"})
	check("feedback", fb.body["conversation"].(map[string]any)["id"].(string), pricing, "Pricing", h.clock.Now())

	at := newAppTeam(t, h, true)
	app := h.client()
	r := app.expect(http.StatusCreated, "POST", "/client/v1/session", map[string]any{"channel_key": at.key})
	app.bearer = r.str("token")
	appConv := app.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{"body": "Hi", "client_id": unique("c")}).body["conversation"].(map[string]any)["id"].(string)
	app.expect(http.StatusCreated, "POST", path(appConv), map[string]any{"body": "More", "client_id": unique("c"), "page_url": "https://app.example/x"})
	if got := at.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+appConv, nil); got.body["latest_page"] != nil {
		t.Fatalf("app channel: %s", got.raw)
	}
}

func TestClientContactDetails(t *testing.T) {
	t.Parallel()
	h := privateHarness(t)
	ct := newChatTeam(t, h, "live", true)
	const put = "/client/v1/contact"
	ask := func(name, email string, offline bool) {
		t.Helper()
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/channels/"+ct.channel, map[string]any{"chat": map[string]any{
			"allowed_origins": []string{ct.origin}, "allow_anonymous": true, "ask_email_offline": offline,
			"pre_chat": map[string]any{"name": name, "email": email, "timing": "before_first_message"},
		}})
	}
	refused := func(cs contactSession, status int, code, detail string, body map[string]any) {
		t.Helper()
		if r := cs.expect(status, "PUT", put, body); r.str("code") != code || r.str("detail") != detail {
			t.Fatalf("%v: %s", body, r.raw)
		}
	}
	stored := func(contact string) response {
		t.Helper()
		return ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+contact, nil)
	}
	const noName, noEmail = "this channel does not ask for a name", "this channel does not ask for an e-mail address"
	addr := func() string { return unique("visitor") + "@example.com" }

	cs := ct.session(h, map[string]any{})
	ask("off", "off", false)
	refused(cs, http.StatusForbidden, "forbidden", noName, map[string]any{"name": "Ada"})
	refused(cs, http.StatusForbidden, "forbidden", noEmail, map[string]any{"email": addr()})
	cs.expectProblem(http.StatusForbidden, "forbidden", "PUT", put+"/email", map[string]any{"email": addr()})
	refused(cs, http.StatusBadRequest, "validation_failed", "give name or email", map[string]any{})

	ask("required", "off", false)
	refused(cs, http.StatusForbidden, "forbidden", noEmail, map[string]any{"name": "Ada", "email": addr()})
	ask("off", "off", true)
	refused(cs, http.StatusForbidden, "forbidden", noName, map[string]any{"name": "Ada", "email": addr()})
	cs.expect(http.StatusOK, "PUT", put, map[string]any{"email": addr()})

	ask("required", "optional", false)
	cs = ct.session(h, map[string]any{})
	cs.expect(http.StatusOK, "PUT", put+"/email", map[string]any{"email": addr()})
	cs = ct.session(h, map[string]any{})
	for _, name := range []string{"", " \r\n\t ", strings.Repeat("x", 201)} {
		refused(cs, http.StatusBadRequest, "validation_failed", "name must be 1 to 200 characters", map[string]any{"name": name})
	}
	refused(cs, http.StatusBadRequest, "validation_failed", "email is not a valid address", map[string]any{"name": "Ada", "email": "nope"})
	if c := stored(cs.contactID); c.str("name") != "" {
		t.Fatalf("a refused request stored the name: %s", c.raw)
	}

	rcv := newReceiver(t)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/webhooks", map[string]any{"url": rcv.srv.URL, "events": []string{"contact.updated"}})
	members := ct.owner.dial("")
	members.ready()
	typed := addr()
	r := cs.expect(http.StatusOK, "PUT", put, map[string]any{"name": " Ada\r\nLove\u0085lace\u2028\u0007 ", "email": typed})
	if r.str("name") != "Ada Love lace" || r.str("typed_email") != typed || r.str("id") != cs.contactID || r.body["identified"] != false || r.body["email"] != nil {
		t.Fatalf("both fields: %s", r.raw)
	}
	var frame map[string]any
	if err := json.Unmarshal(members.nextOf("contact.updated").Data, &frame); err != nil || frame["name"] != "Ada Love lace" {
		t.Fatalf("contact.updated: %v %v", frame, err)
	}
	h.runWebhooks(ct.ws)
	if hooks := rcv.take(); len(hooks) != 1 || !strings.Contains(string(hooks[0].body), "Ada Love lace") {
		t.Fatalf("%d contact.updated webhooks", len(hooks))
	}
	msg := h.mail.wait(t, typed, 1)[0]
	if strings.Contains(msg.Subject+msg.Text+msg.HTML+msg.To, "Ada") {
		t.Fatalf("the confirmation mail quotes the name: %q %q", msg.Subject, msg.Text)
	}
	if found := ct.owner.expect(http.StatusOK, "GET", "/v1/contacts?q=lace", nil).body["items"].([]any); len(found) != 1 {
		t.Fatalf("search by the typed name found %d contacts", len(found))
	}

	if r = cs.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Grace"}); r.str("name") != "Grace" || r.str("typed_email") != typed {
		t.Fatalf("the visitor's own correction: %s", r.raw)
	}
	typedName := func(contact, want string) {
		t.Helper()
		if n := h.count("SELECT count(*) FROM contacts WHERE id = $1 AND coalesce(typed_name, '') = $2", contact, want); n != 1 {
			t.Fatalf("typed_name is not %q", want)
		}
	}
	keeps := func(when, want string) {
		t.Helper()
		if r := cs.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Visitor"}); r.str("name") != want || stored(cs.contactID).str("name") != want {
			t.Fatalf("%s: %s, want %s", when, r.raw, want)
		}
	}
	for _, name := range []string{"Grace Hopper", "Grace"} {
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+cs.contactID, map[string]any{"name": name})
		keeps("a member's name", name)
		typedName(cs.contactID, "Visitor")
	}
	cs.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Grace"})
	typedName(cs.contactID, "")
	keeps("a member's name the visitor typed too", "Grace")
	h.runWebhooks(ct.ws)
	rcv.take()
	keeps("a member's name", "Grace")
	h.runWebhooks(ct.ws)
	if n := len(rcv.take()); n != 0 {
		t.Fatalf("%d webhooks for a name that was not stored", n)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+cs.contactID, map[string]any{"name": ""})
	keeps("an emptied name", "Visitor")
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+cs.contactID, map[string]any{"attributes": map[string]any{"plan": "pro"}})
	if r = cs.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Ada"}); r.str("name") != "Ada" {
		t.Fatalf("a member's change of another field locked the name: %s", r.raw)
	}

	ada := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "name": "Ada Token"}), "visitor_id": cs.visitor})
	refused(ada, http.StatusForbidden, "forbidden", "a signed-in contact is named by the identity token", map[string]any{"name": "Mallory", "email": addr()})
	if ada.contactID != cs.contactID || stored(ada.contactID).str("name") != "Ada Token" {
		t.Fatal("the token's name was not kept")
	}
	keeps("the token's name, from the browser's earlier session", "Ada Token")
	next := addr()
	if r = ada.expect(http.StatusOK, "PUT", put, map[string]any{"email": next}); r.str("typed_email") != next || r.body["identified"] != true {
		t.Fatalf("an identified contact's address: %s", r.raw)
	}

	early := ct.session(h, map[string]any{})
	becomes := func(visitor string) string {
		return ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "nameless"}), "visitor_id": visitor}).contactID
	}
	if becomes(early.visitor) != early.contactID {
		t.Fatal("the first visitor did not become the contact")
	}
	later := ct.session(h, map[string]any{})
	later.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Typed"})
	becomes(later.visitor)
	typedName(early.contactID, "Typed")
	if r = early.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Corrected"}); r.str("name") != "Corrected" {
		t.Fatalf("a name typed before signing in cannot be corrected: %s", r.raw)
	}

	for _, tc := range []struct {
		sub, has, token, want string
	}{
		{"known-1", "", "", "Typed"},
		{"known-2", "", "Token", "Token"},
		{"known-3", "Member", "", "Member"},
	} {
		known := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": tc.has, "external_ids": []map[string]any{{"inbox_id": ct.chatInbox, "external_id": tc.sub}}}).str("id")
		visitor := ct.session(h, map[string]any{})
		visitor.expect(http.StatusOK, "PUT", put, map[string]any{"name": "Typed"})
		claims := map[string]any{"sub": tc.sub}
		if tc.token != "" {
			claims["name"] = tc.token
		}
		signed := ct.session(h, map[string]any{"identity_token": ct.token(h, claims), "visitor_id": visitor.visitor})
		if got := stored(known).str("name"); signed.contactID != known || got != tc.want {
			t.Fatalf("%s: contact %s of %s is named %q, want %q", tc.sub, signed.contactID, known, got, tc.want)
		}
	}

	app := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{"kind": "app", "name": "App", "app": map[string]any{"allow_anonymous": true}})
	mobile := h.client()
	mobile.bearer = mobile.expect(http.StatusCreated, "POST", "/client/v1/session", map[string]any{"channel_key": app.body["app"].(map[string]any)["public_key"]}).str("token")
	mobile.expectProblem(http.StatusForbidden, "forbidden", "PUT", put, map[string]any{"name": "Ada"})
	mobile.expect(http.StatusOK, "PUT", put, map[string]any{"email": addr()})

	member := h.client()
	member.origin = ct.origin
	member.expectProblem(http.StatusUnauthorized, "unauthenticated", "PUT", put, map[string]any{"name": "Ada"})
	member.bearer = ct.apiKey(h).bearer
	member.expectProblem(http.StatusUnauthorized, "unauthenticated", "PUT", put, map[string]any{"name": "Ada"})
	other := newChatTeam(t, h, "live", true)
	cs.origin = other.origin
	cs.expectProblem(http.StatusForbidden, "origin_not_allowed", "PUT", put, map[string]any{"name": "Ada"})
	cs.origin = ct.origin

	for i := 0; ; i++ {
		r := cs.do("PUT", put, map[string]any{})
		if r.status == http.StatusTooManyRequests && r.str("code") == "rate_limited" {
			break
		}
		if r.status != http.StatusBadRequest || i == 1000 {
			t.Fatalf("request %d: %d %s", i, r.status, r.raw)
		}
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+cs.contactID, map[string]any{"blocked": true})
	cs.expectProblem(http.StatusForbidden, "contact_blocked", "PUT", put, map[string]any{"name": "Ada"})
}

func TestIdentityTokenValidation(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", false)
	now := h.clock.Now()
	hs := map[string]any{"alg": "HS256", "typ": "JWT"}
	valid := func() map[string]any {
		return map[string]any{"sub": "user-1", "exp": now.Add(5 * time.Minute).Unix(), "iat": now.Unix()}
	}
	with := func(k string, v any) map[string]any {
		c := valid()
		if v == nil {
			delete(c, k)
		} else {
			c[k] = v
		}
		return c
	}
	good := signToken(ct.secret, hs, valid())
	parts := strings.Split(good, ".")
	cases := map[string]string{
		"alg none":        jwtPart(map[string]any{"alg": "none"}) + "." + jwtPart(valid()) + ".",
		"alg HS512":       signToken(ct.secret, map[string]any{"alg": "HS512"}, valid()),
		"alg RS256":       signToken(ct.secret, map[string]any{"alg": "RS256"}, valid()),
		"wrong secret":    signToken("yuva_is_not-the-secret", hs, valid()),
		"missing exp":     signToken(ct.secret, hs, with("exp", nil)),
		"expired":         signToken(ct.secret, hs, with("exp", now.Add(-time.Minute).Unix())),
		"exp too far":     signToken(ct.secret, hs, with("exp", now.Add(11*time.Minute).Unix())),
		"exp not number":  signToken(ct.secret, hs, with("exp", "soon")),
		"iat in future":   signToken(ct.secret, hs, with("iat", now.Add(5*time.Minute).Unix())),
		"missing sub":     signToken(ct.secret, hs, with("sub", nil)),
		"bad email":       signToken(ct.secret, hs, with("email", "not an address")),
		"attrs not obj":   signToken(ct.secret, hs, with("attrs", []string{"x"})),
		"tampered claims": parts[0] + "." + jwtPart(with("sub", "someone-else")) + "." + parts[2],
		"two parts":       parts[0] + "." + parts[1],
		"garbage":         "not-a-token",
	}
	for name, tok := range cases {
		r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": tok})
		if r.status != http.StatusUnauthorized || r.str("code") != "invalid_identity_token" {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": good})
	if r.status != http.StatusCreated || !r.body["contact"].(map[string]any)["identified"].(bool) {
		t.Fatalf("valid token: %d %s", r.status, r.raw)
	}
	if _, ok := r.body["visitor_id"]; ok {
		t.Fatalf("identified session has a visitor id: %s", r.raw)
	}
	rotated := ct.owner.expect(http.StatusOK, "POST", "/v1/inboxes/"+ct.chatInbox+"/identity-secret", nil).str("identity_secret")
	if r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": good}); r.status != http.StatusUnauthorized {
		t.Fatalf("token signed with the old secret: %d %s", r.status, r.raw)
	}
	ct.secret = rotated
	ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "user-1"})})
}

func TestClientOriginsAndAnonymous(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", false)
	other := newChatTeam(t, h, "live", true)

	preflight := func(origin string) *http.Response {
		req, _ := http.NewRequest("OPTIONS", h.url+"/client/v1/session", nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("Access-Control-Request-Method", "POST")
		req.Header.Set("Access-Control-Request-Headers", "content-type,authorization")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res
	}
	if res := preflight(ct.origin); res.StatusCode != http.StatusNoContent || res.Header.Get("Access-Control-Allow-Origin") != ct.origin ||
		!strings.Contains(res.Header.Get("Access-Control-Allow-Headers"), "Authorization") {
		t.Fatalf("preflight from an allowed origin: %d %v", res.StatusCode, res.Header)
	}
	if res := preflight("https://evil.example"); res.StatusCode != http.StatusForbidden || !readableRefusal(res.Header, "https://evil.example") {
		t.Fatalf("preflight from an unknown origin: %d %v", res.StatusCode, res.Header)
	}

	r := ct.sessionStatus(h, ct.origin, map[string]any{})
	if r.status != http.StatusForbidden || r.str("code") != "anonymous_not_allowed" {
		t.Fatalf("anonymous on a closed channel: %d %s", r.status, r.raw)
	}
	r = ct.sessionStatus(h, other.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u"})})
	if r.status != http.StatusForbidden || r.str("code") != "origin_not_allowed" {
		t.Fatalf("session from another channel's origin: %d %s", r.status, r.raw)
	}
	r = ct.sessionStatus(h, "https://evil.example", map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u"})})
	if r.status != http.StatusForbidden || r.str("code") != "origin_not_allowed" || !readableRefusal(r.header, "https://evil.example") {
		t.Fatalf("session from an unknown origin: %d %v %s", r.status, r.header, r.raw)
	}
	r = ct.sessionStatus(h, "", map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u"})})
	if r.status != http.StatusForbidden || r.str("code") != "origin_not_allowed" {
		t.Fatalf("chat session without Origin: %d %s", r.status, r.raw)
	}
	if res := preflight(testOrigin); res.StatusCode != http.StatusNoContent || res.Header.Get("Access-Control-Allow-Origin") != testOrigin {
		t.Fatalf("preflight from the server's own origin: %d %v", res.StatusCode, res.Header)
	}
	own := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "own"})}, testOrigin)
	own.start("from the panel's preview")
	ws, _, err := dialContact(h, own.token, testOrigin, "")
	if err != nil {
		t.Fatalf("socket from the server's own origin: %v", err)
	}
	ws.ready()
	sameOrigin := func(site string) response {
		b, _ := json.Marshal(map[string]any{"channel_key": ct.key, "identity_token": ct.token(h, map[string]any{"sub": "same"})})
		req, _ := http.NewRequest("POST", h.url+"/client/v1/session", bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		if site != "" {
			req.Header.Set("Sec-Fetch-Site", site)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out := response{status: res.StatusCode, header: res.Header}
		out.raw, _ = io.ReadAll(res.Body)
		_ = json.Unmarshal(out.raw, &out.body)
		return out
	}
	if r := sameOrigin("same-origin"); r.status != http.StatusCreated {
		t.Fatalf("same-origin session without Origin: %d %s", r.status, r.raw)
	}
	for _, site := range []string{"same-site", "cross-site", "none"} {
		if r := sameOrigin(site); r.status != http.StatusForbidden || r.str("code") != "origin_not_allowed" {
			t.Fatalf("%s session without Origin: %d %s", site, r.status, r.raw)
		}
	}
	nf := h.client()
	nf.origin = ct.origin
	nf.expectProblem(http.StatusNotFound, "not_found", "POST", "/client/v1/session", map[string]any{"channel_key": "yuva_pk_unknown"})

	cs := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u"})})
	if got := cs.do("GET", "/client/v1/conversations", nil).header.Get("Access-Control-Allow-Origin"); got != ct.origin {
		t.Fatalf("Access-Control-Allow-Origin %q", got)
	}
	conv := cs.start("hello")
	for _, origin := range []string{other.origin, "https://evil.example"} {
		cs.origin = origin
		for _, call := range []struct {
			method, path string
			body         any
		}{
			{"GET", "/client/v1/channels/" + ct.key, nil},
			{"POST", "/client/v1/session", map[string]any{"channel_key": ct.key}},
			{"GET", "/client/v1/session", nil},
			{"GET", "/client/v1/conversations", nil},
			{"POST", "/client/v1/conversations", map[string]any{"body": "x", "client_id": unique("c")}},
			{"GET", "/client/v1/conversations/" + conv, nil},
			{"GET", "/client/v1/conversations/" + conv + "/messages", nil},
			{"POST", "/client/v1/conversations/" + conv + "/messages", map[string]any{"body": "x", "client_id": unique("c")}},
			{"POST", "/client/v1/conversations/" + conv + "/read", map[string]any{}},
			{"PUT", "/client/v1/contact/email", map[string]any{"email": "success@simulator.amazonses.com"}},
			{"PUT", "/client/v1/contact", map[string]any{"name": "Ada"}},
			{"DELETE", "/client/v1/session", nil},
		} {
			r := cs.do(call.method, call.path, call.body)
			if r.status != http.StatusForbidden || r.str("code") != "origin_not_allowed" {
				t.Fatalf("%s %s from %s: %d %s", call.method, call.path, origin, r.status, r.raw)
			}
			if acao := r.header.Get("Access-Control-Allow-Origin"); acao != "" && acao != origin {
				t.Fatalf("%s %s from %s: Access-Control-Allow-Origin %q", call.method, call.path, origin, acao)
			}
			if r.header.Get("Access-Control-Allow-Credentials") != "" || !slices.Contains(r.header.Values("Vary"), "Origin") {
				t.Fatalf("%s %s from %s: %v", call.method, call.path, origin, r.header)
			}
		}
	}
	cs.origin = ct.origin
	cs.expect(http.StatusOK, "GET", "/client/v1/session", nil)
	_, status, err := dialContact(h, cs.token, other.origin, "")
	if err == nil || status != http.StatusForbidden {
		t.Fatalf("socket from another origin: %d %v", status, err)
	}
	unauth := h.client()
	unauth.origin = ct.origin
	unauth.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/client/v1/conversations", nil)
	unauth.bearer = "yuva_cs_nope"
	unauth.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/client/v1/conversations", nil)

	anon := other.session(h, map[string]any{})
	if anon.visitor == "" || anon.body["contact"].(map[string]any)["identified"].(bool) {
		t.Fatalf("anonymous session: %v", anon.body)
	}
	again := other.session(h, map[string]any{"visitor_id": anon.visitor})
	if again.contactID != anon.contactID || again.visitor != anon.visitor {
		t.Fatalf("visitor id did not resume the visitor: %s vs %s", again.contactID, anon.contactID)
	}
	fresh := other.session(h, map[string]any{"visitor_id": "yuva_v_made-up"})
	if fresh.contactID == anon.contactID || fresh.visitor == "yuva_v_made-up" {
		t.Fatal("an unknown visitor id resumed a visitor")
	}
	if ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "x"}), "visitor_id": anon.visitor}).contactID == anon.contactID {
		t.Fatal("a visitor id of another inbox was used")
	}

	cs.expect(http.StatusNoContent, "DELETE", "/client/v1/session", nil)
	cs.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/client/v1/session", nil)

	other.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+anon.contactID, map[string]any{"blocked": true})
	anon.origin = other.origin
	anon.expectProblem(http.StatusForbidden, "contact_blocked", "GET", "/client/v1/conversations", nil)
	r = other.sessionStatus(h, other.origin, map[string]any{"visitor_id": anon.visitor})
	if r.status != http.StatusForbidden || r.str("code") != "contact_blocked" {
		t.Fatalf("blocked visitor: %d %s", r.status, r.raw)
	}
}

func TestContactMergeRules(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)

	anon := ct.session(h, map[string]any{})
	conv := anon.start("hello from a visitor")
	promoted := ct.session(h, map[string]any{
		"identity_token": ct.token(h, map[string]any{"sub": "u-1", "name": "Ada Lovelace", "email": "ada@example.com", "email_verified": true, "locale": "tr", "attrs": map[string]any{"plan": "pro"}}),
		"visitor_id":     anon.visitor,
	})
	if promoted.contactID != anon.contactID {
		t.Fatalf("a new visitor was not identified in place: %s vs %s", promoted.contactID, anon.contactID)
	}
	c := ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+promoted.contactID, nil)
	if c.str("name") != "Ada Lovelace" || c.str("locale") != "tr" || c.body["attributes"].(map[string]any)["plan"] != "pro" ||
		c.body["emails"].([]any)[0] != "ada@example.com" || c.body["external_ids"].([]any)[0].(map[string]any)["external_id"] != "u-1" {
		t.Fatalf("identified contact: %s", c.raw)
	}
	if again := ct.session(h, map[string]any{"visitor_id": anon.visitor}); again.contactID == promoted.contactID {
		t.Fatal("the visitor id still opens the identified contact anonymously")
	}

	visitor := ct.session(h, map[string]any{})
	conv2 := visitor.start("second visitor")
	merged := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": visitor.visitor})
	if merged.contactID != promoted.contactID {
		t.Fatalf("sub did not find the contact: %s", merged.contactID)
	}
	ids := map[string]bool{}
	for _, it := range merged.expect(http.StatusOK, "GET", "/client/v1/conversations", nil).body["items"].([]any) {
		ids[it.(map[string]any)["id"].(string)] = true
	}
	if !ids[conv] || !ids[conv2] {
		t.Fatalf("conversations after the merge: %v", ids)
	}
	ct.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/contacts/"+visitor.contactID, nil)
	visitor.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/client/v1/conversations", nil)
	if got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv2, nil).str("contact_id"); got != promoted.contactID {
		t.Fatalf("merged conversation belongs to %s", got)
	}
	for _, m := range messages(ct.owner, conv2) {
		if a := m["author"].(map[string]any); a["type"] == "contact" && a["contact_id"] != promoted.contactID {
			t.Fatalf("message author not moved: %v", a)
		}
	}

	byEmail := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-3", "email": "AYSE@example.com", "email_verified": true})})
	if byEmail.contactID != ct.contact {
		t.Fatalf("token e-mail did not find the existing contact: %s vs %s", byEmail.contactID, ct.contact)
	}

	typed := ct.session(h, map[string]any{})
	r := typed.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": "ayse@example.com"})
	if r.str("typed_email") != "ayse@example.com" || r.body["email"] != nil || r.str("id") == ct.contact {
		t.Fatalf("typed e-mail: %s", r.raw)
	}
	if typed2 := ct.session(h, map[string]any{"visitor_id": typed.visitor}); typed2.contactID != typed.contactID {
		t.Fatal("typed e-mail changed the visitor's contact")
	}
	c = ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+typed.contactID, nil)
	if len(c.body["emails"].([]any)) != 0 {
		t.Fatalf("a typed e-mail became a contact address: %s", c.raw)
	}
}

func TestIdentityTokenJTI(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", false)
	once := ct.token(h, map[string]any{"sub": "u-1", "jti": "token-1"})
	ct.session(h, map[string]any{"identity_token": once})
	if r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": once}); r.status != http.StatusUnauthorized || r.str("code") != "invalid_identity_token" {
		t.Fatalf("reused jti: %d %s", r.status, r.raw)
	}
	plain := ct.token(h, map[string]any{"sub": "u-1"})
	ct.session(h, map[string]any{"identity_token": plain})
	ct.session(h, map[string]any{"identity_token": plain})
	if r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "jti": 7})}); r.status != http.StatusUnauthorized {
		t.Fatalf("jti as a number: %d %s", r.status, r.raw)
	}
	h.clock.Advance(6 * time.Minute)
	ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "jti": "token-1"})})
}

func TestIdentityTokenEmailLinking(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	addr := unique("first") + "@example.com"
	first := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "name": "First", "email": addr, "email_verified": true, "attrs": map[string]any{"plan": "pro"}})})
	contact := func(id string) response {
		return ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+id, nil)
	}
	if got := contact(first.contactID); len(got.body["emails"].([]any)) != 1 {
		t.Fatalf("verified e-mail not stored: %s", got.raw)
	}

	second := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-2", "name": "Second", "email": addr, "email_verified": true, "attrs": map[string]any{"plan": "free"}})})
	if second.contactID == first.contactID {
		t.Fatal("a second external id was linked to a contact that already has one in this inbox")
	}
	got := contact(first.contactID)
	if got.str("name") != "First" || got.body["attributes"].(map[string]any)["plan"] != "pro" || len(got.body["external_ids"].([]any)) != 1 {
		t.Fatalf("the first contact changed: %s", got.raw)
	}
	if again := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"})}); again.contactID != first.contactID {
		t.Fatal("u-1 no longer finds its contact")
	}

	if unverified := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-3", "email": "AYSE@example.com"})}); unverified.contactID == ct.contact {
		t.Fatal("an unverified e-mail linked an existing contact")
	}
	plain := unique("plain") + "@example.com"
	stored := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-4", "email": plain, "email_verified": false})})
	got = contact(stored.contactID)
	if len(got.body["emails"].([]any)) != 0 || stored.body["contact"].(map[string]any)["typed_email"] != plain {
		t.Fatalf("an unverified e-mail: %s %v", got.raw, stored.body["contact"])
	}
	if again := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-5", "email": plain, "email_verified": true})}); again.contactID == stored.contactID {
		t.Fatal("an address stored from an unverified claim linked another identity")
	}
	if r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-6", "email": plain, "email_verified": "yes"})}); r.status != http.StatusUnauthorized {
		t.Fatalf("email_verified as a string: %d %s", r.status, r.raw)
	}

	other := ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Other app", "slug": unique("other")}).body["inbox"].(map[string]any)["id"].(string)
	shared := unique("shared") + "@example.com"
	elsewhere := ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{
		"name": "Kept", "emails": []string{shared}, "attributes": map[string]any{"plan": "team"},
		"external_ids": []map[string]any{{"inbox_id": other, "external_id": "x-1"}},
	}).str("id")
	linked := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-7", "name": "Changed", "email": shared, "email_verified": true, "attrs": map[string]any{"plan": "free", "seats": 3}})})
	if linked.contactID != elsewhere {
		t.Fatal("a verified e-mail did not link a contact known only in another inbox")
	}
	got = contact(elsewhere)
	attrs := got.body["attributes"].(map[string]any)
	if got.str("name") != "Kept" || attrs["plan"] != "team" || attrs["seats"] != float64(3) || len(got.body["external_ids"].([]any)) != 2 {
		t.Fatalf("contact of another inbox after linking: %s", got.raw)
	}
}

func TestContactSeesOnlyOwnPublicMessages(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	outsider := newChatTeam(t, h, "live", true)
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Deniz Kaya"})

	cs := ct.session(h, map[string]any{})
	conv := cs.start("I need help")
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "secret note about the customer"})
	reply := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "How can I help?"})
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "pending"})

	var noteAtt, replyAtt string
	for kind, dst := range map[string]*string{"note": &noteAtt, "message": &replyAtt} {
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		_ = mw.WriteField("kind", kind)
		_ = mw.WriteField("body", kind+" with file")
		fw, _ := mw.CreateFormFile("files", kind+".txt")
		_, _ = fw.Write([]byte("hello " + kind))
		_ = mw.Close()
		req, _ := http.NewRequest("POST", h.url+"/v1/conversations/"+conv+"/messages", &buf)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		res, err := ct.owner.http.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		var m map[string]any
		_ = json.NewDecoder(res.Body).Decode(&m)
		res.Body.Close()
		*dst = m["attachments"].([]any)[0].(map[string]any)["id"].(string)
	}

	r := cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages?order=desc", nil)
	raw := string(r.raw)
	for _, leak := range []string{"secret note", "note with file", ct.agentID, "@example.com", "member_id", "status_changed", "delivery"} {
		if strings.Contains(raw, leak) {
			t.Fatalf("contact sees %q: %s", leak, raw)
		}
	}
	items := r.body["items"].([]any)
	if len(items) != 3 {
		t.Fatalf("want the visitor's message and two replies, got %s", raw)
	}
	var sawReply bool
	for _, it := range items {
		m := it.(map[string]any)
		if m["id"] == reply.str("id") {
			sawReply = true
			a := m["author"].(map[string]any)
			if a["type"] != "member" || a["name"] != "Deniz Kaya" || a["initials"] != "DK" || m["direction"] != "out" {
				t.Fatalf("reply author: %v", m)
			}
		}
	}
	if !sawReply {
		t.Fatalf("reply missing: %s", raw)
	}
	list := cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil)
	item := list.body["items"].([]any)[0].(map[string]any)
	if item["status"] != "pending" || item["unread"] != true || item["last_message"].(map[string]any)["text"] != "message with file" {
		t.Fatalf("conversation list: %s", list.raw)
	}
	read := cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/read", nil)
	if read.body["unread"] != false {
		t.Fatalf("read: %s", read.raw)
	}

	res := cs.do("GET", "/client/v1/attachments/"+replyAtt, nil)
	if res.status != http.StatusOK || string(res.raw) != "hello message" {
		t.Fatalf("reply attachment: %d %s", res.status, res.raw)
	}
	cs.expectProblem(http.StatusNotFound, "not_found", "GET", "/client/v1/attachments/"+noteAtt, nil)

	again := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "still there?", "client_id": "m-1"})
	if dup := cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "still there?", "client_id": "m-1"}); dup.str("id") != again.str("id") {
		t.Fatal("client_id was not idempotent")
	}
	if st := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("status"); st != "open" {
		t.Fatalf("a contact message did not reopen the conversation: %s", st)
	}

	others := []string{ct.conversation(ct.owner)}
	stranger := ct.session(h, map[string]any{})
	others = append(others, stranger.start("someone else"))
	foreign := outsider.session(h, map[string]any{})
	others = append(others, foreign.start("another workspace"))
	for _, id := range others {
		cs.expectProblem(http.StatusNotFound, "not_found", "GET", "/client/v1/conversations/"+id, nil)
		cs.expectProblem(http.StatusNotFound, "not_found", "GET", "/client/v1/conversations/"+id+"/messages", nil)
		cs.expectProblem(http.StatusNotFound, "not_found", "POST", "/client/v1/conversations/"+id+"/messages", map[string]any{"body": "x"})
		cs.expectProblem(http.StatusNotFound, "not_found", "POST", "/client/v1/conversations/"+id+"/read", nil)
		cs.expectProblem(http.StatusNotFound, "not_found", "POST", "/client/v1/conversations/"+id+"/typing", nil)
	}
	for _, it := range cs.expect(http.StatusOK, "GET", "/client/v1/conversations", nil).body["items"].([]any) {
		if id := it.(map[string]any)["id"]; id != conv {
			t.Fatalf("contact lists %v", id)
		}
	}
	cs.workspace = ct.ws
	cs.expectProblem(http.StatusUnauthorized, "unauthenticated", "GET", "/v1/conversations/"+conv, nil)
}

func dialContact(h *harness, token, origin, query string) (*wsClient, int, error) {
	h.t.Helper()
	return dialContactWith(h, token, http.Header{"Origin": {origin}}, query)
}

func dialContactWith(h *harness, token string, header http.Header, query string) (*wsClient, int, error) {
	h.t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for !h.hub.Listening() {
		if time.Now().After(deadline) {
			h.t.Fatal("realtime listener did not start")
		}
		time.Sleep(10 * time.Millisecond)
	}
	u := "ws" + strings.TrimPrefix(h.url, "http") + "/client/v1/realtime" + query
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	conn, res, err := websocket.Dial(ctx, u, &websocket.DialOptions{
		HTTPHeader: header, Subprotocols: []string{"yuva", "yuva.token." + token},
	})
	status := 0
	if res != nil {
		status = res.StatusCode
	}
	if err != nil {
		return nil, status, err
	}
	if conn.Subprotocol() != "yuva" {
		h.t.Fatalf("subprotocol %q", conn.Subprotocol())
	}
	w := &wsClient{t: h.t, conn: conn, msgs: make(chan wsMessage, 1000), err: make(chan error, 1)}
	go func() {
		for {
			_, b, err := conn.Read(context.Background())
			if err != nil {
				w.err <- err
				return
			}
			var m wsMessage
			if err := json.Unmarshal(b, &m); err != nil {
				w.err <- err
				return
			}
			w.msgs <- m
		}
	}()
	h.t.Cleanup(func() { _ = conn.CloseNow() })
	return w, status, nil
}

func (w *wsClient) nextNot(skip ...string) wsMessage {
	w.t.Helper()
	for {
		m := w.next()
		if !strings.Contains(" "+strings.Join(skip, " ")+" ", " "+m.Type+" ") {
			return m
		}
	}
}

func (w *wsClient) quiet(d time.Duration, skip ...string) {
	w.t.Helper()
	deadline := time.After(d)
	for {
		select {
		case m := <-w.msgs:
			if !strings.Contains(" "+strings.Join(skip, " ")+" ", " "+m.Type+" ") {
				w.t.Fatalf("unexpected %s: %s", m.Type, m.Data)
			}
		case <-deadline:
			return
		}
	}
}

func TestClientRealtimeFiltering(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("hi")
	other := ct.session(h, map[string]any{})
	otherConv := other.start("not yours")

	if _, status, err := dialContact(h, "yuva_cs_nope", ct.origin, ""); err == nil || status != http.StatusUnauthorized {
		t.Fatalf("socket with a bad token: %d %v", status, err)
	}
	if _, status, err := dialContact(h, cs.token, ct.origin, "?token="+cs.token); err == nil || status != http.StatusUnauthorized {
		t.Fatalf("socket with the token in the query: %d %v", status, err)
	}
	members := ct.agent.dial("")
	members.ready()
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	if p := ws.next(); p.Type != "presence" || !strings.Contains(string(p.Data), `"available":true`) {
		t.Fatalf("first presence: %s %s", p.Type, p.Data)
	}

	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+otherConv+"/messages", map[string]any{"kind": "message", "body": "for the other visitor"})
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "internal"})
	labels := ct.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "vip", "color": "#ff0000"})
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"labels": []string{labels.str("id")}})
	m := ws.nextNot("presence")
	if m.Type != "read" || m.ConversationID != conv {
		t.Fatalf("the member's note moves the read receipt: %s %s", m.Type, m.Data)
	}
	h.clock.Advance(time.Second)
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "Hello!"})
	m = ws.nextNot("presence")
	helloID := m.ID
	if m.Type != "message.created" || m.ConversationID != conv || m.ID == 0 || !strings.Contains(string(m.Data), `"Hello!"`) ||
		strings.Contains(string(m.Data), "member_id") {
		t.Fatalf("first frame after the reply: %s %s", m.Type, m.Data)
	}
	if m = ws.nextNot("presence"); m.Type != "read" {
		t.Fatalf("the member's reply moves the read receipt: %s %s", m.Type, m.Data)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"status": "closed"})
	m = ws.nextNot("presence")
	if m.Type != "conversation.updated" || !strings.Contains(string(m.Data), `"status":"closed"`) || strings.Contains(string(m.Data), "labels") {
		t.Fatalf("status frame: %s %s", m.Type, m.Data)
	}

	ct.agent.expect(http.StatusNoContent, "POST", "/v1/conversations/"+conv+"/typing", map[string]any{"typing": true})
	m = ws.nextNot("presence")
	if m.Type != "typing" || m.ID != 0 || !strings.Contains(string(m.Data), `"type":"member"`) || strings.Contains(string(m.Data), ct.agentID) {
		t.Fatalf("member typing on the contact socket: %s %s", m.Type, m.Data)
	}
	cs.expect(http.StatusNoContent, "POST", "/client/v1/conversations/"+conv+"/typing", nil)
	for {
		m = members.next()
		if m.Type == "typing" {
			break
		}
	}
	if m.ConversationID != conv || !strings.Contains(string(m.Data), `"type":"contact"`) || !strings.Contains(string(m.Data), cs.contactID) {
		t.Fatalf("contact typing on /v1/realtime: %s", m.Data)
	}

	h.clock.Advance(time.Second)
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "thanks"})
	ws.until(messageIn(conv))
	ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/"+conv+"/read", nil)
	m = ws.nextNot("presence")
	if m.Type != "read" || !strings.Contains(string(m.Data), `"read_at"`) {
		t.Fatalf("read frame: %s %s", m.Type, m.Data)
	}

	conv2 := cs.start("another one")
	m = ws.nextNot("presence")
	if m.Type != "conversation.created" || m.ConversationID != conv2 {
		t.Fatalf("own new conversation: %s %s", m.Type, m.Data)
	}
	if m = ws.nextNot("presence"); m.Type != "message.created" || m.ConversationID != conv2 {
		t.Fatalf("own new message: %s %s", m.Type, m.Data)
	}
	ws.quiet(300*time.Millisecond, "presence")

	ws.close()
	resumed, _, err := dialContact(h, cs.token, ct.origin, fmt.Sprintf("?last_event_id=%d", helloID))
	if err != nil {
		t.Fatal(err)
	}
	var types []string
	for _, m := range resumed.until(func(m wsMessage) bool { return m.Type == "ready" }) {
		types = append(types, m.Type)
	}
	if got := strings.Join(types, " "); got != "read conversation.updated conversation.updated message.created read conversation.created message.created ready" {
		t.Fatalf("replay: %s", got)
	}
	if _, status, err := dialContact(h, cs.token, ct.origin, "?last_event_id=1"); err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("resume from an unknown id: %d %v", status, err)
	}
}

func TestClientRealtimeConversationCreatedWhileConnecting(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	other := ct.session(h, map[string]any{})

	ctx := context.Background()
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "LOCK TABLE realtime_connections IN SHARE MODE"); err != nil {
		t.Fatal(err)
	}
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	// The socket records its connection after it has loaded the contact's conversations.
	deadline := time.Now().Add(10 * time.Second)
	for h.count("SELECT count(*) FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE c.relname = 'realtime_connections' AND NOT l.granted") == 0 {
		if time.Now().After(deadline) {
			t.Fatal("the socket never waited to record its connection")
		}
		time.Sleep(5 * time.Millisecond)
	}
	conv := cs.start("first message")
	otherConv := other.start("another visitor's first message")
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}

	ws.ready()
	if m := ws.nextNot("presence"); m.Type != "conversation.created" || m.ConversationID != conv {
		t.Fatalf("conversation created while connecting: %s %s", m.Type, m.Data)
	}
	if m := ws.nextNot("presence"); m.Type != "message.created" || m.ConversationID != conv {
		t.Fatalf("first message: %s %s", m.Type, m.Data)
	}
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+otherConv+"/messages", map[string]any{"kind": "message", "body": "for the other visitor"})
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+otherConv, nil)
	ct.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
	if m := ws.nextNot("presence"); m.Type != "conversation.removed" || m.ConversationID != conv {
		t.Fatalf("removed frame: %s %s", m.Type, m.Data)
	}
	ws.quiet(300*time.Millisecond, "presence")
}

func TestPresenceRules(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	presence := func() map[string]any {
		r := cs.expect(http.StatusOK, "GET", "/client/v1/session", nil)
		p, _ := r.body["inbox"].(map[string]any)["presence"].(map[string]any)
		return p
	}
	if p := presence(); p["available"] != false {
		t.Fatalf("nobody connected: %v", p)
	}
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Ali Veli"})
	agentWS := ct.agent.dial("")
	agentWS.ready()
	if p := presence(); p["available"] != true || p["members"].([]any)[0].(map[string]any)["initials"] != "AV" {
		t.Fatalf("agent connected: %v", p)
	}
	if me := ct.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "away"}); me.body["person"].(map[string]any)["availability"] != "away" {
		t.Fatalf("availability: %s", me.raw)
	}
	if p := presence(); p["available"] != false {
		t.Fatalf("agent away: %v", p)
	}
	ct.agent.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"availability": "auto"})
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+ct.chatInbox+"/members/"+ct.agentID, nil)
	if p := presence(); p["available"] != false {
		t.Fatalf("agent without access: %v", p)
	}
	ct.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+ct.chatInbox+"/members/"+ct.agentID, nil)
	if p := presence(); p["available"] != true {
		t.Fatalf("access back: %v", p)
	}

	other := map[string]string{"mon": "tue", "tue": "wed", "wed": "thu", "thu": "fri", "fri": "sat", "sat": "sun", "sun": "mon"}
	today := strings.ToLower(h.clock.Now().UTC().Weekday().String()[:3])
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{
		"timezone": "UTC", "business_hours": map[string]any{"enabled": true, "intervals": []any{map[string]any{"day": other[today], "start": "00:00", "end": "24:00"}}},
	})
	r := cs.expect(http.StatusOK, "GET", "/client/v1/session", nil)
	if in := r.body["inbox"].(map[string]any); in["open_now"] != false || in["presence"].(map[string]any)["available"] != false {
		t.Fatalf("outside business hours: %s", r.raw)
	}
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{
		"business_hours": map[string]any{"enabled": true, "intervals": []any{map[string]any{"day": today, "start": "00:00", "end": "24:00"}}},
	})
	if p := presence(); p["available"] != true {
		t.Fatalf("within business hours: %v", p)
	}

	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	if p := ws.next(); p.Type != "presence" || !strings.Contains(string(p.Data), `"available":true`) {
		t.Fatalf("presence frame: %s %s", p.Type, p.Data)
	}
	agentWS.close()
	if p := ws.next(); p.Type != "presence" || !strings.Contains(string(p.Data), `"available":false`) {
		t.Fatalf("presence after the agent left: %s %s", p.Type, p.Data)
	}

	ct.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+ct.chatInbox, map[string]any{"mode": "async"})
	r = cs.expect(http.StatusOK, "GET", "/client/v1/session", nil)
	in := r.body["inbox"].(map[string]any)
	if _, ok := in["presence"]; ok || in["expected_reply_minutes"] != float64(30) || in["mode"] != "async" {
		t.Fatalf("async inbox: %s", r.raw)
	}
	if in["chat"].(map[string]any)["greeting"] != "Hi there" {
		t.Fatalf("chat settings: %s", r.raw)
	}
}

func TestNextOpening(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	start := time.Date(2027, 4, 24, 10, 0, 0, 0, time.UTC)
	h.clock.Set(start)
	ct := newChatTeam(t, h, "live", true)
	site := h.client()
	site.origin = ct.origin
	on := func(hours map[string]any, ivs ...string) map[string]any {
		list := []map[string]any{}
		for _, iv := range ivs {
			f := strings.Fields(iv)
			list = append(list, map[string]any{"day": f[0], "start": f[1], "end": f[2]})
		}
		hours["enabled"], hours["intervals"] = true, list
		return hours
	}
	paused := weekHours("09:00", "17:00", closedOn("2027-04-23", "2027-04-23"))
	paused["enabled"] = false
	var everyDay []map[string]any
	for m := time.January; m <= time.December; m++ {
		first := time.Date(2024, m, 1, 0, 0, 0, 0, time.UTC)
		everyDay = append(everyDay, closedYearly(first.Format(time.DateOnly), first.AddDate(0, 1, -1).Format(time.DateOnly)))
	}
	type probe struct{ at, opens string }
	for _, c := range []struct {
		name   string
		tz     string
		hours  map[string]any
		probes []probe
	}{
		{"same day and weekend", "Europe/Istanbul", weekHours("09:00", "17:00"), []probe{
			{"2027-04-20T05:59:59Z", "2027-04-20T06:00:00Z"}, {"2027-04-20T06:00:00Z", ""}, {"2027-04-20T13:59:59Z", ""},
			{"2027-04-20T14:00:00Z", "2027-04-21T06:00:00Z"}, {"2027-04-23T14:00:00Z", "2027-04-26T06:00:00Z"}, {"2027-04-25T20:59:00Z", "2027-04-26T06:00:00Z"},
		}},
		{"a break, once a week", "UTC", on(hoursOff(), "tue 13:00 17:00", "tue 09:00 12:00"), []probe{
			{"2027-04-20T08:00:00Z", "2027-04-20T09:00:00Z"}, {"2027-04-20T12:30:00Z", "2027-04-20T13:00:00Z"}, {"2027-04-20T17:00:00Z", "2027-04-27T09:00:00Z"},
		}},
		{"over the clock changes", "Europe/Berlin", weekHours("09:00", "17:00"), []probe{
			{"2027-03-26T16:00:00Z", "2027-03-29T07:00:00Z"}, {"2027-10-29T15:00:00Z", "2027-11-01T08:00:00Z"},
		}},
		{"a start the spring change skips", "Europe/Berlin", on(hoursOff(), "sun 02:30 05:00"), []probe{
			{"2027-03-28T00:00:00Z", "2027-03-28T01:00:00Z"},
		}},
		{"hours the spring change skips whole", "Europe/Berlin", on(hoursOff(), "sun 02:15 02:45"), []probe{
			{"2027-03-28T00:00:00Z", "2027-04-04T00:15:00Z"},
		}},
		{"a start the autumn change repeats", "Europe/Berlin", on(hoursOff(), "sun 02:30 05:00"), []probe{
			{"2027-10-31T00:00:00Z", "2027-10-31T00:30:00Z"}, {"2027-10-31T00:30:00Z", ""}, {"2027-10-31T01:10:00Z", "2027-10-31T01:30:00Z"},
		}},
		{"a start the autumn change repeats, west of UTC", "America/New_York", on(hoursOff(), "sun 01:30 05:00"), []probe{
			{"2027-11-07T05:00:00Z", "2027-11-07T05:30:00Z"}, {"2027-11-07T06:10:00Z", "2027-11-07T06:30:00Z"},
		}},
		{"no intervals", "UTC", on(hoursOff(closedOn("2027-04-23", "2027-04-23"))), []probe{
			{"2027-04-20T10:00:00Z", ""}, {"2027-04-23T10:00:00Z", ""},
		}},
		{"closures longer than 8 days", "UTC", weekHours("09:00", "17:00", closedOn("2027-07-05", "2027-07-31"), closedOn("2027-08-01", "2027-08-10")), []probe{
			{"2027-07-20T10:00:00Z", "2027-08-11T09:00:00Z"}, {"2027-07-02T18:00:00Z", "2027-08-11T09:00:00Z"},
		}},
		{"the longest closure", "UTC", weekHours("09:00", "17:00", closedOn("2027-01-01", "2028-01-01")), []probe{
			{"2027-01-01T00:00:00Z", "2028-01-03T09:00:00Z"},
		}},
		{"a closure on the only weekday", "UTC", on(hoursOff(closedOn("2027-04-26", "2027-04-26")), "mon 09:00 17:00"), []probe{
			{"2027-04-20T10:00:00Z", "2027-05-03T09:00:00Z"},
		}},
		{"yearly over New Year", "UTC", weekHours("09:00", "17:00", closedYearly("2020-12-24", "2021-01-02")), []probe{
			{"2027-12-24T10:00:00Z", "2028-01-03T09:00:00Z"}, {"2028-12-23T10:00:00Z", "2029-01-03T09:00:00Z"},
		}},
		{"closed every day of the year", "UTC", weekHours("09:00", "17:00", everyDay...), []probe{{"2027-04-20T10:00:00Z", ""}}},
		{"hours off during a closure", "UTC", paused, []probe{{"2027-04-23T10:00:00Z", ""}, {"2027-04-24T10:00:00Z", ""}}},
	} {
		h.clock.Set(start)
		ct.hours(c.tz, c.hours)
		for _, p := range c.probes {
			at, err := time.Parse(time.RFC3339, p.at)
			if err != nil {
				t.Fatal(err)
			}
			h.clock.Set(at)
			r := site.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
			if got := r.str("opens_at"); got != p.opens {
				t.Errorf("%s: opens_at at %s is %q, want %q", c.name, p.at, got, p.opens)
			}
			if _, ok := r.body["opens_at"]; ok && (p.opens == "" || r.body["open_now"] != false) {
				t.Errorf("%s: at %s %s", c.name, p.at, r.raw)
			}
		}
	}

	h.clock.Set(start)
	ct.hours("UTC", weekHours("09:00", "17:00"))
	cs := ct.session(h, map[string]any{})
	if got := cs.body["inbox"].(map[string]any)["opens_at"]; got != "2027-04-26T09:00:00Z" {
		t.Fatalf("a new session: opens_at %v", got)
	}
	if got := cs.expect(http.StatusOK, "GET", "/client/v1/session", nil).body["inbox"].(map[string]any)["opens_at"]; got != "2027-04-26T09:00:00Z" {
		t.Fatalf("the session: opens_at %v", got)
	}
	ws, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	ws.ready()
	for _, step := range []struct {
		hours map[string]any
		want  any
	}{
		{weekHours("10:30", "17:00", closedOn("2027-04-26", "2027-04-27")), "2027-04-28T10:30:00Z"},
		{hoursOff(), nil},
	} {
		ct.hours("UTC", step.hours)
		m := ws.nextNot("presence")
		var data map[string]any
		if err := json.Unmarshal(m.Data, &data); err != nil || m.Type != "inbox.updated" || data["opens_at"] != step.want {
			t.Fatalf("frame %s: %s %v, want opens_at %v", m.Type, m.Data, err, step.want)
		}
	}
}

func decodeHeader(t *testing.T, v string) string {
	t.Helper()
	out, err := new(mime.WordDecoder).DecodeHeader(v)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestChatEmailContinuity(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	addr := unique("support") + "@example.com"
	ct.owner.expect(http.StatusCreated, "POST", "/v1/inboxes/"+ct.chatInbox+"/channels", map[string]any{
		"kind": "email", "name": "Support mail",
		"email": map[string]any{"address": addr, "display_name": "Acme", "smtp": map[string]any{"host": "smtp.example.com", "port": 2525, "tls": "starttls"}},
	})
	ws := uuid.MustParse(ct.ws)
	check := func(conv string) *time.Time {
		t.Helper()
		next, err := h.srv.CheckContinuity(context.Background(), ws, uuid.MustParse(conv))
		if err != nil {
			t.Fatal(err)
		}
		return next
	}
	sendBatch := func() {
		t.Helper()
		rows, err := h.st.Pool.Query(context.Background(),
			"SELECT args FROM river_job WHERE kind = 'email_send' AND args->>'workspace_id' = $1 AND state = 'available' ORDER BY id", ct.ws)
		if err != nil {
			t.Fatal(err)
		}
		var jobs []struct {
			MessageID uuid.UUID   `json:"message_id"`
			Batch     []uuid.UUID `json:"batch"`
		}
		for rows.Next() {
			var raw []byte
			if err := rows.Scan(&raw); err != nil {
				t.Fatal(err)
			}
			var j struct {
				MessageID uuid.UUID   `json:"message_id"`
				Batch     []uuid.UUID `json:"batch"`
			}
			_ = json.Unmarshal(raw, &j)
			jobs = append(jobs, j)
		}
		rows.Close()
		for _, j := range jobs {
			if err := h.srv.SendEmails(context.Background(), ws, j.Batch, false); err != nil {
				t.Fatal(err)
			}
		}
		_, _ = h.st.Pool.Exec(context.Background(), "DELETE FROM river_job WHERE args->>'workspace_id' = $1", ct.ws)
	}
	reply := func(conv, body string) string {
		return ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": body}).str("id")
	}

	cs := ct.session(h, map[string]any{})
	conv := cs.start("anyone   there?\nI have a question about my order number 4711 and the delivery date of it")
	typed := unique("visitor") + "@example.com"
	cs.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": typed})
	start := h.clock.Now()
	reply(conv, "First answer")
	ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "do not mail this note"})
	h.clock.Advance(time.Minute)
	second := reply(conv, "Second answer")

	near := func(a *time.Time, b time.Time) bool { return a != nil && a.Sub(b).Abs() < time.Millisecond }
	if next := check(conv); !near(next, start.Add(5*time.Minute)) {
		t.Fatalf("before the delay: next %v, want %v", next, start.Add(5*time.Minute))
	}
	h.clock.Advance(4*time.Minute + time.Second)
	if next := check(conv); next != nil {
		t.Fatalf("due: next %v", next)
	}
	before := h.smtp.count()
	sendBatch()
	if h.smtp.count() != before {
		t.Fatalf("%d replies mailed to a typed address nobody confirmed", h.smtp.count()-before)
	}
	confirmTypedEmail(t, h, confirmLink(t, h.mail.wait(t, typed, 1)[0].Text))
	if next := check(conv); next != nil {
		t.Fatalf("due once confirmed: next %v", next)
	}
	sendBatch()
	if h.smtp.count() != before+1 {
		t.Fatalf("want one e-mail for both replies, got %d", h.smtp.count()-before)
	}
	sent, parsed := h.smtp.last(t)
	body := string(sent.raw)
	if got, want := decodeHeader(t, parsed.Header.Get("Subject")), "Chat: new reply"; got != want {
		t.Fatalf("subject %q, want %q", got, want)
	}
	if sent.to[0] != typed || !strings.Contains(body, "First answer") || !strings.Contains(body, "Second answer") || strings.Contains(body, "note") {
		t.Fatalf("continuity e-mail to %v:\n%s", sent.to, body)
	}
	if strings.Contains(body, "gmail_quote") || strings.Contains(body, "wrote:") || strings.Contains(body, "4711") {
		t.Fatalf("the continuity e-mail quotes the chat:\n%s", body)
	}
	for _, m := range messages(ct.owner, conv) {
		if m["id"] == second && m["delivery"].(map[string]any)["state"] != "sent" {
			t.Fatalf("delivery of the reply: %v", m["delivery"])
		}
	}
	if next := check(conv); next != nil {
		t.Fatalf("nothing pending, next %v", next)
	}

	reply(conv, "Third answer")
	h.clock.Advance(5*time.Minute + time.Second)
	_, _ = h.st.Pool.Exec(context.Background(), "UPDATE conversations SET continuity_sent_at = $2 WHERE id = $1", conv, h.clock.Now().Add(-time.Minute))
	if next := check(conv); !near(next, h.clock.Now().Add(4*time.Minute)) {
		t.Fatalf("one batch per period: next %v", next)
	}
	h.clock.Advance(4 * time.Minute)
	cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/read", nil)
	if next := check(conv); next != nil {
		t.Fatalf("read replies are not mailed: next %v", next)
	}

	reply(conv, "Fourth answer")
	live, _, err := dialContact(h, cs.token, ct.origin, "")
	if err != nil {
		t.Fatal(err)
	}
	live.ready()
	h.clock.Advance(5*time.Minute + time.Second)
	_, _ = h.st.Pool.Exec(context.Background(), "UPDATE realtime_connections SET seen_at = $2 WHERE contact_id = $1", cs.contactID, h.clock.Now())
	if next := check(conv); next == nil || h.smtp.count() != before+1 {
		t.Fatalf("connected contact: next %v, sent %d", next, h.smtp.count()-before)
	}
	live.close()
	deadline := time.Now().Add(5 * time.Second)
	for {
		var n int
		_ = h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM realtime_connections WHERE contact_id = $1", cs.contactID).Scan(&n)
		if n == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("contact connection not closed")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if next := check(conv); next == nil || !next.After(h.clock.Now()) {
		t.Fatalf("just disconnected: next %v", next)
	}
	h.clock.Advance(5*time.Minute + time.Second)
	if next := check(conv); next != nil {
		t.Fatalf("gone long enough: next %v", next)
	}
	sendBatch()
	if h.smtp.count() != before+2 {
		t.Fatalf("second batch: %d", h.smtp.count()-before)
	}
	_, parsed = h.smtp.last(t)
	msgID := parsed.Header.Get("Message-ID")

	contactEvents := func() []string {
		rows, err := h.st.Pool.Query(context.Background(), "SELECT payload::text FROM events WHERE workspace_id = $1 AND type = 'contact.updated' AND payload->>'id' = $2 ORDER BY id", ct.ws, cs.contactID)
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		var out []string
		for rows.Next() {
			var p string
			if err := rows.Scan(&p); err != nil {
				t.Fatal(err)
			}
			out = append(out, p)
		}
		return out
	}
	replyMail := func(body string) []byte {
		return []byte("From: Visitor <" + typed + ">\r\nTo: " + addr + "\r\nSubject: Re: Chat\r\nMessage-ID: <" + unique("r") + "@example.com>\r\n" +
			"In-Reply-To: " + msgID + "\r\nReferences: " + msgID + "\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n" + body + "\r\n")
	}
	unverified := func(id string) any {
		t.Helper()
		for _, m := range messages(ct.owner, conv) {
			if m["id"] == id {
				return m["email"].(map[string]any)["unverified_sender"]
			}
		}
		t.Fatalf("message %s not in the conversation", id)
		return nil
	}
	owners := func() int {
		var n int
		if err := h.st.Pool.QueryRow(context.Background(), "SELECT count(*) FROM contact_emails WHERE workspace_id = $1 AND email = $2", ct.ws, typed).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	first := typed
	typed = unique("retyped") + "@example.com"
	cs.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": typed})
	early := h.ingest(addr, replyMail("Is anyone reading this?"), nil)
	if early.status != http.StatusAccepted || early.str("conversation_id") != conv {
		t.Fatalf("a reply from the unconfirmed typed address did not continue the chat: %d %v", early.status, early.body)
	}
	if unverified(early.str("message_id")) != true || owners() != 0 {
		t.Fatalf("unconfirmed reply: unverified %v, %d contacts own the address", unverified(early.str("message_id")), owners())
	}
	if len(ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+cs.contactID, nil).body["emails"].([]any)) != 1 {
		t.Fatal("a reply linked the unconfirmed address")
	}

	link := confirmLink(t, h.mail.wait(t, typed, 1)[0].Text)
	confirmTypedEmail(t, h, link)
	if unverified(early.str("message_id")) != false {
		t.Fatal("the earlier reply is still from an unverified address after confirmation")
	}
	if evs := contactEvents(); !strings.Contains(evs[len(evs)-1], `"emails": ["`+first+`", "`+typed+`"]`) {
		t.Fatalf("confirming the typed address: contact.updated events %v", evs)
	}
	res := h.ingest(addr, replyMail("Thanks, that helped."), nil)
	if res.str("conversation_id") != conv || unverified(res.str("message_id")) != false {
		t.Fatalf("the e-mail answer did not continue the chat: %v", res.body)
	}
	c := ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+cs.contactID, nil)
	if len(c.body["emails"].([]any)) != 2 || c.body["emails"].([]any)[1] != typed {
		t.Fatalf("confirmed typed address is the contact's: %s", c.raw)
	}
	found := false
	for _, it := range cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).body["items"].([]any) {
		found = found || it.(map[string]any)["body"] == "Thanks, that helped."
	}
	if !found {
		t.Fatal("the e-mail answer is not in the widget thread")
	}
}

var confirmURL = regexp.MustCompile(`https?://\S+/email/confirm\?token=\S+`)

func confirmLink(t *testing.T, text string) string {
	t.Helper()
	link := confirmURL.FindString(text)
	if link == "" {
		t.Fatalf("no confirmation link in %q", text)
	}
	u, err := url.Parse(link)
	if err != nil {
		t.Fatal(err)
	}
	return u.Query().Get("token")
}

func confirmStatus(t *testing.T, h *harness, method, token string) (int, string) {
	t.Helper()
	var (
		res *http.Response
		err error
	)
	if method == "GET" {
		res, err = http.Get(h.url + "/email/confirm?token=" + url.QueryEscape(token))
	} else {
		res, err = http.PostForm(h.url+"/email/confirm", url.Values{"token": {token}})
	}
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(b)
}

func confirmTypedEmail(t *testing.T, h *harness, token string) {
	t.Helper()
	if status, page := confirmStatus(t, h, "POST", token); status != http.StatusOK || !strings.Contains(page, "Address confirmed") {
		t.Fatalf("confirming: %d %s", status, page)
	}
}

func TestTypedEmailConfirmation(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	emails := func(contact string) []any {
		return ct.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+contact, nil).body["emails"].([]any)
	}
	cs := ct.session(h, map[string]any{})
	cs.start("hello")
	typed := unique("visitor") + "@example.com"
	cs.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": typed})
	msg := h.mail.wait(t, typed, 1)[0]
	if !strings.Contains(msg.Subject, "Chat") || strings.Contains(msg.Text, "hello") {
		t.Fatalf("confirmation mail: %q %q", msg.Subject, msg.Text)
	}
	token := confirmLink(t, msg.Text)

	status, page := confirmStatus(t, h, "GET", token)
	if status != http.StatusOK || !strings.Contains(page, `method="post"`) {
		t.Fatalf("opening the link: %d %s", status, page)
	}
	if len(emails(cs.contactID)) != 0 {
		t.Fatal("opening the link confirmed the address")
	}
	if status, _ := confirmStatus(t, h, "POST", token+"x"); status != http.StatusNotFound {
		t.Fatalf("wrong token: %d", status)
	}
	confirmTypedEmail(t, h, token)
	if got := emails(cs.contactID); len(got) != 1 || got[0] != typed {
		t.Fatalf("confirmed address: %v", got)
	}
	if status, _ := confirmStatus(t, h, "POST", token); status != http.StatusNotFound {
		t.Fatalf("second use: %d", status)
	}

	other := ct.session(h, map[string]any{})
	other.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": typed})
	time.Sleep(50 * time.Millisecond)
	if n := len(h.mail.to(typed)); n != 1 {
		t.Fatalf("%d confirmation mails for an address a contact owns", n)
	}

	late := ct.session(h, map[string]any{})
	lateAddr := unique("late") + "@example.com"
	for range 4 {
		late.expect(http.StatusOK, "PUT", "/client/v1/contact/email", map[string]any{"email": lateAddr})
	}
	msgs := h.mail.wait(t, lateAddr, 3)
	time.Sleep(50 * time.Millisecond)
	if n := len(h.mail.to(lateAddr)); n != 3 {
		t.Fatalf("%d confirmation mails in an hour, want 3", n)
	}
	h.clock.Advance(25 * time.Hour)
	if status, _ := confirmStatus(t, h, "POST", confirmLink(t, msgs[2].Text)); status != http.StatusNotFound {
		t.Fatalf("expired link: %d", status)
	}
	if len(emails(late.contactID)) != 0 {
		t.Fatal("an expired link confirmed the address")
	}
}

func readableRefusal(h http.Header, origin string) bool {
	return h.Get("Access-Control-Allow-Origin") == origin && slices.Contains(h.Values("Vary"), "Origin") &&
		h.Get("Access-Control-Allow-Credentials") == "" && h.Get("Access-Control-Allow-Methods") == "" &&
		h.Get("Access-Control-Allow-Headers") == ""
}

func TestContactReadReceipt(t *testing.T) {
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("hi")
	members := ct.agent.dial("")
	members.ready()

	h.clock.Advance(time.Second)
	reply := ct.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "body": "Hello!"})
	if got := ct.agent.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body["last_read_by_contact_at"]; got != nil {
		t.Fatalf("read by the contact before reading: %v", got)
	}

	h.clock.Advance(time.Second)
	cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/read", nil)
	m := members.nextNot("message.created", "conversation.updated", "conversation.read", "presence", "member.presence", "contact.presence", "viewing")
	var read struct {
		ConversationID string    `json:"conversation_id"`
		LastRead       string    `json:"last_read_message_id"`
		ReadAt         time.Time `json:"read_at"`
	}
	_ = json.Unmarshal(m.Data, &read)
	sent, _ := time.Parse(time.RFC3339Nano, reply.str("created_at"))
	if m.Type != "contact.read" || m.ConversationID != conv || m.ID == 0 || read.LastRead != reply.str("id") || !read.ReadAt.Equal(sent) {
		t.Fatalf("event %s %s, want contact.read up to the reply", m.Type, m.Data)
	}
	at, _ := time.Parse(time.RFC3339Nano, ct.agent.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("last_read_by_contact_at"))
	if !at.Equal(sent) {
		t.Fatalf("last_read_by_contact_at %v, want %v", at, sent)
	}
	item := ct.agent.expect(http.StatusOK, "GET", "/v1/conversations?contact_id="+cs.contactID, nil).body["items"].([]any)[0].(map[string]any)
	if item["last_read_by_contact_at"] == nil {
		t.Fatalf("list item without the contact's read position: %v", item)
	}

	cs.expect(http.StatusOK, "POST", "/client/v1/conversations/"+conv+"/read", nil)
	members.quiet(300*time.Millisecond, "presence", "member.presence", "contact.presence", "viewing")
}

// A message locks its conversation and then, through its foreign key, the contact who wrote it.
func TestSignInWaitsForTheConversationFirst(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ctx := context.Background()
	ct.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"name": "Known", "external_ids": []map[string]any{{"inbox_id": ct.chatInbox, "external_id": "known"}}})
	visitor := ct.session(h, map[string]any{})
	conv := visitor.start("before signing in")
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE workspace_id = $1 AND id = $2 FOR UPDATE", ct.ws, conv); err != nil {
		t.Fatal(err)
	}
	signIn := map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "known"}), "visitor_id": visitor.visitor}
	done := make(chan response, 1)
	go func() { done <- ct.sessionStatus(h, ct.origin, signIn) }()
	waiting := false
	for range 200 {
		if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !waiting {
		t.Fatal("signing in does not wait for the conversation")
	}
	if _, err := tx.Exec(ctx, "SELECT 1 FROM contacts WHERE workspace_id = $1 AND id = $2 FOR KEY SHARE NOWAIT", ct.ws, visitor.contactID); err != nil {
		t.Fatalf("signing in holds the visitor while it waits for the conversation: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusCreated {
		t.Fatalf("sign-in: %d %s", r.status, r.raw)
	}
}

func TestClientRealtimeTakesABrowsersLanguageTag(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	for _, tag := range []string{"tr", "TR", "zh-Hans-CN", "en-x-test", "en-x-a", "en-US-u-hc-h12", "en-US-u-ca-gregory-co-phonebk-hc-h12-nu-latn"} {
		ws, status, err := dialContact(h, cs.token, ct.origin, "?locale="+tag)
		if err != nil {
			t.Fatalf("%s: %d %v", tag, status, err)
		}
		ws.close()
	}
	for _, tag := range []string{"en-x", "en-", "e", "en_US", "en%2Ctr"} {
		if _, status, err := dialContact(h, cs.token, ct.origin, "?locale="+tag); err == nil || status != http.StatusBadRequest {
			t.Fatalf("%s: %d %v, want 400", tag, status, err)
		}
	}
}
