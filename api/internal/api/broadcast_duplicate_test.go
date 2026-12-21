package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/productdevbook/yuva/api/internal/api"
)

func (bt broadcastTeam) duplicate(t *testing.T, id string, body any) map[string]any {
	t.Helper()
	return bt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts/"+id+"/duplicate", body).body
}

func (bt broadcastTeam) headline(t *testing.T, designID any) string {
	t.Helper()
	d := bt.owner.expect(http.StatusOK, "GET", "/v1/email-designs/"+designID.(string), nil).body
	return d["document"].(map[string]any)["blocks"].([]any)[0].(map[string]any)["text"].(string)
}

func (bt broadcastTeam) saveHeadline(t *testing.T, text string) {
	t.Helper()
	d := bt.owner.expect(http.StatusOK, "GET", "/v1/email-designs/"+bt.design, nil).body
	bt.owner.expect(http.StatusOK, "PUT", "/v1/email-designs/"+bt.design, map[string]any{
		"name": d["name"], "base_version": d["version"],
		"document": designDoc(map[string]any{"id": "h1", "type": "heading", "level": 1, "text": text}),
	})
}

func (bt broadcastTeam) review(t *testing.T, id any, key string) map[string]any {
	t.Helper()
	return reviewItem(bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id.(string)+"/review", nil).body, key)
}

func sameFields(t *testing.T, src, dup map[string]any, fields ...string) {
	t.Helper()
	for _, f := range fields {
		a, _ := json.Marshal(src[f])
		b, _ := json.Marshal(dup[f])
		if !bytes.Equal(a, b) {
			t.Errorf("%s: copy has %s, source %s", f, b, a)
		}
	}
}

func TestDuplicateBroadcast(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	pid, _ := createProperty(bt.owner, map[string]any{"name": "Acme", "domains": []string{"acme.example"}, "timezone": "UTC"})
	goal := bt.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+pid+"/goals", map[string]any{"name": "Signed up", "kind": "pageview", "path_pattern": "/signup"}).str("id")
	id := bt.draft(t, map[string]any{
		"preheader": "In short", "translations": map[string]any{"tr": map[string]any{"subject": "Haberler"}}, "goal_id": goal, "click_tracking": true,
		"pace": map[string]any{"per_hour": 1000}, "timezone": "Europe/Istanbul", "send_window": map[string]any{"start": "00:00", "end": "23:59"},
		"audience": map[string]any{"list_ids": []string{bt.list}, "locales": []string{"en", "tr"}, "conditions": []map[string]any{{"attribute": "plan", "op": "neq", "value": "free"}}},
	})
	copied := []string{"kind", "inbox_id", "channel_id", "subject", "preheader", "translations", "audience", "pace", "timezone", "send_window", "click_tracking", "utm", "goal_id"}

	src := bt.get(t, id)
	dup := bt.duplicate(t, id, nil)
	sameFields(t, src, dup, copied...)
	if dup["id"] == id || dup["state"] != "draft" || dup["name"] != "October news (copy)" || dup["utm_campaign"] != "october-news-copy" || dup["created_by"] == nil {
		t.Fatalf("copy of a draft: %v", dup)
	}
	if dup["design_id"] == bt.design || !strings.Contains(bt.headline(t, dup["design_id"]), "Hello") {
		t.Fatalf("the copy shares the design: %v", dup["design_id"])
	}

	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"utm_campaign": "autumn", "audience": map[string]any{"list_ids": []string{bt.list}}, "send_window": nil, "pace": map[string]any{}})
	bt.owner.expect(http.StatusCreated, "POST", "/v1/broadcasts/"+id+"/comments", map[string]any{"body": "Looks good"})
	bt.schedule(t, id)
	bt.run(t)
	bt.saveHeadline(t, "Edited later")
	src = bt.get(t, id)
	if src["state"] != "sent" {
		t.Fatalf("source: %v", src["state"])
	}
	dup = bt.duplicate(t, id, map[string]any{"name": "  November news "})
	sameFields(t, src, dup, copied...)
	if dup["state"] != "draft" || dup["name"] != "November news" || dup["utm_campaign"] != "autumn" {
		t.Fatalf("copy of a sent broadcast: %v", dup)
	}
	for _, f := range []string{"scheduled_at", "started_at", "finished_at", "scheduled_by", "last_test_at", "design_version", "changelog_entry_id", "signoff"} {
		if dup[f] != nil {
			t.Errorf("the copy has %s: %v", f, dup[f])
		}
	}
	if c := counts(dup); c["sent"] != float64(0) || c["recipients"] != float64(0) {
		t.Fatalf("counts of the copy: %v", c)
	}
	if got := bt.headline(t, dup["design_id"]); !strings.Contains(got, "Hello") {
		t.Fatalf("the copy's design is not the one that was sent: %q", got)
	}
	if got := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+dup["id"].(string)+"/activity", nil).body["items"].([]any); len(got) != 1 {
		t.Fatalf("activity of the copy: %v", got)
	}
	if got := deliveriesOf(t, bt.owner, dup["id"].(string), ""); len(got) != 0 {
		t.Fatalf("deliveries of the copy: %v", got)
	}
	if got := bt.headline(t, bt.duplicate(t, bt.draft(t, nil), nil)["design_id"]); got != "Edited later" {
		t.Fatalf("a draft's copy has the design as saved now: %q", got)
	}

	bare := bt.duplicate(t, bt.draft(t, map[string]any{"name": strings.Repeat("ş", 198), "design_id": nil}), nil)
	if bare["design_id"] != nil || bare["name"] != strings.Repeat("ş", 198)+" (" {
		t.Fatalf("copy without a design, long name: %v", bare)
	}
}

func TestDuplicateBroadcastLeavesOutWhatIsGone(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	ctx := context.Background()
	list := func(name string) string {
		return bt.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": bt.chatInbox, "name": name, "channel_id": bt.emailChannel}).str("id")
	}
	gone, status, kept := list("Gone"), list("Incidents"), list("Kept")
	id := bt.draft(t, map[string]any{"audience": map[string]any{"list_ids": []string{kept, gone, status, bt.list}}})
	trig := bt.triggered(t, "marketing", 60, map[string]any{
		"audience": map[string]any{"list_ids": []string{gone}},
		"trigger":  map[string]any{"event": "subscribed", "list_id": gone, "delay_minutes": 60, "basis": "marketing", "backfill_days": 7},
	})
	whole := bt.duplicate(t, trig, nil)
	if tr := whole["trigger"].(map[string]any); tr["backfill_days"] != float64(0) || tr["list_id"] != gone || tr["delay_minutes"] != float64(60) || tr["basis"] != "marketing" {
		t.Fatalf("trigger of the copy: %v", tr)
	}
	if it := bt.review(t, whole["id"], "trigger"); it["status"] != "ok" {
		t.Fatalf("trigger review: %v", it)
	}

	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/lists/"+gone, nil)
	if _, err := h.st.Pool.Exec(ctx, `UPDATE mailing_lists SET kind = 'status', public = false, commercial = false, double_opt_in = true, welcome = false WHERE workspace_id = $1 AND id = $2`, bt.ws, status); err != nil {
		t.Fatal(err)
	}
	dup := bt.duplicate(t, id, nil)
	if got := dup["audience"].(map[string]any)["list_ids"].([]any); !slices.Equal(got, []any{kept, bt.list}) {
		t.Fatalf("lists of the copy: %v", got)
	}
	dup = bt.duplicate(t, trig, nil)
	if got := dup["audience"].(map[string]any)["list_ids"].([]any); len(got) != 0 || dup["trigger"].(map[string]any)["list_id"] != gone {
		t.Fatalf("copy of a triggered e-mail whose list is gone: %v", dup)
	}
	for _, key := range []string{"trigger", "audience_nonempty"} {
		if it := bt.review(t, dup["id"], key); it["status"] != "blocking" {
			t.Fatalf("%s review: %v", key, it)
		}
	}
	path := "/v1/broadcasts/" + dup["id"].(string)
	bt.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"subject": "Welcome"})
	bt.owner.expectProblem(http.StatusBadRequest, "basis_lists", "PATCH", path, map[string]any{"audience": map[string]any{"list_ids": []string{}}})
	bt.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"audience": map[string]any{"list_ids": []string{kept}}, "trigger": map[string]any{"list_id": kept}})
	if it := bt.review(t, dup["id"], "trigger"); it["status"] != "ok" {
		t.Fatalf("trigger review after choosing a list: %v", it)
	}

	if _, err := h.st.Pool.Exec(ctx, `UPDATE email_channels SET smtp_host = '', broadcast_smtp_host = NULL WHERE workspace_id = $1 AND channel_id = $2`, bt.ws, bt.emailChannel); err != nil {
		t.Fatal(err)
	}
	if dup := bt.duplicate(t, id, nil); dup["channel_id"] != nil {
		t.Fatalf("a channel that cannot send was copied: %v", dup["channel_id"])
	}
}

func TestDuplicateTriggeredEmail(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 1, 9, 0, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	id := bt.triggered(t, "service", 60, nil)
	bt.start(t, id, map[string]any{"confirm_service": true})
	bt.identify(t, unique("u"), unique("u")+"@example.org", "")
	bt.runTriggered(t)
	bt.saveHeadline(t, "Edited later")

	dup := bt.duplicate(t, id, nil)
	if dup["kind"] != "triggered" || dup["state"] != "draft" || dup["service_confirmed"] != nil || counts(dup)["enrolled"] != float64(0) {
		t.Fatalf("copy of an active triggered e-mail: %v", dup)
	}
	if got := bt.headline(t, dup["design_id"]); !strings.Contains(got, "Hello") {
		t.Fatalf("active: not the frozen design: %q", got)
	}
	if got := enrollments(t, bt.owner, dup["id"].(string), ""); len(got) != 0 {
		t.Fatalf("enrollments of the copy: %v", got)
	}
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/pause", nil)
	if got := bt.headline(t, bt.duplicate(t, id, nil)["design_id"]); got != "Edited later" {
		t.Fatalf("paused: not the design resuming sends: %q", got)
	}
}

func TestDuplicateBroadcastAccess(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	other := newTeam(t, h)
	pid, _ := createProperty(bt.owner, map[string]any{"name": "Acme", "domains": []string{"acme.example"}, "timezone": "UTC"})
	goal := bt.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+pid+"/goals", map[string]any{"name": "Signed up", "kind": "pageview", "path_pattern": "/signup"}).str("id")
	id := bt.draft(t, map[string]any{"goal_id": goal})
	path := "/v1/broadcasts/" + id + "/duplicate"

	bt.agent.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id, nil)
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", path, nil)
	r := other.owner.expect(http.StatusNotFound, "POST", path, nil)
	if r.str("code") != "not_found" || r.str("detail") != "no such broadcast" {
		t.Fatalf("another workspace: %s", r.raw)
	}
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"name": "  "})
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, map[string]any{"name": strings.Repeat("x", 201)})

	reader, writer := h.client(), h.client()
	reader.bearer = apiKey(bt.owner, "Reader", "broadcasts:read")
	writer.bearer = apiKey(bt.owner, "Writer", "broadcasts:read", "broadcasts:write")
	reader.expectProblem(http.StatusForbidden, "insufficient_scope", "POST", path, nil)
	if dup := writer.expect(http.StatusCreated, "POST", path, nil).body; dup["goal_id"] != nil || dup["created_by"] != nil {
		t.Fatalf("a key without analytics:read copied the goal: %v", dup)
	}
	one := writer.postIdempotent(path, "dup-1", map[string]any{"name": "Once"})
	two := writer.postIdempotent(path, "dup-1", map[string]any{"name": "Once"})
	if one.status != http.StatusCreated || !bytes.Equal(one.raw, two.raw) {
		t.Fatalf("Idempotency-Key: %d %d %s", one.status, two.status, two.raw)
	}

	scopes := []string{"broadcasts:read", "broadcasts:write"}
	cs := h.mcpSession(h.oauthToken(bt.owner, bt.ws, "Claude Code", testOrigin+"/mcp", scopes))
	got, errText := callTool(t, cs, "duplicate_broadcast", map[string]any{"broadcast_id": id, "name": "From the assistant"})
	if errText != "" || got["state"] != "draft" || got["id"] == id || got["design_id"] == bt.design {
		t.Fatalf("duplicate_broadcast: %v %q", got, errText)
	}
	if _, errText = callTool(t, cs, "duplicate_broadcast", map[string]any{"broadcast_id": other.inbox}); !strings.Contains(errText, "no such broadcast") {
		t.Fatalf("duplicate_broadcast of nothing: %q", errText)
	}
	if slices.Contains(toolNames(t, h.mcpSession(h.oauthToken(bt.agent, bt.ws, "Claude Code", testOrigin+"/mcp", []string{"broadcasts:read"}))), "duplicate_broadcast") {
		t.Fatal("agent lists duplicate_broadcast")
	}
}

func TestDuplicateBroadcastServerModes(t *testing.T) {
	t.Parallel()
	insert := `INSERT INTO broadcasts (id, workspace_id, inbox_id, name, created_at, updated_at) SELECT gen_random_uuid(), $1, $2, 'Old', now(), now() FROM generate_series(1, $3) RETURNING id::text`
	for _, tc := range []struct {
		mode string
		rows int
		want int
		code string
	}{
		{"off", 1, http.StatusForbidden, "broadcasts_disabled"},
		{"approval", 999, http.StatusCreated, ""},
		{"approval", 1000, http.StatusConflict, "limit_reached"},
	} {
		h, _ := newBroadcastHarness(t, func(d *api.Deps) { d.Broadcasts.Mode = tc.mode })
		tm := newTeam(t, h)
		rows, err := h.st.Pool.Query(context.Background(), insert, tm.ws, tm.inbox, tc.rows)
		if err != nil {
			t.Fatal(err)
		}
		var id string
		for rows.Next() {
			if err := rows.Scan(&id); err != nil {
				t.Fatal(err)
			}
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		r := tm.owner.expect(tc.want, "POST", "/v1/broadcasts/"+id+"/duplicate", nil)
		if tc.code != "" && r.str("code") != tc.code {
			t.Fatalf("%s: %s", tc.mode, r.raw)
		}
	}
}
