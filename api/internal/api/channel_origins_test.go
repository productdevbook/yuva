package api_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (ct chatTeam) originsSeen(c *client) ([]map[string]any, bool) {
	r := c.expect(http.StatusOK, "GET", "/v1/channels/"+ct.channel, nil)
	list, ok := r.body["origins_seen"].([]any)
	out := make([]map[string]any, len(list))
	for i, o := range list {
		out[i] = o.(map[string]any)
	}
	return out, ok
}

func (ct chatTeam) originEvents(c *client) []map[string]any {
	var out []map[string]any
	for _, e := range c.expect(http.StatusOK, "GET", "/v1/events?after=0&limit=500", nil).body["events"].([]any) {
		if m := e.(map[string]any); m["type"] == "channel.origin_seen" {
			out = append(out, m)
		}
	}
	return out
}

func TestChannelOriginsSeen(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newChatTeam(t, h, "live", true)

	c := h.client()
	c.origin = ct.origin
	for range 3 {
		c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
	}
	ct.session(h, map[string]any{})
	c.origin = testOrigin
	c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
	h.srv.WaitOrigins()

	evs := ct.originEvents(ct.owner)
	if len(evs) != 1 {
		t.Fatalf("first load: %d events, want 1: %v", len(evs), evs)
	}
	if d := evs[0]["data"].(map[string]any); d["origin"] != ct.origin || d["allowed"] != true || d["channel_id"] != ct.channel || d["inbox_id"] != ct.chatInbox || evs[0]["inbox_id"] != ct.chatInbox {
		t.Fatalf("event: %v", evs[0])
	}
	if n := len(ct.originEvents(ct.agent)); n != 0 {
		t.Fatalf("agent of the inbox: %d events, want 0", n)
	}
	agentWS := ct.agent.dial("")
	agentWS.ready()
	ownerWS := ct.owner.dial("")
	ownerWS.ready()
	seen, _ := ct.originsSeen(ct.owner)
	if len(seen) != 1 || seen[0]["origin"] != ct.origin || seen[0]["allowed"] != true || seen[0]["first_seen_at"] != seen[0]["last_seen_at"] {
		t.Fatalf("origins_seen: %v", seen)
	}
	if _, ok := ct.originsSeen(ct.agent); ok {
		t.Fatal("an agent sees origins_seen")
	}
	list := ct.owner.expect(http.StatusOK, "GET", "/v1/inboxes/"+ct.chatInbox+"/channels", nil).body["items"].([]any)
	if o, _ := list[0].(map[string]any)["origins_seen"].([]any); len(o) != 1 {
		t.Fatalf("listed origins_seen: %v", list)
	}

	h.clock.Advance(2 * time.Hour)
	c.origin = ct.origin
	c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
	h.srv.WaitOrigins()
	seen, _ = ct.originsSeen(ct.owner)
	if seen[0]["first_seen_at"] == seen[0]["last_seen_at"] || len(ct.originEvents(ct.owner)) != 1 {
		t.Fatalf("second sight: %v", seen)
	}

	c.origin = other.origin
	c.expectProblem(http.StatusForbidden, "origin_not_allowed", "GET", "/client/v1/channels/"+ct.key, nil)
	c.origin = "http://plain.example"
	c.expectProblem(http.StatusForbidden, "origin_not_allowed", "GET", "/client/v1/channels/"+ct.key, nil)
	c.origin = "https://too-soon.example"
	c.expectProblem(http.StatusForbidden, "origin_not_allowed", "GET", "/client/v1/channels/"+ct.key, nil)
	c.origin = "https://unknown-key.example"
	c.expectProblem(http.StatusForbidden, "origin_not_allowed", "GET", "/client/v1/channels/yuva_pk_unknown", nil)
	h.srv.WaitOrigins()
	seen, _ = ct.originsSeen(ct.owner)
	if len(seen) != 2 || seen[0]["origin"] != other.origin && seen[1]["origin"] != other.origin {
		t.Fatalf("refused by the channel: %v", seen)
	}
	for i := range 25 {
		h.clock.Advance(time.Minute + time.Second)
		c.origin = fmt.Sprintf("https://refused-%d.example", i)
		c.expectProblem(http.StatusForbidden, "origin_not_allowed", "GET", "/client/v1/channels/"+ct.key, nil)
		h.srv.WaitOrigins()
	}
	seen, _ = ct.originsSeen(ct.owner)
	refused, kept := 0, map[string]bool{}
	for _, o := range seen {
		kept[o["origin"].(string)] = o["allowed"].(bool)
		if o["allowed"] == false {
			refused++
		}
	}
	if refused != 20 || len(seen) != 21 || !kept[ct.origin] {
		t.Fatalf("refused rows %d of %d, want 20 of 21", refused, len(seen))
	}
	for i := range 25 {
		if _, ok := kept[fmt.Sprintf("https://refused-%d.example", i)]; ok != (i >= 5) {
			t.Fatalf("refused-%d kept %v; the newest 20 refused origins stay: %v", i, ok, kept)
		}
	}
	if _, ok := kept[other.origin]; ok {
		t.Fatal("the refused origin seen longest ago was not replaced")
	}
	if n := len(ct.originEvents(ct.owner)); n != 27 {
		t.Fatalf("%d events, want 27", n)
	}

	flipped := "https://refused-24.example"
	ct.owner.expect(http.StatusOK, "PATCH", "/v1/channels/"+ct.channel, map[string]any{"chat": map[string]any{"allowed_origins": []string{ct.origin, flipped}}})
	c.origin = flipped
	c.expect(http.StatusOK, "GET", "/client/v1/channels/"+ct.key, nil)
	h.srv.WaitOrigins()
	evs = ct.originEvents(ct.owner)
	if last := evs[len(evs)-1]["data"].(map[string]any); len(evs) != 28 || last["origin"] != flipped || last["allowed"] != true {
		t.Fatalf("flip to allowed: %d events, last %v", len(evs), evs[len(evs)-1])
	}
	ownerWS.until(func(m wsMessage) bool { return m.Type == "channel.origin_seen" && strings.Contains(string(m.Data), flipped) })
	agentWS.close()
	ownerWS.close()
	if n := len(ct.originEvents(ct.agent)); n != 0 {
		t.Fatalf("agent of the inbox: %d events, want 0", n)
	}

	if seen, _ := other.originsSeen(other.owner); len(seen) != 0 {
		t.Fatalf("another workspace's channel: %v", seen)
	}
	if n := len(other.originEvents(other.owner)); n != 0 {
		t.Fatalf("another workspace got %d events", n)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/channels/"+ct.channel, nil)

	ws := uuid.MustParse(ct.ws)
	if _, err := h.st.DeleteStaleChannelOrigins(context.Background(), store.DeleteStaleChannelOriginsParams{WorkspaceID: ws, Before: h.clock.Now().Add(-jobs.ChannelOriginRetention)}); err != nil {
		t.Fatal(err)
	}
	if seen, _ := ct.originsSeen(ct.owner); len(seen) != 21 {
		t.Fatalf("cleanup removed recent origins: %d", len(seen))
	}
	if _, err := h.st.DeleteStaleChannelOrigins(context.Background(), store.DeleteStaleChannelOriginsParams{WorkspaceID: ws, Before: h.clock.Now().Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	if seen, _ := ct.originsSeen(ct.owner); len(seen) != 0 {
		t.Fatalf("cleanup kept %d origins", len(seen))
	}
}
