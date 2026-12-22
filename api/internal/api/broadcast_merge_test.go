package api_test

import (
	"net/http"
	"net/textproto"
	"testing"
	"time"
)

func (bt broadcastTeam) merge(t *testing.T, to, from string) {
	t.Helper()
	bt.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+to+"/merge", map[string]any{"source_id": from})
}

func deferred(string) error { return &textproto.Error{Code: 451, Msg: "4.3.0 try again later"} }

func TestMergedContactsGetABroadcastOnce(t *testing.T) {
	t.Parallel()
	const ada, bob = "ada@example.org", "bob@example.org"

	t.Run("one was sent it and the other waits for a retry", func(t *testing.T) {
		t.Parallel()
		h, bs := newBroadcastHarness(t, nil)
		bt := newBroadcastTeam(t, h, bs)
		bt.subscribe(t, ada, bob)
		bs.refuse = func(to string) error {
			if to == bob {
				return deferred(to)
			}
			return nil
		}
		id := bt.draft(t, nil)
		bt.schedule(t, id)
		bt.run(t)
		if d := deliveryOf(t, bt.owner, id, bob); d["state"] != "queued" || bs.count() != 1 {
			t.Fatalf("before the merge: %v, %d sent", d, bs.count())
		}
		bt.merge(t, bt.contactID(t, bob), bt.contactID(t, ada))
		bs.refuse = nil
		h.clock.Advance(time.Hour)
		bt.run(t)
		if bs.count() != 1 {
			t.Fatalf("the person was sent it %d times", bs.count())
		}
		if d := deliveryOf(t, bt.owner, id, bob); d["state"] != "sent" || d["sent_at"] == nil {
			t.Fatalf("the kept delivery: %v", d)
		}
		if b := bt.get(t, id); b["state"] != "sent" || counts(b)["queued"] != float64(0) || counts(b)["sent"] != float64(1) {
			t.Fatalf("broadcast: %v %v", b["state"], counts(b))
		}
	})

	for name, keepSent := range map[string]bool{"into the one being sent to": true, "into the one still queued": false} {
		t.Run("during a batch "+name, func(t *testing.T) {
			t.Parallel()
			h, bs := newBroadcastHarness(t, nil)
			bt := newBroadcastTeam(t, h, bs)
			bt.subscribe(t, ada, bob)
			ids := map[string]string{ada: bt.contactID(t, ada), bob: bt.contactID(t, bob)}
			bs.onSend = func(n int) {
				if n != 1 {
					return
				}
				first, second := ada, bob
				if len(bs.to(ada)) == 0 {
					first, second = bob, ada
				}
				to, from := ids[second], ids[first]
				if keepSent {
					to, from = from, to
				}
				bt.merge(t, to, from)
			}
			id := bt.draft(t, nil)
			bt.schedule(t, id)
			bt.run(t)
			h.clock.Advance(time.Hour)
			bt.run(t)
			if bs.count() != 1 {
				t.Fatalf("the person was sent it %d times", bs.count())
			}
			if list := deliveriesOf(t, bt.owner, id, ""); len(list) != 1 || list[0]["state"] != "sent" {
				t.Fatalf("deliveries: %v", list)
			}
			if b := bt.get(t, id); b["state"] != "sent" || counts(b)["queued"] != float64(0) || counts(b)["sent"] != float64(1) {
				t.Fatalf("broadcast: %v %v", b["state"], counts(b))
			}
		})
	}

	t.Run("neither was sent it", func(t *testing.T) {
		t.Parallel()
		h, bs := newBroadcastHarness(t, nil)
		bt := newBroadcastTeam(t, h, bs)
		bt.subscribe(t, ada, bob)
		bs.refuse = deferred
		id := bt.draft(t, nil)
		bt.schedule(t, id)
		bt.run(t)
		bt.merge(t, bt.contactID(t, bob), bt.contactID(t, ada))
		bs.refuse = nil
		h.clock.Advance(time.Hour)
		bt.run(t)
		if bs.count() != 1 || len(bs.to(bob)) != 1 {
			t.Fatalf("%d sent, %d to the kept contact's address", bs.count(), len(bs.to(bob)))
		}
	})
}

func TestMergedContactsGetATriggeredMailOnce(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name           string
		retry, cleaned bool
	}{{name: "the other waits for its time"}, {name: "the delivery was cleaned up", cleaned: true}, {name: "the other waits for a retry", retry: true}} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			h, bs := newBroadcastHarness(t, nil)
			t0 := time.Date(2026, 9, 1, 8, 0, 0, 0, time.UTC)
			setClock(h.clock, t0)
			bt := newBroadcastTeam(t, h, bs)
			id := bt.triggered(t, "service", 60, nil)
			bt.start(t, id, map[string]any{"confirm_service": true})
			first := bt.identify(t, unique("a"), unique("a")+"@example.org", "")
			setClock(h.clock, t0.Add(30*time.Minute))
			lateAddr := unique("b") + "@example.org"
			second := bt.identify(t, unique("b"), lateAddr, "")
			setClock(h.clock, t0.Add(61*time.Minute))
			bt.due(t, id)
			if bs.count() != 1 {
				t.Fatalf("%d sent before the merge", bs.count())
			}
			want := "waiting"
			if tc.retry {
				want = "queued"
				bs.refuse = deferred
				setClock(h.clock, t0.Add(91*time.Minute))
				bt.due(t, id)
				bs.refuse = nil
			}
			if e := enrollmentOf(t, bt.owner, id, second); e["state"] != want {
				t.Fatalf("before the merge: %v", e)
			}
			if tc.cleaned {
				bt.exec(t, "DELETE FROM broadcast_deliveries WHERE workspace_id = $1 AND broadcast_id = $2", bt.ws, id)
			}
			bt.merge(t, second, first)
			setClock(h.clock, t0.Add(3*time.Hour))
			bt.due(t, id)
			if bs.count() != 1 {
				t.Fatalf("the person was sent it %d times", bs.count())
			}
			if e := enrollmentOf(t, bt.owner, id, second); e["state"] != "queued" || (e["delivery_id"] == nil) != tc.cleaned {
				t.Fatalf("enrollment: %v", e)
			}
			if c := counts(bt.get(t, id)); c["queued"] != float64(0) {
				t.Fatalf("counts: %v", c)
			}
		})
	}
}

func TestMergeDuringATriggeredBatchKeepsTheMailBeingSent(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	t0 := time.Date(2026, 9, 1, 8, 0, 0, 0, time.UTC)
	setClock(h.clock, t0)
	bt := newBroadcastTeam(t, h, bs)
	id := bt.triggered(t, "service", 60, nil)
	bt.start(t, id, map[string]any{"confirm_service": true})
	aAddr, bAddr := unique("a")+"@example.org", unique("b")+"@example.org"
	to, from := bt.identify(t, unique("a"), aAddr, ""), bt.identify(t, unique("b"), bAddr, "")
	bs.onSend = func(n int) {
		if n != 1 {
			return
		}
		if len(bs.to(aAddr)) != 0 {
			to, from = from, to
		}
		bt.merge(t, to, from)
	}
	setClock(h.clock, t0.Add(61*time.Minute))
	bt.due(t, id)
	setClock(h.clock, t0.Add(3*time.Hour))
	bt.due(t, id)
	if bs.count() != 1 {
		t.Fatalf("the person was sent it %d times", bs.count())
	}
	list := deliveriesOf(t, bt.owner, id, "")
	if len(list) != 1 || list[0]["state"] != "sent" {
		t.Fatalf("deliveries: %v", list)
	}
	if e := enrollmentOf(t, bt.owner, id, to); e["state"] != "queued" || e["delivery_id"] != list[0]["id"] {
		t.Fatalf("enrollment: %v", e)
	}
}
