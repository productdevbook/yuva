package analytics

import (
	"context"
	"io"
	"log/slog"
	"maps"
	"os"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/store"
)

func TestFunnelByDeviceHoldsOnlyStepVisits(t *testing.T) {
	url := os.Getenv("YUVA_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("YUVA_TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	st, err := store.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if err := st.MigrateUp(ctx, slog.New(slog.NewTextHandler(io.Discard, nil))); err != nil {
		t.Fatal(err)
	}
	pg := &PGStore{Pool: st.Pool}
	day := time.Date(2026, 10, 12, 0, 0, 0, 0, time.UTC)
	if err := pg.EnsurePartitions(ctx, day, day); err != nil {
		t.Fatal(err)
	}
	ws, prop := uuid.NewV7(), uuid.NewV7()
	for _, v := range []struct {
		visit  int64
		device int16
		path   string
	}{{1, 1, "/"}, {2, 2, "/"}, {3, 3, "/"}, {4, 2, "/other"}, {5, 3, "/other"}, {6, 0, "/other"}} {
		at := day.Add(time.Duration(v.visit) * time.Minute)
		if _, err := st.Pool.Exec(ctx, `INSERT INTO analytics_visits (workspace_id, property_id, day, visit, visitor, started_at, ended_at, hostname,
			entry_path, exit_path, channel, platform, device) VALUES ($1, $2, $3, $4, $4, $5, $5, 'example.com', $6, $6, 0, 0, $7)`,
			ws, prop, day, v.visit, at, v.path, v.device); err != nil {
			t.Fatal(err)
		}
		if _, err := st.Pool.Exec(ctx, `INSERT INTO analytics_events (workspace_id, property_id, day, ts, visit, visitor, kind, hostname, path)
			VALUES ($1, $2, $3, $4, $5, $5, 1, 'example.com', $6)`, ws, prop, day, at, v.visit, v.path); err != nil {
			t.Fatal(err)
		}
	}
	var held [][2]int64
	funnelDeviceVisits = func(m map[[2]int64]uint64) { held = slices.Collect(maps.Keys(m)) }
	defer func() { funnelDeviceVisits = nil }()
	res, err := pg.Funnel(ctx, ws, prop, day, day, []Goal{{Kind: GoalPageview, Path: "/"}, {Kind: GoalPageview, Path: "/pricing"}}, FunnelOptions{ByDevice: true})
	if err != nil {
		t.Fatal(err)
	}
	slices.SortFunc(held, func(a, b [2]int64) int { return int(a[1] - b[1]) })
	if len(held) != 3 || held[0][1] != 1 || held[1][1] != 2 || held[2][1] != 3 {
		t.Fatalf("held the visits %v, want only the step visits 1, 2 and 3", held)
	}
	if res.Steps[0].Visitors != 3 || res.Devices[1][0].Visitors != 1 || res.Devices[2][0].Visitors != 1 || res.Devices[3][0].Visitors != 1 ||
		res.Devices[0][0].Visitors != 0 {
		t.Fatalf("devices %+v", res.Devices)
	}
}
