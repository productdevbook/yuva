package api_test

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

func (at appTeam) sessionWith(h *harness, sub string, info map[string]any) (contactSession, response) {
	h.t.Helper()
	c := h.client()
	claims := map[string]any{"sub": sub, "name": "App User", "exp": h.clock.Now().Add(5 * time.Minute).Unix()}
	tok := signToken(at.secret, map[string]any{"alg": "HS256", "typ": "JWT"}, claims)
	r := c.do("POST", "/client/v1/session", map[string]any{"channel_key": at.key, "identity_token": tok, "client_info": info})
	if r.status != http.StatusCreated {
		return contactSession{}, r
	}
	c.bearer = r.str("token")
	return contactSession{client: c, token: c.bearer, contactID: r.body["contact"].(map[string]any)["id"].(string), body: r.body}, r
}

func clientInfoOf(t *testing.T, where string, body map[string]any) map[string]any {
	t.Helper()
	info, _ := body["client_info"].(map[string]any)
	if info == nil {
		t.Fatalf("%s has no client_info: %v", where, body)
	}
	if at, _ := body["client_info_at"].(string); at == "" {
		t.Fatalf("%s has client_info without client_info_at: %v", where, body)
	}
	return info
}

func TestClientInfoReachesConversationAndContact(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	at := newAppTeam(t, h, false)
	outsider := newAppTeam(t, h, false)

	sent := map[string]any{
		"app_version": " 2.3.1 ", "build": "231", "sdk_name": "yuva-kotlin", "sdk_version": "0.5.0",
		"platform": "android", "os": "Android", "os_version": "15", "device_manufacturer": "samsung",
		"device_model": "SM-S911B", "app_locale": "tr", "device_locale": "tr-TR", "timezone": "Europe/Istanbul",
		"screen": "1080x2340", "free_storage_mb": 5120, "battery": "12%", "device_name": "",
	}
	cs, r := at.sessionWith(h, "user-1", sent)
	if r.status != http.StatusCreated {
		t.Fatalf("session: %d %s", r.status, r.raw)
	}
	conv := cs.start("the app closes when I scan a QR code")

	want := map[string]any{
		"app_version": "2.3.1", "build": "231", "sdk_name": "yuva-kotlin", "sdk_version": "0.5.0",
		"platform": "android", "os": "Android", "os_version": "15", "device_manufacturer": "samsung",
		"device_model": "SM-S911B", "app_locale": "tr", "device_locale": "tr-TR", "timezone": "Europe/Istanbul",
		"screen": "1080x2340", "free_storage_mb": float64(5120),
	}
	same := func(where string, got map[string]any) {
		t.Helper()
		if len(got) != len(want) {
			t.Fatalf("%s client_info %v, want %v", where, got, want)
		}
		for k, v := range want {
			if got[k] != v {
				t.Fatalf("%s client_info.%s = %v, want %v (%v)", where, k, got[k], v, got)
			}
		}
	}
	same("conversation", clientInfoOf(t, "conversation", at.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body))
	same("contact", clientInfoOf(t, "contact", at.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+cs.contactID, nil).body))

	for _, path := range []string{"/client/v1/conversations/" + conv, "/client/v1/conversations", "/client/v1/conversations/" + conv + "/messages"} {
		if raw := string(cs.expect(http.StatusOK, "GET", path, nil).raw); strings.Contains(raw, "client_info") || strings.Contains(raw, "SM-S911B") {
			t.Fatalf("%s returns the client details to the contact: %s", path, raw)
		}
	}

	h.clock.Advance(time.Minute)
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{
		"body": "still crashing after the update", "client_info": map[string]any{"app_version": "2.3.2", "platform": "android"},
	})
	want = map[string]any{"app_version": "2.3.2", "platform": "android"}
	same("conversation after a message", clientInfoOf(t, "conversation", at.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body))
	same("contact after a message", clientInfoOf(t, "contact", at.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+cs.contactID, nil).body))

	key := at.scopedKey(h, "conversations:read", "contacts:read")
	mcp := h.mcpSession(key.bearer)
	got, errText := callTool(t, mcp, "get_conversation", map[string]any{"conversation_id": conv})
	if errText != "" {
		t.Fatalf("get_conversation: %s", errText)
	}
	content := got["conversation"].(map[string]any)["customer_content"].(map[string]any)
	same("get_conversation", content["client_info"].(map[string]any))
	got, errText = callTool(t, mcp, "get_contact", map[string]any{"contact_id": cs.contactID})
	if errText != "" {
		t.Fatalf("get_contact: %s", errText)
	}
	same("get_contact", got["customer_content"].(map[string]any)["client_info"].(map[string]any))

	outsider.owner.expect(http.StatusNotFound, "GET", "/v1/conversations/"+conv, nil)
	outsider.owner.expect(http.StatusNotFound, "GET", "/v1/contacts/"+cs.contactID, nil)
	if _, errText := callTool(t, h.mcpSession(outsider.scopedKey(h, "conversations:read", "contacts:read").bearer), "get_conversation", map[string]any{"conversation_id": conv}); errText == "" {
		t.Fatal("another workspace read the conversation over MCP")
	}
}

func TestClientInfoBounds(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	at := newAppTeam(t, h, false)

	for name, info := range map[string]map[string]any{
		"app_version 51":    {"app_version": strings.Repeat("9", 51)},
		"device_model 101":  {"device_model": strings.Repeat("x", 101)},
		"device_locale 36":  {"device_locale": strings.Repeat("a", 36)},
		"timezone 65":       {"timezone": strings.Repeat("z", 65)},
		"platform windows":  {"platform": "windows"},
		"negative storage":  {"free_storage_mb": -1},
		"NUL in os":         {"os": "And\x00roid"},
		"string as storage": {"free_storage_mb": "lots"},
	} {
		if _, r := at.sessionWith(h, "user-bounds", info); r.status != http.StatusBadRequest {
			t.Fatalf("session with %s: status %d, want 400: %s", name, r.status, r.raw)
		}
	}

	cs, r := at.sessionWith(h, "user-1", map[string]any{"app_version": strings.Repeat("9", 50), "device_model": "Pixel 9"})
	if r.status != http.StatusCreated {
		t.Fatalf("session at the limit: %d %s", r.status, r.raw)
	}
	conv := cs.start("hello")
	cs.expect(http.StatusBadRequest, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{
		"body": "too long", "client_info": map[string]any{"device_model": strings.Repeat("x", 101)},
	})
	cs.expect(http.StatusBadRequest, "POST", "/client/v1/conversations", map[string]any{
		"body": "too long", "client_info": map[string]any{"sdk_name": strings.Repeat("x", 51)},
	})
	cs.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{
		"body": "blank details change nothing", "client_info": map[string]any{"app_version": "   ", "device_model": ""},
	})

	info := clientInfoOf(t, "conversation", at.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).body)
	if info["app_version"] != strings.Repeat("9", 50) || info["device_model"] != "Pixel 9" || len(info) != 2 {
		t.Fatalf("a refused or blank client_info changed the stored one: %v", info)
	}
	info = clientInfoOf(t, "contact", at.owner.expect(http.StatusOK, "GET", "/v1/contacts/"+cs.contactID, nil).body)
	if info["device_model"] != "Pixel 9" || len(info) != 2 {
		t.Fatalf("contact client_info: %v", info)
	}
}
