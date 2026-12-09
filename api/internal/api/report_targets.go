package api

import (
	"context"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const reportShareMax = 1000

func reportTargetBody(t store.ReportTarget) oas.ReportTarget {
	return oas.ReportTarget{
		Id: t.ID, InboxId: t.InboxID, Metric: oas.ReportTargetMetric(t.Metric), Value: t.Value, CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt,
	}
}

func isShareTarget(m oas.ReportTargetMetric) bool {
	return m == oas.ReportTargetMetricSlaMetShare || m == oas.ReportTargetMetricGoodRatingShare
}

// visibleReportTargets lists the workspace's targets and those of the inboxes the caller sees.
func (s *Server) visibleReportTargets(ctx context.Context, q *store.Queries, p principal) ([]oas.ReportTarget, error) {
	rows, err := q.ListReportTargets(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	seen, err := seenInboxes(ctx, q, p)
	if err != nil {
		return nil, err
	}
	out := []oas.ReportTarget{}
	for _, t := range rows {
		if t.InboxID != nil && seen != nil && !seen[*t.InboxID] {
			continue
		}
		out = append(out, reportTargetBody(t))
	}
	return out, nil
}

// appliedReportTargets are the targets of one inbox's reports, each metric from the inbox when it
// has one and from the workspace otherwise; without an inbox, the workspace's.
func (s *Server) appliedReportTargets(ctx context.Context, ws uuid.UUID, inbox *uuid.UUID) ([]oas.ReportTarget, error) {
	rows, err := s.st.ListReportTargets(ctx, ws)
	if err != nil {
		return nil, err
	}
	own := map[string]bool{}
	if inbox != nil {
		for _, t := range rows {
			if t.InboxID != nil && *t.InboxID == *inbox {
				own[t.Metric] = true
			}
		}
	}
	out := []oas.ReportTarget{}
	for _, t := range rows {
		if (t.InboxID == nil && !own[t.Metric]) || (t.InboxID != nil && inbox != nil && *t.InboxID == *inbox) {
			out = append(out, reportTargetBody(t))
		}
	}
	return out, nil
}

func (s *Server) ListReportTargets(ctx context.Context, _ oas.ListReportTargetsRequestObject) (oas.ListReportTargetsResponseObject, error) {
	items, err := s.visibleReportTargets(ctx, s.st.Queries, principalFrom(ctx))
	if err != nil {
		return nil, err
	}
	return oas.ListReportTargets200JSONResponse{Items: items}, nil
}

func (s *Server) SetReportTargets(ctx context.Context, req oas.SetReportTargetsRequestObject) (oas.SetReportTargetsResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	b := req.Body
	var inbox *uuid.UUID
	if b.InboxId.IsSpecified() && !b.InboxId.IsNull() {
		id := b.InboxId.MustGet()
		if _, err := visibleInbox(ctx, s.st.Queries, p, id); err != nil {
			return nil, err
		}
		inbox = &id
	}
	values := map[string]int64{}
	for _, t := range b.Targets {
		if !t.Metric.Valid() {
			return nil, errValidation("metric must be first_reply_median, first_reply_p90, resolution_median, resolution_p90, sla_met_share or good_rating_share")
		}
		if _, dup := values[string(t.Metric)]; dup {
			return nil, errValidation("each metric at most once")
		}
		if t.Value < 1 {
			return nil, errValidation("value must be at least 1")
		}
		if isShareTarget(t.Metric) && t.Value > reportShareMax {
			return nil, errValidation("a share is per mille, 1 to 1000")
		}
		values[string(t.Metric)] = t.Value
	}
	var items []oas.ReportTarget
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, _ *eventBatch) error {
		if err := q.LockReportTargets(ctx, p.workspaceID); err != nil {
			return err
		}
		rows, err := q.ListReportTargets(ctx, p.workspaceID)
		if err != nil {
			return err
		}
		kept := map[string]store.ReportTarget{}
		for _, t := range rows {
			if (t.InboxID == nil) == (inbox == nil) && (inbox == nil || *t.InboxID == *inbox) {
				kept[t.Metric] = t
			}
		}
		if err := q.DeleteReportTargets(ctx, store.DeleteReportTargetsParams{WorkspaceID: p.workspaceID, InboxID: inbox}); err != nil {
			return err
		}
		now := s.now()
		for _, t := range b.Targets {
			arg := store.CreateReportTargetParams{
				WorkspaceID: p.workspaceID, ID: newID(), InboxID: inbox, Metric: string(t.Metric), Value: t.Value, CreatedAt: now, Now: now,
			}
			if old, ok := kept[string(t.Metric)]; ok {
				arg.ID, arg.CreatedAt = old.ID, old.CreatedAt
				if old.Value == t.Value {
					arg.Now = old.UpdatedAt
				}
			}
			if err := q.CreateReportTarget(ctx, arg); err != nil {
				return err
			}
		}
		items, err = s.visibleReportTargets(ctx, q, p)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.SetReportTargets200JSONResponse{Items: items}, nil
}
