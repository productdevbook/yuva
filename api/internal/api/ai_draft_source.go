package api

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	errAIDraftSent  = problem(http.StatusConflict, "ai_draft_sent", "a reply from this draft of the AI agent was already sent")
	errAIDraftGone  = problem(http.StatusConflict, "ai_draft_gone", "this draft of the AI agent no longer waits in the conversation; without ai_draft_id the text goes as your own reply")
	errAIDraftOwner = errValidation("ai_draft_id goes only with a member's own outgoing reply")
)

// waitingAIDraft is the draft of the agent that waits in the locked conversation c. For the source a member's draft
// already has, kept, a reply sent from it counts wherever a split has put it.
func waitingAIDraft(ctx context.Context, q *store.Queries, c store.Conversation, id uuid.UUID, kept bool) (store.GetMessageRow, error) {
	m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: c.WorkspaceID, ID: id})
	if err != nil && !store.IsNotFound(err) {
		return m, err
	}
	here := m.ConversationID == c.ID
	switch {
	case err != nil:
	case here && m.Draft && m.AuthorAi:
		return m, nil
	case (here || kept) && !m.Draft && m.AiDraft:
		return m, errAIDraftSent
	}
	within := &c.ID
	if kept {
		within = nil
	}
	sent, err := q.AiDraftSent(ctx, store.AiDraftSentParams{WorkspaceID: c.WorkspaceID, ConversationID: within, AiDraftID: id})
	if err != nil {
		return m, err
	}
	if sent {
		return m, errAIDraftSent
	}
	return m, errAIDraftGone
}

func (s *Server) setDraftSource(ctx context.Context, q *store.Queries, c store.Conversation, cur store.GetMessageRow, id *uuid.UUID) error {
	if cur.AuthorType != string(oas.AuthorTypeMember) || cur.Kind != string(oas.MessageKindMessage) {
		return errAIDraftOwner
	}
	if id != nil && (cur.AiDraftID == nil || *cur.AiDraftID != *id) {
		if _, err := waitingAIDraft(ctx, q, c, *id, false); err != nil {
			return err
		}
	}
	return q.SetDraftAiDraft(ctx, store.SetDraftAiDraftParams{WorkspaceID: c.WorkspaceID, ID: cur.ID, AiDraftID: id})
}

// useAIDraft gives the draft's run the reply just sent from it and takes the draft away. texts are the reply as it was
// written and as it went out: other white space or formatting is no edit.
func (s *Server) useAIDraft(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, draft store.GetMessageRow, reply uuid.UUID, texts ...string) error {
	words := strings.Fields(draft.Body)
	same := slices.ContainsFunc(texts, func(t string) bool { return slices.Equal(strings.Fields(t), words) })
	if err := q.UseAiDraft(ctx, store.UseAiDraftParams{WorkspaceID: c.WorkspaceID, AiDraftID: draft.ID, ReplyID: reply, Edited: !same, Now: s.now()}); err != nil {
		return err
	}
	return discardAIDraft(ctx, q, ev, c, draft.ID)
}

// draftCopiesOf are the deleted drafts whose stored copies may hold the text of the message m: the agent's draft it was
// written from and what other members wrote from that one.
func draftCopiesOf(ctx context.Context, q *store.Queries, c store.Conversation, m store.GetMessageRow) ([]uuid.UUID, error) {
	source := m.AiDraftID
	if source == nil && m.AiDraft {
		source = &m.ID
	}
	if source == nil {
		return nil, nil
	}
	ids, err := q.ListDeletedDraftsFrom(ctx, store.ListDeletedDraftsFromParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, AiDraftID: source.String()})
	if m.AiDraftID != nil {
		ids = append(ids, *m.AiDraftID)
	}
	return ids, err
}
