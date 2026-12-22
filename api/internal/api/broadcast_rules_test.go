package api_test

import (
	"context"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
)

func rule(kind, op, value string) map[string]any {
	return map[string]any{"type": kind, "op": op, "value": value}
}

func clickRule(op string, id any) map[string]any {
	return map[string]any{"type": "clicked", "op": op, "broadcast_id": id}
}

func cond(attribute, op, value string) map[string]any {
	return map[string]any{"attribute": attribute, "op": op, "value": value}
}

func (bt broadcastTeam) audience(conditions, rules []map[string]any) map[string]any {
	return map[string]any{"list_ids": []string{bt.list}, "conditions": conditions, "rules": rules}
}

// matched saves the audience on the draft and answers how many people it keeps and leaves out.
func (bt broadcastTeam) matched(t *testing.T, id string, conditions, rules []map[string]any) [2]float64 {
	t.Helper()
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"audience": bt.audience(conditions, rules)})
	c := bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/audience", nil).body
	return [2]float64{c["recipients"].(float64), c["excluded"].(map[string]any)["filtered"].(float64)}
}

func (bt broadcastTeam) contactSet(t *testing.T, email, set string, args ...any) {
	t.Helper()
	bt.exec(t, "UPDATE contacts c SET "+set+" FROM contact_emails e WHERE c.workspace_id = $1 AND e.workspace_id = c.workspace_id AND e.contact_id = c.id AND e.email = $2",
		append([]any{bt.ws, email}, args...)...)
}

// sentWithClicks sends a click-tracked broadcast to the list and clicks its link for each address.
func (bt broadcastTeam) sentWithClicks(t *testing.T, name string, clicked ...string) string {
	t.Helper()
	id := bt.draft(t, map[string]any{"name": name, "click_tracking": true})
	bt.schedule(t, id)
	bt.run(t)
	for _, addr := range clicked {
		var raw string
		for _, m := range bt.sender.sent {
			if m.to[0] == addr {
				raw = string(m.raw)
			}
		}
		link := regexp.MustCompile(`http://localhost:8080(/c/[A-Za-z0-9_-]+)`).FindStringSubmatch(strings.ReplaceAll(strings.ReplaceAll(raw, "=\r\n", ""), "=3D", "="))
		if link == nil {
			t.Fatalf("no tracked link in the mail to %s", addr)
		}
		noFollow := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		res, err := noFollow.Get(bt.h.url + link[1])
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
	}
	return id
}

func recipientsOf(t *testing.T, bt broadcastTeam, id string) []string {
	t.Helper()
	var out []string
	for _, d := range deliveriesOf(t, bt.owner, id, "") {
		out = append(out, d["email"].(string))
	}
	slices.Sort(out)
	return out
}

func TestBroadcastDateRules(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	setClock(h.clock, time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	id := bt.draft(t, map[string]any{"timezone": "America/New_York"})

	// 03:30 UTC is 23:30 of the day before in New York.
	setClock(h.clock, time.Date(2026, 10, 12, 3, 30, 0, 0, time.UTC))
	bt.contactSet(t, "ada@example.org", "attributes = $3, created_at = $4, last_active_at = $5",
		map[string]any{"renewed": "2026-10-04", "seen": "2026-10-05T03:59:59Z", "future": "2026-10-20", "bad": "2026-02-30", "text": "soon", "n": 20261004},
		time.Date(2026, 10, 5, 3, 59, 59, 0, time.UTC), nil)
	bt.contactSet(t, "bob@example.org", "attributes = '{}', created_at = $3, last_active_at = $4",
		time.Date(2026, 9, 1, 12, 0, 0, 0, time.UTC), time.Date(2026, 10, 11, 4, 0, 0, 0, time.UTC))

	one, none, both := [2]float64{1, 1}, [2]float64{0, 2}, [2]float64{2, 0}
	for _, tc := range []struct {
		c    map[string]any
		want [2]float64
	}{
		{cond("renewed", "in_last_days", "7"), one},
		{cond("renewed", "in_last_days", "6"), none},
		{cond("renewed", "not_in_last_days", "7"), none},
		{cond("renewed", "not_in_last_days", "6"), one},
		{cond("renewed", "before", "2026-10-05"), one},
		{cond("renewed", "before", "2026-10-04"), none},
		{cond("renewed", "after", "2026-10-03"), one},
		{cond("renewed", "after", "2026-10-04"), none},
		{cond("seen", "before", "2026-10-05"), one},
		{cond("seen", "in_last_days", "6"), none},
		{cond("future", "in_last_days", "30"), none},
		{cond("future", "not_in_last_days", "30"), one},
		{cond("future", "after", "2026-10-11"), one},
		{cond("bad", "before", "2027-01-01"), none},
		{cond("bad", "not_in_last_days", "1"), none},
		{cond("text", "after", "2000-01-01"), none},
		{cond("n", "after", "2000-01-01"), none},
		{cond("missing", "not_in_last_days", "1"), none},
	} {
		if got := bt.matched(t, id, []map[string]any{tc.c}, nil); got != tc.want {
			t.Errorf("%v: %v, want %v", tc.c, got, tc.want)
		}
	}
	for _, tc := range []struct {
		r    map[string]any
		want [2]float64
	}{
		{rule("first_seen", "in_last_days", "7"), one},
		{rule("first_seen", "in_last_days", "6"), none},
		{rule("first_seen", "not_in_last_days", "6"), both},
		{rule("first_seen", "before", "2026-10-05"), both},
		{rule("first_seen", "after", "2026-10-03"), one},
		{rule("last_active", "in_last_days", "1"), one},
		{rule("last_active", "in_last_days", "7"), both},
		{rule("last_active", "not_in_last_days", "1"), one},
		{rule("last_active", "after", "2026-10-10"), one},
	} {
		if got := bt.matched(t, id, nil, []map[string]any{tc.r}); got != tc.want {
			t.Errorf("%v: %v, want %v", tc.r, got, tc.want)
		}
	}
	if got := bt.matched(t, id, []map[string]any{cond("renewed", "in_last_days", "7"), cond("renewed", "exists", "")}, []map[string]any{rule("first_seen", "before", "2026-10-05"), rule("last_active", "in_last_days", "1")}); got != none {
		t.Errorf("rules and conditions must all match: %v", got)
	}

	bt.matched(t, id, nil, []map[string]any{rule("first_seen", "in_last_days", "7")})
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"timezone": "UTC"})
	if c := bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/audience", nil).body; c["recipients"] != float64(1) {
		t.Fatalf("7 days back in UTC: %v", c)
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"timezone": "Asia/Tokyo"})
	setClock(h.clock, time.Date(2026, 10, 12, 15, 0, 0, 0, time.UTC))
	if c := bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/audience", nil).body; c["recipients"] != float64(0) {
		t.Fatalf("the 13th has begun in Tokyo: %v", c)
	}
}

func TestBroadcastRulesValidation(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	other := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	other.subscribe(t, "eve@example.org")
	source := bt.sentWithClicks(t, "September")
	foreign := other.sentWithClicks(t, "Elsewhere")
	untracked := bt.draft(t, nil)
	bt.schedule(t, untracked)
	bt.run(t)
	draft := bt.draft(t, map[string]any{"click_tracking": true})
	scheduled := bt.draft(t, map[string]any{"click_tracking": true})
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+scheduled+"/schedule", map[string]any{"send_at": h.clock.Now().Add(time.Hour)})
	secondInbox := bt.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	id := bt.draft(t, nil)
	path := "/v1/broadcasts/" + id

	many := make([]map[string]any, 11)
	for i := range many {
		many[i] = rule("first_seen", "in_last_days", "7")
	}
	for _, tc := range []struct {
		conditions, rules []map[string]any
		want              string
	}{
		{nil, many, "audience.rules holds at most 10 rules"},
		{nil, []map[string]any{rule("opened", "before", "2026-01-01")}, "audience.rules: type must be first_seen, last_active or clicked"},
		{nil, []map[string]any{clickRule("before", source)}, "audience.rules: clicked does not take before"},
		{nil, []map[string]any{rule("first_seen", "clicked", "1")}, "audience.rules: first_seen does not take clicked"},
		{nil, []map[string]any{rule("last_active", "near", "1")}, "audience.rules: last_active does not take near"},
		{nil, []map[string]any{rule("first_seen", "before", "01.02.2026")}, "audience.rules: before needs a date as YYYY-MM-DD"},
		{nil, []map[string]any{rule("first_seen", "after", "2026-02-30")}, "audience.rules: after needs a date as YYYY-MM-DD"},
		{nil, []map[string]any{rule("first_seen", "in_last_days", "0")}, "audience.rules: in_last_days needs a number of days from 1 to 3650"},
		{nil, []map[string]any{rule("last_active", "not_in_last_days", "3651")}, "audience.rules: not_in_last_days needs a number of days from 1 to 3650"},
		{[]map[string]any{cond("renewed", "before", "0000-01-01")}, nil, "audience.conditions: before needs a date as YYYY-MM-DD"},
		{[]map[string]any{cond("renewed", "in_last_days", "a week")}, nil, "audience.conditions: in_last_days needs a number of days from 1 to 3650"},
		{[]map[string]any{{"attribute": "renewed", "op": "after"}}, nil, "audience.conditions: after needs a date as YYYY-MM-DD"},
	} {
		r := bt.owner.expect(http.StatusBadRequest, "PATCH", path, map[string]any{"audience": bt.audience(tc.conditions, tc.rules)})
		if r.str("code") != "validation_failed" || r.str("detail") != tc.want {
			t.Errorf("%v %v: %s", tc.conditions, tc.rules, r.raw)
		}
	}
	for name, src := range map[string]any{"foreign": foreign, "untracked": untracked, "draft": draft, "scheduled": scheduled, "unknown": bt.list} {
		r := bt.owner.expect(http.StatusBadRequest, "PATCH", path, map[string]any{"audience": bt.audience(nil, []map[string]any{clickRule("clicked", src)})})
		if r.str("code") != "click_rule_invalid" || r.str("detail") != "a click rule needs a broadcast of this inbox that was sent with click tracking" {
			t.Errorf("%s: %s", name, r.raw)
		}
	}
	bt.owner.expectProblem(http.StatusBadRequest, "click_rule_invalid", "PATCH", path, map[string]any{"audience": bt.audience(nil, []map[string]any{{"type": "clicked", "op": "clicked"}})})
	bt.owner.expectProblem(http.StatusBadRequest, "click_rule_invalid", "POST", "/v1/broadcasts", map[string]any{
		"inbox_id": secondInbox, "name": "Other inbox", "audience": map[string]any{"list_ids": []string{}, "rules": []map[string]any{clickRule("clicked", source)}},
	})

	b := bt.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"audience": bt.audience(nil, []map[string]any{clickRule("not_clicked", source), rule("first_seen", "in_last_days", "007")})}).body
	rules := b["audience"].(map[string]any)["rules"].([]any)
	if len(rules) != 2 || rules[0].(map[string]any)["broadcast_id"] != source || rules[1].(map[string]any)["value"] != "7" {
		t.Fatalf("stored rules: %v", rules)
	}
	dup := bt.owner.expect(http.StatusCreated, "POST", path+"/duplicate", nil).body
	if got := dup["audience"].(map[string]any)["rules"].([]any); len(got) != 2 {
		t.Fatalf("a copy lost its rules: %v", got)
	}
	if got := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+draft, nil).body["audience"].(map[string]any)["rules"].([]any); len(got) != 0 {
		t.Fatalf("rules of a draft without any: %v", got)
	}

	scopes := []string{"broadcasts:read", "broadcasts:write"}
	cs := h.mcpSession(h.oauthToken(bt.owner, bt.ws, "Claude Code", testOrigin+"/mcp", scopes))
	got, errText := callTool(t, cs, "create_broadcast_draft", map[string]any{
		"inbox_id": bt.chatInbox, "name": "By assistant", "subject": "Hi", "list_ids": []string{bt.list}, "rules": []map[string]any{clickRule("clicked", source)},
	})
	if errText != "" || len(got["rules"].([]any)) != 1 {
		t.Fatalf("create_broadcast_draft: %v %q", got, errText)
	}
	made := got["id"]
	if _, errText = callTool(t, cs, "update_broadcast", map[string]any{"broadcast_id": made, "list_ids": []string{bt.list}, "rules": []map[string]any{rule("last_active", "not_in_last_days", "30")}}); errText != "" {
		t.Fatalf("update_broadcast: %q", errText)
	}
	if r := bt.get(t, made.(string))["audience"].(map[string]any)["rules"].([]any); len(r) != 1 || r[0].(map[string]any)["type"] != "last_active" {
		t.Fatalf("rules after update_broadcast: %v", r)
	}
	if _, errText = callTool(t, cs, "update_broadcast", map[string]any{"broadcast_id": made, "rules": []map[string]any{rule("last_active", "not_in_last_days", "30")}}); !strings.Contains(errText, "pass list_ids too") {
		t.Fatalf("rules without lists: %q", errText)
	}
}

func TestBroadcastClickRules(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 1, 9, 0, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	source := bt.sentWithClicks(t, "September", "ada@example.org")
	bt.subscribe(t, "cem@example.org", "dan@example.org")
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+deliveryOf(t, bt.owner, source, "ada@example.org")["contact"].(map[string]any)["id"].(string), map[string]any{"attributes": map[string]any{"plan": "pro"}})

	id := bt.draft(t, nil)
	if got := bt.review(t, id, "audience_rules"); got != nil {
		t.Fatalf("a review without rules lists audience_rules: %v", got)
	}
	if got := bt.matched(t, id, nil, []map[string]any{clickRule("clicked", source)}); got != [2]float64{1, 3} {
		t.Fatalf("clicked: %v", got)
	}
	if got := bt.matched(t, id, nil, []map[string]any{clickRule("not_clicked", source)}); got != [2]float64{1, 3} {
		t.Fatalf("not_clicked keeps only who was sent it: %v", got)
	}
	if got := bt.review(t, id, "audience_rules"); got["status"] != "ok" {
		t.Fatalf("review: %v", got)
	}
	bt.schedule(t, id)
	bt.run(t)
	if got := recipientsOf(t, bt, id); !slices.Equal(got, []string{"bob@example.org"}) {
		t.Fatalf("sent to %v", got)
	}

	old := bt.draft(t, map[string]any{"audience": bt.audience(nil, []map[string]any{clickRule("clicked", source)})})
	bt.exec(t, "UPDATE broadcasts SET finished_at = $3 WHERE workspace_id = $1 AND id = $2", bt.ws, source, t0.AddDate(0, 0, -401))
	it := bt.review(t, old, "audience_rules")
	if it["status"] != "blocking" || !strings.Contains(it["detail"].(string), `rule 1 (clicked) names "September", which finished more than 400 days ago`) {
		t.Fatalf("an old source: %v", it)
	}
	r := bt.owner.expect(http.StatusConflict, "POST", "/v1/broadcasts/"+old+"/schedule", nil)
	if r.str("code") != "review_failed" || !strings.Contains(string(r.raw), "audience_rules") {
		t.Fatalf("scheduling with an old source: %s", r.raw)
	}
	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/broadcasts/"+source, nil)
	if it := bt.review(t, old, "audience_rules"); it["status"] != "blocking" || it["detail"] != "rule 1 (clicked) names a broadcast that was deleted: change or remove the rule" {
		t.Fatalf("a deleted source: %v", it)
	}
}

func TestScheduledBroadcastPausesWithoutItsClickSource(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	source := bt.sentWithClicks(t, "September", "ada@example.org")
	id := bt.draft(t, map[string]any{"audience": bt.audience(nil, []map[string]any{rule("first_seen", "in_last_days", "30"), clickRule("clicked", source)})})
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/schedule", map[string]any{"send_at": h.clock.Now().Add(time.Hour)})
	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/broadcasts/"+source, nil)
	setClock(h.clock, h.clock.Now().Add(2*time.Hour))
	bt.run(t)
	b := bt.get(t, id)
	if b["state"] != "paused" || b["pause_reason"] != "audience_rules" || b["state_detail"] != "rule 2 (clicked) names a broadcast that was deleted" {
		t.Fatalf("after its source was deleted: %v %v %v", b["state"], b["pause_reason"], b["state_detail"])
	}
	if got := deliveriesOf(t, bt.owner, id, ""); len(got) != 0 {
		t.Fatalf("mail was prepared: %v", got)
	}
	r := bt.owner.expect(http.StatusConflict, "POST", "/v1/broadcasts/"+id+"/resume", nil)
	if r.str("code") != "review_failed" || !strings.Contains(string(r.raw), "audience_rules") || bt.get(t, id)["state"] != "paused" {
		t.Fatalf("resume: %s", r.raw)
	}
}

func TestBroadcastAudienceStopsWhenItsClickSourceGoesMidway(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 12, 23, 59, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribeMany(t, "reader", 1001)
	bt.exec(t, "UPDATE contacts SET created_at = $2 WHERE workspace_id = $1", bt.ws, time.Date(2026, 10, 5, 12, 0, 0, 0, time.UTC))
	source := bt.sentWithClicks(t, "September")
	bt.exec(t, "UPDATE broadcast_deliveries SET sent_at = $2, state = 'sent' WHERE workspace_id = $1", bt.ws, t0)
	id := bt.draft(t, map[string]any{"timezone": "UTC", "audience": bt.audience(nil, []map[string]any{rule("first_seen", "in_last_days", "7"), clickRule("not_clicked", source)})})
	bt.schedule(t, id)
	start := func() {
		t.Helper()
		if _, err := h.srv.StartBroadcast(context.Background(), uuid.MustParse(bt.ws), uuid.MustParse(id), 0); err != nil {
			t.Fatal(err)
		}
	}
	start()
	if b := bt.get(t, id); b["state"] != "preparing" || counts(b)["prepared"] != float64(1000) {
		t.Fatalf("after the first page: %v %v", b["state"], b["counts"])
	}
	setClock(h.clock, t0.Add(2*time.Minute))
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/pause", nil)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/resume", nil)

	bt.exec(t, "UPDATE broadcasts SET finished_at = $3 WHERE workspace_id = $1 AND id = $2", bt.ws, source, t0.AddDate(0, 0, -401))
	start()
	if b := bt.get(t, id); b["state"] != "paused" || b["pause_reason"] != "audience_rules" {
		t.Fatalf("source gone midway: %v %v %v", b["state"], b["pause_reason"], b["counts"])
	}
	bt.exec(t, "UPDATE broadcasts SET finished_at = $3 WHERE workspace_id = $1 AND id = $2", bt.ws, source, t0)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+id+"/resume", nil)
	start()
	if b := bt.get(t, id); counts(b)["recipients"] != float64(1001) {
		t.Fatalf("the second page was measured on another day: %v %v", b["state"], b["counts"])
	}
}

func TestTriggeredEmailRules(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 12, 22, 0, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	source := bt.sentWithClicks(t, "September", "ada@example.org")

	aud := func(rules ...map[string]any) map[string]any {
		return map[string]any{"audience": map[string]any{"list_ids": []string{}, "rules": rules}, "timezone": "UTC"}
	}
	sameDay := bt.triggered(t, "service", 60, aud(rule("first_seen", "after", "2026-10-11"), rule("last_active", "in_last_days", "1")))
	past := bt.triggered(t, "service", 60, aud(rule("first_seen", "not_in_last_days", "1")))
	clicked := bt.triggered(t, "service", 60, aud(clickRule("clicked", source)))
	for _, id := range []string{sameDay, past, clicked} {
		bt.start(t, id, map[string]any{"confirm_service": true})
	}
	ada := bt.identify(t, "ada", "ada@example.org", "")
	bob := bt.identify(t, "bob", "bob@example.org", "")
	bt.exec(t, "UPDATE contacts SET created_at = $3, last_active_at = $4 WHERE workspace_id = $1 AND id = $2", bt.ws, bob, t0.AddDate(0, 0, -1), t0.AddDate(0, 0, 2))
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+ada, map[string]any{"name": "Ada"})

	// Due at 23:00 on the 12th, processed on the 14th: the days still count from the 12th.
	setClock(h.clock, time.Date(2026, 10, 14, 23, 0, 0, 0, time.UTC))
	bt.due(t, sameDay, past, clicked)
	if e := enrollmentOf(t, bt.owner, past, bob); e["skip_reason"] != "not_matching" {
		t.Fatalf("a day before the due day is within 1 day: %v", e)
	}
	if e := enrollmentOf(t, bt.owner, sameDay, bob); e["skip_reason"] != "not_matching" {
		t.Fatalf("first seen on the 11th is not after it: %v", e)
	}
	if e := enrollmentOf(t, bt.owner, clicked, bob); e["skip_reason"] != "not_matching" {
		t.Fatalf("was never sent the source: %v", e)
	}
	if e := enrollmentOf(t, bt.owner, clicked, ada); e["state"] != "queued" {
		t.Fatalf("clicked the source: %v", e)
	}
	if n := counts(bt.get(t, clicked))["skipped"].(map[string]any)["not_matching"]; n != float64(1) {
		t.Fatalf("not_matching: %v", n)
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+sameDay, map[string]any{"trigger": map[string]any{"delay_minutes": 0}})

	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/broadcasts/"+source, nil)
	cem := bt.identify(t, "cem", "cem@example.org", "")
	setClock(h.clock, time.Date(2026, 10, 15, 1, 0, 0, 0, time.UTC))
	bt.due(t, clicked)
	b := bt.get(t, clicked)
	if b["state"] != "paused" || b["pause_reason"] != "audience_rules" || enrollmentOf(t, bt.owner, clicked, cem)["state"] != "waiting" {
		t.Fatalf("a live triggered e-mail whose source was deleted: %v %v %v", b["state"], b["pause_reason"], enrollmentOf(t, bt.owner, clicked, cem))
	}
	bt.owner.expectProblem(http.StatusConflict, "review_failed", "POST", "/v1/broadcasts/"+clicked+"/resume", nil)
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+clicked, map[string]any{"audience": map[string]any{"list_ids": []string{}, "rules": []map[string]any{rule("first_seen", "in_last_days", "1")}}})
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+clicked+"/resume", nil)
	bt.due(t, clicked)
	if e := enrollmentOf(t, bt.owner, clicked, cem); e["state"] != "queued" {
		t.Fatalf("after the rule changed: %v", e)
	}
}

func TestAttributeTriggerWithDateOp(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, func(d *api.Deps) {})
	setClock(h.clock, time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	bt := newBroadcastTeam(t, h, bs)
	id := bt.triggeredOn(t, "service", 0, map[string]any{"event": "attribute_changed", "condition": cond("renewed", "in_last_days", "3")})
	bt.start(t, id, map[string]any{"confirm_service": true})
	bob := bt.identifyWith(t, "bob", "bob@example.org", map[string]any{"renewed": "2026-10-01"})
	if e := enrollmentOf(t, bt.owner, id, bob); e != nil {
		t.Fatalf("an old date enrolled: %v", e)
	}
	bt.identifyWith(t, "bob", "bob@example.org", map[string]any{"renewed": "2026-10-12"})
	if e := enrollmentOf(t, bt.owner, id, bob); e == nil {
		t.Fatal("a date from today did not enroll")
	}
}
