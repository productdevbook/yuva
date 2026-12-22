package api

import (
	"context"
	"time"
	"uuid"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const aiClosedAloneAfter = 72 * time.Hour

func (s *Server) GetAiReport(ctx context.Context, req oas.GetAiReportRequestObject) (oas.GetAiReportResponseObject, error) {
	p, prm, q := principalFrom(ctx), req.Params, s.st.Queries
	out := oas.AiReport{From: prm.From, To: prm.To, Timezone: "UTC", HandoverReasons: []oas.AiReportReason{}}
	if prm.Timezone != nil {
		out.Timezone = *prm.Timezone
	}
	if err := validTimezone(out.Timezone); err != nil {
		return nil, err
	}
	from, to := prm.From.Time, prm.To.Time
	if to.Before(from) {
		return nil, errValidation("to must not be before from")
	}
	if !to.Before(from.AddDate(0, reportMaxMonths, 0)) {
		return nil, errValidation("a report covers at most 13 months")
	}
	var inboxes []uuid.UUID
	if prm.InboxId != nil {
		in, err := aiSupportInbox(ctx, q, p, *prm.InboxId)
		if err != nil {
			return nil, err
		}
		inboxes = []uuid.UUID{in.ID}
	} else {
		var err error
		if inboxes, err = q.ListAiReportInboxes(ctx, store.ListAiReportInboxesParams{WorkspaceID: p.workspaceID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()}); err != nil {
			return nil, err
		}
	}
	loc, _ := time.LoadLocation(out.Timezone)
	since := time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, loc)
	until := time.Date(to.Year(), to.Month(), to.Day()+1, 0, 0, 0, 0, loc)

	runs, err := q.AiReportRuns(ctx, store.AiReportRunsParams{WorkspaceID: p.workspaceID, InboxIds: inboxes, Since: since, Until: until})
	if err != nil {
		return nil, err
	}
	out.ConversationsAnswered, out.MarkedWrong = runs.Answered, runs.MarkedWrong
	out.Drafts = oas.AiReportDrafts{SentUnchanged: runs.SentUnchanged, SentEdited: runs.SentEdited, Discarded: runs.Discarded}
	if out.ClosedWithoutPerson, err = q.AiReportClosedAlone(ctx, store.AiReportClosedAloneParams{
		WorkspaceID: p.workspaceID, InboxIds: inboxes, Since: since, Until: until, Settled: s.now().Add(-aiClosedAloneAfter),
	}); err != nil {
		return nil, err
	}
	handovers, err := q.AiReportHandovers(ctx, store.AiReportHandoversParams{WorkspaceID: p.workspaceID, InboxIds: inboxes, Since: since, Until: until})
	if err != nil {
		return nil, err
	}
	for _, h := range handovers {
		out.HandedOver += h.N
		out.HandoverReasons = append(out.HandoverReasons, oas.AiReportReason{Reason: oas.AiHandoverReason(h.Reason), Count: h.N})
	}
	ratings, err := q.AiReportRatings(ctx, store.AiReportRatingsParams{WorkspaceID: p.workspaceID, InboxIds: inboxes, Since: since, Until: until})
	if err != nil {
		return nil, err
	}
	out.Ratings = oas.AiReportRatings{
		Ai:   oas.ReportRatings{Good: ratings.AiGood, Bad: ratings.AiBad},
		Team: oas.ReportRatings{Good: ratings.TeamGood, Bad: ratings.TeamBad},
	}
	if memberSession(p) && requireManager(p) == nil {
		if out.Cost, err = aiReportCost(ctx, q, p.workspaceID, prm.InboxId, from, to); err != nil {
			return nil, err
		}
	}
	return oas.GetAiReport200JSONResponse(out), nil
}

func aiReportCost(ctx context.Context, q *store.Queries, ws uuid.UUID, inbox *uuid.UUID, from, to time.Time) (*oas.AiReportCost, error) {
	rows, err := q.AiReportCost(ctx, store.AiReportCostParams{WorkspaceID: ws, InboxID: inbox, FromDay: from, ToDay: to})
	if err != nil {
		return nil, err
	}
	out := &oas.AiReportCost{Days: []oas.AiReportCostDay{}, Inboxes: []oas.AiReportCostInbox{}, Purposes: []oas.AiReportCostPurpose{}}
	var total int64
	for _, r := range rows {
		usd := float64(r.Micros) / aiMicros
		switch r.Part {
		case "day":
			day, err := time.Parse(time.DateOnly, r.Key)
			if err != nil {
				return nil, err
			}
			total += r.Micros
			out.Days = append(out.Days, oas.AiReportCostDay{Day: openapi_types.Date{Time: day}, CostUsd: usd})
		case "inbox":
			row := oas.AiReportCostInbox{CostUsd: usd}
			if r.Key != "" {
				id, err := uuid.Parse(r.Key)
				if err != nil {
					return nil, err
				}
				row.InboxId = &id
			}
			out.Inboxes = append(out.Inboxes, row)
		case "purpose":
			out.Purposes = append(out.Purposes, oas.AiReportCostPurpose{Purpose: oas.AiPurpose(r.Key), CostUsd: usd})
		}
	}
	out.TotalUsd = float64(total) / aiMicros
	return out, nil
}
