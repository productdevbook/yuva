package api

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const recipientExportPage = 500

var recipientExportColumns = []string{
	"email", "name", "list", "language", "state", "skip_reason", "error", "sent_at", "bounced_at", "complained_at", "unsubscribed_at", "replied_at",
}

func (s *Server) ExportBroadcastDeliveries(ctx context.Context, req oas.ExportBroadcastDeliveriesRequestObject) (oas.ExportBroadcastDeliveriesResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	rp := req.Params
	arg, err := deliveryFilter(p, req.BroadcastId, rp.State, rp.Q, rp.Replied, rp.Locale)
	if err != nil {
		return nil, err
	}
	b, err := visibleBroadcast(ctx, s.st.Queries, p, req.BroadcastId, false)
	if err != nil {
		return nil, err
	}
	arg.Lim = recipientExportPage
	out := recipientStream{
		s: s, ctx: ctx, p: p, arg: arg, clicks: b.ClickTracking || parseCounts(b.Counts).Clicked > 0,
		lists: map[uuid.UUID]string{}, filters: recipientExportFilters(rp),
	}
	if out.first, err = out.page(arg); err != nil {
		return nil, err
	}
	return out, nil
}

func recipientExportFilters(rp oas.ExportBroadcastDeliveriesParams) []string {
	out := []string{}
	for name, used := range map[string]bool{"state": rp.State != nil, "q": rp.Q != nil, "replied": rp.Replied != nil, "locale": rp.Locale != nil} {
		if used {
			out = append(out, name)
		}
	}
	slices.Sort(out)
	return out
}

// recipientStream writes the matching deliveries page by page, so a large send never sits in
// memory, and records the export once the last row is written.
type recipientStream struct {
	s       *Server
	ctx     context.Context
	p       principal
	arg     store.ListBroadcastDeliveriesParams
	clicks  bool
	lists   map[uuid.UUID]string
	filters []string
	first   []store.ListBroadcastDeliveriesRow
}

func (r recipientStream) page(arg store.ListBroadcastDeliveriesParams) ([]store.ListBroadcastDeliveriesRow, error) {
	rows, err := r.s.st.ListBroadcastDeliveries(r.ctx, arg)
	if err != nil {
		return nil, err
	}
	var missing []uuid.UUID
	for _, d := range rows {
		if d.ListID == nil || slices.Contains(missing, *d.ListID) {
			continue
		}
		if _, ok := r.lists[*d.ListID]; !ok {
			missing = append(missing, *d.ListID)
		}
	}
	if len(missing) == 0 {
		return rows, nil
	}
	found, err := r.s.st.ListMailingListsByIDs(r.ctx, store.ListMailingListsByIDsParams{WorkspaceID: r.p.workspaceID, Ids: missing})
	if err != nil {
		return nil, err
	}
	for _, l := range found {
		r.lists[l.ID] = l.Name
	}
	return rows, nil
}

func (r recipientStream) header() string {
	cols := slices.Clone(recipientExportColumns)
	if r.clicks {
		cols = append(cols, "clicked_at")
	}
	return csvLine(cols)
}

func (r recipientStream) row(d store.ListBroadcastDeliveriesRow) string {
	list := ""
	if d.ListID != nil {
		list = r.lists[*d.ListID]
	}
	cells := []string{
		d.Email, d.ContactName, list, csvText(d.Locale), d.State, csvText(d.SkipReason), csvText(d.Error), csvTime(d.SentAt),
		csvTime(d.BouncedAt), csvTime(d.ComplainedAt), csvTime(d.UnsubscribedAt), csvTime(d.RepliedAt),
	}
	if r.clicks {
		cells = append(cells, csvTime(d.ClickedAt))
	}
	return csvLine(cells)
}

func (r recipientStream) VisitExportBroadcastDeliveriesResponse(w http.ResponseWriter) error {
	h := w.Header()
	h.Set("Content-Type", "text/csv; charset=utf-8")
	h.Set("Content-Disposition", `attachment; filename="broadcast-recipients-`+r.s.now().UTC().Format(time.DateOnly)+`.csv"`)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	abort := func(err error) {
		r.s.log.ErrorContext(r.ctx, "broadcast recipients export", slog.Any("error", err))
		panic(http.ErrAbortHandler)
	}
	if _, err := w.Write([]byte(r.header())); err != nil {
		abort(err)
	}
	arg, rows, count := r.arg, r.first, 0
	for {
		for _, d := range rows {
			if _, err := w.Write([]byte(r.row(d))); err != nil {
				abort(err)
			}
		}
		count += len(rows)
		if len(rows) < recipientExportPage {
			break
		}
		arg.After = &rows[len(rows)-1].ID
		var err error
		if rows, err = r.page(arg); err != nil {
			abort(err)
		}
	}
	ctx := context.WithoutCancel(r.ctx)
	if err := writeAudit(ctx, r.s.st.Queries, r.p, r.s.now(), oas.AuditBroadcastRecipientsExported, oas.AuditTargetBroadcast, r.arg.BroadcastID,
		auditDetails{"count": count, "filters": r.filters}); err != nil {
		r.s.log.ErrorContext(ctx, "broadcast recipients export record", slog.Any("error", err))
	}
	return nil
}
