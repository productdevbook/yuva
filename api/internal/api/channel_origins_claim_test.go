package api

import (
	"testing"
	"time"
	"uuid"
)

func TestOriginClaimUndo(t *testing.T) {
	o := newOriginSightings()
	now := time.Now()
	ch := uuid.New()
	a, b := originSight{ch, "https://a.example"}, originSight{ch, "https://b.example"}

	undo, ok := o.claim(now, a, false)
	if !ok {
		t.Fatal("first refused claim refused")
	}
	if _, ok := o.claim(now, b, false); ok {
		t.Fatal("second refused origin of the channel within a minute claimed")
	}
	undo()
	if _, ok := o.claim(now, b, false); !ok {
		t.Fatal("a dropped write kept the channel's refused minute")
	}
	if _, ok := o.claim(now.Add(2*time.Minute), a, false); !ok {
		t.Fatal("a dropped write kept its origin's hour")
	}

	undoKey, ok := o.claimKey(now, "k https://a.example")
	if !ok {
		t.Fatal("first key claim refused")
	}
	if _, ok := o.claimKey(now, "k https://a.example"); ok {
		t.Fatal("same key claimed twice within a minute")
	}
	undoKey()
	if _, ok := o.claimKey(now, "k https://a.example"); !ok {
		t.Fatal("a dropped lookup kept its key's minute")
	}
}

func TestOriginKeyLookupBucket(t *testing.T) {
	o := newOriginSightings()
	now := time.Now()
	got := 0
	for i := range 100 {
		if _, ok := o.claimKey(now, uuid.New().String()+" "+string(rune('a'+i%26))); ok {
			got++
		}
	}
	if got != originLookupsPerSecond {
		t.Fatalf("%d lookups in one instant, want %d", got, originLookupsPerSecond)
	}
	if _, ok := o.claimKey(now.Add(100*time.Millisecond), uuid.New().String()); !ok {
		t.Fatal("the bucket did not refill")
	}
	if _, ok := o.claimKey(now.Add(100*time.Millisecond), uuid.New().String()); ok {
		t.Fatal("the bucket refilled more than one token in 100 ms")
	}
}
