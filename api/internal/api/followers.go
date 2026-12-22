package api

import (
	"context"
	"encoding/json"
	"slices"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (s *Server) FollowConversation(ctx context.Context, req oas.FollowConversationRequestObject) (oas.FollowConversationResponseObject, error) {
	if err := s.setFollow(ctx, req.ConversationId, true); err != nil {
		return nil, err
	}
	return oas.FollowConversation204Response{}, nil
}

func (s *Server) UnfollowConversation(ctx context.Context, req oas.UnfollowConversationRequestObject) (oas.UnfollowConversationResponseObject, error) {
	if err := s.setFollow(ctx, req.ConversationId, false); err != nil {
		return nil, err
	}
	return oas.UnfollowConversation204Response{}, nil
}

func (s *Server) setFollow(ctx context.Context, conversationID uuid.UUID, on bool) error {
	p := principalFrom(ctx)
	if p.isKey() {
		return errMemberSessionRequired
	}
	return s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if on {
			if err := q.LockInboxAccess(ctx, p.workspaceID); err != nil {
				return err
			}
		}
		c, err := visibleConversation(ctx, q, p, conversationID, false)
		if err != nil {
			return err
		}
		var n int64
		if on {
			n, err = q.FollowConversation(ctx, store.FollowConversationParams{WorkspaceID: p.workspaceID, ConversationID: c.ID, MemberID: p.memberID, Now: s.now()})
		} else {
			n, err = q.UnfollowConversation(ctx, store.UnfollowConversationParams{WorkspaceID: p.workspaceID, ConversationID: c.ID, MemberID: p.memberID})
		}
		if err != nil || n == 0 {
			return err
		}
		return followersChanged(ctx, q, events, p.workspaceID, c.ID)
	})
}

// keepAccessForFollows holds the inbox access of who followBySettings may add still until the commit, so
// a revocation at the same time waits and ends the new follow; it comes before any row lock.
func keepAccessForFollows(ctx context.Context, q *store.Queries, p principal, mentions []uuid.UUID) error {
	if _, author, _ := authorFor(p); author == nil && len(mentions) == 0 {
		return nil
	}
	return q.ShareInboxAccess(ctx, p.workspaceID)
}

// followBySettings makes the author of a sent message or note, and the members it mentions, follow
// the conversation where their own settings say so; the caller holds keepAccessForFollows and the conversation's lock.
func (s *Server) followBySettings(ctx context.Context, q *store.Queries, events *eventBatch, p principal, conversationID uuid.UUID, mentions []uuid.UUID, now time.Time) error {
	_, author, _ := authorFor(p)
	if author == nil && len(mentions) == 0 {
		return nil
	}
	n, err := q.FollowBySettings(ctx, store.FollowBySettingsParams{
		WorkspaceID: p.workspaceID, ConversationID: conversationID, AuthorID: author, Mentions: nonNil(mentions), Now: now,
	})
	if err != nil || n == 0 {
		return err
	}
	return followersChanged(ctx, q, events, p.workspaceID, conversationID)
}

func followersChanged(ctx context.Context, q *store.Queries, events *eventBatch, workspaceID, conversationID uuid.UUID) error {
	c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: workspaceID, ID: conversationID})
	if err != nil {
		return err
	}
	body, err := oneConversation(ctx, q, c)
	if err != nil {
		return err
	}
	events.conversation(realtime.ConversationUpdated, c, body)
	return nil
}

// dropLostFollows ends the members' follows in conversations they can no longer read.
func dropLostFollows(ctx context.Context, q *store.Queries, events *eventBatch, workspaceID uuid.UUID, members []uuid.UUID) error {
	if len(members) == 0 {
		return nil
	}
	rows, err := q.DeleteLostFollows(ctx, store.DeleteLostFollowsParams{WorkspaceID: workspaceID, MemberIds: members})
	if err != nil {
		return err
	}
	convs := make([]store.Conversation, len(rows))
	for i, r := range rows {
		convs[i] = r.Conversation
	}
	return conversationsUpdated(ctx, q, events, workspaceID, convs)
}

func fillFollowers(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, convs ...*oas.Conversation) error {
	if len(convs) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(convs))
	for i, c := range convs {
		ids[i] = c.Id
	}
	rows, err := q.ListFollowers(ctx, store.ListFollowersParams{WorkspaceID: workspaceID, ConversationIds: ids})
	if err != nil {
		return err
	}
	by := map[uuid.UUID][]uuid.UUID{}
	for _, r := range rows {
		by[r.ConversationID] = append(by[r.ConversationID], r.MemberID)
	}
	for _, c := range convs {
		c.FollowerIds = nonNil(by[c.Id])
	}
	return nil
}

// followersToNotify is who follows the conversation of a contact's message, or of a reply or note a
// member or API key wrote; automatic messages, forwards and events concern no follower.
func (s *Server) followersToNotify(ctx context.Context, m store.GetMessageRow) ([]uuid.UUID, error) {
	if !followed(oas.MessageKind(m.Kind), oas.AuthorType(m.AuthorType)) {
		return nil, nil
	}
	rows, err := s.st.ListFollowers(ctx, store.ListFollowersParams{WorkspaceID: m.WorkspaceID, ConversationIds: []uuid.UUID{m.ConversationID}})
	if err != nil {
		return nil, err
	}
	var out []uuid.UUID
	for _, r := range rows {
		if !sameID(m.AuthorMemberID, &r.MemberID) && !sameID(m.SentByMemberID, &r.MemberID) {
			out = append(out, r.MemberID)
		}
	}
	return out, nil
}

func followed(kind oas.MessageKind, author oas.AuthorType) bool {
	switch kind {
	case oas.MessageKindMessage:
		return author == oas.AuthorTypeContact || author == oas.AuthorTypeMember || author == oas.AuthorTypeBot
	case oas.MessageKindNote:
		return author == oas.AuthorTypeMember || author == oas.AuthorTypeBot
	}
	return false
}

// recordFollowedFeed keeps one item per member and conversation until it is read.
func (s *Server) recordFollowedFeed(ctx context.Context, m store.GetMessageRow, members []uuid.UUID, actor string) error {
	if len(members) == 0 {
		return nil
	}
	return s.st.InTx(ctx, func(q *store.Queries) error {
		// Before the followers, as a move or a merge does: the feed item's foreign key locks the conversation after them.
		if err := q.KeepConversation(ctx, store.KeepConversationParams{WorkspaceID: m.WorkspaceID, ID: m.ConversationID}); err != nil {
			return err
		}
		members, err := q.LockFollowers(ctx, store.LockFollowersParams{WorkspaceID: m.WorkspaceID, ConversationID: m.ConversationID, MemberIds: members})
		if err != nil || len(members) == 0 {
			return err
		}
		ids := make([]uuid.UUID, len(members))
		for i := range ids {
			ids[i] = newID()
		}
		added, err := q.InsertFollowedFeed(ctx, store.InsertFollowedFeedParams{
			WorkspaceID: m.WorkspaceID, ConversationID: m.ConversationID, MessageID: m.ID, Actor: actor, Now: m.CreatedAt, Ids: ids, MemberIds: slices.Clone(members),
		})
		if err != nil {
			return err
		}
		s.feedChangedAfter(ctx, q, m.WorkspaceID, added)
		return nil
	})
}

// followedActor names who wrote or sent a reply or note; a contact's message has none. A reply synced
// from the mail client of a teammate who is no member has only its imported author.
func (s *Server) followedActor(ctx context.Context, ws uuid.UUID, member, sender *uuid.UUID, bot string, imported []byte) (string, error) {
	if sender != nil {
		member = sender
	}
	if member != nil {
		return s.memberDisplayName(ctx, ws, member)
	}
	if bot != "" || len(imported) == 0 {
		return bot, nil
	}
	var a oas.ImportedAuthor
	if err := json.Unmarshal(imported, &a); err != nil {
		return "", err
	}
	if a.Name != "" {
		return a.Name, nil
	}
	return a.Address, nil
}
