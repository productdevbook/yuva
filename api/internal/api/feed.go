package api

import (
	"context"
	"encoding/json"
	"log/slog"
	"maps"
	"slices"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

var feedEventOf = map[notificationEvent]oas.FeedEvent{
	oas.AssignedToMe:     oas.FeedAssignedToMe,
	oas.AssignedToMyTeam: oas.FeedAssignedToMyTeam,
	oas.Mentioned:        oas.FeedMentioned,
	oas.ForwardAnswer:    oas.FeedForwardAnswer,
	oas.RatedBad:         oas.FeedRatedBad,
}

// recordFeed keeps a notification for each member; at is the time of the message it is about, so that
// reading the conversation past that message marks it read.
func (s *Server) recordFeed(ctx context.Context, q *store.Queries, ws uuid.UUID, ev oas.FeedEvent, members []uuid.UUID, conversation uuid.UUID, message *uuid.UUID, actor string, at time.Time) error {
	return s.insertFeed(ctx, q, store.InsertFeedItemsParams{
		WorkspaceID: ws, Event: string(ev), ConversationID: &conversation, MessageID: message, Actor: actor, Now: at, MemberIds: members,
	})
}

func (s *Server) recordSLAFeed(ctx context.Context, q *store.Queries, ws uuid.UUID, members []uuid.UUID, conversation uuid.UUID, target string, at time.Time) error {
	return s.insertFeed(ctx, q, store.InsertFeedItemsParams{
		WorkspaceID: ws, Event: string(oas.FeedSlaBreached), ConversationID: &conversation, SlaTarget: &target, Now: at, MemberIds: members,
	})
}

func (s *Server) recordDiscussionFeed(ctx context.Context, q *store.Queries, ws, member, discussion uuid.UUID, actor string, at time.Time) error {
	return s.insertFeed(ctx, q, store.InsertFeedItemsParams{
		WorkspaceID: ws, Event: string(oas.FeedDiscussionPost), DiscussionID: &discussion, Actor: actor, Now: at, MemberIds: []uuid.UUID{member},
	})
}

const maxFeedText = 300

// recordBroadcastFeed keeps a notification about a broadcast for each member; one stays while it is unread.
func (s *Server) recordBroadcastFeed(ctx context.Context, q *store.Queries, ws uuid.UUID, ev oas.FeedEvent, members []uuid.UUID, broadcast uuid.UUID, actor, text string, at time.Time) error {
	if r := []rune(text); len(r) > maxFeedText {
		text = string(r[:maxFeedText])
	}
	return s.insertFeed(ctx, q, store.InsertFeedItemsParams{
		WorkspaceID: ws, Event: string(ev), BroadcastID: &broadcast, Actor: actor, Body: text, Now: at, MemberIds: members,
	})
}

func (s *Server) insertFeed(ctx context.Context, q *store.Queries, arg store.InsertFeedItemsParams) error {
	if len(arg.MemberIds) == 0 {
		return nil
	}
	arg.Ids = make([]uuid.UUID, len(arg.MemberIds))
	for i := range arg.Ids {
		arg.Ids[i] = newID()
	}
	if err := q.InsertFeedItems(ctx, arg); err != nil {
		return err
	}
	ws, members := arg.WorkspaceID, slices.Clone(arg.MemberIds)
	q.AfterCommit(func() { s.feedChanged(context.WithoutCancel(ctx), ws, members...) })
	return nil
}

func (s *Server) deleteUnreadBroadcastFeed(ctx context.Context, q *store.Queries, arg store.DeleteUnreadBroadcastFeedParams) error {
	members, err := q.DeleteUnreadBroadcastFeed(ctx, arg)
	s.feedChangedAfter(ctx, q, arg.WorkspaceID, members)
	return err
}

func (s *Server) markBroadcastFeedRead(ctx context.Context, q *store.Queries, arg store.MarkBroadcastFeedReadParams) error {
	members, err := q.MarkBroadcastFeedRead(ctx, arg)
	s.feedChangedAfter(ctx, q, arg.WorkspaceID, members)
	return err
}

func (s *Server) feedChangedAfter(ctx context.Context, q *store.Queries, ws uuid.UUID, members []uuid.UUID) {
	if len(members) > 0 {
		q.AfterCommit(func() { s.feedChanged(context.WithoutCancel(ctx), ws, members...) })
	}
}

func (s *Server) feedChanged(ctx context.Context, ws uuid.UUID, members ...uuid.UUID) {
	for _, m := range slices.Compact(slices.SortedFunc(slices.Values(members), uuid.UUID.Compare)) {
		s.signal(ctx, realtime.Event{Type: realtime.FeedChanged, WorkspaceID: ws, Data: json.RawMessage("{}"), OnlyMember: &m})
	}
}

const feedWakeSize = 500

type feedWakeWorker struct {
	river.WorkerDefaults[jobs.FeedWakeArgs]
	s *Server
}

func (w *feedWakeWorker) Work(ctx context.Context, _ *river.Job[jobs.FeedWakeArgs]) error {
	return w.s.WakeFeed(ctx)
}

// WakeFeed brings back the due snoozed feed items of every workspace: unread, at the top.
func (s *Server) WakeFeed(ctx context.Context) error {
	ids, err := s.st.ListWorkspaceIDs(ctx)
	if err != nil {
		return err
	}
	for _, ws := range ids {
		if _, err := s.WakeFeedIn(ctx, ws); err != nil {
			s.log.ErrorContext(ctx, "feed wake", slog.String("workspace_id", ws.String()), slog.Any("error", err))
		}
	}
	return nil
}

// WakeFeedIn wakes the workspace's due items in batches until a batch comes back short.
func (s *Server) WakeFeedIn(ctx context.Context, ws uuid.UUID) (int64, error) {
	var total int64
	for {
		now := s.now()
		n := 0
		err := s.st.InTx(ctx, func(q *store.Queries) error {
			woken, err := q.WakeDueFeed(ctx, store.WakeDueFeedParams{Now: &now, WorkspaceID: ws, Lim: feedWakeSize})
			if err != nil {
				return err
			}
			n = len(woken)
			members := make([]uuid.UUID, n)
			var followed []uuid.UUID
			for i, w := range woken {
				members[i] = w.MemberID
				if w.Event == string(oas.FeedFollowedActivity) && w.ConversationID != nil {
					followed = append(followed, *w.ConversationID)
				}
			}
			s.feedChangedAfter(ctx, q, ws, members)
			return s.dropRepeatedFollowed(ctx, q, ws, followed...)
		})
		if err != nil {
			return total, err
		}
		total += int64(n)
		if n < feedWakeSize {
			return total, nil
		}
	}
}

// dropRepeatedFollowed runs after a merge or the end of a snooze, which can leave a member a second
// unread followed item in a conversation.
func (s *Server) dropRepeatedFollowed(ctx context.Context, q *store.Queries, ws uuid.UUID, conversations ...uuid.UUID) error {
	if len(conversations) == 0 {
		return nil
	}
	dropped, err := q.DropRepeatedFollowedFeed(ctx, store.DropRepeatedFollowedFeedParams{WorkspaceID: ws, ConversationIds: conversations})
	s.feedChangedAfter(ctx, q, ws, dropped)
	return err
}

func feedState(r store.ListFeedRow) oas.FeedState {
	switch {
	case r.DoneAt != nil:
		return oas.FeedStateDone
	case r.SnoozedUntil != nil || r.SnoozeUntilReply:
		return oas.FeedStateSnoozed
	}
	return oas.FeedStateInbox
}

func feedSla(r store.ListFeedRow) *oas.FeedSla {
	if r.SlaTarget == nil || r.SlaPolicyID == nil {
		return nil
	}
	return &oas.FeedSla{Target: oas.SlaTargetName(*r.SlaTarget), PolicyId: *r.SlaPolicyID, PolicyName: r.SlaPolicyName, TargetMinutes: r.SlaTargetMinutes}
}

func (s *Server) ListFeed(ctx context.Context, req oas.ListFeedRequestObject) (oas.ListFeedResponseObject, error) {
	p := principalFrom(ctx)
	prm := req.Params
	lim, err := pageSize(prm.Limit)
	if err != nil {
		return nil, err
	}
	at, cid, err := decodeCursor(prm.Cursor)
	if err != nil {
		return nil, err
	}
	events := []string{}
	if prm.Event != nil {
		for _, e := range *prm.Event {
			events = append(events, string(e))
		}
	}
	state := oas.FeedStateInbox
	if prm.State != nil {
		state = *prm.State
	}
	if state != oas.FeedStateInbox && state != oas.FeedStateSnoozed && state != oas.FeedStateDone {
		return nil, onParam("state", errValidation("state must be inbox, snoozed or done"))
	}
	if prm.InboxId != nil {
		if _, err := visibleInbox(ctx, s.st.Queries, p, *prm.InboxId); err != nil {
			return nil, onParam("inbox_id", err)
		}
	}
	inboxes, err := productInboxIDs(ctx, s.st.Queries, p, prm.ProductInboxId)
	if err != nil {
		return nil, onParam("product_inbox_id", err)
	}
	onlyUnread := prm.Unread != nil && *prm.Unread
	rows, err := s.st.ListFeed(ctx, store.ListFeedParams{
		WorkspaceID: p.workspaceID, MemberID: p.memberID, OnlyUnread: onlyUnread, Events: events, State: string(state),
		InboxID: prm.InboxId, InboxIds: inboxes, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), CursorAt: at, CursorID: cid, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	total, err := s.st.CountFeed(ctx, store.CountFeedParams{
		WorkspaceID: p.workspaceID, MemberID: p.memberID, OnlyUnread: onlyUnread, Events: events, State: string(state),
		InboxID: prm.InboxId, InboxIds: inboxes, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(),
	})
	if err != nil {
		return nil, err
	}
	unread, err := s.st.CountUnreadFeed(ctx, store.CountUnreadFeedParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()})
	if err != nil {
		return nil, err
	}
	var next *string
	if len(rows) > int(lim) {
		rows = rows[:lim]
		c := encodeCursor(rows[lim-1].SortAt, rows[lim-1].ID)
		next = &c
	}
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		if r.ConversationID != nil {
			ids = append(ids, *r.ConversationID)
		}
	}
	convs, err := s.conversationSummaries(ctx, p.workspaceID, ids)
	if err != nil {
		return nil, err
	}
	items := make([]oas.FeedItem, len(rows))
	for i, r := range rows {
		ev := oas.FeedEvent(r.Event)
		it := oas.FeedItem{
			Id: r.ID, Event: ev, MessageId: r.MessageID, CreatedAt: r.CreatedAt, Read: r.Read, State: feedState(r),
			ReturnedAt: r.ReturnedAt, Sla: feedSla(r),
		}
		if it.State == oas.FeedStateSnoozed {
			it.SnoozedUntil = r.SnoozedUntil
			if r.SnoozeUntilReply {
				it.SnoozeUntilReply = &r.SnoozeUntilReply
			}
		}
		switch {
		case r.ConversationID != nil:
			if c, ok := convs[*r.ConversationID]; ok {
				it.Conversation = &c
			}
		case r.BroadcastID != nil && r.BroadcastInboxID != nil:
			it.Broadcast = &oas.FeedBroadcast{Id: *r.BroadcastID, Name: r.BroadcastName}
			if r.BroadcastSendAt.Unix() > 0 {
				it.Broadcast.SendAt = &r.BroadcastSendAt
			}
			it.Broadcast.InboxId = *r.BroadcastInboxID
		case r.DiscussionID != nil:
			it.Discussion = &oas.FeedDiscussion{Id: *r.DiscussionID, Title: r.DiscussionTitle, Kind: oas.DiscussionKind(r.DiscussionKind)}
		}
		if r.Actor != "" {
			it.Actor = &r.Actor
		}
		if (ev == oas.FeedMentioned || ev == oas.FeedForwardAnswer || ev == oas.FeedFollowedActivity || ev == oas.FeedRatedBad) && r.Body != "" {
			t := previewText(r.Body)
			it.Text = &t
		}
		if ev == oas.FeedReplyFailed && r.DeliveryError != "" {
			t := previewText(r.DeliveryError)
			it.Text = &t
		}
		if (ev == oas.FeedBroadcastApprovalRequested || ev == oas.FeedBroadcastChangesRequested || ev == oas.FeedBroadcastApproved) && r.FeedText != "" {
			t := previewText(r.FeedText)
			it.Text = &t
		}
		items[i] = it
	}
	return oas.ListFeed200JSONResponse{Items: items, NextCursor: next, Total: total, Unread: unread}, nil
}

func (s *Server) unreadFeed(ctx context.Context, p principal) (int64, error) {
	return s.st.CountUnreadFeed(ctx, store.CountUnreadFeedParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()})
}

const (
	feedSnoozeMin = time.Minute
	feedSnoozeMax = 366 * 24 * time.Hour
)

func (s *Server) SnoozeFeed(ctx context.Context, req oas.SnoozeFeedRequestObject) (oas.SnoozeFeedResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if b == nil || len(b.Ids) == 0 || len(b.Ids) > 100 {
		return nil, errValidation("ids must hold 1 to 100 ids")
	}
	reply := b.UntilReply != nil && *b.UntilReply
	if (b.Until != nil) == reply {
		return nil, errValidation("give exactly one of until or until_reply: true")
	}
	now := s.now()
	if b.Until != nil && (b.Until.Before(now.Add(feedSnoozeMin)) || b.Until.After(now.Add(feedSnoozeMax))) {
		return nil, errValidation("until must be 1 minute to 366 days ahead")
	}
	n, err := s.st.SnoozeFeed(ctx, store.SnoozeFeedParams{Until: b.Until, UntilReply: reply, WorkspaceID: p.workspaceID, MemberID: p.memberID, Ids: b.Ids, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()})
	if err != nil {
		return nil, err
	}
	if n > 0 {
		s.feedChanged(ctx, p.workspaceID, p.memberID)
	}
	unread, err := s.unreadFeed(ctx, p)
	if err != nil {
		return nil, err
	}
	return oas.SnoozeFeed200JSONResponse{Snoozed: n, Unread: unread}, nil
}

func (s *Server) MarkFeedDone(ctx context.Context, req oas.MarkFeedDoneRequestObject) (oas.MarkFeedDoneResponseObject, error) {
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
	every := b.All != nil && *b.All
	if every {
		given++
	}
	if given != 1 {
		return nil, errValidation("give exactly one of ids, conversation_id or all: true")
	}
	ids := []uuid.UUID{}
	if b.Ids != nil {
		if len(*b.Ids) > 100 {
			return nil, errValidation("ids must hold at most 100 ids")
		}
		ids = *b.Ids
	}
	var n int64
	var err error
	if b.Done {
		now := s.now()
		n, err = s.st.MarkFeedDone(ctx, store.MarkFeedDoneParams{Now: &now, WorkspaceID: p.workspaceID, MemberID: p.memberID, Every: every, Ids: ids, ConversationID: b.ConversationId, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()})
	} else {
		n, err = s.st.UndoFeedDone(ctx, store.UndoFeedDoneParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, Every: every, Ids: ids, ConversationID: b.ConversationId, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()})
	}
	if err != nil {
		return nil, err
	}
	if n > 0 {
		s.feedChanged(ctx, p.workspaceID, p.memberID)
	}
	unread, err := s.unreadFeed(ctx, p)
	if err != nil {
		return nil, err
	}
	return oas.MarkFeedDone200JSONResponse{Changed: n, Unread: unread}, nil
}

func (s *Server) GetFeedCounts(ctx context.Context, _ oas.GetFeedCountsRequestObject) (oas.GetFeedCountsResponseObject, error) {
	p := principalFrom(ctx)
	rows, err := s.st.FeedCounts(ctx, store.FeedCountsParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID()})
	if err != nil {
		return nil, err
	}
	out := oas.GetFeedCounts200JSONResponse{Events: []oas.FeedEventCount{}, Inboxes: []oas.FeedInboxCount{}}
	events := map[string]int64{}
	inboxes := map[uuid.UUID]int64{}
	for _, r := range rows {
		switch oas.FeedState(r.State) {
		case oas.FeedStateDone:
			out.Done += r.N
		case oas.FeedStateSnoozed:
			out.Snoozed += r.N
		default:
			if r.Unread {
				out.Unread += r.N
				events[r.Event] += r.N
				inboxes[r.InboxID] += r.N
			}
		}
	}
	for _, e := range slices.Sorted(maps.Keys(events)) {
		out.Events = append(out.Events, oas.FeedEventCount{Event: oas.FeedEvent(e), Unread: events[e]})
	}
	for _, id := range slices.SortedFunc(maps.Keys(inboxes), uuid.UUID.Compare) {
		out.Inboxes = append(out.Inboxes, oas.FeedInboxCount{Id: id, Unread: inboxes[id]})
	}
	return out, nil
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
		AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(),
	})
	if err != nil {
		return nil, err
	}
	if marked > 0 {
		s.feedChanged(ctx, p.workspaceID, p.memberID)
	}
	unread, err := s.unreadFeed(ctx, p)
	if err != nil {
		return nil, err
	}
	return oas.MarkFeedRead200JSONResponse{Marked: marked, Unread: unread}, nil
}
