package api

import (
	"context"
	"net/http"
	"strings"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	errNotFailed        = problem(http.StatusConflict, "not_failed", "only an outgoing e-mail that failed can be sent again")
	errAutoNotRetried   = problem(http.StatusConflict, "not_retryable", "automatic mail is not sent again; write a reply instead")
	errChatNotRetried   = problem(http.StatusConflict, "not_retryable", "only an e-mailed reply, new mail or forward can be sent again")
	errRemovedNotResent = problem(http.StatusConflict, "not_retryable", "the message's content was removed")
)

func (s *Server) RetryMessage(ctx context.Context, req oas.RetryMessageRequestObject) (oas.RetryMessageResponseObject, error) {
	p := principalFrom(ctx)
	if !mayDeliver(p) {
		return nil, deliveryRefused(p)
	}
	cur, _, err := retryable(ctx, s.st.Queries, p, req, false)
	if err != nil {
		return nil, err
	}
	if cur.Kind == string(oas.MessageKindForward) {
		if err := requireScope(p, oas.ConversationsRead); err != nil {
			return nil, err
		}
		if err := s.forwardLimit(ctx, p); err != nil {
			return nil, err
		}
	}
	var out oas.Message
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		m, c, err := retryable(ctx, q, p, req, true)
		if err != nil {
			return err
		}
		me, err := q.GetMessageEmail(ctx, store.GetMessageEmailParams{WorkspaceID: p.workspaceID, MessageID: m.ID})
		if store.IsNotFound(err) {
			return errChatNotRetried
		}
		if err != nil {
			return err
		}
		if me.Auto {
			return errAutoNotRetried
		}
		if len(me.ToAddresses) == 0 {
			return errComposeNoRecipient
		}
		var plan *emailPlan
		if m.Kind == string(oas.MessageKindForward) {
			plan, err = s.retryForward(ctx, q, c, messageRow(m), me)
		} else {
			plan, err = s.retryReply(ctx, q, p, c, messageRow(m), me)
		}
		if err != nil {
			return err
		}
		if err := q.RetryMessageEmail(ctx, store.RetryMessageEmailParams{
			WorkspaceID: p.workspaceID, MessageID: m.ID, ChannelID: &plan.channelID, HeaderMessageID: plan.headerID,
			FromAddress: plan.from.Email, MemberAddressID: plan.memberAddressID,
			ToAddresses: plan.recipients(), CcAddresses: nonNil(plan.cc), BccAddresses: nonNil(plan.bcc),
		}); err != nil {
			return err
		}
		if err := s.setDeliveryTx(ctx, q, events, p.workspaceID, m.ID, deliveryQueued, nil); err != nil {
			return err
		}
		events.job(EmailSendArgs{WorkspaceID: p.workspaceID, MessageID: m.ID}, &river.InsertOpts{MaxAttempts: emailSendAttempts})
		out, err = storedMessage(ctx, q, m.WorkspaceID, m.ID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.RetryMessage200JSONResponse(out), nil
}

// retryable is a message the caller may send again, and its conversation. With lock both are locked,
// so of two calls the second finds the message queued.
func retryable(ctx context.Context, q *store.Queries, p principal, req oas.RetryMessageRequestObject, lock bool) (store.GetMessageRow, store.Conversation, error) {
	get := store.GetMessageParams{WorkspaceID: p.workspaceID, ID: req.MessageId}
	m, err := q.GetMessage(ctx, get)
	if store.IsNotFound(err) || err == nil && draftHidden(p, m) {
		return m, store.Conversation{}, errMessageGone
	}
	if err != nil {
		return m, store.Conversation{}, err
	}
	c, err := visibleConversation(ctx, q, p, m.ConversationID, true)
	if err == errConversationGone {
		return m, c, errMessageGone
	}
	if err != nil {
		return m, c, err
	}
	if lock {
		if _, err := q.LockMessage(ctx, store.LockMessageParams{WorkspaceID: p.workspaceID, ID: m.ID}); err != nil {
			return m, c, err
		}
		if m, err = q.GetMessage(ctx, get); err != nil {
			return m, c, err
		}
	}
	mailed := m.Kind == string(oas.MessageKindMessage) || m.Kind == string(oas.MessageKindForward)
	switch {
	case !mailed || m.Draft || m.Direction == nil || *m.Direction != string(oas.Out) || m.DeliveryState == nil || *m.DeliveryState != deliveryFailed:
		return m, c, errNotFailed
	case m.RedactedAt != nil:
		return m, c, errRemovedNotResent
	case m.AuthorType == string(oas.AuthorTypeSystem) || len(m.Rule) > 0:
		return m, c, errAutoNotRetried
	}
	return m, c, nil
}

// retryReply plans the stored mail of a reply or new mail again: the same recipients, subject and
// thread, from the channel as it is now. After a bounce the copies have the mail: they stay on the
// message, and neither their addresses nor the recipient limit count.
func (s *Server) retryReply(ctx context.Context, q *store.Queries, p principal, c store.Conversation, m messageRow, me store.MessageEmail) (*emailPlan, error) {
	ch, emailed, err := conversationEmailChannel(ctx, q, c)
	if err != nil {
		return nil, err
	}
	if !emailed {
		return nil, errChatNotRetried
	}
	if ch.SmtpHost == "" {
		return nil, errEmailNotConfigured
	}
	ccAgain, bccAgain := me.CcAddresses, me.BccAddresses
	if me.CopiesDelivered {
		ccAgain, bccAgain = nil, nil
	}
	to, cc, bcc, err := s.composeRecipients(ctx, q, c.WorkspaceID, me.ToAddresses, ccAgain, bccAgain)
	if err != nil {
		return nil, err
	}
	if err := checkMailFiles(ctx, q, c, m.ID); err != nil {
		return nil, err
	}
	var choice fromChoice
	if usual, err := sendingAddress(ch, c); me.MemberAddressID != nil || isCatchAll(ch.Address) && (err != nil || !strings.EqualFold(usual, me.FromAddress)) {
		if choice, err = s.chooseFrom(ctx, q, p, ch, &me.FromAddress); err != nil {
			return nil, err
		}
	}
	plan, err := s.planFor(ctx, q, c, ch, to[0], choice)
	if err != nil {
		return nil, err
	}
	plan.toAll, plan.cc, plan.bcc = to, cc, bcc
	if me.CopiesDelivered {
		plan.cc, plan.bcc = me.CcAddresses, me.BccAddresses
	}
	if _, err := q.GetComposedDraft(ctx, store.GetComposedDraftParams{WorkspaceID: c.WorkspaceID, MessageID: m.ID}); err == nil {
		if err := s.takeComposeRecipients(ctx, q, p, len(to)+len(cc)+len(bcc)); err != nil {
			return nil, err
		}
	} else if !store.IsNotFound(err) {
		return nil, err
	}
	if me.Outreach {
		if err := s.checkOutreach(ctx, q, c, to[0]); err != nil {
			return nil, err
		}
		if err := s.takeDesignedOutreach(ctx, q, p, c.WorkspaceID); err != nil {
			return nil, err
		}
	}
	return plan, nil
}

func (s *Server) retryForward(ctx context.Context, q *store.Queries, c store.Conversation, m messageRow, me store.MessageEmail) (*emailPlan, error) {
	spec, ok := forwardOf(m)
	if !ok {
		return nil, errNothingToForward
	}
	to, err := s.forwardAddresses(ctx, q, c.WorkspaceID, emailList(me.ToAddresses))
	if err != nil {
		return nil, err
	}
	if err := checkForwardRecipients(ctx, q, c, to); err != nil {
		return nil, err
	}
	if spec.Attachments {
		if err := forwardFilesFit(ctx, q, c.WorkspaceID, spec.MessageIds); err != nil {
			return nil, err
		}
	}
	return s.forwardPlan(ctx, q, c, to)
}

func storedMessage(ctx context.Context, q *store.Queries, ws, id uuid.UUID) (oas.Message, error) {
	m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return oas.Message{}, err
	}
	atts, err := messageAttachments(ctx, q, ws, []uuid.UUID{id})
	if err != nil {
		return oas.Message{}, err
	}
	emails, err := emailSummaries(ctx, q, ws, []uuid.UUID{id})
	if err != nil {
		return oas.Message{}, err
	}
	return withBcc(withEmail(messageBody(messageRow(m), atts[id]), emails[id]), emails[id]), nil
}
