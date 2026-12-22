package api

import (
	"context"
	"errors"
	"net/http"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

var errContactChanged = problem(http.StatusConflict, "contact_changed", "the conversation moved to another contact while it changed; try again")

// changeConversationBySender is changeConversation for a member's or key's own request: a spam
// change applies to the conversation's sender in the inboxes the caller may write. Marking flags
// the contact's other conversations the caller can change and makes new mail from the contact
// start in Spam there; lifting brings back those flagged for the sender. It must run before the
// transaction locks any conversation or contact.
func (s *Server) changeConversationBySender(ctx context.Context, q *store.Queries, events *eventBatch, p principal, id uuid.UUID, b oas.ConversationUpdate, addLabels, removeLabels []uuid.UUID) (oas.Conversation, error) {
	if b.Spam == nil {
		return s.changeConversation(ctx, q, events, p, id, b, addLabels, removeLabels)
	}
	ws := p.workspaceID
	c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: id})
	if store.IsNotFound(err) {
		return s.changeConversation(ctx, q, events, p, id, b, addLabels, removeLabels)
	}
	if err != nil {
		return oas.Conversation{}, err
	}
	contact := c.ContactID
	if err := q.LockSpamSender(ctx, store.LockSpamSenderParams{WorkspaceID: ws, ContactID: contact}); err != nil {
		return oas.Conversation{}, err
	}
	inboxes, err := spamSenderInboxes(ctx, q, p)
	if err != nil {
		return oas.Conversation{}, err
	}
	spam := *b.Spam
	if spam {
		err = q.AddSpamSender(ctx, store.AddSpamSenderParams{WorkspaceID: ws, ContactID: contact, InboxIds: inboxes, Now: s.now()})
	} else {
		err = q.RemoveSpamSender(ctx, store.RemoveSpamSenderParams{WorkspaceID: ws, ContactID: contact, InboxIds: inboxes})
	}
	if err != nil {
		return oas.Conversation{}, err
	}
	out, err := s.changeConversation(ctx, q, events, p, id, b, addLabels, removeLabels)
	if err != nil {
		return out, err
	}
	if out.ContactId != contact {
		return out, errContactChanged
	}
	if spam {
		if err := q.SetConversationSpamSender(ctx, store.SetConversationSpamSenderParams{WorkspaceID: ws, ID: id, SpamSender: true}); err != nil {
			return out, err
		}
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

// spamSenderInboxes are the inboxes a sender spam change applies to: every inbox for those who see
// them all, else the ones the caller may write.
func spamSenderInboxes(ctx context.Context, q *store.Queries, p principal) ([]uuid.UUID, error) {
	all := p.seesAllInboxes()
	rows, err := q.ListInboxes(ctx, store.ListInboxesParams{WorkspaceID: p.workspaceID, AllInboxes: all, WithPersonal: all, ViewerID: p.viewerID()})
	if err != nil {
		return nil, err
	}
	ids := []uuid.UUID{}
	for _, in := range rows {
		if !all {
			if _, err := writableInbox(ctx, q, p, in.ID); err != nil {
				var ae *apiError
				if errors.As(err, &ae) && ae.Status < http.StatusInternalServerError {
					continue
				}
				return nil, err
			}
		}
		ids = append(ids, in.ID)
	}
	return ids, nil
}

// shareLockConversationContact keeps a merge, a deletion and a spam mark of the conversation's
// contact out until the transaction ends; it comes before the conversation is locked. It reads twice:
// a merge that ended while the first lock was waited for leaves the conversation with another contact.
func shareLockConversationContact(ctx context.Context, q *store.Queries, ws, conversationID uuid.UUID) error {
	for range 2 {
		c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: conversationID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := q.ShareLockSpamSender(ctx, store.ShareLockSpamSenderParams{WorkspaceID: ws, ContactID: c.ContactID}); err != nil {
			return err
		}
	}
	return nil
}

// lockPostAuthor takes the sender spam lock of the contact who wrote a discussion post, before the
// thread is locked.
func lockPostAuthor(ctx context.Context, q *store.Queries, ws, postID uuid.UUID) error {
	for range 2 {
		p, err := q.GetDiscussionPost(ctx, store.GetDiscussionPostParams{WorkspaceID: ws, ID: postID})
		if store.IsNotFound(err) || (err == nil && p.AuthorContactID == nil) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := q.LockSpamSender(ctx, store.LockSpamSenderParams{WorkspaceID: ws, ContactID: *p.AuthorContactID}); err != nil {
			return err
		}
	}
	return nil
}

// lockSpamSenders takes the sender spam locks of the contacts a merge touches, in id order; a
// merge takes them before it locks a contact or a conversation.
func lockSpamSenders(ctx context.Context, q *store.Queries, ws uuid.UUID, a, b uuid.UUID) error {
	if b.Compare(a) < 0 {
		a, b = b, a
	}
	for _, id := range []uuid.UUID{a, b} {
		if err := q.LockSpamSender(ctx, store.LockSpamSenderParams{WorkspaceID: ws, ContactID: id}); err != nil {
			return err
		}
	}
	return nil
}
