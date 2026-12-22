package analytics

import (
	"cmp"
	"context"
	"encoding/binary"
	"errors"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
)

// FunnelStep is how many visitors (added up per day) and visits reached a step after every step
// before it within one visit, and how many visitors with a persistent id reached it after every step
// before it anywhere in the range.
type FunnelStep struct {
	Visitors, Visits, Consented int64
}

// FunnelWorkers spreads the scan of a busy month over more cores; funnels are few and their answers
// cached. FunnelChunkEvents bounds the events of the days read at once, so the steps' events held
// in memory stay in the tens of megabytes even for the busiest properties.
const (
	FunnelWorkers     = "4"
	FunnelChunkEvents = 10_000_000
)

// funnelEvent is an event of a funnel step: at is its time in microseconds shifted left by 10, with
// its visit's device in bits 8 and 9 (when asked) and its step mask below, so it orders by time.
type funnelEvent struct {
	visitor, visit int64
	at             uint64
}

func (e funnelEvent) device() int16 { return int16(e.at >> 8 & 3) }

// FunnelOptions asks for more than the steps' totals: ByDevice for the steps per device class.
type FunnelOptions struct {
	ByDevice bool
}

// FunnelResult is the steps' totals and, with ByDevice, the steps per device code (0 unknown,
// 1 desktop, 2 mobile, 3 tablet), whose visitors and visits add up to the totals. Consented is
// not broken down.
type FunnelResult struct {
	Steps   []FunnelStep
	Devices map[int16][]FunnelStep
}

// Funnel follows the visits of a property's days from to through the steps in order: an event
// completes at most one step, the next one the visit has not completed. The database only finds the
// steps' events, unsorted, as bare integers; a visit and a visitor live in one day, so each day's
// events are put in order and followed here, several days at once.
func (s *PGStore) Funnel(ctx context.Context, ws, property uuid.UUID, from, to time.Time, steps []Goal, opt FunnelOptions) (FunnelResult, error) {
	if len(steps) > 8 {
		return FunnelResult{}, errors.New("analytics: a funnel has at most 8 steps")
	}
	out := make([]FunnelStep, len(steps))
	var devices *[4][]FunnelStep
	if opt.ByDevice {
		devices = &[4][]FunnelStep{}
		for i := range devices {
			devices[i] = make([]FunnelStep, len(steps))
		}
	}
	err := pgx.BeginTxFunc(ctx, s.Pool, pgx.TxOptions{AccessMode: pgx.ReadOnly, IsoLevel: pgx.RepeatableRead}, func(tx pgx.Tx) error {
		if err := queryLimits(ctx, tx); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT set_config('max_parallel_workers_per_gather', $1, true)`, FunnelWorkers); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT day, events FROM analytics_ingest_stats
			WHERE workspace_id = $1 AND property_id = $2 AND day BETWEEN $3 AND $4 AND reason = 'accepted'`, ws, property, from, to)
		if err != nil {
			return err
		}
		perDay := map[time.Time]int64{}
		for rows.Next() {
			var d time.Time
			var n int64
			if err := rows.Scan(&d, &n); err != nil {
				rows.Close()
				return err
			}
			perDay[d.UTC()] = n
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		start, sum := from, int64(0)
		consented := map[int64][]funnelEvent{}
		for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
			if sum += perDay[d]; d.Equal(to) || sum+perDay[d.AddDate(0, 0, 1)] > FunnelChunkEvents {
				if err := funnelChunk(ctx, tx, ws, property, start, d, steps, out, devices, consented); err != nil {
					return err
				}
				start, sum = d.AddDate(0, 0, 1), 0
			}
		}
		for _, evs := range consented {
			followVisitor(evs, len(steps), out)
		}
		return nil
	})
	res := FunnelResult{Steps: out}
	if devices != nil {
		res.Devices = map[int16][]FunnelStep{}
		for d, counts := range devices {
			res.Devices[int16(d)] = counts
		}
	}
	return res, err
}

// followVisitor counts how far one visitor with a persistent id got over every visit and day.
func followVisitor(evs []funnelEvent, steps int, out []FunnelStep) {
	slices.SortFunc(evs, func(a, b funnelEvent) int { return cmp.Compare(a.at, b.at) })
	reached := 0
	for _, e := range evs {
		if reached < steps && e.at&(1<<reached) != 0 {
			reached++
		}
	}
	for j := 0; j < reached; j++ {
		out[j].Consented++
	}
}

// funnelChunk reads the steps' events of the days from to and adds how far their visits got to out,
// and per device to devices when set; the events of visitors with a persistent id are also kept in
// consented, by visitor, to be followed over the whole range.
func funnelChunk(ctx context.Context, tx pgx.Tx, ws, property uuid.UUID, from, to time.Time, steps []Goal, out []FunnelStep, devices *[4][]FunnelStep, consented map[int64][]funnelEvent) error {
	bots, persistent := map[[2]int64]bool{}, map[[2]int64]bool{}
	rows, err := tx.Query(ctx, `SELECT (day - DATE '2000-01-01')::int8, visit, bot FROM analytics_visits
		WHERE workspace_id = $1 AND property_id = $2 AND day BETWEEN $3 AND $4 AND (bot OR persistent)`, ws, property, from, to)
	if err != nil {
		return err
	}
	for rows.Next() {
		var k [2]int64
		var bot bool
		if err := rows.Scan(&k[0], &k[1], &bot); err != nil {
			rows.Close()
			return err
		}
		if bot {
			bots[k] = true
		} else {
			persistent[k] = true
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	sc := newScope(ws, property, from, to)
	masks := make([]string, len(steps))
	conds := make([]string, len(steps))
	for i, g := range steps {
		conds[i] = "(" + g.cond(sc, "e") + ")"
		masks[i] = "CASE WHEN " + conds[i] + " THEN " + strconv.Itoa(1<<i) + " ELSE 0 END"
	}
	rows, err = tx.Query(ctx, `
SELECT (e.day - DATE '2000-01-01')::int8, e.visitor, e.visit, ((extract(epoch FROM e.ts) * 1000000)::int8 << 10) | (`+strings.Join(masks, " | ")+`)
FROM analytics_events e
WHERE e.workspace_id = $1 AND e.property_id = $2 AND e.day BETWEEN $3 AND $4 AND (`+strings.Join(conds, " OR ")+`)`, sc.args...)
	if err != nil {
		return err
	}
	byDay := map[int64][]funnelEvent{}
	for rows.Next() {
		raw := rows.RawValues()
		if len(raw) != 4 || len(raw[0]) != 8 || len(raw[1]) != 8 || len(raw[2]) != 8 || len(raw[3]) != 8 {
			rows.Close()
			return errors.New("analytics: a funnel row is not four integers")
		}
		day, visit := int64(binary.BigEndian.Uint64(raw[0])), int64(binary.BigEndian.Uint64(raw[2]))
		if !bots[[2]int64{day, visit}] {
			e := funnelEvent{int64(binary.BigEndian.Uint64(raw[1])), visit, binary.BigEndian.Uint64(raw[3])}
			byDay[day] = append(byDay[day], e)
			if persistent[[2]int64{day, visit}] {
				consented[e.visitor] = append(consented[e.visitor], e)
			}
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if devices != nil {
		if err := funnelDevices(ctx, tx, ws, property, from, to, byDay); err != nil {
			return err
		}
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	work := make(chan []funnelEvent)
	for range 4 {
		wg.Go(func() {
			counts := make([]FunnelStep, len(steps))
			var byDevice *[4][]FunnelStep
			if devices != nil {
				byDevice = &[4][]FunnelStep{}
				for d := range byDevice {
					byDevice[d] = make([]FunnelStep, len(steps))
				}
			}
			for evs := range work {
				followDay(evs, len(steps), counts, byDevice)
			}
			mu.Lock()
			for i, c := range counts {
				out[i].Visitors += c.Visitors
				out[i].Visits += c.Visits
			}
			if devices != nil {
				for d := range byDevice {
					for i, c := range byDevice[d] {
						devices[d][i].Visitors += c.Visitors
						devices[d][i].Visits += c.Visits
					}
				}
			}
			mu.Unlock()
		})
	}
	for _, evs := range byDay {
		work <- evs
	}
	close(work)
	wg.Wait()
	return nil
}

// compareFunnelEvents puts a day's events in order: a visitor's together, a visit's together, by time.
func compareFunnelEvents(a, b funnelEvent) int {
	return cmp.Or(cmp.Compare(a.visitor, b.visitor), cmp.Compare(a.visit, b.visit), cmp.Compare(a.at, b.at))
}

// followDay counts how far each visit and visitor of one day got. With devices, a visit counts on
// its own device and a visitor on the device of the visit where it first got furthest.
func followDay(evs []funnelEvent, steps int, out []FunnelStep, devices *[4][]FunnelStep) {
	slices.SortFunc(evs, compareFunnelEvents)
	best, reached, bestDevice := 0, 0, int16(0)
	for i, e := range evs {
		if reached < steps && e.at&(1<<reached) != 0 {
			reached++
		}
		last := i == len(evs)-1
		if last || evs[i+1].visit != e.visit || evs[i+1].visitor != e.visitor {
			for j := 0; j < reached; j++ {
				out[j].Visits++
				if devices != nil {
					devices[e.device()][j].Visits++
				}
			}
			if reached > best {
				best, bestDevice = reached, e.device()
			}
			reached = 0
		}
		if last || evs[i+1].visitor != e.visitor {
			for j := 0; j < best; j++ {
				out[j].Visitors++
				if devices != nil {
					devices[bestDevice][j].Visitors++
				}
			}
			best = 0
		}
	}
}

// funnelDeviceVisits, when set, sees the visits funnelDevices holds once it has read their devices.
var funnelDeviceVisits func(map[[2]int64]uint64)

// funnelDevices sets the device bits of the steps' events from their visits. It reads the days'
// visits that are not desktop ones in parallel and keeps only the steps' visits of them, which is
// cheaper than sending the database every step visit to look up.
func funnelDevices(ctx context.Context, tx pgx.Tx, ws, property uuid.UUID, from, to time.Time, byDay map[int64][]funnelEvent) error {
	eachDay(byDay, func(_ int64, evs []funnelEvent) { slices.SortFunc(evs, compareFunnelEvents) })
	visits := map[[2]int64]uint64{}
	for day, evs := range byDay {
		for i, e := range evs {
			if i == 0 || evs[i-1].visit != e.visit {
				visits[[2]int64{day, e.visit}] = 1
			}
		}
	}
	if len(visits) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `SELECT (day - DATE '2000-01-01')::int8, visit, least(greatest(device, 0), 3)::int8 FROM analytics_visits
		WHERE workspace_id = $1 AND property_id = $2 AND day BETWEEN $3 AND $4 AND device <> 1`, ws, property, from, to)
	if err != nil {
		return err
	}
	for rows.Next() {
		raw := rows.RawValues()
		if len(raw) != 3 || len(raw[0]) != 8 || len(raw[1]) != 8 || len(raw[2]) != 8 {
			rows.Close()
			return errors.New("analytics: a visit's device row is not three integers")
		}
		k := [2]int64{int64(binary.BigEndian.Uint64(raw[0])), int64(binary.BigEndian.Uint64(raw[1]))}
		if _, ok := visits[k]; ok {
			visits[k] = binary.BigEndian.Uint64(raw[2])
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if funnelDeviceVisits != nil {
		funnelDeviceVisits(visits)
	}
	eachDay(byDay, func(day int64, evs []funnelEvent) {
		device := uint64(0)
		for i := range evs {
			if i == 0 || evs[i-1].visit != evs[i].visit {
				device = visits[[2]int64{day, evs[i].visit}]
			}
			evs[i].at |= device << 8
		}
	})
	return nil
}

// eachDay runs f on every day's events, a few days at once.
func eachDay(byDay map[int64][]funnelEvent, f func(day int64, evs []funnelEvent)) {
	var wg sync.WaitGroup
	days := make(chan int64)
	for range 4 {
		wg.Go(func() {
			for day := range days {
				f(day, byDay[day])
			}
		})
	}
	for day := range byDay {
		days <- day
	}
	close(days)
	wg.Wait()
}
