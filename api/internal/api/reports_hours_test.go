package api_test

import (
	"context"
	"encoding/csv"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"
)

type hourConv struct {
	id             string
	hidden         bool
	asked, replied time.Time
}

func newHourConv(t *testing.T, h *harness, tm team, key *client, inbox string, asked, replied time.Time) string {
	t.Helper()
	id := key.expect(http.StatusCreated, "POST", "/v1/conversations", map[string]any{"inbox_id": inbox, "contact_id": tm.contact}).str("id")
	post(key, id, map[string]any{"kind": "message", "direction": "in", "body": "help"})
	last := asked
	if !replied.IsZero() {
		post(tm.owner, id, map[string]any{"kind": "message", "body": "on it"})
		last = replied
	}
	ctx := context.Background()
	if _, err := h.st.Pool.Exec(ctx, `UPDATE messages SET created_at = CASE WHEN direction = 'in' THEN $2::timestamptz ELSE $3::timestamptz END
		WHERE conversation_id = $1`, id, asked, last); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(ctx, "UPDATE conversations SET created_at = $2, last_activity_at = $3 WHERE id = $1", id, asked, last); err != nil {
		t.Fatal(err)
	}
	return id
}

func rollupAll(t *testing.T, h *harness, ws string) {
	t.Helper()
	for range 20 {
		more, err := h.srv.RollupReports(context.Background(), uuid.MustParse(ws))
		if err != nil {
			t.Fatal(err)
		}
		if !more {
			return
		}
	}
	t.Fatal("the rollup does not end")
}

type hourCell struct {
	opened, replies int64
	median          any
}

func hourCells(t *testing.T, body map[string]any) [168]hourCell {
	t.Helper()
	cells := body["cells"].([]any)
	if len(cells) != 168 {
		t.Fatalf("%d cells", len(cells))
	}
	var out [168]hourCell
	var sum int64
	for i, it := range cells {
		c := it.(map[string]any)
		if rnum(c, "weekday") != int64(i/24+1) || rnum(c, "hour") != int64(i%24) {
			t.Fatalf("cell %d is %s", i, mustMarshal(c))
		}
		out[i] = hourCell{rnum(c, "opened"), rnum(c, "first_replies"), c["first_reply_median_seconds"]}
		sum += out[i].opened
	}
	if sum != rnum(body, "opened") {
		t.Fatalf("opened %d, the cells add up to %d", rnum(body, "opened"), sum)
	}
	return out
}

func hourIndex(ts time.Time, loc *time.Location) int {
	l := ts.In(loc)
	return (int(l.Weekday())+6)%7*24 + l.Hour()
}

// clockChanges finds the last day New York's clocks went back and the last day they went forward,
// at least two days ago.
func clockChanges(t *testing.T, now time.Time, loc *time.Location) (back, forward time.Time) {
	t.Helper()
	l := now.In(loc)
	for i := 2; i < 380 && (back.IsZero() || forward.IsZero()); i++ {
		d := time.Date(l.Year(), l.Month(), l.Day()-i, 0, 0, 0, 0, loc)
		_, a := d.Zone()
		_, b := time.Date(d.Year(), d.Month(), d.Day()+1, 0, 0, 0, 0, loc).Zone()
		if b < a && back.IsZero() {
			back = d
		}
		if b > a && forward.IsZero() {
			forward = d
		}
	}
	if back.IsZero() || forward.IsZero() {
		t.Fatal("no clock change in a year")
	}
	return back, forward
}

func TestReportHoursAddUpAcrossClockChanges(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	key := tm.apiKey(h)
	hidden := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Private", "slug": "private"}).body["inbox"].(map[string]any)["id"].(string)
	tm.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+tm.inbox+"/members/"+tm.agentID, nil)
	label := tm.owner.expect(http.StatusCreated, "POST", "/v1/labels", map[string]any{"name": "Billing"}).str("id")
	ny, _ := time.LoadLocation("America/New_York")
	now := h.clock.Now()
	back, forward := clockChanges(t, now, ny)
	first := time.Date(back.Year(), back.Month(), back.Day(), 1, 10, 0, 0, ny)
	skip := time.Date(forward.Year(), forward.Month(), forward.Day(), 1, 50, 0, 0, ny)
	if second := first.Add(time.Hour).In(ny); second.Hour() != 1 {
		t.Fatalf("an hour after %s is %s", first, second)
	}
	if next := skip.Add(20 * time.Minute).In(ny); next.Hour() != 3 {
		t.Fatalf("20 minutes after %s is %s", skip, next)
	}
	convs := []hourConv{
		{asked: first, replied: first.Add(5 * time.Minute)},
		{asked: first.Add(time.Hour), replied: first.Add(8 * time.Hour)},
		{asked: first.Add(-2 * time.Hour), replied: first.Add(30 * time.Hour)},
		{asked: first.Add(24 * time.Hour)},
		{asked: skip, replied: skip.Add(15 * time.Minute)},
		{asked: skip.Add(20 * time.Minute), replied: skip.Add(3 * time.Hour)},
		{asked: skip.Add(20 * time.Minute), hidden: true, replied: skip.Add(time.Hour)},
		{asked: now.Add(-26 * time.Hour), replied: now.Add(-25 * time.Hour)},
	}
	add := func(c *hourConv) {
		inbox := tm.inbox
		if c.hidden {
			inbox = hidden
		}
		c.id = newHourConv(t, h, tm, key, inbox, c.asked, c.replied)
	}
	for i := range convs {
		add(&convs[i])
	}
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/conversations/"+convs[0].id, map[string]any{"labels": []string{label}})
	rollupAll(t, h, tm.ws)
	h.clock.Advance(time.Minute)
	now = h.clock.Now()
	live := hourConv{asked: now.Add(-2 * time.Second), replied: now.Add(-time.Second)}
	add(&live)
	convs = append(convs, live)

	for _, tz := range []string{"America/New_York", "UTC", "Asia/Kolkata", "Pacific/Chatham"} {
		loc, _ := time.LoadLocation(tz)
		start := forward
		if back.Before(forward) {
			start = back
		}
		span := "from=" + localDay(start.Add(-48*time.Hour), loc) + "&to=" + localDay(now, loc) + "&timezone=" + url.QueryEscape(tz)
		for _, viewer := range []struct {
			name, query string
			c           *client
			sees        func(hourConv) bool
		}{
			{"owner", "", tm.owner, func(hourConv) bool { return true }},
			{"agent", "", tm.agent, func(c hourConv) bool { return !c.hidden }},
			{"inbox", "&inbox_id=" + hidden, tm.owner, func(c hourConv) bool { return c.hidden }},
			{"label", "&label_id=" + label, tm.owner, func(c hourConv) bool { return c.id == convs[0].id }},
			{"origin", "&origin=outbound", tm.owner, func(hourConv) bool { return false }},
		} {
			var want [168]hourCell
			var waits [168][]int64
			for _, c := range convs {
				if !viewer.sees(c) {
					continue
				}
				i := hourIndex(c.asked, loc)
				want[i].opened++
				if !c.replied.IsZero() {
					want[i].replies++
					waits[i] = append(waits[i], int64(c.replied.Sub(c.asked)/time.Second))
				}
			}
			body := viewer.c.expect(http.StatusOK, "GET", "/v1/reports/hours?"+span+viewer.query, nil).body
			for i, got := range hourCells(t, body) {
				what := tz + " " + viewer.name + " weekday " + strconv.Itoa(i/24+1) + " hour " + strconv.Itoa(i%24)
				if got.opened != want[i].opened || got.replies != want[i].replies {
					t.Fatalf("%s: %+v, want %+v", what, got, want[i])
				}
				if len(waits[i]) == 0 {
					if got.median != nil {
						t.Fatalf("%s: a median of nothing, %v", what, got.median)
					}
					continue
				}
				within(t, what, got.median, exactPercentile(waits[i], 0.5))
			}
			if total := rnum(reportOf(t, viewer.c, span+viewer.query)["totals"].(map[string]any), "opened"); total != rnum(body, "opened") {
				t.Fatalf("%s %s: the report opened %d, the hours %d", tz, viewer.name, total, rnum(body, "opened"))
			}
		}
	}

	day := "from=" + localDay(back, ny) + "&to=" + localDay(back, ny) + "&timezone=America%2FNew_York"
	sunday := hourCells(t, tm.owner.expect(http.StatusOK, "GET", "/v1/reports/hours?"+day, nil).body)
	if sunday[6*24+1].opened != 2 {
		t.Fatalf("the hour that came twice holds %+v", sunday[6*24+1])
	}

	res := tm.owner.expect(http.StatusOK, "GET", "/v1/reports/hours/export?"+day, nil)
	rows, err := csv.NewReader(strings.NewReader(string(res.raw))).ReadAll()
	if err != nil || len(rows) != 169 || !slices.Equal(rows[0], []string{"weekday", "hour", "opened", "first_replies", "first_reply_median_seconds"}) {
		t.Fatalf("csv of %d rows: %v", len(rows), err)
	}
	if r := rows[1]; !slices.Equal(r, []string{"monday", "0", "0", "0", ""}) {
		t.Fatalf("first cell %v", r)
	}
	if r := rows[1+6*24+1]; !slices.Equal(r[:4], []string{"sunday", "1", "2", "2"}) || r[4] == "" {
		t.Fatalf("sunday at 1 %v", r)
	}

	out, errText := callTool(t, h.mcpSession(key.bearer), "get_busiest_hours", map[string]any{
		"from": localDay(back, ny), "to": localDay(back, ny), "timezone": "America/New_York",
	})
	if errText != "" || hourCells(t, out) != sunday {
		t.Fatalf("mcp get_busiest_hours %v %s", out, errText)
	}

	reader := h.client()
	reader.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "r", "scopes": []string{"conversations:read"}}).str("secret")
	for _, path := range []string{"/v1/reports/hours", "/v1/reports/hours/export"} {
		tm.agent.expectProblem(http.StatusNotFound, "not_found", "GET", path+"?"+day+"&inbox_id="+hidden, nil)
		other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path+"?"+day+"&inbox_id="+tm.inbox, nil)
		other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path+"?"+day+"&label_id="+label, nil)
		reader.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", path+"?"+day, nil)
		for _, bad := range []string{
			"from=2026-02-01&to=2026-01-01", "from=2025-01-01&to=2026-02-01", "from=2025-01-01&to=2025-02-01&timezone=Mars/Base",
			"from=2025-01-01&to=2025-02-01&channel_kind=fax", "from=2025-01-01&to=2025-02-01&origin=else",
		} {
			tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", path+"?"+bad, nil)
		}
	}
	if o := other.owner.expect(http.StatusOK, "GET", "/v1/reports/hours?"+day, nil).body; rnum(o, "opened") != 0 {
		t.Fatalf("another workspace sees %v", o["opened"])
	}
}

func TestReportArrivalBackfillAddsOnlyFirstReplies(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	ctx := context.Background()
	now := h.clock.Now()
	day := 24 * time.Hour
	asked := now.Truncate(day).Add(-70 * day)
	for i := range 4 {
		at := asked.Add(time.Duration(i) * 9 * day).Add(time.Duration(i) * time.Hour)
		newHourConv(t, h, tm, key, tm.inbox, at, at.Add(26*time.Hour))
	}
	gone := newHourConv(t, h, tm, key, tm.inbox, asked.Add(5*time.Hour), asked.Add(6*time.Hour))
	rollupAll(t, h, tm.ws)
	span := "from=" + localDay(asked, time.UTC) + "&to=" + localDay(now, time.UTC)
	hours := func() [168]hourCell {
		t.Helper()
		return hourCells(t, tm.owner.expect(http.StatusOK, "GET", "/v1/reports/hours?"+span, nil).body)
	}
	fresh := hours()
	if err := h.srv.WorkReportRollup(ctx, uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	queued := func() int {
		return h.count("SELECT count(*) FROM river_job WHERE kind = 'report_arrival_backfill' AND args->>'workspace_id' = $1", tm.ws)
	}
	if n := queued(); n != 0 {
		t.Fatalf("%d backfills of a workspace that needs none", n)
	}

	if _, err := h.st.Pool.Exec(ctx, "DELETE FROM report_rollups WHERE workspace_id = $1 AND metric = 'first_reply_asked'", tm.ws); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(ctx, "UPDATE report_rollup_state SET arrival_from = date_trunc('day', built_until, 'UTC') + interval '24 hours' WHERE workspace_id = $1", tm.ws); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(ctx, "DELETE FROM conversations WHERE workspace_id = $1 AND id = $2", tm.ws, gone); err != nil {
		t.Fatal(err)
	}
	others := func() string {
		t.Helper()
		var rows string
		if err := h.st.Pool.QueryRow(ctx, `SELECT string_agg(ctid::text || xmin::text || metric || n, ' ' ORDER BY ctid) FROM report_rollups
			WHERE workspace_id = $1 AND metric <> 'first_reply_asked' AND bucket < $2`, tm.ws, now.Add(-day)).Scan(&rows); err != nil {
			t.Fatal(err)
		}
		return rows
	}
	rowsBefore, reportBefore := others(), mustMarshal(reportOf(t, tm.owner, span)["totals"])
	for i, c := range hours() {
		if c.opened != fresh[i].opened || c.replies != 0 {
			t.Fatalf("before the backfill cell %d is %+v", i, c)
		}
	}
	if err := h.srv.WorkReportRollup(ctx, uuid.MustParse(tm.ws)); err != nil {
		t.Fatal(err)
	}
	if n := queued(); n != 1 {
		t.Fatalf("%d backfills queued", n)
	}
	for more := true; more; {
		var err error
		if more, err = h.srv.BackfillReportArrivals(ctx, uuid.MustParse(tm.ws)); err != nil {
			t.Fatal(err)
		}
	}
	if n := h.count("SELECT count(*) FROM report_rollup_state WHERE workspace_id = $1 AND arrival_from IS NULL", tm.ws); n != 1 {
		t.Fatal("the backfill did not end")
	}
	lost := hourIndex(asked.Add(5*time.Hour), time.UTC)
	for i, c := range hours() {
		want := fresh[i]
		if i == lost {
			want.replies, want.median = 0, nil
		}
		if c != want {
			t.Fatalf("after the backfill cell %d is %+v, want %+v", i, c, want)
		}
	}
	if others() != rowsBefore {
		t.Fatal("the backfill touched another metric's rows")
	}
	if got := mustMarshal(reportOf(t, tm.owner, span)["totals"]); string(got) != string(reportBefore) {
		t.Fatalf("the report changed from %s to %s", reportBefore, got)
	}
}

func TestReportHoursCountALateReplyOvernight(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	now := h.clock.Now()
	asked := now.Add(-30 * time.Hour)
	id := newHourConv(t, h, tm, key, tm.inbox, asked, time.Time{})
	rollupAll(t, h, tm.ws)
	post(tm.owner, id, map[string]any{"kind": "message", "body": "sorry for the wait"})
	h.clock.Advance(24 * time.Hour)
	rollupAll(t, h, tm.ws)
	day := localDay(asked, time.UTC)
	c := hourCells(t, tm.owner.expect(http.StatusOK, "GET", "/v1/reports/hours?from="+day+"&to="+day, nil).body)[hourIndex(asked, time.UTC)]
	if c.opened != 1 || c.replies != 1 {
		t.Fatalf("the hour the contact wrote holds %+v", c)
	}
	within(t, "the wait", c.median, now.Sub(asked).Seconds())
	if tot := reportOf(t, tm.owner, "from="+day+"&to="+day)["totals"].(map[string]any); rnum(tot, "opened") != 1 || rnum(tot, "first_replies") != 0 {
		t.Fatalf("the report of the day the contact wrote %s", mustMarshal(tot))
	}
}
