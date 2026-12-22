package api

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxBulkConversations = 100

var errNoEmailChannel = problem(http.StatusConflict, "no_email_channel", "the inbox has no e-mail channel to continue this e-mail conversation")

func (s *Server) BulkUpdateConversations(ctx context.Context, req oas.BulkUpdateConversationsRequestObject) (oas.BulkUpdateConversationsResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if len(b.ConversationIds) == 0 || len(b.ConversationIds) > maxBulkConversations {
		return nil, errValidation("conversation_ids must name 1 to 100 conversations")
	}
	if b.Trashed != nil {
		if b.Status != nil || b.SnoozeUntil != nil || b.AssigneeId.IsSpecified() || b.TeamId.IsSpecified() || b.Priority != nil || b.AddLabels != nil || b.RemoveLabels != nil || b.Fields != nil || b.Spam != nil || b.InboxId != nil {
			return nil, errValidation("trashed goes alone, without other changes")
		}
		if err := requireTrashManager(p); err != nil {
			return nil, err
		}
		return s.bulkTrash(ctx, p, b.ConversationIds, *b.Trashed)
	}
	if err := requireScope(p, oas.ConversationsWrite); err != nil {
		return nil, err
	}
	if b.InboxId != nil {
		if b.Status != nil || b.SnoozeUntil != nil || b.AssigneeId.IsSpecified() || b.TeamId.IsSpecified() || b.Priority != nil || b.AddLabels != nil || b.RemoveLabels != nil || b.Fields != nil || b.Spam != nil {
			return nil, errValidation("inbox_id goes alone, without other changes")
		}
		if _, err := writableInbox(ctx, s.st.Queries, p, *b.InboxId); errors.Is(err, errInboxGone) {
			return nil, errValidation("inbox_id must be an inbox you can see")
		} else if err != nil {
			return nil, err
		}
		return s.bulkEach(ctx, p, b.ConversationIds, func(q *store.Queries, events *eventBatch, id uuid.UUID) (oas.Conversation, error) {
			return s.moveConversation(ctx, q, events, p, id, *b.InboxId)
		})
	}
	if b.Status == nil && b.SnoozeUntil == nil && !b.AssigneeId.IsSpecified() && !b.TeamId.IsSpecified() && b.Priority == nil && b.AddLabels == nil && b.RemoveLabels == nil && b.Fields == nil && b.Spam == nil {
		return nil, errValidation("name at least one change: status, priority, assignee_id, team_id, add_labels, remove_labels, fields, spam, inbox_id or trashed")
	}
	upd := oas.ConversationUpdate{Status: b.Status, SnoozeUntil: b.SnoozeUntil, Priority: b.Priority, AssigneeId: b.AssigneeId, TeamId: b.TeamId, Fields: b.Fields, Spam: b.Spam}
	if b.Fields != nil {
		defs, err := conversationFieldDefs(ctx, s.st.Queries, p.workspaceID)
		if err != nil {
			return nil, err
		}
		if _, err := mergeConversationFields(nil, defs, nil, *b.Fields); err != nil {
			return nil, err
		}
	}
	if b.Status != nil && !b.Status.Valid() {
		return nil, errValidation("status must be open, pending, snoozed or closed")
	}
	snoozed := b.Status != nil && *b.Status == oas.ConversationStatusSnoozed
	if snoozed && (b.SnoozeUntil == nil || !b.SnoozeUntil.After(s.now())) {
		return nil, errValidation("snoozed needs a snooze_until in the future")
	}
	if !snoozed && b.SnoozeUntil != nil {
		return nil, errValidation("snooze_until is only allowed with status snoozed")
	}
	if b.Priority != nil && !validPriority(*b.Priority) {
		return nil, errValidation("priority must be low, normal, high or urgent")
	}
	if b.AssigneeId.IsSpecified() && !b.AssigneeId.IsNull() {
		if _, err := s.st.GetMember(ctx, store.GetMemberParams{WorkspaceID: p.workspaceID, ID: b.AssigneeId.MustGet()}); store.IsNotFound(err) {
			return nil, errValidation("assignee_id must be a member of the workspace")
		} else if err != nil {
			return nil, err
		}
	}
	if b.TeamId.IsSpecified() && !b.TeamId.IsNull() {
		if _, err := s.st.GetTeam(ctx, store.GetTeamParams{WorkspaceID: p.workspaceID, ID: b.TeamId.MustGet()}); store.IsNotFound(err) {
			return nil, errValidation("team_id must be a team of the workspace")
		} else if err != nil {
			return nil, err
		}
	}
	var add, remove []uuid.UUID
	var err error
	if b.AddLabels != nil {
		if add, err = labelSet(ctx, s.st.Queries, p.workspaceID, *b.AddLabels); err != nil {
			return nil, err
		}
	}
	if b.RemoveLabels != nil {
		if remove, err = labelSet(ctx, s.st.Queries, p.workspaceID, *b.RemoveLabels); err != nil {
			return nil, err
		}
	}
	if slices.ContainsFunc(add, func(l uuid.UUID) bool { return slices.Contains(remove, l) }) {
		return nil, errValidation("a label cannot be both added and removed")
	}
	return s.bulkEach(ctx, p, b.ConversationIds, func(q *store.Queries, events *eventBatch, id uuid.UUID) (oas.Conversation, error) {
		return s.changeConversationBySender(ctx, q, events, p, id, upd, add, remove)
	})
}

func (s *Server) bulkTrash(ctx context.Context, p principal, ids []uuid.UUID, trash bool) (oas.BulkUpdateConversationsResponseObject, error) {
	return s.bulkEach(ctx, p, ids, func(q *store.Queries, events *eventBatch, id uuid.UUID) (oas.Conversation, error) {
		return s.setTrashed(ctx, q, events, p, id, trash)
	})
}

// bulkEach applies change to each conversation in its own transaction; a refusal lists the
// conversation in failed and the others go on.
func (s *Server) bulkEach(ctx context.Context, p principal, ids []uuid.UUID, change func(q *store.Queries, events *eventBatch, id uuid.UUID) (oas.Conversation, error)) (oas.BulkUpdateConversationsResponseObject, error) {
	out := oas.ConversationBulkResult{Updated: []oas.Conversation{}, Failed: []oas.ConversationBulkFailure{}}
	seen := map[uuid.UUID]bool{}
	for _, id := range ids {
		if seen[id] {
			continue
		}
		seen[id] = true
		var c oas.Conversation
		err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
			var err error
			c, err = change(q, events, id)
			return err
		})
		var ae *apiError
		switch {
		case err == nil:
			out.Updated = append(out.Updated, c)
		case errors.As(err, &ae) && ae.Status < http.StatusInternalServerError:
			out.Failed = append(out.Failed, conversationFailure(id, ae))
		default:
			return nil, err
		}
	}
	return oas.BulkUpdateConversations200JSONResponse(out), nil
}

func (s *Server) MoveConversation(ctx context.Context, req oas.MoveConversationRequestObject) (oas.MoveConversationResponseObject, error) {
	p := principalFrom(ctx)
	var out oas.Conversation
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		var err error
		out, err = s.moveConversation(ctx, q, events, p, req.ConversationId, req.Body.InboxId)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.MoveConversation200JSONResponse(out), nil
}

func (s *Server) moveConversation(ctx context.Context, q *store.Queries, events *eventBatch, p principal, id, inboxID uuid.UUID) (oas.Conversation, error) {
	var out oas.Conversation
	if before, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: p.workspaceID, ID: id}); err == nil && before.TeamID != nil {
		if err := shareLockTeam(ctx, q, p.workspaceID, *before.TeamID); err != nil && err != errTeamAccess {
			return out, err
		}
	}
	cur, err := visibleConversation(ctx, q, p, id, true)
	if err != nil {
		return out, err
	}
	src, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: cur.InboxID})
	if err != nil {
		return out, err
	}
	if src.Personal && !p.auto && !ownsMailbox(p, src) {
		return out, errMoveFromMailbox
	}
	target, err := writableInbox(ctx, q, p, inboxID)
	if err != nil {
		return out, err
	}
	if target.ID == cur.InboxID {
		return out, errValidation("the conversation is already in this inbox")
	}
	if cur.ChannelKind != nil && *cur.ChannelKind != string(oas.ChannelKindEmail) {
		if err := supportInbox(ctx, q, p.workspaceID, target.ID, "a conversation of a "+*cur.ChannelKind+" channel"); err != nil {
			return out, err
		}
	}
	next := cur
	next.InboxID = target.ID
	next.ChannelID = nil
	if cur.ChannelID != nil {
		ch, err := q.GetChannel(ctx, store.GetChannelParams{WorkspaceID: p.workspaceID, ID: *cur.ChannelID})
		if err != nil {
			return out, err
		}
		if ch.Kind == string(oas.ChannelKindEmail) {
			ech, err := q.InboxEmailChannel(ctx, store.InboxEmailChannelParams{WorkspaceID: p.workspaceID, InboxID: target.ID})
			if store.IsNotFound(err) {
				return out, errNoEmailChannel
			}
			if err != nil {
				return out, err
			}
			if _, err := sendingAddress(ech, next); err != nil {
				return out, err
			}
			next.ChannelID = &ech.ChannelID
		} else {
			same, err := q.InboxChannelOfKind(ctx, store.InboxChannelOfKindParams{WorkspaceID: p.workspaceID, InboxID: target.ID, Kind: ch.Kind})
			if err != nil && !store.IsNotFound(err) {
				return out, err
			}
			if err == nil {
				next.ChannelID = &same.ID
			}
		}
	}
	if cur.AssigneeID != nil {
		ok, err := memberHasInbox(ctx, q, p.workspaceID, target.ID, *cur.AssigneeID)
		if err != nil {
			return out, err
		}
		if !ok {
			next.AssigneeID = nil
		}
	}
	if cur.TeamID != nil {
		ok, err := q.TeamHasInbox(ctx, store.TeamHasInboxParams{WorkspaceID: p.workspaceID, TeamID: *cur.TeamID, InboxID: target.ID})
		if err != nil {
			return out, err
		}
		if !ok {
			next.TeamID = nil
		}
	}
	// Written from what the inbox left behind knows.
	if err := discardAIDrafts(ctx, q, events, cur.ID, cur, true); err != nil {
		return out, err
	}
	if err := q.DeleteAiQuestionsOfConversations(ctx, store.DeleteAiQuestionsOfConversationsParams{WorkspaceID: p.workspaceID, ConversationIds: []uuid.UUID{cur.ID}}); err != nil {
		return out, err
	}
	now := s.now()
	moved, err := q.MoveConversation(ctx, store.MoveConversationParams{
		WorkspaceID: p.workspaceID, ID: cur.ID, InboxID: target.ID, ChannelID: next.ChannelID, AssigneeID: next.AssigneeID, TeamID: next.TeamID, Now: now,
	})
	if err != nil {
		return out, err
	}
	if err := q.DeleteLostFollowsOfConversation(ctx, store.DeleteLostFollowsOfConversationParams{WorkspaceID: p.workspaceID, ConversationID: cur.ID}); err != nil {
		return out, err
	}
	if err := q.UnlinkConversationIdea(ctx, store.UnlinkConversationIdeaParams{WorkspaceID: p.workspaceID, ConversationID: cur.ID}); err != nil {
		return out, err
	}
	if out, err = oneConversation(ctx, q, moved); err != nil {
		return out, err
	}
	from := cur.InboxID
	events.addFor(realtime.ConversationMoved, &from, &moved.ID, moved.DraftOf, oas.ConversationMoved{Id: moved.ID, InboxId: target.ID, PreviousInboxId: from})
	events.conversation(realtime.ConversationUpdated, moved, out)
	if err := s.writeEvent(ctx, q, events, p, moved, oas.MessageEvent{Type: oas.Moved, InboxId: &target.ID, PreviousInboxId: &from}, now); err != nil {
		return out, err
	}
	if err := s.recordChanges(ctx, q, events, p, cur, moved, nil, nil, now); err != nil {
		return out, err
	}
	left, _, err := s.leaveHandling(ctx, q, events, p, moved, aiLeaving{})
	out.Ai, out.Status, out.UpdatedAt = conversationAi(left), oas.ConversationStatus(left.Status), left.UpdatedAt
	return out, err
}
