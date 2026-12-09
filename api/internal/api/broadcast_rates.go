package api

import (
	"context"
	"time"

	"github.com/productdevbook/yuva/api/internal/oas"
)

func (s *Server) GetWorkspaceBroadcastRates(ctx context.Context, _ oas.GetWorkspaceBroadcastRatesRequestObject) (oas.GetWorkspaceBroadcastRatesResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	ws := p.workspaceID
	w, err := s.st.GetWorkspace(ctx, ws)
	if err != nil {
		return nil, err
	}
	t, err := s.workspaceSendingTotals(ctx, s.st.Queries, ws)
	if err != nil {
		return nil, err
	}
	return oas.GetWorkspaceBroadcastRates200JSONResponse{
		WindowDays: int32(rateWindow / (24 * time.Hour)), Sent: t.sent, Bounced: t.bounced, Complained: t.complained,
		BounceRate: rate(t.bounced, t.sent), ComplaintRate: rate(t.complained, t.sent),
		Status: oas.BroadcastsStatus(w.BroadcastsStatus), Reason: w.BroadcastsStatusReason, Limits: broadcastRateLimits(),
	}, nil
}

func broadcastRateLimits() oas.WorkspaceBroadcastRateLimits {
	f := func(perScale int64) float64 { return float64(perScale) / rateScale }
	return oas.WorkspaceBroadcastRateLimits{
		SuspendBounceRate: f(suspendBounceRate), SuspendBounceMinMails: suspendBounceMinMails,
		SuspendComplaintRate: f(suspendComplaintRate), SuspendComplaintMinMails: suspendComplaintMinMails,
		PauseBounceRate: f(pauseBounceRate), PauseBounceMinMails: pauseBounceMinMails,
		PauseComplaintRate: f(pauseComplaintRate), PauseComplaintMinMails: pauseComplaintMinMails,
		ComplaintTarget: f(complaintTargetRate),
	}
}
