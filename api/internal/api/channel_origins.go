package api

import (
	"context"
	"log/slog"
	"strings"
	"sync"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	eventChannelOriginSeen = string(oas.ChannelOriginSeenEventTypeChannelOriginSeen)
	originTouchEvery       = time.Hour
	originRefusedEvery     = time.Minute
	originRefusedMax       = 20
	originKeyEvery         = time.Minute
	originLookupsPerSecond = 10
	originMarksMax         = 10_000
	originWriters          = 4
	originWriteTimeout     = 5 * time.Second
)

type originSight struct {
	channel uuid.UUID
	origin  string
}

type originMark struct {
	at      time.Time
	allowed bool
}

// originSightings decides in process which widget loads are written to channel_origins, so a
// load costs no query; the writes run in the background, a few at a time, and are dropped when
// those are busy. Lookups of keys from refused pages share a global bucket, so random keys cannot
// hold the writers.
type originSightings struct {
	mu      sync.Mutex
	marks   map[originSight]originMark
	refused map[uuid.UUID]time.Time
	keys    map[string]time.Time
	tokens  float64
	filled  time.Time
	slots   chan struct{}
	wg      sync.WaitGroup
}

func newOriginSightings() *originSightings {
	return &originSightings{
		marks: map[originSight]originMark{}, refused: map[uuid.UUID]time.Time{}, keys: map[string]time.Time{},
		tokens: originLookupsPerSecond, slots: make(chan struct{}, originWriters),
	}
}

func pruneBefore[K comparable](m map[K]time.Time, before time.Time) {
	if len(m) < originMarksMax {
		return
	}
	for k, at := range m {
		if at.Before(before) {
			delete(m, k)
		}
	}
	if len(m) >= originMarksMax {
		clear(m)
	}
}

// claim reserves the write of one sight; undo gives the reservation back when the write is
// dropped.
func (o *originSightings) claim(now time.Time, k originSight, allowed bool) (undo func(), ok bool) {
	o.mu.Lock()
	defer o.mu.Unlock()
	prev, hadMark := o.marks[k]
	if hadMark && prev.allowed == allowed && now.Sub(prev.at) < originTouchEvery {
		return nil, false
	}
	prevRefused, hadRefused := o.refused[k.channel]
	if !allowed {
		if hadRefused && now.Sub(prevRefused) < originRefusedEvery {
			return nil, false
		}
		pruneBefore(o.refused, now.Add(-originRefusedEvery))
		o.refused[k.channel] = now
	}
	if len(o.marks) >= originMarksMax {
		for mk, m := range o.marks {
			if now.Sub(m.at) >= originTouchEvery {
				delete(o.marks, mk)
			}
		}
		if len(o.marks) >= originMarksMax {
			clear(o.marks)
		}
	}
	o.marks[k] = originMark{at: now, allowed: allowed}
	return func() {
		o.mu.Lock()
		defer o.mu.Unlock()
		if m, ok := o.marks[k]; ok && m.at.Equal(now) {
			if hadMark {
				o.marks[k] = prev
			} else {
				delete(o.marks, k)
			}
		}
		if at, ok := o.refused[k.channel]; !allowed && ok && at.Equal(now) {
			if hadRefused {
				o.refused[k.channel] = prevRefused
			} else {
				delete(o.refused, k.channel)
			}
		}
	}, true
}

// claimKey reserves the lookup of a refused page's key: once per key and origin a minute, and
// within the global lookup rate.
func (o *originSightings) claimKey(now time.Time, key string) (undo func(), ok bool) {
	o.mu.Lock()
	defer o.mu.Unlock()
	prev, had := o.keys[key]
	if had && now.Sub(prev) < originKeyEvery {
		return nil, false
	}
	if el := now.Sub(o.filled).Seconds(); el > 0 {
		o.tokens = min(originLookupsPerSecond, o.tokens+el*originLookupsPerSecond)
	}
	o.filled = now
	if o.tokens < 1 {
		return nil, false
	}
	o.tokens--
	pruneBefore(o.keys, now.Add(-originKeyEvery))
	o.keys[key] = now
	return func() {
		o.mu.Lock()
		defer o.mu.Unlock()
		if at, ok := o.keys[key]; ok && at.Equal(now) {
			if had {
				o.keys[key] = prev
			} else {
				delete(o.keys, key)
			}
		}
	}, true
}

func (o *originSightings) run(log *slog.Logger, fn func(ctx context.Context) error) bool {
	select {
	case o.slots <- struct{}{}:
	default:
		return false
	}
	o.wg.Go(func() {
		defer func() { <-o.slots }()
		ctx, cancel := context.WithTimeout(context.Background(), originWriteTimeout)
		defer cancel()
		if err := fn(ctx); err != nil {
			log.WarnContext(ctx, "channel origin", slog.Any("error", err))
		}
	})
	return true
}

func (s *Server) recordsOrigin(kind, origin string, allowed bool) bool {
	if kind != string(oas.ChannelKindChat) || origin == "" || s.ownsOrigin(origin) {
		return false
	}
	return allowed || strings.HasPrefix(origin, "https://")
}

// sawOrigin records that a chat channel's widget was loaded from origin (normalized) without
// delaying or failing the request.
func (s *Server) sawOrigin(ws, channel, inbox uuid.UUID, kind, origin string, allowed bool) {
	if !s.recordsOrigin(kind, origin, allowed) {
		return
	}
	undo, ok := s.origins.claim(s.now(), originSight{channel, origin}, allowed)
	if !ok {
		return
	}
	if !s.origins.run(s.log, func(ctx context.Context) error { return s.writeOrigin(ctx, ws, channel, inbox, origin, allowed) }) {
		undo()
	}
}

// sawRefusedKey records a page refused before its channel was looked up: no chat channel allows
// its origin.
func (s *Server) sawRefusedKey(path, raw string) {
	rest, ok := strings.CutPrefix(path, clientPrefix+"channels/")
	if !ok {
		return
	}
	key, _, _ := strings.Cut(rest, "/")
	origin, ok := normalizeOrigin(raw)
	if !ok || key == "" || len(key) > 200 || !s.recordsOrigin(string(oas.ChannelKindChat), origin, false) {
		return
	}
	undoKey, ok := s.origins.claimKey(s.now(), key+" "+origin)
	if !ok {
		return
	}
	if !s.origins.run(s.log, func(ctx context.Context) error {
		ch, err := s.st.FindChatChannelByKey(ctx, key)
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if !s.recordsOrigin(ch.Kind, origin, false) {
			return nil
		}
		if _, ok := s.origins.claim(s.now(), originSight{ch.ChannelID, origin}, false); !ok {
			return nil
		}
		return s.writeOrigin(ctx, ch.WorkspaceID, ch.ChannelID, ch.InboxID, origin, false)
	}) {
		undoKey()
	}
}

func (s *Server) writeOrigin(ctx context.Context, ws, channel, inbox uuid.UUID, origin string, allowed bool) error {
	return s.inTx(ctx, ws, func(q *store.Queries, ev *eventBatch) error {
		now := s.now()
		var (
			changed bool
			err     error
		)
		if allowed {
			changed, err = q.SeeAllowedChannelOrigin(ctx, store.SeeAllowedChannelOriginParams{
				WorkspaceID: ws, ChannelID: channel, Origin: origin, Now: now, StaleBefore: now.Add(-originTouchEvery),
			})
		} else {
			changed, err = q.SeeRefusedChannelOrigin(ctx, store.SeeRefusedChannelOriginParams{
				WorkspaceID: ws, ChannelID: channel, Origin: origin, Now: now, StaleBefore: now.Add(-originTouchEvery), MaxRefused: originRefusedMax,
			})
		}
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil || !changed {
			return err
		}
		ev.add(eventChannelOriginSeen, &inbox, nil, oas.ChannelOriginSeen{ChannelId: channel, InboxId: inbox, Origin: oas.Origin(origin), Allowed: allowed})
		return nil
	})
}

func channelOriginBody(o store.ChannelOrigin) oas.ChannelOrigin {
	return oas.ChannelOrigin{Origin: oas.Origin(o.Origin), Allowed: o.Allowed, FirstSeenAt: o.FirstSeenAt, LastSeenAt: o.LastSeenAt}
}

// fillOriginsSeen sets origins_seen on the chat channels of chs for owners, admins and keys.
func fillOriginsSeen(ctx context.Context, q *store.Queries, p principal, chs []oas.Channel) error {
	if requireManagerOrKey(p) != nil {
		return nil
	}
	var ids []uuid.UUID
	for i := range chs {
		if chs[i].Kind == oas.ChannelKindChat {
			chs[i].OriginsSeen = &[]oas.ChannelOrigin{}
			ids = append(ids, chs[i].Id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.ListChannelOrigins(ctx, store.ListChannelOriginsParams{WorkspaceID: p.workspaceID, ChannelIds: ids})
	if err != nil {
		return err
	}
	byID := make(map[uuid.UUID][]oas.ChannelOrigin, len(ids))
	for _, r := range rows {
		byID[r.ChannelID] = append(byID[r.ChannelID], channelOriginBody(r))
	}
	for i := range chs {
		if v, ok := byID[chs[i].Id]; ok {
			*chs[i].OriginsSeen = v
		}
	}
	return nil
}
