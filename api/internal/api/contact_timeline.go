package api

import (
	"context"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	timelinePageSize    = 25
	timelineMaxPageSize = 50
)

var timelineKinds = []oas.ContactTimelineKind{
	oas.TimelineConversationStarted, oas.TimelineConversationClosed, oas.TimelineRated, oas.TimelineVisit,
	oas.TimelineSubscribed, oas.TimelineUnsubscribed, oas.TimelineBounced, oas.TimelineMerged,
}

func (s *Server) GetContactTimeline(ctx context.Context, req oas.GetContactTimelineRequestObject) (oas.GetContactTimelineResponseObject, error) {
	p := principalFrom(ctx)
	prm := req.Params
	lim := int32(timelinePageSize)
	if l := prm.Limit; l != nil {
		if *l < 1 || *l > timelineMaxPageSize {
			return nil, errValidation("limit must be 1 to 50")
		}
		lim = *l
	}
	at, id, err := decodeCursor(prm.Cursor)
	if err != nil {
		return nil, err
	}
	wanted := timelineKinds
	if prm.Kinds != nil && len(*prm.Kinds) > 0 {
		wanted = *prm.Kinds
	}
	kinds := make([]string, 0, len(wanted))
	for _, k := range wanted {
		if !k.Valid() {
			return nil, errValidation("kinds holds an unknown kind: " + string(k))
		}
		kinds = append(kinds, string(k))
	}
	if _, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: p.workspaceID, ID: req.ContactId}); store.IsNotFound(err) {
		return nil, errContactGone
	} else if err != nil {
		return nil, err
	}
	if err := visibleContact(ctx, s.st.Queries, p, req.ContactId); err != nil {
		return nil, err
	}
	rows, err := s.st.ListContactTimeline(ctx, store.ListContactTimelineParams{
		WorkspaceID: p.workspaceID, ContactID: req.ContactId, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), ViewerMemberID: p.memberRef(),
		WithConversations: requireScope(p, oas.ConversationsRead) == nil,
		WithVisits:        s.analyticsOn() == nil && requireScope(p, oas.AnalyticsRead) == nil,
		WithLists:         requireScope(p, oas.ListsRead) == nil,
		Kinds:             kinds, CursorAt: at, CursorID: id, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	out := oas.GetContactTimeline200JSONResponse{Items: make([]oas.ContactTimelineItem, 0, len(rows))}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		out.NextCursor = new(encodeCursor(rows[lim-1].At, rows[lim-1].ID))
	}
	for _, r := range rows {
		it := oas.ContactTimelineItem{
			Id: r.ID, Kind: oas.ContactTimelineKind(r.Kind), At: r.At, ConversationId: r.ConversationID, InboxId: r.InboxID,
			ListId: r.ListID, PropertyId: r.PropertyID,
		}
		if r.Rating != "" {
			it.Rating = new(oas.Rating(r.Rating))
		}
		if r.Kind == string(oas.TimelineVisit) {
			it.Pageviews = new(r.Pageviews)
		}
		if r.Email != "" {
			it.Email = new(oas.Email(r.Email))
		}
		if r.Reason != "" {
			it.Reason = new(oas.ContactTimelineItemReason(r.Reason))
		}
		out.Items = append(out.Items, it)
	}
	return out, nil
}
