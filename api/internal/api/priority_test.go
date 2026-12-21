package api_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"
)

func (tm team) prioritized(c *client, inbox, priority string) string {
	c.h.t.Helper()
	conv := c.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": inbox, "contact_id": tm.contact, "subject": "Help"}).str("id")
	c.expect(http.StatusOK, "PATCH", "/v1/conversations/"+conv, map[string]any{"priority": priority})
	return conv
}

func setActivity(t *testing.T, h *harness, conv string, at time.Time) {
	t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), "UPDATE conversations SET last_activity_at = $2 WHERE id = $1", conv, at); err != nil {
		t.Fatal(err)
	}
}

func pagedIDs(c *client, query string, limit int) []string {
	c.h.t.Helper()
	var out []string
	cursor := ""
	for {
		r := c.expect(http.StatusOK, "GET", fmt.Sprintf("/v1/conversations?limit=%d%s%s", limit, query, cursor), nil)
		for _, it := range items(r) {
			out = append(out, it["id"].(string))
		}
		next, _ := r.body["next_cursor"].(string)
		if next == "" {
			return out
		}
		if len(out) > 100 {
			c.h.t.Fatalf("paging %s does not end", query)
		}
		cursor = "&cursor=" + next
	}
}

func expectDetail(t *testing.T, r response, field, detail string) {
	t.Helper()
	if r.status != http.StatusBadRequest || r.str("code") != "validation_failed" || r.str("detail") != detail || (field != "" && r.str("field") != field) {
		t.Fatalf("want 400 %q: %d %s", detail, r.status, r.raw)
	}
}

func TestPrioritySortPagesInAStableOrder(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	base := h.clock.Now().UTC().Truncate(time.Microsecond)

	want := []string{}
	for _, priority := range []string{"urgent", "high", "normal", "low"} {
		newer := tm.prioritized(tm.owner, tm.inbox, priority)
		tied := []string{tm.prioritized(tm.owner, tm.inbox, priority), tm.prioritized(tm.owner, tm.inbox, priority), tm.prioritized(tm.owner, tm.inbox, priority)}
		older := tm.prioritized(tm.owner, tm.inbox, priority)
		setActivity(t, h, newer, base.Add(-time.Hour))
		for _, id := range tied {
			setActivity(t, h, id, base.Add(-2*time.Hour))
		}
		setActivity(t, h, older, base.Add(-3*time.Hour))
		slices.Sort(tied)
		slices.Reverse(tied)
		want = append(append(append(want, newer), tied...), older)
	}
	setActivity(t, h, want[len(want)-1], base)
	want = append(want[:15:15], want[19], want[15], want[16], want[17], want[18])

	for _, limit := range []int{1, 2, 3, 7, 100} {
		if got := pagedIDs(tm.owner, "&sort=priority", limit); !slices.Equal(got, want) {
			t.Fatalf("limit %d:\n%v, want\n%v", limit, got, want)
		}
	}
	if got := pagedIDs(tm.owner, "&sort=priority&priority=low,high", 2); !slices.Equal(got, slices.Concat(want[5:10], want[15:])) {
		t.Fatalf("sorted and filtered: %v", got)
	}

	cursorOf := func(query string) string {
		t.Helper()
		return tm.owner.expect(http.StatusOK, "GET", "/v1/conversations?limit=1"+query, nil).str("next_cursor")
	}
	for _, sort := range []string{"", "&sort=last_activity", "&sort=sla_due", "&sort=waiting"} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?limit=1"+sort+"&cursor="+cursorOf("&sort=priority"), nil)
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/conversations?limit=1&sort=priority&cursor="+cursorOf(sort), nil)
	}
	expectDetail(t, tm.owner.do("GET", "/v1/conversations?sort=oldest", nil), "", "sort must be last_activity, sla_due, waiting or priority")
	expectDetail(t, tm.owner.do("GET", "/v1/conversations?scheduled=mine&sort=priority", nil), "", "scheduled=mine lists by the next scheduled send and takes no sort=priority")
	expectDetail(t, tm.owner.do("GET", "/v1/conversations?scheduled=mine&sort=sla_due", nil), "", "scheduled=mine lists by the next scheduled send and takes no sort=sla_due")
}

func TestPriorityFilterCountsAndViews(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Other", "slug": "other"}).body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)

	label := tm.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "vip"}).str("id")
	urgent := tm.prioritized(tm.owner, tm.inbox, "urgent")
	high := tm.prioritized(tm.owner, tm.inbox, "high")
	normal := tm.prioritized(tm.owner, tm.inbox, "normal")
	low := tm.prioritized(tm.owner, tm.inbox, "low")
	secret := tm.prioritized(tm.owner, hidden, "urgent")
	theirs := other.prioritized(other.owner, other.inbox, "urgent")
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+urgent, map[string]any{"labels": []string{label}, "assignee_id": tm.agentID})
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+low, map[string]any{"status": "pending"})
	trashed := tm.prioritized(tm.owner, tm.inbox, "low")
	tm.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+trashed, nil)

	same := func(what string, got []string, want ...string) {
		t.Helper()
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Fatalf("%s: %v, want %v", what, got, want)
		}
	}
	same("one", listedIDs(tm.owner, "&priority=normal"), normal)
	same("comma separated", listedIDs(tm.owner, "&priority=urgent,high"), urgent, high, secret)
	same("repeated", listedIDs(tm.owner, "&priority=urgent&priority=low"), urgent, low, secret)
	same("with a status", listedIDs(tm.owner, "&priority=low&status=open"))
	same("agent", listedIDs(tm.agent, "&priority=urgent&sort=priority"), urgent)
	same("other workspace", listedIDs(other.owner, "&priority=urgent"), theirs)

	const detail = "priority must be low, normal, high or urgent"
	for _, path := range []string{"/v1/conversations?priority=critical", "/v1/conversations?priority=low,", "/v1/conversations/counts?priority=low,critical"} {
		expectDetail(t, tm.owner.do("GET", path, nil), "", detail)
	}

	counts := func(c *client, query string) map[string]any {
		t.Helper()
		return c.expect(http.StatusOK, "GET", "/v1/conversations/counts"+query, nil).body
	}
	expectCounts := func(what string, got map[string]any, want map[string]float64) {
		t.Helper()
		for k, n := range want {
			if got[k] != n {
				t.Fatalf("%s: %s is %v, want %v (%v)", what, k, got[k], n, got)
			}
		}
	}
	expectCounts("all", counts(tm.owner, ""), map[string]float64{"all": 4, "unassigned": 3, "pending": 1, "trash": 1})
	got := counts(tm.owner, "?priority=urgent")
	expectCounts("urgent", got, map[string]float64{"all": 2, "unassigned": 1, "pending": 0, "trash": 1})
	if l := got["labels"].([]any); len(l) != 1 || l[0].(map[string]any)["count"] != float64(1) {
		t.Fatalf("labels %v", l)
	}
	if l := counts(tm.owner, "?priority=high")["labels"].([]any); len(l) != 0 {
		t.Fatalf("labels of high %v", l)
	}
	expectCounts("low and high", counts(tm.owner, "?priority=low&priority=high"), map[string]float64{"all": 1, "pending": 1})
	expectCounts("agent", counts(tm.agent, "?priority=urgent,high"), map[string]float64{"all": 2, "mine": 1, "unassigned": 1})

	view := tm.newView(tm.owner, map[string]any{"visibility": "workspace", "name": "Hot", "filters": map[string]string{"priority": "urgent,high", "sort": "priority"}})
	if view.body["count"] != float64(3) || view.body["filters"].(map[string]any)["priority"] != "urgent,high" {
		t.Fatalf("view: %s", view.raw)
	}
	if n := viewCount(t, tm.agent, view.str("id")); n != float64(2) {
		t.Fatalf("the agent counts %v", n)
	}
	expectDetail(t, tm.owner.do("POST", "/v1/views", map[string]any{"visibility": "personal", "name": "Bad", "filters": map[string]string{"priority": "critical"}}), "priority", detail)

	cs := h.mcpSession(apiKey(tm.owner, "reader", "conversations:read"))
	found := func(in map[string]any) []string {
		t.Helper()
		out, errText := callTool(t, cs, "search_conversations", in)
		if errText != "" {
			t.Fatal(errText)
		}
		var ids []string
		for _, it := range out["items"].([]any) {
			ids = append(ids, it.(map[string]any)["id"].(string))
		}
		return ids
	}
	same("MCP", found(map[string]any{"priority": "high"}), high)
	if ids := found(map[string]any{"sort": "priority", "inbox_id": tm.inbox}); !slices.Equal(ids, []string{urgent, high, normal, low}) {
		t.Fatalf("MCP order %v", ids)
	}
	if _, errText := callTool(t, cs, "search_conversations", map[string]any{"priority": "critical"}); errText == "" {
		t.Fatal("MCP took an unknown priority")
	}
}
