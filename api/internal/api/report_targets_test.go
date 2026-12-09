package api_test

import (
	"context"
	"encoding/csv"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
	"uuid"
)

func targetsOf(items []any) map[string]map[string]any {
	out := map[string]map[string]any{}
	for _, it := range items {
		t := it.(map[string]any)
		inbox, _ := t["inbox_id"].(string)
		out[inbox+"/"+t["metric"].(string)] = t
	}
	return out
}

func TestReportTargets(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Private", "slug": "private"}).body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)

	ws := tm.owner.expect(http.StatusOK, "PUT", "/v1/report-targets", map[string]any{"targets": []map[string]any{
		{"metric": "first_reply_median", "value": 3600}, {"metric": "sla_met_share", "value": 950},
	}}).body["items"].([]any)
	if len(ws) != 2 {
		t.Fatalf("workspace targets %s", mustMarshal(ws))
	}
	firstID := targetsOf(ws)["/first_reply_median"]["id"]
	tm.owner.expect(http.StatusOK, "PUT", "/v1/report-targets", map[string]any{"inbox_id": tm.inbox, "targets": []map[string]any{{"metric": "first_reply_median", "value": 600}}})
	tm.owner.expect(http.StatusOK, "PUT", "/v1/report-targets", map[string]any{"inbox_id": hidden, "targets": []map[string]any{{"metric": "resolution_p90", "value": 86400}}})
	again := tm.owner.expect(http.StatusOK, "PUT", "/v1/report-targets", map[string]any{"inbox_id": nil, "targets": []map[string]any{
		{"metric": "first_reply_median", "value": 1800}, {"metric": "good_rating_share", "value": 900},
	}}).body["items"].([]any)
	got := targetsOf(again)
	if len(again) != 4 || got["/first_reply_median"]["id"] != firstID || got["/first_reply_median"]["value"] != float64(1800) ||
		got["/sla_met_share"] != nil || got[tm.inbox+"/first_reply_median"] == nil || got[hidden+"/resolution_p90"] == nil {
		t.Fatalf("after replacing the workspace's targets %s", mustMarshal(again))
	}

	agentSees := targetsOf(tm.agent.expect(http.StatusOK, "GET", "/v1/report-targets", nil).body["items"].([]any))
	if len(agentSees) != 3 || agentSees[hidden+"/resolution_p90"] != nil {
		t.Fatalf("agent sees %s", mustMarshal(agentSees))
	}

	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "PUT", "/v1/report-targets", map[string]any{"targets": []map[string]any{}})
	limited := h.client()
	limited.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{tm.inbox}, "scopes": []string{"reports:read"}}).str("secret")
	if n := len(limited.expect(http.StatusOK, "GET", "/v1/report-targets", nil).body["items"].([]any)); n != 3 {
		t.Fatalf("inbox-limited key sees %d targets", n)
	}
	limited.expectProblem(http.StatusForbidden, "insufficient_scope", "PUT", "/v1/report-targets", map[string]any{"targets": []map[string]any{}})
	manager := h.client()
	manager.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "manager", "scopes": []string{"workspace:manage", "reports:read"}}).str("secret")
	manager.expect(http.StatusOK, "PUT", "/v1/report-targets", map[string]any{"inbox_id": hidden, "targets": []map[string]any{{"metric": "resolution_p90", "value": 43200}}})

	other.owner.expectProblem(http.StatusNotFound, "not_found", "PUT", "/v1/report-targets", map[string]any{"inbox_id": tm.inbox, "targets": []map[string]any{{"metric": "first_reply_p90", "value": 60}}})
	if n := len(other.owner.expect(http.StatusOK, "GET", "/v1/report-targets", nil).body["items"].([]any)); n != 0 {
		t.Fatalf("another workspace sees %d targets", n)
	}
	for _, bad := range []map[string]any{
		{"targets": []map[string]any{{"metric": "first_reply_p90", "value": 60}, {"metric": "first_reply_p90", "value": 90}}},
		{"targets": []map[string]any{{"metric": "sla_met_share", "value": 1001}}},
		{"targets": []map[string]any{{"metric": "first_reply_p90", "value": 0}}},
		{"targets": []map[string]any{{"metric": "visits", "value": 10}}},
	} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PUT", "/v1/report-targets", bad)
	}

	day := localDay(h.clock.Now(), time.UTC)
	applied := func(c *client, query string) map[string]map[string]any {
		t.Helper()
		return targetsOf(reportOf(t, c, "from="+day+"&to="+day+query)["targets"].([]any))
	}
	if a := applied(tm.owner, ""); len(a) != 2 || a["/first_reply_median"]["value"] != float64(1800) {
		t.Fatalf("workspace report targets %s", mustMarshal(a))
	}
	if a := applied(tm.agent, "&inbox_id="+tm.inbox); len(a) != 2 || a[tm.inbox+"/first_reply_median"]["value"] != float64(600) || a["/good_rating_share"] == nil {
		t.Fatalf("inbox report targets %s", mustMarshal(a))
	}
	if a := applied(tm.owner, "&inbox_id="+hidden); len(a) != 3 || a[hidden+"/resolution_p90"]["value"] != float64(43200) {
		t.Fatalf("hidden inbox report targets %s", mustMarshal(a))
	}
	home := targetsOf(tm.owner.expect(http.StatusOK, "GET", "/v1/home?inbox_id="+tm.inbox, nil).body["targets"].([]any))
	if len(home) != 2 || home[tm.inbox+"/first_reply_median"] == nil {
		t.Fatalf("home targets %s", mustMarshal(home))
	}
	out, errText := callTool(t, h.mcpSession(manager.bearer), "get_report", map[string]any{"from": day, "to": day, "inbox_id": tm.inbox, "metrics": []string{"opened"}})
	if errText != "" || len(out["targets"].([]any)) != 2 {
		t.Fatalf("mcp get_report targets %v %s", out, errText)
	}

	tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+hidden, nil)
	if n := len(tm.owner.expect(http.StatusOK, "GET", "/v1/report-targets", nil).body["items"].([]any)); n != 3 {
		t.Fatalf("a deleted inbox's targets are left: %d", n)
	}
}

func sumCounts(dst map[string]int64, v map[string]any) {
	for _, k := range []string{"opened", "closed", "reopened", "replies", "first_replies", "resolutions"} {
		dst[k] += rnum(v, k)
	}
	if r, ok := v["ratings"].(map[string]any); ok {
		dst["good"] += rnum(r, "good")
		dst["bad"] += rnum(r, "bad")
	}
	if s, ok := v["sla"].(map[string]any); ok {
		for _, k := range []string{"first_reply", "next_reply", "resolution"} {
			dst[k+"_met"] += rnum(s[k].(map[string]any), "met")
			dst[k+"_breached"] += rnum(s[k].(map[string]any), "breached")
		}
	}
}

func TestReportTwoKeysAndPolicyGroups(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	ctx := context.Background()
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Private", "slug": "private"}).body["inbox"].(map[string]any)["id"].(string)
	label := tm.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "Billing"}).str("id")
	convs := seedReport(t, h, tm, hidden, label, 24)
	policy := tm.owner.expect(http.StatusCreated, "POST", "/v1/sla-policies", map[string]any{"name": "Gold", "first_reply_minutes": 30}).str("id")
	var inPolicy int
	for i, c := range convs {
		if c.slaOutcome != "" && i%8 < 4 {
			inPolicy++
			if _, err := h.st.Pool.Exec(ctx, "UPDATE sla_outcomes SET policy_id = $2 WHERE conversation_id = $1", c.id, policy); err != nil {
				t.Fatal(err)
			}
		}
	}
	ws := uuid.MustParse(tm.ws)
	if more, err := h.srv.RollupReports(ctx, ws); err != nil || more {
		t.Fatalf("rollup: %v %v", more, err)
	}
	span := "from=" + localDay(convs[0].asked, time.UTC) + "&to=" + localDay(h.clock.Now(), time.UTC)

	for _, pair := range [][2]string{{"inbox", "member"}, {"member", "inbox"}, {"channel", "team"}, {"label", "inbox"}, {"inbox", "label"}, {"inbox", "sla_policy"}} {
		one := reportOf(t, tm.owner, span+"&group_by="+pair[0])
		two := reportOf(t, tm.owner, span+"&group_by="+pair[0]+","+pair[1])
		want := map[string]map[string]int64{}
		for _, g := range one["groups"].([]any) {
			gm := g.(map[string]any)
			key, _ := gm["key"].(string)
			want[key] = map[string]int64{}
			sumCounts(want[key], gm["totals"].(map[string]any))
		}
		gotSums := map[string]map[string]int64{}
		for _, g := range two["groups"].([]any) {
			gm := g.(map[string]any)
			key, _ := gm["key"].(string)
			if gotSums[key] == nil {
				gotSums[key] = map[string]int64{}
			}
			sumCounts(gotSums[key], gm["totals"].(map[string]any))
		}
		if pair[1] == "label" {
			continue
		}
		if pair[1] == "sla_policy" {
			for _, sums := range []map[string]map[string]int64{want, gotSums} {
				for _, g := range sums {
					maps.DeleteFunc(g, func(k string, _ int64) bool {
						return !strings.HasPrefix(k, "first_reply_") && !strings.HasPrefix(k, "next_reply_") && !strings.HasPrefix(k, "resolution_")
					})
				}
			}
		}
		if mustMarshal(gotSums) != mustMarshal(want) {
			t.Fatalf("%v: two keys %v, one key %v", pair, gotSums, want)
		}
		if two["group_by"] != pair[0] || two["group_by2"] != pair[1] || one["group_by"] != pair[0] || one["group_by2"] != nil {
			t.Fatalf("group_by %v %v, one key %v %v", two["group_by"], two["group_by2"], one["group_by"], one["group_by2"])
		}
	}

	byPolicy := reportOf(t, tm.owner, span+"&group_by=sla_policy")
	sums := map[string]int64{}
	var gold int64
	for _, g := range byPolicy["groups"].([]any) {
		gm := g.(map[string]any)
		tot := gm["totals"].(map[string]any)
		if _, ok := tot["opened"]; ok {
			t.Fatalf("an SLA policy group carries more than sla: %s", mustMarshal(gm))
		}
		sumCounts(sums, tot)
		if gm["key"] == policy {
			s := tot["sla"].(map[string]any)["first_reply"].(map[string]any)
			gold = rnum(s, "met") + rnum(s, "breached")
		}
	}
	want := map[string]int64{}
	sumCounts(want, byPolicy["totals"].(map[string]any))
	for k, v := range sums {
		if (strings.HasSuffix(k, "_met") || strings.HasSuffix(k, "_breached")) && want[k] != v {
			t.Fatalf("policy groups %v, totals %v", sums, want)
		}
	}
	if gold != int64(inPolicy) || rnum(byPolicy["totals"].(map[string]any), "opened") != 24 {
		t.Fatalf("policy group has %d outcomes, want %d; totals %s", gold, inPolicy, mustMarshal(byPolicy["totals"]))
	}

	res := tm.owner.expect(http.StatusOK, "GET", "/v1/reports/export?"+span+"&group_by=sla_policy,inbox", nil)
	records, err := csv.NewReader(strings.NewReader(string(res.raw))).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(records[0], ","); !strings.HasPrefix(got, "period,group_id,group_name,group2_id,group2_name,sla_first_reply_met,") || strings.Contains(got, "opened") {
		t.Fatalf("csv header %s", got)
	}
	var named bool
	for _, rec := range records[1:] {
		if rec[1] == policy && rec[2] == "Gold" && rec[4] == "Support" {
			named = true
		}
	}
	if !named {
		t.Fatalf("csv rows do not name the policy and inbox: %s", res.raw)
	}

	for _, q := range []string{"&group_by=inbox,inbox", "&group_by=inbox,member,team", "&group_by=sla_policy&metrics=opened", "&group_by=day", "&week_start=friday"} {
		tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/reports?"+span+q, nil)
	}

	if _, err := h.st.Pool.Exec(ctx, `
		WITH l AS (
			INSERT INTO labels (id, workspace_id, name, color, created_at)
			SELECT gen_random_uuid(), $1, 'bulk ' || g, '#000000', now() FROM generate_series(1, 501) g RETURNING id)
		INSERT INTO report_rollups (workspace_id, bucket, inbox_id, label_id, metric, n)
		SELECT $1, date_trunc('day', now()) - interval '1 day', $2, l.id, 'opened', 1 FROM l`, ws, tm.inbox); err != nil {
		t.Fatal(err)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "too_many_groups", "GET", "/v1/reports?"+span+"&group_by=label", nil)
}

func TestReportWeekStartAcrossDST(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	ctx := context.Background()
	key := tm.apiKey(h)
	loc, _ := time.LoadLocation("America/New_York")
	now := h.clock.Now().In(loc)
	var change time.Time
	for d := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, -14); ; d = d.AddDate(0, 0, -1) {
		_, a := d.Zone()
		_, b := d.AddDate(0, 0, 1).Zone()
		if a != b {
			change = d
			break
		}
	}
	if change.Weekday() != time.Sunday {
		t.Fatalf("New York changed its clocks on %s", change)
	}
	at := func(days, hour, minute int) time.Time {
		return time.Date(change.Year(), change.Month(), change.Day()+days, hour, minute, 0, 0, loc)
	}
	for _, ts := range []time.Time{at(-1, 23, 30), at(0, 0, 30), at(0, 5, 0), at(6, 23, 30), at(7, 0, 10)} {
		conv := key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": tm.inbox, "contact_id": tm.contact}).str("id")
		if _, err := h.st.Pool.Exec(ctx, "UPDATE conversations SET created_at = $2, last_activity_at = $2 WHERE id = $1", conv, ts); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := h.srv.RollupReports(ctx, uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	from, to := at(-7, 0, 0).Format(time.DateOnly), at(13, 0, 0).Format(time.DateOnly)
	weeks := func(start string) string {
		t.Helper()
		r := reportOf(t, tm.owner, "from="+from+"&to="+to+"&timezone="+url.QueryEscape("America/New_York")+"&granularity=week&metrics=opened&week_start="+start)
		var out []string
		for _, p := range r["series"].([]any) {
			pm := p.(map[string]any)
			out = append(out, fmt.Sprintf("%s:%d", pm["start"], rnum(pm["values"].(map[string]any), "opened")))
		}
		return strings.Join(out, " ")
	}
	day := func(n int) string { return at(n, 0, 0).Format(time.DateOnly) }
	if got, want := weeks("sunday"), fmt.Sprintf("%s:1 %s:3 %s:1", day(-7), day(0), day(7)); got != want {
		t.Fatalf("sunday weeks %s, want %s", got, want)
	}
	if got, want := weeks("monday"), fmt.Sprintf("%s:0 %s:3 %s:2 %s:0", day(-7), day(-6), day(1), day(8)); got != want {
		t.Fatalf("monday weeks %s, want %s", got, want)
	}
	if got, want := weeks("saturday"), fmt.Sprintf("%s:0 %s:3 %s:2 %s:0", day(-7), day(-1), day(6), day(13)); got != want {
		t.Fatalf("saturday weeks %s, want %s", got, want)
	}
}
