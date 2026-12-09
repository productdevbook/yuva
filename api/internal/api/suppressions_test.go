package api_test

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/email"
)

func suppressionsOf(t *testing.T, c *client, query string) (map[string]map[string]any, map[string]any) {
	t.Helper()
	r := c.expect(http.StatusOK, "GET", "/v1/suppressions"+query, nil)
	out := map[string]map[string]any{}
	for _, it := range r.body["items"].([]any) {
		m := it.(map[string]any)
		out[m["email"].(string)] = m
	}
	return out, r.body["counts"].(map[string]any)
}

func suppress(t *testing.T, h *harness, ws, addr, reason, scope string) {
	t.Helper()
	if _, err := h.st.Pool.Exec(context.Background(), `INSERT INTO email_suppressions (workspace_id, email, reason, detail, scope, created_at) VALUES ($1, $2, $3, '', $4, now())`,
		ws, addr, reason, scope); err != nil {
		t.Fatal(err)
	}
}

func TestSuppressionsKeepTheirBroadcast(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "gone@mail.test", "ses@mail.test", "dsn@mail.test", "fine@mail.test")
	bs.refuse = func(to string) error {
		if to == "gone@mail.test" {
			return badMailbox(to)
		}
		return nil
	}
	id := bt.draft(t, nil)
	bt.schedule(t, id)
	bt.run(t)

	signer := newSNSSigner(t, h.web)
	sesID := strings.Trim(bs.to("ses@mail.test")[0].Header.Get("Message-Id"), "<>")
	payload := `{"notificationType":"Complaint","complaint":{"complainedRecipients":[{"emailAddress":"ses@mail.test"}],"complaintFeedbackType":"abuse"},"mail":{"commonHeaders":{"messageId":"<` + sesID + `>"}}}`
	note := &email.SNSMessage{Type: "Notification", MessageId: unique("m"), TopicArn: testSESTopic, Message: payload, Timestamp: time.Now().UTC().Format(time.RFC3339)}
	if st := h.postSNS(signer.sign(t, note)); st != http.StatusOK {
		t.Fatalf("ses: %d", st)
	}
	address := bt.owner.expect(http.StatusOK, "GET", "/v1/channels/"+bt.emailChannel, nil).body["email"].(map[string]any)["address"].(string)
	dsnID := strings.Trim(bs.to("dsn@mail.test")[0].Header.Get("Message-Id"), "<>")
	if r := h.ingestFrom(address, "", dsnMail(address, dsnID, "dsn@mail.test", "5.1.1"), nil); r.str("status") != "bounce" {
		t.Fatalf("dsn: %v", r.body)
	}
	suppress(t, h, bt.ws, "old@mail.test", "bounce", "all")
	if err := h.srv.SuppressWithoutSource(context.Background(), uuid.MustParse(bt.ws), "gone@mail.test", "ses@mail.test"); err != nil {
		t.Fatal(err)
	}

	items, c := suppressionsOf(t, bt.owner, "")
	if len(items) != 4 || c["all"] != float64(4) || c["bounce"] != float64(3) || c["complaint"] != float64(1) {
		t.Fatalf("suppressions: %v %v", items, c)
	}
	for addr, kind := range map[string]string{"gone@mail.test": "mailbox_missing", "ses@mail.test": "spam_report", "dsn@mail.test": "mailbox_missing"} {
		it := items[addr]
		b, _ := it["broadcast"].(map[string]any)
		if b == nil || b["id"] != id || b["name"] != "October news" || it["kind"] != kind || it["contact"] == nil {
			t.Fatalf("%s: %v", addr, it)
		}
	}
	if items["ses@mail.test"]["scope"] != "broadcasts" || items["gone@mail.test"]["scope"] != "all" {
		t.Fatalf("scopes: %v", items)
	}
	if old := items["old@mail.test"]; old["broadcast"] != nil || old["kind"] != "other" || old["contact"] != nil {
		t.Fatalf("suppression without a source: %v", old)
	}

	byBroadcast, c := suppressionsOf(t, bt.owner, "?broadcast_id="+id+"&reason=bounce")
	if len(byBroadcast) != 2 || c["all"] != float64(3) || c["bounce"] != float64(2) || c["complaint"] != float64(1) {
		t.Fatalf("by broadcast: %v %v", byBroadcast, c)
	}
	byQuery, c := suppressionsOf(t, bt.owner, "?q=SES&reason=bounce")
	if len(byQuery) != 0 || c["all"] != float64(1) || c["complaint"] != float64(1) {
		t.Fatalf("q with reason: %v %v", byQuery, c)
	}
	bt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/suppressions?q=se", nil)
	bt.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/suppressions?broadcast_id="+uuid.NewV7().String(), nil)

	first := bt.owner.expect(http.StatusOK, "GET", "/v1/suppressions?limit=3", nil).body
	cursor, _ := first["next_cursor"].(string)
	if len(first["items"].([]any)) != 3 || cursor == "" {
		t.Fatalf("first page: %v", first)
	}
	rest := bt.owner.expect(http.StatusOK, "GET", "/v1/suppressions?limit=3&cursor="+url.QueryEscape(cursor), nil).body
	if items := rest["items"].([]any); len(items) != 1 || rest["next_cursor"] != nil {
		t.Fatalf("second page: %v", rest)
	}

	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", "/v1/suppressions", nil)
	other := newBroadcastTeam(t, h, bs)
	if items, c := suppressionsOf(t, other.owner, ""); len(items) != 0 || c["all"] != float64(0) {
		t.Fatalf("another workspace sees: %v", items)
	}
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/suppressions?broadcast_id="+id, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/suppressions?list_id="+bt.list, nil)
}

func TestSuppressionsOfAList(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	bt.subscribe(t, "on@list.test", "left@list.test")
	sub := bt.subscription(t, "left@list.test")
	bt.owner.expect(http.StatusOK, "PATCH", "/v1/lists/"+bt.list+"/subscriptions/"+sub["id"].(string), map[string]any{"state": "unsubscribed"})
	for _, a := range []string{"on@list.test", "left@list.test", "elsewhere@list.test"} {
		suppress(t, h, bt.ws, a, "bounce", "all")
	}
	other := newBroadcastTeam(t, h, bs)
	other.subscribe(t, "on@list.test", "theirs@list.test")
	suppress(t, h, other.ws, "on@list.test", "complaint", "broadcasts")
	suppress(t, h, other.ws, "theirs@list.test", "bounce", "all")

	items, c := suppressionsOf(t, bt.owner, "?list_id="+bt.list)
	if len(items) != 1 || items["on@list.test"]["reason"] != "bounce" || c["all"] != float64(1) {
		t.Fatalf("list suppressions: %v %v", items, c)
	}
	if items, _ := suppressionsOf(t, other.owner, "?list_id="+other.list); len(items) != 2 || items["on@list.test"]["reason"] != "complaint" {
		t.Fatalf("other workspace's list: %v", items)
	}
}

func TestSuppressionsNeedContactsRead(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	suppress(t, h, bt.ws, "key@scope.test", "bounce", "all")
	listsOnly := h.client()
	listsOnly.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "lists", "scopes": []string{"lists:read"}}).str("secret")
	listsOnly.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/suppressions", nil)
	listsOnly.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/suppressions?list_id="+bt.list, nil)
	both := h.client()
	both.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "both", "scopes": []string{"lists:read", "contacts:read"}}).str("secret")
	if items, _ := suppressionsOf(t, both, ""); items["key@scope.test"] == nil {
		t.Fatalf("key with both scopes: %v", items)
	}
}

func TestWorkspaceBroadcastRates(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	bt := newBroadcastTeam(t, h, bs)
	ctx := context.Background()
	today := h.clock.Now().UTC().Truncate(24 * time.Hour)
	for _, d := range []struct {
		day                       time.Time
		sent, bounced, complained int
	}{{today, 400, 12, 1}, {today.AddDate(0, 0, -10), 600, 8, 2}, {today.AddDate(0, 0, -45), 5000, 900, 50}} {
		if _, err := h.st.Pool.Exec(ctx, `INSERT INTO broadcast_sending_days (workspace_id, day, sent, bounced, complained) VALUES ($1, $2, $3, $4, $5)`,
			bt.ws, d.day, d.sent, d.bounced, d.complained); err != nil {
			t.Fatal(err)
		}
	}
	bt.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", "/v1/workspace/broadcast-rates", nil)
	limited := h.client()
	limited.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{bt.chatInbox}, "scopes": []string{"broadcasts:read"}}).str("secret")
	limited.expectProblem(http.StatusForbidden, "forbidden", "GET", "/v1/workspace/broadcast-rates", nil)
	r := bt.owner.expect(http.StatusOK, "GET", "/v1/workspace/broadcast-rates", nil).body
	sum, err := h.srv.OperatorBroadcastSummary(ctx, uuid.MustParse(bt.ws))
	if err != nil {
		t.Fatal(err)
	}
	if r["sent"] != float64(sum.Sent30) || r["bounced"] != float64(sum.Bounced30) || r["complained"] != float64(sum.Complained30) || sum.Sent30 != 1000 {
		t.Fatalf("rates %v, operator digest %d %d %d", r, sum.Sent30, sum.Bounced30, sum.Complained30)
	}
	if r["bounce_rate"] != 0.02 || r["complaint_rate"] != 0.003 || r["window_days"] != float64(30) || r["status"] != "allowed" {
		t.Fatalf("rates: %v", r)
	}
	limits := r["limits"].(map[string]any)
	consts := api.BroadcastRateConstants()
	if len(limits) != len(consts) {
		t.Fatalf("limits %v, constants %v", limits, consts)
	}
	for k, v := range consts {
		if limits[k] != v {
			t.Errorf("limit %s: advertised %v, checked %v", k, limits[k], v)
		}
	}

	key := h.client()
	key.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "lists", "scopes": []string{"lists:read"}}).str("secret")
	key.expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/workspace/broadcast-rates", nil)
	key.bearer = bt.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "news", "scopes": []string{"broadcasts:read"}}).str("secret")
	key.expect(http.StatusOK, "GET", "/v1/workspace/broadcast-rates", nil)
	if o := newBroadcastTeam(t, h, bs).owner.expect(http.StatusOK, "GET", "/v1/workspace/broadcast-rates", nil).body; o["sent"] != float64(0) || o["bounce_rate"] != float64(0) {
		t.Fatalf("another workspace's rates: %v", o)
	}
}

func TestWorkspaceSuspendsAtTheAdvertisedLimits(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	ctx := context.Background()
	limits := newBroadcastTeam(t, h, bs).owner.expect(http.StatusOK, "GET", "/v1/workspace/broadcast-rates", nil).body["limits"].(map[string]any)
	at := func(rate, mails float64) int { return int(rate*mails + 0.5) }
	cMin, cRate := limits["suspend_complaint_min_mails"].(float64), limits["suspend_complaint_rate"].(float64)
	bMin, bRate := limits["suspend_bounce_min_mails"].(float64), limits["suspend_bounce_rate"].(float64)
	for _, c := range []struct {
		name                      string
		sent, bounced, complained int
		suspended                 bool
	}{
		{"complaints at the limit", int(cMin), 0, at(cRate, cMin), true},
		{"one complaint under the limit", int(cMin), 0, at(cRate, cMin) - 1, false},
		{"complaint rate under the minimum", int(cMin) - 1, 0, at(cRate, cMin), false},
		{"bounces at the limit", int(bMin), at(bRate, bMin), 0, true},
		{"one bounce under the limit", int(bMin), at(bRate, bMin) - 1, 0, false},
		{"bounce rate under the minimum", int(bMin) - 1, at(bRate, bMin), 0, false},
	} {
		bt := newBroadcastTeam(t, h, bs)
		if _, err := h.st.Pool.Exec(ctx, `INSERT INTO broadcast_sending_days (workspace_id, day, sent, bounced, complained) VALUES ($1, $2, $3, $4, $5)`,
			bt.ws, h.clock.Now().UTC().Truncate(24*time.Hour), c.sent, c.bounced, c.complained); err != nil {
			t.Fatal(err)
		}
		if err := h.srv.CheckWorkspaceRates(ctx, uuid.MustParse(bt.ws)); err != nil {
			t.Fatal(err)
		}
		r := bt.owner.expect(http.StatusOK, "GET", "/v1/workspace/broadcast-rates", nil).body
		if got := r["status"] == "suspended"; got != c.suspended {
			t.Errorf("%s (%d sent, %d bounced, %d complained): suspended %v, want %v", c.name, c.sent, c.bounced, c.complained, got, c.suspended)
		}
	}
}
