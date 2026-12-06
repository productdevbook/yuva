package api

import (
	"context"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

var feedEventOf = map[notificationEvent]oas.FeedEvent{
	oas.AssignedToMe:  oas.FeedAssignedToMe,
	oas.Mentioned:     oas.FeedMentioned,
	oas.ForwardAnswer: oas.FeedForwardAnswer,
}

// recordFeed keeps a notification for each member; at is the time of the message it is about, so that
// reading the conversation past that message marks it read.
func recordFeed(ctx context.Context, q *store.Queries, ws uuid.UUID, ev oas.FeedEvent, members []uuid.UUID, conversation uuid.UUID, message *uuid.UUID, actor string, at time.Time) error {
	if len(members) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(members))
	for i := range members {
		ids[i] = newID()
	}
	return q.InsertFeedItems(ctx, store.InsertFeedItemsParams{
		WorkspaceID: ws, Event: string(ev), ConversationID: conversation, MessageID: message, Actor: actor, Now: at,
		Ids: ids, MemberIds: members,
	})
}

func (s *Server) ListFeed(ctx context.Context, req oas.ListFeedRequestObject) (oas.ListFeedResponseObject, error) {
	p := principalFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	at, cid, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	events := []string{}
	if req.Params.Event != nil {
		for _, e := range *req.Params.Event {
			events = append(events, string(e))
		}
	}
	rows, err := s.st.ListFeed(ctx, store.ListFeedParams{
		WorkspaceID: p.workspaceID, MemberID: p.memberID, OnlyUnread: req.Params.Unread != nil && *req.Params.Unread,
		Events: events, AllInboxes: p.seesAllInboxes(), CursorAt: at, CursorID: cid, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	unread, err := s.st.CountUnreadFeed(ctx, store.CountUnreadFeedParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, AllInboxes: p.seesAllInboxes()})
	if err != nil {
		return nil, err
	}
	var next *string
	if len(rows) > int(lim) {
		rows = rows[:lim]
		c := encodeCursor(rows[lim-1].CreatedAt, rows[lim-1].ID)
		next = &c
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ConversationID
	}
	convs, err := s.conversationSummaries(ctx, p.workspaceID, ids)
	if err != nil {
		return nil, err
	}
	items := make([]oas.FeedItem, len(rows))
	for i, r := range rows {
		ev := oas.FeedEvent(r.Event)
		it := oas.FeedItem{Id: r.ID, Event: ev, Conversation: convs[r.ConversationID], MessageId: r.MessageID, CreatedAt: r.CreatedAt, Read: r.Read}
		if r.Actor != "" {
			it.Actor = &r.Actor
		}
		if (ev == oas.FeedMentioned || ev == oas.FeedForwardAnswer) && r.Body != "" {
			t := previewText(r.Body)
			it.Text = &t
		}
		items[i] = it
	}
	return oas.ListFeed200JSONResponse{Items: items, NextCursor: next, Unread: unread}, nil
}

func (s *Server) MarkFeedRead(ctx context.Context, req oas.MarkFeedReadRequestObject) (oas.MarkFeedReadResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if b == nil {
		return nil, errValidation("give exactly one of ids, conversation_id or all: true")
	}
	given := 0
	if b.Ids != nil {
		given++
	}
	if b.ConversationId != nil {
		given++
	}
	if b.All != nil && *b.All {
		given++
	}
	if given != 1 {
		return nil, errValidation("give exactly one of ids, conversation_id or all: true")
	}
	ids := []uuid.UUID{}
	if b.Ids != nil {
		ids = *b.Ids
	}
	now := s.now()
	marked, err := s.st.MarkFeedRead(ctx, store.MarkFeedReadParams{
		Now: &now, WorkspaceID: p.workspaceID, MemberID: p.memberID, Every: b.All != nil && *b.All, Ids: ids, ConversationID: b.ConversationId,
	})
	if err != nil {
		return nil, err
	}
	unread, err := s.st.CountUnreadFeed(ctx, store.CountUnreadFeedParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, AllInboxes: p.seesAllInboxes()})
	if err != nil {
		return nil, err
	}
	return oas.MarkFeedRead200JSONResponse{Marked: marked, Unread: unread}, nil
}
