package api

import (
	"context"
	"errors"
	"net/http"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

// changeConversationBySender is changeConversation for a member's or key's own request: a spam
// change applies to the conversation's sender. Marking flags the contact's other conversations the
// caller can change and makes new mail from the contact start in Spam; lifting brings back those
// flagged for the sender. It must run before the transaction locks any conversation.
func (s *Server) changeConversationBySender(ctx context.Context, q *store.Queries, events *eventBatch, p principal, id uuid.UUID, b oas.ConversationUpdate, addLabels, removeLabels []uuid.UUID) (oas.Conversation, error) {
	if b.Spam == nil {
		return s.changeConversation(ctx, q, events, p, id, b, addLabels, removeLabels)
	}
	ws := p.workspaceID
	locked := map[uuid.UUID]bool{}
	lock := func(contact uuid.UUID) error {
		if locked[contact] {
			return nil
		}
		locked[contact] = true
		return q.LockSpamSender(ctx, store.LockSpamSenderParams{WorkspaceID: ws, ContactID: contact})
	}
	if c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: id}); err == nil {
		if err := lock(c.ContactID); err != nil {
			return oas.Conversation{}, err
		}
	} else if !store.IsNotFound(err) {
		return oas.Conversation{}, err
	}
	out, err := s.changeConversation(ctx, q, events, p, id, b, addLabels, removeLabels)
	if err != nil {
		return out, err
	}
	contact := out.ContactId
	if err := lock(contact); err != nil {
		return out, err
	}
	spam := *b.Spam
	if spam {
		if err := q.AddSpamSender(ctx, store.AddSpamSenderParams{WorkspaceID: ws, ContactID: contact, Now: s.now()}); err != nil {
			return out, err
		}
		if err := q.SetConversationSpamSender(ctx, store.SetConversationSpamSenderParams{WorkspaceID: ws, ID: id, SpamSender: true}); err != nil {
			return out, err
		}
	} else if err := q.RemoveSpamSender(ctx, store.RemoveSpamSenderParams{WorkspaceID: ws, ContactID: contact}); err != nil {
		return out, err
	}
	others, err := q.SenderSpamConversations(ctx, store.SenderSpamConversationsParams{WorkspaceID: ws, ContactID: contact, ExceptID: id, Spam: spam})
	if err != nil {
		return out, err
	}
	n := 0
	for _, other := range others {
		_, err := s.changeConversation(ctx, q, events, p, other, oas.ConversationUpdate{Spam: &spam}, nil, nil)
		var ae *apiError
		if errors.As(err, &ae) && ae.Status < http.StatusInternalServerError {
			continue
		}
		if err != nil {
			return out, err
		}
		if spam {
			if err := q.SetConversationSpamSender(ctx, store.SetConversationSpamSenderParams{WorkspaceID: ws, ID: other, SpamSender: true}); err != nil {
				return out, err
			}
		}
		n++
	}
	out.SpamSpread = &n
	return out, nil
}
