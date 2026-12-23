package pushrelay

import (
	"sync"
	"time"
)

const maxWindows = 100_000

type limit struct {
	n      int
	window time.Duration
}

var (
	limitServersPerAddress = limit{10, 24 * time.Hour}
	limitServerMinute      = limit{600, time.Minute}
	limitServerDay         = limit{100_000, 24 * time.Hour}
	limitDevicePerServer   = limit{60, time.Minute}
	limitDevice            = limit{240, time.Minute}
	limitLimitLog          = limit{1, time.Minute}
)

type window struct {
	ends time.Time
	n    int
}

// windows are fixed windows of one limit, each starting with its key's first request. When they are
// full, ended ones go and then any other: a flood of keys may give a caller a fresh window, never
// lock everyone out.
type windows struct {
	name  string
	lim   limit
	m     map[string]*window
	swept time.Time
}

func (w *windows) wait(key string, now time.Time) time.Duration {
	if c := w.m[key]; c != nil && now.Before(c.ends) && c.n >= w.lim.n {
		return c.ends.Sub(now)
	}
	return 0
}

func (w *windows) count(key string, now time.Time) {
	c := w.m[key]
	if c == nil || !now.Before(c.ends) {
		if c == nil && len(w.m) >= maxWindows {
			w.makeRoom(now)
		}
		if w.m == nil {
			w.m = map[string]*window{}
		}
		c = &window{ends: now.Add(w.lim.window)}
		w.m[key] = c
	}
	c.n++
}

func (w *windows) makeRoom(now time.Time) {
	if now.Sub(w.swept) >= time.Second {
		w.swept = now
		for k, c := range w.m {
			if !now.Before(c.ends) {
				delete(w.m, k)
			}
		}
	}
	for k := range w.m {
		if len(w.m) < maxWindows {
			return
		}
		delete(w.m, k)
	}
}

type limiter struct {
	mu sync.Mutex
}

type check struct {
	key string
	in  *windows
}

// take counts one request against every window, or against none and says how long until the full
// ones end and the first of them.
func (l *limiter) take(now time.Time, checks ...check) (time.Duration, *windows) {
	l.mu.Lock()
	defer l.mu.Unlock()
	var wait time.Duration
	var full *windows
	for _, c := range checks {
		w := c.in.wait(c.key, now)
		if w > 0 && full == nil {
			full = c.in
		}
		wait = max(wait, w)
	}
	if full != nil {
		return wait, full
	}
	for _, c := range checks {
		c.in.count(c.key, now)
	}
	return 0, nil
}
