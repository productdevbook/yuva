package api

import (
	"testing"

	"github.com/productdevbook/yuva/api/internal/store"
)

func TestQueueMigrationNotify(t *testing.T) {
	for _, c := range []struct {
		previous, state, want string
	}{
		{migrationCopying, migrationSyncing, migrationNotifyCopied},
		{migrationCopying, migrationCompleted, migrationNotifyCopied},
		{migrationCopying, migrationNeedsAttention, migrationNotifyAttention},
		{migrationSyncing, migrationNeedsAttention, migrationNotifyAttention},
		{migrationCopying, migrationPaused, ""},
		{migrationSyncing, migrationCompleted, ""},
		{migrationNeedsAttention, migrationCopying, ""},
		{migrationNeedsAttention, migrationNeedsAttention, ""},
	} {
		var events eventBatch
		queueMigrationNotify(&events, store.Migration{State: c.state}, c.previous)
		got := ""
		if len(events.jobs) == 1 {
			got = events.jobs[0].Args.(MigrationNotifyArgs).Event
		}
		if got != c.want || len(events.jobs) > 1 {
			t.Errorf("%s → %s: %q (%d jobs), want %q", c.previous, c.state, got, len(events.jobs), c.want)
		}
	}
}
