package api

import (
	"context"
	"time"
	"uuid"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxTriggeredMarkers = 500

type triggeredSums struct {
	sent, refused, bounced, complained, unsubscribed, replied, clicked, clickBase int64
}

func (t *triggeredSums) add(r store.TriggeredReportDaysRow) {
	t.sent += r.Sent
	t.refused += r.Refused
	t.bounced += r.Bounced
	t.complained += r.Complained
	t.unsubscribed += r.Unsubscribed
	t.replied += r.Replied
	if r.ClickTracking {
		t.clicked += r.Clicked
		t.clickBase += r.Sent
	}
}

func (t triggeredSums) body() oas.TriggeredWindow {
	return oas.TriggeredWindow{
		Sent: t.sent, Bounced: t.bounced, Complained: t.complained, Unsubscribed: t.unsubscribed, Replied: t.replied, Clicked: t.clicked,
		ClickBase: t.clickBase,
		Rates: oas.BroadcastRates{
			Bounced: rate(t.bounced, t.sent+t.refused), Complained: rate(t.complained, t.sent), Unsubscribed: rate(t.unsubscribed, t.sent),
			Replied: rate(t.replied, t.sent), Clicked: rate(t.clicked, t.clickBase),
		},
	}
}

func (s *Server) GetTriggeredReport(ctx context.Context, req oas.GetTriggeredReportRequestObject) (oas.GetTriggeredReportResponseObject, error) {
	p := principalFrom(ctx)
	days := 30
	if d := req.Params.Days; d != nil {
		if *d != 30 && *d != 90 {
			return nil, errValidation("days must be 30 or 90")
		}
		days = int(*d)
	}
	if req.Params.InboxId != nil {
		if _, err := ownedInbox(ctx, s.st.Queries, p, *req.Params.InboxId); err != nil {
			return nil, err
		}
	}
	if req.Params.BroadcastId != nil {
		b, err := visibleBroadcast(ctx, s.st.Queries, p, *req.Params.BroadcastId, false)
		if err != nil {
			return nil, err
		}
		if b.Kind != bcTriggered {
			return nil, errValidation("broadcast_id must be a triggered e-mail")
		}
	}
	now := s.now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	from := today.AddDate(0, 0, 1-days)
	prevFrom := from.AddDate(0, 0, -days)
	until := today.AddDate(0, 0, 1)
	rows, err := s.st.TriggeredReportDays(ctx, store.TriggeredReportDaysParams{
		WorkspaceID: p.workspaceID, InboxID: req.Params.InboxId, BroadcastID: req.Params.BroadcastId, AllInboxes: p.seesAllInboxes(),
		ViewerID: p.viewerID(), Since: prevFrom, Until: until,
	})
	if err != nil {
		return nil, err
	}
	var cur, prev triggeredSums
	byDay := map[time.Time]*triggeredSums{}
	tracking := map[uuid.UUID]bool{}
	for _, r := range rows {
		day := time.Date(r.Day.Year(), r.Day.Month(), r.Day.Day(), 0, 0, 0, 0, time.UTC)
		if day.Before(from) {
			prev.add(r)
			continue
		}
		cur.add(r)
		d := byDay[day]
		if d == nil {
			d = &triggeredSums{}
			byDay[day] = d
		}
		d.add(r)
		if r.ClickTracking && r.Sent > 0 {
			tracking[r.BroadcastID] = true
		}
	}
	out := oas.GetTriggeredReport200JSONResponse{
		Days: oas.TriggeredReportDays(days), From: openapi_types.Date{Time: from}, To: openapi_types.Date{Time: today},
		Current: cur.body(), Previous: prev.body(), Series: make([]oas.TriggeredReportPoint, 0, days),
		ClickTrackingEmails: int64(len(tracking)), Markers: []oas.TriggeredReportMarker{},
	}
	for day := from; day.Before(until); day = day.AddDate(0, 0, 1) {
		pt := oas.TriggeredReportPoint{Day: openapi_types.Date{Time: day}}
		if d := byDay[day]; d != nil {
			pt.Sent, pt.Bounced, pt.Complained, pt.Unsubscribed, pt.Replied, pt.Clicked = d.sent, d.bounced, d.complained, d.unsubscribed, d.replied, d.clicked
		}
		out.Series = append(out.Series, pt)
	}
	marks, err := s.st.TriggeredReportMarkers(ctx, store.TriggeredReportMarkersParams{
		WorkspaceID: p.workspaceID, InboxID: req.Params.InboxId, BroadcastID: req.Params.BroadcastId, AllInboxes: p.seesAllInboxes(),
		ViewerID: p.viewerID(), Since: from, Until: until,
	})
	if err != nil {
		return nil, err
	}
	if len(marks) > maxTriggeredMarkers {
		marks, out.MarkersTruncated = marks[len(marks)-maxTriggeredMarkers:], true
	}
	for _, m := range marks {
		mk := oas.TriggeredReportMarker{At: m.CreatedAt, Kind: oas.TriggeredReportMarkerKind(m.Kind), Broadcast: oas.BroadcastRef{Id: m.BroadcastID, Name: m.BroadcastName}}
		if m.Kind == string(oas.TriggeredReportMarkerKindPaused) && m.Reason != "" {
			mk.Reason = new(oas.BroadcastPauseReason(m.Reason))
		}
		out.Markers = append(out.Markers, mk)
	}
	return out, nil
}
