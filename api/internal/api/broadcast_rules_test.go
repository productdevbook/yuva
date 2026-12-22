package api_test

import (
	"context"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"sync"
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

func tagRule(op string, ids ...string) map[string]any {
	return map[string]any{"type": "tag", "op": op, "tag_ids": ids}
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
	otherTag := other.newTag("theirs")

	many := make([]map[string]any, 11)
	for i := range many {
		many[i] = rule("first_seen", "in_last_days", "7")
	}
	for _, tc := range []struct {
		conditions, rules []map[string]any
		want              string
	}{
		{nil, many, "audience.rules holds at most 10 rules"},
		{nil, []map[string]any{rule("opened", "before", "2026-01-01")}, "audience.rules: type must be first_seen, last_active, clicked or tag"},
		{nil, []map[string]any{tagRule("clicked", bt.list)}, "audience.rules: tag does not take clicked"},
		{nil, []map[string]any{rule("last_active", "has", "1")}, "audience.rules: last_active does not take has"},
		{nil, []map[string]any{tagRule("has")}, "audience.rules: tag_ids must name 1 to 10 tags"},
		{nil, []map[string]any{{"type": "tag", "op": "has_not"}}, "audience.rules: tag_ids must name 1 to 10 tags"},
		{nil, []map[string]any{tagRule("has", slices.Repeat([]string{bt.list}, 11)...)}, "audience.rules: tag_ids must name 1 to 10 tags"},
		{nil, []map[string]any{tagRule("has", bt.newTag("known"), otherTag)}, "audience.rules names a tag that does not exist"},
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

	for _, m := range [][2]string{{"bob@example.org", "ada@example.org"}, {"cem@example.org", "bob@example.org"}} {
		bt.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+bt.contactID(t, m[0])+"/merge", map[string]any{"source_id": bt.contactID(t, m[1])})
		after := bt.draft(t, nil)
		if got := bt.matched(t, after, nil, []map[string]any{clickRule("clicked", source)}); got[0] == 0 {
			t.Fatalf("%s merged into %s: the click is lost: %v", m[1], m[0], got)
		}
		if got := bt.matched(t, after, nil, []map[string]any{clickRule("not_clicked", source)}); got[0] != 0 {
			t.Fatalf("%s merged into %s: who clicked counts as not clicked: %v", m[1], m[0], got)
		}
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

func (bt broadcastTeam) contactID(t *testing.T, email string) string {
	t.Helper()
	var id string
	if err := bt.h.st.Pool.QueryRow(t.Context(), "SELECT contact_id::text FROM contact_emails WHERE workspace_id = $1 AND email = $2", bt.ws, email).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestBroadcastTagRules(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org", "cem@example.org", "dan@example.org")
	vip, lead, unused := bt.newTag("vip"), bt.newTag("lead"), bt.newTag("unused")
	tagContacts(t, bt.owner, []string{bt.contactID(t, "ada@example.org"), bt.contactID(t, "bob@example.org")}, []string{vip}, nil)
	tagContacts(t, bt.owner, []string{bt.contactID(t, "bob@example.org"), bt.contactID(t, "cem@example.org")}, []string{lead}, nil)

	id := bt.draft(t, nil)
	for _, tc := range []struct {
		rules []map[string]any
		want  [2]float64
	}{
		{[]map[string]any{tagRule("has", vip)}, [2]float64{2, 2}},
		{[]map[string]any{tagRule("has", vip, lead)}, [2]float64{3, 1}},
		{[]map[string]any{tagRule("has", vip), tagRule("has", lead)}, [2]float64{1, 3}},
		{[]map[string]any{tagRule("has_not", vip)}, [2]float64{2, 2}},
		{[]map[string]any{tagRule("has_not", vip, lead)}, [2]float64{1, 3}},
		{[]map[string]any{tagRule("has", unused)}, [2]float64{0, 4}},
		{[]map[string]any{tagRule("has_not", unused)}, [2]float64{4, 0}},
	} {
		if got := bt.matched(t, id, nil, tc.rules); got != tc.want {
			t.Errorf("%v: %v, want %v", tc.rules, got, tc.want)
		}
	}
	bt.matched(t, id, nil, []map[string]any{tagRule("has", vip), tagRule("has_not", lead, lead)})
	if got := bt.get(t, id)["audience"].(map[string]any)["rules"].([]any)[1].(map[string]any)["tag_ids"].([]any); len(got) != 1 || got[0] != lead {
		t.Fatalf("stored tags: %v", got)
	}
	if got := bt.review(t, id, "audience_rules"); got["status"] != "ok" {
		t.Fatalf("review: %v", got)
	}
	bt.schedule(t, id)
	bt.run(t)
	if got := recipientsOf(t, bt, id); !slices.Equal(got, []string{"ada@example.org"}) {
		t.Fatalf("sent to %v", got)
	}

	draft := bt.draft(t, map[string]any{"audience": bt.audience(nil, []map[string]any{tagRule("has_not", vip, lead)})})
	later := bt.draft(t, map[string]any{"audience": bt.audience(nil, []map[string]any{rule("first_seen", "in_last_days", "30"), tagRule("has_not", lead)})})
	live := bt.triggered(t, "service", 0, map[string]any{"audience": map[string]any{"list_ids": []string{}, "rules": []map[string]any{tagRule("has_not", lead)}}})
	bt.start(t, live, map[string]any{"confirm_service": true})
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+later+"/schedule", map[string]any{"send_at": h.clock.Now().Add(time.Hour)})
	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/contact-tags/"+lead, nil)

	if it := bt.review(t, draft, "audience_rules"); it["status"] != "blocking" || it["detail"] != "rule 1 (has_not) names a tag that was deleted: change or remove the rule" {
		t.Fatalf("a deleted tag: %v", it)
	}
	if r := bt.owner.expect(http.StatusConflict, "POST", "/v1/broadcasts/"+draft+"/schedule", nil); r.str("code") != "review_failed" || !strings.Contains(string(r.raw), "audience_rules") {
		t.Fatalf("scheduling with a deleted tag: %s", r.raw)
	}
	setClock(h.clock, h.clock.Now().Add(2*time.Hour))
	bt.run(t)
	b := bt.get(t, later)
	if b["state"] != "paused" || b["pause_reason"] != "audience_rules" || b["state_detail"] != "rule 2 (has_not) names a tag that was deleted" || len(deliveriesOf(t, bt.owner, later, "")) != 0 {
		t.Fatalf("scheduled when its tag was deleted: %v %v %v", b["state"], b["pause_reason"], b["state_detail"])
	}
	eve := bt.identify(t, "eve", "eve@example.org", "")
	bt.due(t, live)
	if b := bt.get(t, live); b["state"] != "paused" || b["pause_reason"] != "audience_rules" || enrollmentOf(t, bt.owner, live, eve)["state"] != "waiting" {
		t.Fatalf("a live triggered e-mail whose tag was deleted: %v %v", b["state"], b["pause_reason"])
	}
}

func TestSavedAudiences(t *testing.T) {
	t.Parallel()
	const path = "/v1/broadcast-audiences"
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	other := newTeam(t, h)
	vip, lead := bt.newTag("vip"), bt.newTag("lead")
	tagContacts(t, bt.owner, []string{bt.contactID(t, "ada@example.org")}, []string{vip}, nil)
	save := func(name string, audience any) map[string]any {
		return map[string]any{"inbox_id": bt.chatInbox, "name": name, "audience": audience}
	}
	names := func(c *client, inbox string) []string {
		out := []string{}
		for _, a := range c.expect(http.StatusOK, "GET", path+"?inbox_id="+inbox, nil).body["items"].([]any) {
			out = append(out, a.(map[string]any)["name"].(string))
		}
		return out
	}

	aud := map[string]any{"list_ids": []string{bt.list}, "conditions": []map[string]any{cond("plan", "neq", "pro")}, "rules": []map[string]any{tagRule("has", vip)}, "locales": []string{}}
	made := bt.owner.expect(http.StatusCreated, "POST", path, save("  VIP readers ", aud)).body
	id := made["id"].(string)
	if made["name"] != "VIP readers" || made["inbox_id"] != bt.chatInbox || made["created_at"] != made["updated_at"] {
		t.Fatalf("saved: %v", made)
	}
	sameFields(t, map[string]any{"audience": aud}, made, "audience")
	sameFields(t, made, bt.owner.expect(http.StatusOK, "GET", path+"/"+id, nil).body, "id", "inbox_id", "name", "audience", "created_at", "updated_at")
	everyone := bt.owner.expect(http.StatusCreated, "POST", path, save("everyone", map[string]any{"list_ids": []string{bt.list}})).str("id")
	if got := names(bt.owner, bt.chatInbox); !slices.Equal(got, []string{"everyone", "VIP readers"}) {
		t.Fatalf("listed %v", got)
	}
	if got := names(bt.owner, bt.inbox); len(got) != 0 {
		t.Fatalf("another inbox lists %v", got)
	}

	taken := "another saved audience of this inbox has this name"
	expectRefusal(t, bt.owner.do("POST", path, save("vip READERS", aud)), http.StatusConflict, "audience_taken", taken)
	expectRefusal(t, bt.owner.do("PATCH", path+"/"+everyone, map[string]any{"name": "Vip readers"}), http.StatusConflict, "audience_taken", taken)
	bt.owner.expect(http.StatusCreated, "POST", path, map[string]any{"inbox_id": bt.inbox, "name": "VIP readers", "audience": map[string]any{"list_ids": []string{}}})
	for _, name := range []string{" ", strings.Repeat("x", 101)} {
		bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", path, save(name, aud))
	}
	expectRefusal(t, bt.owner.do("POST", path, save("Unknown tag", bt.audience(nil, []map[string]any{tagRule("has", noSuchID)}))), http.StatusBadRequest, "validation_failed", "audience.rules names a tag that does not exist")
	bt.owner.expectProblem(http.StatusBadRequest, "click_rule_invalid", "PATCH", path+"/"+id, map[string]any{"audience": bt.audience(nil, []map[string]any{clickRule("clicked", noSuchID)})})
	expectRefusal(t, bt.owner.do("POST", path, map[string]any{"inbox_id": bt.inbox, "name": "List of another inbox", "audience": aud}), http.StatusBadRequest, "validation_failed", "audience.list_ids names a list of another inbox")

	b := bt.draft(t, map[string]any{"audience": made["audience"]})
	changed := bt.owner.expect(http.StatusOK, "PATCH", path+"/"+id, map[string]any{"audience": bt.audience(nil, []map[string]any{tagRule("has_not", lead)})}).body
	if changed["name"] != "VIP readers" || changed["audience"].(map[string]any)["rules"].([]any)[0].(map[string]any)["op"] != "has_not" {
		t.Fatalf("changed: %v", changed)
	}
	if got := bt.owner.expect(http.StatusOK, "PATCH", path+"/"+id, map[string]any{"name": "vip readers"}).body; got["name"] != "vip readers" {
		t.Fatalf("renamed: %v", got)
	}
	sameFields(t, made, bt.get(t, b), "audience")

	bt.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+bt.chatInbox+"/members/"+bt.agentID, nil)
	limited, reader, writer := h.client(), h.client(), h.client()
	limited.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{bt.inbox}, "scopes": []string{"broadcasts:read", "broadcasts:write"}}).str("secret")
	reader.bearer = apiKey(bt.owner, "Reader", "broadcasts:read")
	writer.bearer = apiKey(bt.owner, "Writer", "broadcasts:write")
	for _, tc := range []struct {
		method, path string
		body         any
		write        bool
	}{
		{"GET", path + "?inbox_id=" + bt.chatInbox, nil, false},
		{"GET", path + "/" + id, nil, false},
		{"POST", path, save("Theirs", map[string]any{"list_ids": []string{}}), true},
		{"PATCH", path + "/" + id, map[string]any{"name": "Theirs"}, true},
		{"DELETE", path + "/" + id, nil, true},
	} {
		gone := "no such audience"
		if tc.path == path || strings.Contains(tc.path, "?") {
			gone = "no such inbox"
		}
		expectRefusal(t, bt.agent.do(tc.method, tc.path, tc.body), http.StatusForbidden, "forbidden", "your role does not allow this")
		expectRefusal(t, other.owner.do(tc.method, tc.path, tc.body), http.StatusNotFound, "not_found", gone)
		expectRefusal(t, limited.do(tc.method, tc.path, tc.body), http.StatusNotFound, "not_found", gone)
		if tc.write {
			reader.expectProblem(http.StatusForbidden, "insufficient_scope", tc.method, tc.path, tc.body)
		} else {
			writer.expectProblem(http.StatusForbidden, "insufficient_scope", tc.method, tc.path, tc.body)
		}
	}

	cs := h.mcpSession(h.oauthToken(bt.owner, bt.ws, "Claude Code", testOrigin+"/mcp", []string{"broadcasts:read", "broadcasts:write"}))
	got, errText := callTool(t, cs, "list_broadcast_audiences", map[string]any{"inbox_id": bt.chatInbox})
	if items, _ := got["items"].([]any); errText != "" || len(items) != 2 || items[1].(map[string]any)["name"] != "vip readers" {
		t.Fatalf("list_broadcast_audiences: %v %q", got, errText)
	}
	saved := got["items"].([]any)[1].(map[string]any)
	draft, errText := callTool(t, cs, "create_broadcast_draft", map[string]any{
		"inbox_id": bt.chatInbox, "name": "By assistant", "subject": "Hi", "list_ids": saved["list_ids"], "conditions": saved["conditions"], "rules": saved["rules"], "locales": saved["locales"],
	})
	if errText != "" {
		t.Fatalf("create_broadcast_draft from a saved audience: %q", errText)
	}
	sameFields(t, changed, bt.get(t, draft["id"].(string)), "audience")
	if slices.Contains(toolNames(t, h.mcpSession(h.oauthToken(bt.agent, bt.ws, "Claude Code", testOrigin+"/mcp", []string{"broadcasts:read"}))), "list_broadcast_audiences") {
		t.Fatal("agent lists list_broadcast_audiences")
	}

	bt.owner.expect(http.StatusNoContent, "DELETE", path+"/"+id, nil)
	for _, method := range []string{"GET", "DELETE"} {
		expectRefusal(t, bt.owner.do(method, path+"/"+id, nil), http.StatusNotFound, "not_found", "no such audience")
	}
	sameFields(t, made, bt.get(t, b), "audience")

	bt.exec(t, `INSERT INTO broadcast_audiences (id, workspace_id, inbox_id, name, audience, created_at, updated_at)
		SELECT gen_random_uuid(), $1, $2, 'Filler ' || n, '{}', now(), now() FROM generate_series(1, 98) n`, bt.ws, bt.chatInbox)
	var wg sync.WaitGroup
	results := make([]response, 4)
	for i := range results {
		wg.Go(func() {
			results[i] = bt.owner.do("POST", path, save("Last "+string(rune('a'+i)), map[string]any{"list_ids": []string{}}))
		})
	}
	wg.Wait()
	created := 0
	for _, r := range results {
		if r.status == http.StatusCreated {
			created++
			continue
		}
		expectRefusal(t, r, http.StatusConflict, "limit_reached", "an inbox has at most 100 saved audiences")
	}
	if created != 1 {
		t.Fatalf("%d saved past 99", created)
	}
}

// olderServerKeeps says how many of the workspace's contacts the release before audience rules would mail
// for a stored audience.
func (bt broadcastTeam) olderServerKeeps(table, id string) int {
	return bt.h.count("SELECT count(*) FROM contacts c JOIN "+table+` a ON a.workspace_id = c.workspace_id
		WHERE a.workspace_id = $1 AND a.id = $2 AND broadcast_audience_matches(c.attributes, c.locale, a.audience -> 'conditions', '{}')`, bt.ws, id)
}

func TestAudienceRulesOnAnOlderServer(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org", "bob@example.org")
	vip := bt.newTag("vip")
	tagContacts(t, bt.owner, []string{bt.contactID(t, "ada@example.org")}, []string{vip}, nil)
	conditions, rules := []map[string]any{cond("plan", "neq", "pro")}, []map[string]any{tagRule("has", vip)}
	ruled, plain := bt.audience(conditions, rules), bt.audience(conditions, nil)
	unmarked := func(what string, body map[string]any) {
		t.Helper()
		aud := body["audience"].(map[string]any)
		if got := aud["conditions"].([]any); len(got) != 1 || got[0].(map[string]any)["op"] != "neq" || len(aud["rules"].([]any)) != 1 {
			t.Errorf("%s: %v", what, aud)
		}
	}

	id := bt.draft(t, map[string]any{"audience": ruled})
	unmarked("created", bt.get(t, id))
	unmarked("changed", bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+id, map[string]any{"audience": ruled}).body)
	copied := bt.duplicate(t, id, nil)
	unmarked("duplicated", copied)
	live := bt.triggered(t, "service", 0, map[string]any{"audience": map[string]any{"list_ids": []string{}, "conditions": conditions, "rules": rules}})
	bt.start(t, live, map[string]any{"confirm_service": true})
	unmarked("live", bt.get(t, live))
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+live+"/pause", nil)
	bt.exec(t, "UPDATE broadcasts SET audience = audience - 'rules' WHERE workspace_id = $1 AND id = $2", bt.ws, live)
	bt.owner.expectProblem(http.StatusConflict, "review_failed", "POST", "/v1/broadcasts/"+live+"/resume", nil)
	unmarked("live and repaired", bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+live, map[string]any{"audience": map[string]any{"list_ids": []string{}, "conditions": conditions, "rules": rules}}).body)
	saved := bt.owner.expect(http.StatusCreated, "POST", "/v1/broadcast-audiences", map[string]any{"inbox_id": bt.chatInbox, "name": "VIP", "audience": ruled}).body
	unmarked("saved", saved)
	unmarked("saved again", bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcast-audiences/"+saved["id"].(string), map[string]any{"audience": ruled}).body)
	for _, b := range []string{id, copied["id"].(string), live} {
		if n := bt.olderServerKeeps("broadcasts", b); n != 0 {
			t.Errorf("an older server mails %d people of %s", n, b)
		}
	}
	if n := bt.olderServerKeeps("broadcast_audiences", saved["id"].(string)); n != 0 {
		t.Errorf("an older server matches %d people of the saved audience", n)
	}
	if n := bt.olderServerKeeps("broadcasts", bt.draft(t, map[string]any{"audience": plain})); n < 2 {
		t.Errorf("without rules an older server matches %d people", n)
	}
	if got := bt.matched(t, id, conditions, rules); got != [2]float64{1, 1} {
		t.Errorf("counted %v", got)
	}

	stripped := bt.draft(t, map[string]any{"audience": ruled})
	bt.exec(t, "UPDATE broadcasts SET audience = audience - 'rules' WHERE workspace_id = $1 AND id = $2", bt.ws, stripped)
	again := bt.duplicate(t, stripped, nil)
	for _, b := range []string{stripped, again["id"].(string)} {
		if got := bt.get(t, b)["audience"].(map[string]any)["conditions"].([]any); len(got) != 1 {
			t.Errorf("a copy that lost its rules shows %v", got)
		}
		if c := bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+b+"/audience", nil).body; c["recipients"] != float64(0) {
			t.Errorf("a copy that lost its rules counts %v", c)
		}
		if it := bt.review(t, b, "audience_rules"); it["status"] != "blocking" || it["detail"] != "an older server copied this audience without its rules: save the audience again with the rules it should have" {
			t.Errorf("a copy that lost its rules: %v", it)
		}
		bt.owner.expectProblem(http.StatusConflict, "review_failed", "POST", "/v1/broadcasts/"+b+"/schedule", nil)
	}
	if got := bt.matched(t, stripped, conditions, nil); got != [2]float64{2, 0} {
		t.Errorf("saved again without rules: %v", got)
	}

	bt.schedule(t, id)
	bt.run(t)
	if got := recipientsOf(t, bt, id); !slices.Equal(got, []string{"ada@example.org"}) {
		t.Errorf("sent to %v", got)
	}
}

func TestSavedAudiencesWithBroadcastsOff(t *testing.T) {
	t.Parallel()
	const path = "/v1/broadcast-audiences"
	h, _ := newBroadcastHarness(t, func(d *api.Deps) { d.Broadcasts.Mode = "off" })
	tm := newTeam(t, h)
	var id string
	if err := h.st.Pool.QueryRow(t.Context(), `INSERT INTO broadcast_audiences (id, workspace_id, inbox_id, name, audience, created_at, updated_at)
		VALUES (gen_random_uuid(), $1, $2, 'Old', '{"list_ids": []}', now(), now()) RETURNING id::text`, tm.ws, tm.inbox).Scan(&id); err != nil {
		t.Fatal(err)
	}
	tm.owner.expect(http.StatusOK, "GET", path+"/"+id, nil)
	tm.owner.expect(http.StatusOK, "GET", path+"?inbox_id="+tm.inbox, nil)
	tm.owner.expectProblem(http.StatusForbidden, "broadcasts_disabled", "POST", path, map[string]any{"inbox_id": tm.inbox, "name": "x", "audience": map[string]any{"list_ids": []string{}}})
	tm.owner.expectProblem(http.StatusForbidden, "broadcasts_disabled", "PATCH", path+"/"+id, map[string]any{"name": "x"})
	tm.owner.expectProblem(http.StatusForbidden, "broadcasts_disabled", "DELETE", path+"/"+id, nil)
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

func TestBroadcastKeepsTheDayAndZoneItStartedWith(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 12, 23, 59, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribeMany(t, "reader", 1001)
	bt.exec(t, "UPDATE contacts SET created_at = $2, last_active_at = $2, attributes = '{\"due\": \"2026-10-12\"}' WHERE workspace_id = $1", bt.ws, t0.AddDate(0, 0, -2))
	start := func(id string) {
		t.Helper()
		if _, err := h.srv.StartBroadcast(context.Background(), uuid.MustParse(bt.ws), uuid.MustParse(id), 0); err != nil {
			t.Fatal(err)
		}
	}
	due := bt.draft(t, map[string]any{"timezone": "UTC", "audience": bt.audience([]map[string]any{cond("due", "in_last_days", "7")}, nil)})
	active := bt.draft(t, map[string]any{"timezone": "UTC", "audience": bt.audience(nil, []map[string]any{rule("last_active", "in_last_days", "7")})})
	bt.schedule(t, due)
	bt.schedule(t, active)
	bt.exec(t, "UPDATE contacts SET attributes = '{\"due\": \"2026-10-13\"}' WHERE workspace_id = $1", bt.ws)
	start(due)
	start(active)
	if b := bt.get(t, active); b["state"] != "preparing" || counts(b)["prepared"] != float64(1000) {
		t.Fatalf("after the first page: %v %v", b["state"], b["counts"])
	}

	setClock(h.clock, t0.Add(2*time.Minute))
	path := "/v1/broadcasts/" + due
	bt.owner.expectProblem(http.StatusConflict, "invalid_state", "PATCH", path, map[string]any{"timezone": "Asia/Tokyo"})
	bt.owner.expect(http.StatusOK, "POST", path+"/pause", nil)
	bt.owner.expectProblem(http.StatusConflict, "invalid_state", "PATCH", path, map[string]any{"timezone": "Asia/Tokyo"})
	bt.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"timezone": "UTC", "pace": map[string]any{"per_hour": 5000}})
	bt.owner.expect(http.StatusOK, "POST", path+"/resume", nil)
	bt.exec(t, "UPDATE contacts SET last_active_at = $2 WHERE workspace_id = $1", bt.ws, h.clock.Now())
	start(due)
	start(active)
	if got := deliveriesOf(t, bt.owner, due, ""); len(got) != 0 {
		t.Fatalf("%d people whose day is tomorrow were taken after midnight", len(got))
	}
	if b := bt.get(t, active); counts(b)["recipients"] != float64(1001) {
		t.Fatalf("active after midnight counts as inactive: %v %v", b["state"], b["counts"])
	}
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/broadcasts/"+active, map[string]any{"timezone": "Asia/Tokyo"})
}
