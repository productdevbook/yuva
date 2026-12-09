package api_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"
)

func TestBroadcastReportByList(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	second := bt.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": bt.chatInbox, "name": "Offers", "channel_id": bt.emailChannel}).str("id")
	bt.subscribe(t, "ada@example.org", "grace@example.org")
	for _, a := range []string{"grace@example.org", "linus@example.org", "alan@example.org"} {
		bt.owner.expect(http.StatusCreated, "POST", "/v1/lists/"+second+"/subscriptions", map[string]any{"email": a, "consent": map[string]any{"confirmed": true}})
	}
	bs.refuse = func(to string) error {
		if to == "alan@example.org" {
			return badMailbox(to)
		}
		return nil
	}
	id := bt.draft(t, map[string]any{"audience": map[string]any{"list_ids": []string{second, bt.list}}})
	bt.schedule(t, id)
	bt.run(t)

	report := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report", nil).body
	total := report["counts"].(map[string]any)
	lists := report["lists"].([]any)
	if len(lists) != 2 {
		t.Fatalf("lists: %v", report["lists"])
	}
	first, last := lists[0].(map[string]any), lists[1].(map[string]any)
	if first["list"].(map[string]any)["id"] != second || counts(first)["recipients"] != 3.0 || counts(first)["sent"] != 2.0 || counts(first)["bounced"] != 1.0 {
		t.Fatalf("the first list of the audience keeps grace: %v", first)
	}
	if last["list"].(map[string]any)["id"] != bt.list || counts(last)["recipients"] != 1.0 || last["rates"].(map[string]any)["bounced"] != 0.0 {
		t.Fatalf("grace counted twice: %v", last)
	}
	for _, k := range []string{"recipients", "sent", "bounced", "complained", "unsubscribed", "replied", "clicked"} {
		if counts(first)[k].(float64)+counts(last)[k].(float64) != total[k] {
			t.Fatalf("%s per list does not add up to %v: %v %v", k, total[k], counts(first), counts(last))
		}
	}
	if total["recipients"] != 4.0 {
		t.Fatalf("totals: %v", total)
	}

	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/lists/"+bt.list, nil)
	lists = bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report", nil).body["lists"].([]any)
	if len(lists) != 2 || lists[1].(map[string]any)["list"] != nil || counts(lists[1].(map[string]any))["recipients"] != 1.0 {
		t.Fatalf("a deleted list's recipients: %v", lists)
	}
}

func TestBroadcastGoal(t *testing.T) {
	h, bs := newBroadcastHarness(t, nil)
	h.clock.Set(time.Date(2026, 10, 12, 9, 0, 0, 0, time.UTC))
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	pid, key := createProperty(bt.owner, map[string]any{"name": "Acme", "domains": []string{"acme.example"}, "timezone": "UTC"})
	goal := bt.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+pid+"/goals", map[string]any{"name": "Signed up", "kind": "pageview", "path_pattern": "/signup"}).str("id")

	other := newTeam(t, h)
	opid, _ := createProperty(other.owner, map[string]any{"name": "Theirs", "domains": []string{"theirs.example"}, "timezone": "UTC"})
	theirs := other.owner.expect(http.StatusCreated, "POST", "/v1/analytics/properties/"+opid+"/goals", map[string]any{"name": "Paid", "kind": "pageview", "path_pattern": "/paid"}).str("id")
	bt.owner.expectProblem(http.StatusNotFound, "goal_not_found", "POST", "/v1/broadcasts", map[string]any{"inbox_id": bt.chatInbox, "name": "x", "goal_id": theirs})
	k := h.client()
	k.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "w", "scopes": []string{"broadcasts:read", "broadcasts:write"}}).str("secret")
	k.expectProblem(http.StatusNotFound, "goal_not_found", "POST", "/v1/broadcasts", map[string]any{"inbox_id": bt.chatInbox, "name": "x", "goal_id": goal})

	id := bt.draft(t, map[string]any{"goal_id": goal})
	if g := bt.get(t, id)["goal_id"]; g != goal {
		t.Fatalf("goal_id: %v", g)
	}
	bt.schedule(t, id)
	bt.run(t)
	path := "/v1/broadcasts/" + id
	bt.owner.expectProblem(http.StatusNotFound, "goal_not_found", "PATCH", path, map[string]any{"goal_id": theirs})
	if b := bt.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"goal_id": nil}).body; b["goal_id"] != nil || b["state"] != "sent" {
		t.Fatalf("goal removed after sending: %v", b)
	}
	bt.owner.expectProblem(http.StatusConflict, "not_draft", "PATCH", path, map[string]any{"goal_id": goal, "name": "Renamed"})
	if b := bt.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"goal_id": goal}).body; b["goal_id"] != goal {
		t.Fatalf("goal set after sending: %v", b)
	}

	visit := func(ip string, pages ...string) {
		for _, page := range pages {
			r := collect(h, key, collectReq{origin: "https://acme.example", ip: ip, header: map[string]string{"User-Agent": uaMac},
				body: map[string]any{"n": "pageview", "u": "https://acme.example" + page}})
			if r.status != http.StatusAccepted {
				t.Fatalf("collect %d", r.status)
			}
		}
	}
	campaign := "?utm_source=newsletter&utm_medium=email&utm_campaign=october-news"
	visit("81.200.1.10", "/news"+campaign, "/signup")
	visit("81.200.2.10", "/news"+campaign)
	visit("81.200.3.10", "/signup")
	h.flushAnalytics()

	g, ok := bt.owner.expect(http.StatusOK, "GET", path+"/report", nil).body["goal"].(map[string]any)
	if !ok || g["goal_id"] != goal || g["property_id"] != pid || g["name"] != "Signed up" || g["from"] != "2026-10-12" || g["to"] != "2026-10-12" {
		t.Fatalf("goal: %v", g)
	}
	if g["visits"] != 2.0 || g["visitors"] != 2.0 || g["reached"] != 1.0 || g["conversion_rate"] != 0.5 {
		t.Fatalf("goal visits: %v", g)
	}
	if _, ok := k.expect(http.StatusOK, "GET", path+"/report", nil).body["goal"]; ok {
		t.Fatal("a key without analytics:read gets the goal")
	}
	if _, ok := bt.agent.expect(http.StatusOK, "GET", path+"/report", nil).body["goal"]; ok {
		t.Fatal("an agent who cannot see the property gets the goal")
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", path, map[string]any{"goal_id": theirs})
}

func TestTriggeredReport(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 20, 9, 0, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	plain := bt.triggered(t, "service", 0, nil)
	tracked := bt.triggered(t, "service", 0, map[string]any{"click_tracking": true})
	bt.start(t, plain, map[string]any{"confirm_service": true})
	bt.start(t, tracked, map[string]any{"confirm_service": true})
	for i := range 3 {
		bt.identify(t, unique("u"), fmt.Sprintf("%s-%d@example.org", unique("u"), i), "")
	}
	bt.due(t, plain, tracked)
	bt.owner.expect(http.StatusOK, "POST", "/v1/broadcasts/"+plain+"/pause", nil)

	ctx := context.Background()
	old := uuid.NewV7()
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO contacts (id, workspace_id, name, attributes, created_at, updated_at) VALUES ($1, $2, '', '{}', now(), now())`, old, bt.ws); err != nil {
		t.Fatal(err)
	}
	if _, err := h.st.Pool.Exec(ctx, `INSERT INTO broadcast_deliveries (id, workspace_id, broadcast_id, contact_id, email, email_token, header_message_id, state, sent_at, replied_at, created_at)
		VALUES ($1, $2, $3, $4, 'old@example.org', 'oldoldoldoldoldoldoldold', $5, 'sent', $6, $6, $6)`, uuid.NewV7(), bt.ws, tracked, old, "<"+unique("h")+"@x>", t0.AddDate(0, 0, -40)); err != nil {
		t.Fatal(err)
	}

	r := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report", nil).body
	if r["days"] != 30.0 || r["from"] != "2026-09-21" || r["to"] != "2026-10-20" {
		t.Fatalf("window: %v %v %v", r["days"], r["from"], r["to"])
	}
	cur, prev := r["current"].(map[string]any), r["previous"].(map[string]any)
	var sum = map[string]float64{}
	var trackedSent float64
	for _, id := range []string{plain, tracked} {
		c := counts(bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report", nil).body)
		for _, k := range []string{"sent", "bounced", "complained", "unsubscribed", "replied", "clicked"} {
			sum[k] += c[k].(float64)
		}
		if id == tracked {
			trackedSent = c["sent"].(float64)
		}
	}
	if sum["sent"] != 6 {
		t.Fatalf("each e-mail sent to three contacts: %v", sum)
	}
	for k, v := range sum {
		if cur[k] != v {
			t.Fatalf("current %s = %v, the reports sum to %v", k, cur[k], v)
		}
	}
	if cur["click_base"] != trackedSent || r["click_tracking_emails"] != 1.0 {
		t.Fatalf("click base: %v %v", cur, r["click_tracking_emails"])
	}
	if prev["sent"] != 1.0 || prev["replied"] != 1.0 || prev["click_base"] != 1.0 || prev["rates"].(map[string]any)["replied"] != 1.0 {
		t.Fatalf("previous window: %v", prev)
	}
	series := r["series"].([]any)
	if len(series) != 30 || series[0].(map[string]any)["day"] != "2026-09-21" || series[0].(map[string]any)["sent"] != 0.0 ||
		series[29].(map[string]any)["day"] != "2026-10-20" || series[29].(map[string]any)["sent"] != 6.0 {
		t.Fatalf("series: %v ... %v", series[0], series[len(series)-1])
	}
	kinds := map[string]int{}
	for _, m := range r["markers"].([]any) {
		mk := m.(map[string]any)
		kinds[mk["kind"].(string)]++
		if mk["kind"] == "paused" && mk["broadcast"].(map[string]any)["id"] != plain {
			t.Fatalf("pause marker: %v", mk)
		}
	}
	if kinds["scheduled"] != 2 || kinds["paused"] != 1 {
		t.Fatalf("markers: %v", r["markers"])
	}

	one := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report?days=90&broadcast_id="+tracked, nil).body
	if c := one["current"].(map[string]any); c["sent"] != 4.0 || len(one["series"].([]any)) != 90 || one["previous"].(map[string]any)["sent"] != 0.0 {
		t.Fatalf("one e-mail over 90 days: %v", one["current"])
	}
	if ms := one["markers"].([]any); len(ms) != 1 {
		t.Fatalf("markers of one e-mail: %v", ms)
	}
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/broadcasts/triggered-report?days=7", nil)
	once := bt.draft(t, nil)
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/broadcasts/triggered-report?broadcast_id="+once, nil)
	bt.agent.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report?inbox_id="+bt.chatInbox, nil)

	other := newTeam(t, h)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/broadcasts/triggered-report?broadcast_id="+tracked, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/broadcasts/triggered-report?inbox_id="+bt.chatInbox, nil)
	if c := other.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report", nil).body["current"].(map[string]any); c["sent"] != 0.0 {
		t.Fatalf("another workspace sees triggered mail: %v", c)
	}
}

func TestBroadcastReportLinkBlocks(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "ada@example.org")
	id := bt.draft(t, map[string]any{"click_tracking": true})
	bt.schedule(t, id)
	bt.run(t)
	links := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report", nil).body["links"].([]any)
	got := map[string]string{}
	for _, l := range links {
		m := l.(map[string]any)
		if m["block_id"] == nil {
			t.Fatalf("a tracked link without its block: %v", m)
		}
		got[m["block_id"].(string)] = m["label"].(string)
	}
	if len(got) != 2 || got["t1"] != "the news" || got["b1"] != "Open" {
		t.Fatalf("link blocks: %v", links)
	}

	doc := bt.owner.expect(http.StatusOK, "GET", "/v1/email-designs/"+bt.design, nil).body["document"]
	plain := bt.owner.expect(http.StatusOK, "POST", "/v1/email-designs/render", map[string]any{"document": doc, "inbox_id": bt.chatInbox}).body
	ann := bt.owner.expect(http.StatusOK, "POST", "/v1/email-designs/render", map[string]any{"document": doc, "inbox_id": bt.chatInbox, "annotate_blocks": true}).body
	for _, b := range []string{"h1", "t1", "b1"} {
		if !strings.Contains(ann["html"].(string), `data-yuva-block="`+b+`"`) {
			t.Fatalf("block %s is not marked", b)
		}
	}
	if strings.Contains(plain["html"].(string), "data-yuva-block") || ann["size_bytes"] != plain["size_bytes"] {
		t.Fatalf("size %v, unannotated %v", ann["size_bytes"], plain["size_bytes"])
	}
	for _, m := range bs.sent {
		if strings.Contains(string(m.raw), "data-yuva-block") {
			t.Fatal("sent mail carries block marks")
		}
	}
}

// seedDelivery stores a delivery of a new contact, as sending would leave it.
func seedDelivery(t *testing.T, bt broadcastTeam, broadcast string, list any, state, skip any, sentAt, bouncedAt any) {
	t.Helper()
	ctx := context.Background()
	c := uuid.NewV7()
	if _, err := bt.h.st.Pool.Exec(ctx, `INSERT INTO contacts (id, workspace_id, name, attributes, created_at, updated_at) VALUES ($1, $2, '', '{}', now(), now())`, c, bt.ws); err != nil {
		t.Fatal(err)
	}
	tok := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return 'a' + r - '0'
		}
		return 'q'
	}, strings.ReplaceAll(c.String(), "-", ""))[8:32]
	if _, err := bt.h.st.Pool.Exec(ctx, `INSERT INTO broadcast_deliveries (id, workspace_id, broadcast_id, contact_id, list_id, email, email_token, header_message_id, state, skip_reason, sent_at, bounced_at, created_at)
		VALUES ($1, $2, $3, $4, $5, 'seed@example.org', $6, $7, $8, $9, $10, $11, now())`, uuid.NewV7(), bt.ws, broadcast, c, list, tok, "<"+c.String()+"@x>", state, skip, sentAt, bouncedAt); err != nil {
		t.Fatal(err)
	}
}

func TestBroadcastReportListsOfTriggered(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	second := bt.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": bt.chatInbox, "name": "Offers", "channel_id": bt.emailChannel}).str("id")
	third := bt.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": bt.chatInbox, "name": "Old", "channel_id": bt.emailChannel}).str("id")
	id := bt.triggered(t, "marketing", 0, map[string]any{"audience": map[string]any{"list_ids": []string{bt.list, second, third}}})
	now := time.Now()
	seedDelivery(t, bt, id, bt.list, "sent", nil, now, nil)
	seedDelivery(t, bt, id, bt.list, "skipped", "stopped", nil, nil)
	seedDelivery(t, bt, id, second, "skipped", "stopped", nil, nil)
	seedDelivery(t, bt, id, third, "skipped", "stopped", nil, nil)
	seedDelivery(t, bt, id, nil, "skipped", "stopped", nil, nil)
	if _, err := h.st.Pool.Exec(context.Background(), `UPDATE broadcasts SET counts = counts || '{"recipients": 5, "sent": 1, "skipped_stopped": 4}'::jsonb WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	bt.owner.expect(http.StatusNoContent, "DELETE", "/v1/lists/"+third, nil)

	report := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report", nil).body
	total := counts(report)
	lists := report["lists"].([]any)
	var recipients, stopped float64
	anonymous := 0
	for _, l := range lists {
		m := l.(map[string]any)
		if m["list"] == nil {
			anonymous++
		}
		recipients += counts(m)["recipients"].(float64)
		stopped += counts(m)["skipped"].(map[string]any)["stopped"].(float64)
	}
	if len(lists) != 3 || anonymous != 1 {
		t.Fatalf("one row for the deleted list and the mail without a list: %v", lists)
	}
	if recipients != total["recipients"] || stopped != total["skipped"].(map[string]any)["stopped"] || stopped != 4 {
		t.Fatalf("lists add up to %v recipients and %v stopped; totals %v", recipients, stopped, total)
	}

	service := bt.triggered(t, "service", 0, nil)
	if _, ok := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+service+"/report", nil).body["lists"]; ok {
		t.Fatal("lists for mail that came from no list")
	}
	seedDelivery(t, bt, service, second, "sent", nil, now, nil)
	if l, ok := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+service+"/report", nil).body["lists"].([]any); !ok || len(l) != 1 {
		t.Fatalf("a mail that came from a list: %v", l)
	}
}

func TestTriggeredReportRefusedBounces(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 10, 20, 9, 0, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	id := bt.triggered(t, "service", 0, nil)
	day := t0.AddDate(0, 0, -3)
	seedDelivery(t, bt, id, nil, "bounced", nil, nil, day)
	seedDelivery(t, bt, id, nil, "bounced", nil, nil, day)
	r := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report", nil).body
	cur := r["current"].(map[string]any)
	if cur["sent"] != 0.0 || cur["bounced"] != 2.0 || cur["rates"].(map[string]any)["bounced"] != 1.0 {
		t.Fatalf("a day of refused bounces: %v", cur)
	}
	seedDelivery(t, bt, id, nil, "bounced", nil, day, day)
	seedDelivery(t, bt, id, nil, "sent", nil, day, nil)
	cur = bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report", nil).body["current"].(map[string]any)
	if cur["sent"] != 2.0 || cur["bounced"] != 3.0 || cur["rates"].(map[string]any)["bounced"] != 0.75 {
		t.Fatalf("bounces over the mails tried: %v", cur)
	}

	ctx := context.Background()
	for i := range 502 {
		if _, err := h.st.Pool.Exec(ctx, `INSERT INTO broadcast_activity (id, workspace_id, broadcast_id, kind, actor, created_at) VALUES ($1, $2, $3, 'resumed', 'system', $4)`,
			uuid.NewV7(), bt.ws, id, t0.Add(-time.Duration(502-i)*time.Minute)); err != nil {
			t.Fatal(err)
		}
	}
	r = bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report", nil).body
	marks := r["markers"].([]any)
	if len(marks) != 500 || r["markers_truncated"] != true || !timeOf(t, marks[499].(map[string]any)["at"]).Equal(t0.Add(-time.Minute)) ||
		!timeOf(t, marks[0].(map[string]any)["at"]).Equal(t0.Add(-500*time.Minute)) {
		t.Fatalf("the newest 500 markers, oldest first: %d %v", len(marks), r["markers_truncated"])
	}
	if r := bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/triggered-report?broadcast_id="+bt.triggered(t, "service", 0, nil), nil).body; r["markers_truncated"] != false {
		t.Fatalf("truncated without markers: %v", r["markers_truncated"])
	}
}

func TestBroadcastReportLinkBlocksAcrossVersions(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	doc := designDoc(
		map[string]any{"id": "t1", "type": "text", "html": `<p>Read <a href="https://acme.example/news">the news</a>.</p>`},
		map[string]any{"id": "t2", "type": "text", "html": `<p><a href="https://acme.example/docs">Docs</a></p>`},
		map[string]any{"id": "b1", "type": "button", "label": "Open", "url": "https://acme.example/open"},
	)
	doc["locale"] = "en"
	doc["translations"] = map[string]any{"tr": map[string]any{"blocks": map[string]any{
		"t1": `<p><a href="https://acme.example/news">Haberleri</a> okuyun.</p>`,
		"t2": `<p><a href="https://acme.example/open">Aç</a></p>`,
		"b1": "Aç",
	}}}
	bt.owner.expect(http.StatusOK, "PUT", "/v1/email-designs/"+bt.design, map[string]any{"name": "News", "document": doc, "base_version": 1})
	bt.subscribe(t, "ada@example.org")
	bt.owner.expect(http.StatusCreated, "POST", "/v1/lists/"+bt.list+"/subscriptions", map[string]any{"email": "ayse@example.org", "locale": "tr", "consent": map[string]any{"confirmed": true}})
	id := bt.draft(t, map[string]any{"click_tracking": true, "translations": map[string]any{"tr": map[string]any{"subject": "Haberler"}}})
	bt.schedule(t, id)
	bt.run(t)
	got := map[string]map[string]any{}
	for _, l := range bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report", nil).body["links"].([]any) {
		m := l.(map[string]any)
		for _, p := range []string{"/news", "/docs", "/open"} {
			if strings.Contains(m["url"].(string), "acme.example"+p) {
				got[p] = m
			}
		}
	}
	if n := got["/news"]; n["block_id"] != "t1" || n["label"] != nil {
		t.Fatalf("one block, labels differ by language: %v", n)
	}
	if d := got["/docs"]; d["block_id"] != "t2" || d["label"] != "Docs" {
		t.Fatalf("a link of one version: %v", d)
	}
	if o := got["/open"]; o == nil || o["block_id"] != nil || o["label"] != nil {
		t.Fatalf("a URL in two blocks across versions: %v", o)
	}
	blocks := map[any]any{}
	for _, l := range bt.owner.expect(http.StatusOK, "GET", "/v1/broadcasts/"+id+"/report?locale=tr", nil).body["links"].([]any) {
		if m := l.(map[string]any); strings.Contains(m["url"].(string), "/open") {
			blocks[m["block_id"]] = m["label"]
		}
	}
	if len(blocks) != 2 || blocks["t2"] != "Aç" || blocks["b1"] != "Aç" {
		t.Fatalf("one version keeps each link's own block: %v", blocks)
	}
}
