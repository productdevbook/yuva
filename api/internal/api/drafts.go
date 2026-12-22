package api

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

var errNotADraft = problem(http.StatusConflict, "not_a_draft", "the message is not a draft")

// draftHidden mirrors draft_visible_to in SQL: a member's draft is seen only by its author.
func draftHidden(p principal, m store.GetMessageRow) bool {
	if !m.Draft || m.AuthorType != string(oas.AuthorTypeMember) {
		return false
	}
	viewer := p.memberRef()
	return viewer == nil || m.AuthorMemberID == nil || *m.AuthorMemberID != *viewer
}

// dispatchOutgoing hands a delivered outgoing message to e-mail (plan) or, for a member's reply in
// a chat that continues by e-mail, to continuity.
func (s *Server) dispatchOutgoing(ctx context.Context, q *store.Queries, events *eventBatch, p principal, c store.Conversation, plan *emailPlan, msg messageRow, now time.Time) (*store.ListMessageEmailsRow, error) {
	if msg.EmailDesignID != nil {
		if err := s.designMessage(ctx, q, p, c, plan, msg); err != nil {
			return nil, err
		}
	}
	if plan != nil {
		return s.queueEmail(ctx, q, events, plan, msg)
	}
	if err := s.scheduleAppPush(ctx, q, events, c); err != nil {
		return nil, err
	}
	if p.isKey() || c.ChannelID == nil {
		return nil, nil
	}
	ch, err := q.GetChannel(ctx, store.GetChannelParams{WorkspaceID: p.workspaceID, ID: *c.ChannelID})
	if err != nil {
		return nil, err
	}
	if emailsReplies(c, ch.Kind) {
		s.scheduleContinuity(events, c.WorkspaceID, c.ID, now)
	}
	return nil, nil
}

// lockDraft finds a message the caller can see, locks its conversation and the message, and
// refuses anything that is not a draft.
func lockDraft(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.Conversation, error) {
	m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return store.Conversation{}, errMessageGone
	}
	if err != nil {
		return store.Conversation{}, err
	}
	if draftHidden(p, m) {
		return store.Conversation{}, errMessageGone
	}
	c, err := visibleConversation(ctx, q, p, m.ConversationID, true)
	if err == errConversationGone {
		return c, errMessageGone
	}
	if err != nil {
		return c, err
	}
	lm, err := q.LockMessage(ctx, store.LockMessageParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return c, errMessageGone
	}
	if err != nil {
		return c, err
	}
	if !lm.Draft {
		return c, errNotADraft
	}
	if at, ok := ctx.Value(scheduledSendKey).(time.Time); ok && (lm.ScheduledAt == nil || !lm.ScheduledAt.Equal(at)) {
		return c, errScheduleStale
	}
	return c, nil
}

func (s *Server) UpdateMessage(ctx context.Context, req oas.UpdateMessageRequestObject) (oas.UpdateMessageResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	var sendAt time.Time
	if b.SendAt != nil {
		var err error
		if sendAt, err = s.checkSendAt(p, *b.SendAt); err != nil {
			return nil, err
		}
		if err := requireScope(p, oas.DraftsSend); err != nil {
			return nil, err
		}
	}
	var subject *string
	if b.Subject != nil {
		v, err := trimmed(*b.Subject, 1, 500, "subject")
		if err != nil {
			return nil, err
		}
		subject = &v
	}
	if b.Format != nil && !b.Format.Valid() {
		return nil, errFormatUnknown
	}
	var out oas.Message
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if b.To != nil {
			m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: req.MessageId})
			if store.IsNotFound(err) {
				return errMessageGone
			}
			if err != nil {
				return err
			}
			if err := shareLockConversationContact(ctx, q, p.workspaceID, m.ConversationID); err != nil {
				return err
			}
		}
		c, err := lockDraft(ctx, q, p, req.MessageId)
		if err != nil {
			return err
		}
		cur, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: req.MessageId})
		if err != nil {
			return err
		}
		composed, err := q.GetComposedDraft(ctx, store.GetComposedDraftParams{WorkspaceID: p.workspaceID, MessageID: cur.ID})
		isComposed := err == nil
		if err != nil && !store.IsNotFound(err) {
			return err
		}
		recomposed := b.Cc != nil || b.Bcc != nil || subject != nil || b.To != nil && isComposed
		if recomposed {
			if !isComposed {
				return errNotComposed
			}
			if composed, err = s.recompose(ctx, q, events, p, c, composed, b, subject); err != nil {
				return err
			}
		}
		body, html, format := cur.Body, cur.Html, cur.Format
		if b.Body != nil {
			body = *b.Body
		}
		forward := cur.Kind == string(oas.MessageKindForward)
		if b.Format != nil {
			if format = string(*b.Format); isMarkdown(format) {
				emailed, err := isEmailConversation(ctx, q, c)
				if err != nil {
					return err
				}
				if forward || !emailed {
					return errFormatNotEmailed
				}
			}
		}
		if isMarkdown(format) && b.Html.IsSpecified() && !b.Html.IsNull() {
			return errFormatWithHTML
		}
		if forward && b.Html.IsSpecified() && !b.Html.IsNull() {
			return errForwardNoteFormat
		}
		if b.FromAddress.IsSpecified() {
			if cur.Kind != string(oas.MessageKindMessage) || (cur.Direction != nil && *cur.Direction != string(oas.Out)) {
				return errFromNotEmailed
			}
			var kept *string
			if !b.FromAddress.IsNull() {
				v := string(b.FromAddress.MustGet())
				if kept, err = s.draftFrom(ctx, q, p, c, &v); err != nil {
					return err
				}
			}
			if err := q.SetDraftFrom(ctx, store.SetDraftFromParams{WorkspaceID: p.workspaceID, ID: cur.ID, DraftFrom: kept}); err != nil {
				return err
			}
		}
		if b.AiDraftId.IsSpecified() {
			var source *uuid.UUID
			if !b.AiDraftId.IsNull() {
				source = new(b.AiDraftId.MustGet())
			}
			if err := s.setDraftSource(ctx, q, c, cur, source); err != nil {
				return err
			}
		}
		if b.Html.IsSpecified() {
			html = nil
			if !b.Html.IsNull() {
				v := b.Html.MustGet()
				if len(v) > maxMessageHTMLBytes {
					return errValidation("html must be at most 256 KiB")
				}
				if clean := strings.TrimSpace(s.sanitize.Sanitize(v)); clean != "" {
					html = &clean
				}
			}
		}
		atts, err := messageAttachments(ctx, q, p.workspaceID, []uuid.UUID{cur.ID})
		if err != nil {
			return err
		}
		if len([]rune(body)) > maxMessageBodyRunes {
			return errValidation("body must be at most 65536 characters")
		}
		if strings.TrimSpace(body) == "" && len(atts[cur.ID]) == 0 && !forward {
			return errValidation("body is required unless files are attached")
		}
		designID, locale, designSet, err := draftDesign(b, cur.EmailDesignID, cur.EmailDesignLocale)
		if err != nil {
			return err
		}
		if isMarkdown(format) {
			if designID != nil {
				return errFormatWithDesign
			}
			if html, _, err = renderDraft(ctx, q, p.workspaceID, cur.ID, body, helpCardsOf(cur.HelpCards), atts[cur.ID]); err != nil {
				return err
			}
		} else if isMarkdown(cur.Format) {
			if !b.Html.IsSpecified() {
				html = nil
			}
			if err := setInline(ctx, q, p.workspaceID, cur.ID, atts[cur.ID], func(int) *string { return nil }); err != nil {
				return err
			}
		}
		if b.To != nil && !isComposed {
			if cur.Kind != string(oas.MessageKindMessage) {
				return errToNotEmailed
			}
			if len(*b.To) > 1 {
				return errOneTo
			}
			to, err := s.draftTo(ctx, q, c, copiesOf(b.To).one(), designID != nil)
			if err != nil {
				return err
			}
			if err := q.SetDraftTo(ctx, store.SetDraftToParams{WorkspaceID: p.workspaceID, ID: cur.ID, DraftTo: to}); err != nil {
				return err
			}
		} else if designID != nil && designSet && cur.DraftTo != nil && *cur.DraftTo != "" {
			if _, err := s.draftTo(ctx, q, c, cur.DraftTo, true); err != nil {
				return err
			}
		}
		if designID != nil {
			if forward || cur.Kind != string(oas.MessageKindMessage) {
				return errDesignNotEmailed
			}
			if html != nil {
				return errDesignWithHTML
			}
		}
		m, err := q.UpdateDraft(ctx, store.UpdateDraftParams{WorkspaceID: p.workspaceID, ID: cur.ID, Body: body, Html: html, Format: format})
		if err != nil {
			return err
		}
		if cur.AuthorAi {
			if err := q.MarkAiDraftEdited(ctx, store.MarkAiDraftEditedParams{WorkspaceID: p.workspaceID, MessageID: cur.ID, Now: s.now()}); err != nil {
				return err
			}
		}
		row := messageRow(m)
		if designSet && designID != nil {
			if _, err := usableDesign(ctx, q, c, *designID); err != nil {
				return err
			}
		}
		if designSet {
			if err := q.SetMessageDesign(ctx, store.SetMessageDesignParams{DesignID: designID, Locale: locale, WorkspaceID: p.workspaceID, ID: cur.ID}); err != nil {
				return err
			}
			g, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: cur.ID})
			if err != nil {
				return err
			}
			row = messageRow(g)
		}
		if designID != nil && (designSet || b.Body != nil || recomposed) {
			to, dc := "", c
			if isComposed {
				if len(composed.ToAddresses) > 1 || len(composed.CcAddresses) > 0 {
					return errDesignOneRecipient
				}
				if len(composed.ToAddresses) > 0 {
					to = composed.ToAddresses[0]
				}
				if dc, err = q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: p.workspaceID, ID: c.ID}); err != nil {
					return err
				}
			}
			if err := s.checkDraftDesign(ctx, q, dc, *designID, locale, to, row); err != nil {
				return err
			}
		}
		if b.SendAt != nil {
			if err := ownDraft(p, cur); err != nil {
				return err
			}
			if err := checkMailFiles(ctx, q, c, cur.ID); err != nil {
				return err
			}
			r, err := q.RescheduleDraft(ctx, store.RescheduleDraftParams{WorkspaceID: p.workspaceID, ID: cur.ID, SendAt: sendAt, MemberID: p.memberID})
			if err != nil {
				return err
			}
			row = messageRow(r)
			queueScheduledSend(events, p.workspaceID, cur.ID, sendAt)
		}
		out = messageBody(row, atts[cur.ID])
		events.conversation(realtime.DraftUpdated, c, out)
		if isComposed {
			out = withRecipients(out, p, composed.ToAddresses, composed.CcAddresses, composed.BccAddresses)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateMessage200JSONResponse(out), nil
}

func draftDesign(b *oas.MessageUpdate, id *uuid.UUID, locale *string) (*uuid.UUID, *string, bool, error) {
	set := b.DesignId.IsSpecified() || b.DesignLocale.IsSpecified()
	if b.DesignId.IsSpecified() {
		was := id
		id = nil
		if !b.DesignId.IsNull() {
			id = new(b.DesignId.MustGet())
		}
		if id == nil || was == nil || *was != *id {
			locale = nil
		}
	}
	if b.DesignLocale.IsSpecified() {
		locale = nil
		if !b.DesignLocale.IsNull() {
			tag, err := languageTag(b.DesignLocale.MustGet(), "design_locale")
			if err != nil {
				return nil, nil, false, err
			}
			locale = &tag
		}
	}
	if locale != nil && id == nil {
		return nil, nil, false, errValidation("design_locale goes with design_id")
	}
	return id, locale, set, nil
}

var (
	errNotComposed     = errValidation("cc, bcc and subject change only a new mail draft")
	errNotPrivateDraft = problem(http.StatusConflict, "not_a_private_draft", "to, cc, bcc and subject change only a member's own unsent new mail; a key's new mail keeps the recipients it was written with")
)

func emailStrings(in *[]oas.Email) []string {
	out := []string{}
	for _, e := range *in {
		out = append(out, string(e))
	}
	return out
}

func (s *Server) recompose(ctx context.Context, q *store.Queries, events *eventBatch, p principal, c store.Conversation, d store.ComposedMail, b *oas.MessageUpdate, subject *string) (store.ComposedMail, error) {
	if c.DraftOf == nil || p.isKey() || *c.DraftOf != p.memberID {
		return d, errNotPrivateDraft
	}
	to, cc, bcc := d.ToAddresses, d.CcAddresses, d.BccAddresses
	if b.To != nil {
		to = emailStrings(b.To)
	}
	if b.Cc != nil {
		cc = emailStrings(b.Cc)
	}
	if b.Bcc != nil {
		bcc = emailStrings(b.Bcc)
	}
	to, cc, bcc, err := s.composeRecipients(ctx, q, p.workspaceID, to, cc, bcc)
	if err != nil {
		return d, err
	}
	if len(to) == 0 {
		return d, errValidation("to needs at least one address")
	}
	firstChanged := len(d.ToAddresses) == 0 || d.ToAddresses[0] != to[0]
	subj := d.Subject
	if subject != nil {
		subj = *subject
	}
	if d, err = q.UpdateComposedDraft(ctx, store.UpdateComposedDraftParams{
		WorkspaceID: p.workspaceID, MessageID: d.MessageID, ToAddresses: to, CcAddresses: nonNil(cc), BccAddresses: nonNil(bcc), Subject: subj,
	}); err != nil {
		return d, err
	}
	now := s.now()
	contactID := c.ContactID
	if firstChanged {
		if contactID, err = contactByAddress(ctx, q, p.workspaceID, to[0], now); err != nil {
			return d, err
		}
	}
	if contactID == c.ContactID && subj == c.Subject {
		return d, nil
	}
	prev := c.ContactID
	if c, err = q.SetComposedConversation(ctx, store.SetComposedConversationParams{WorkspaceID: p.workspaceID, ID: c.ID, Subject: subj, ContactID: contactID, Now: now}); err != nil {
		return d, err
	}
	if prev != contactID {
		if _, err := q.DeleteDraftContact(ctx, store.DeleteDraftContactParams{WorkspaceID: p.workspaceID, ID: prev, Since: c.CreatedAt}); err != nil {
			return d, err
		}
	}
	body, err := oneConversation(ctx, q, c)
	if err != nil {
		return d, err
	}
	events.conversation(realtime.ConversationUpdated, c, body)
	return d, nil
}

func seesDraftBcc(p principal, m oas.Message) bool {
	if p.isKey() {
		return m.Author.ApiKeyId != nil && *m.Author.ApiKeyId == p.keyID
	}
	return !p.isGrant() || p.memberApp()
}

func withRecipients(m oas.Message, p principal, to, cc, bcc []string) oas.Message {
	if !m.Draft {
		return m
	}
	r := oas.DraftRecipients{To: emailList(to), Cc: emailList(cc), Bcc: []oas.Email{}}
	if seesDraftBcc(p, m) {
		r.Bcc = emailList(bcc)
	}
	m.Recipients = &r
	return m
}

func attachRecipients(ctx context.Context, q *store.Queries, p principal, msgs []oas.Message) (map[uuid.UUID]bool, error) {
	var ids []uuid.UUID
	for _, m := range msgs {
		if m.Draft {
			ids = append(ids, m.Id)
		}
	}
	out := map[uuid.UUID]bool{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.ListComposedMails(ctx, store.ListComposedMailsParams{WorkspaceID: p.workspaceID, MessageIds: ids})
	if err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]store.ComposedMail, len(rows))
	for _, r := range rows {
		byID[r.MessageID] = r
	}
	for i, m := range msgs {
		if d, ok := byID[m.Id]; ok {
			msgs[i] = withRecipients(m, p, d.ToAddresses, d.CcAddresses, d.BccAddresses)
			out[m.Id] = true
		}
	}
	return out, nil
}

func (s *Server) DeleteMessage(ctx context.Context, req oas.DeleteMessageRequestObject) (oas.DeleteMessageResponseObject, error) {
	p := principalFrom(ctx)
	var keys []string
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		c, err := lockDraft(ctx, q, p, req.MessageId)
		if err != nil {
			return err
		}
		if c.DraftOf != nil {
			keys, err = s.deleteDraftConversation(ctx, q, events, c)
			return err
		}
		m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: req.MessageId})
		if err != nil {
			return err
		}
		atts, err := q.ListAttachmentsOfMessage(ctx, store.ListAttachmentsOfMessageParams{WorkspaceID: p.workspaceID, MessageID: m.ID})
		if err != nil {
			return err
		}
		for _, a := range atts {
			keys = append(keys, a.StorageKey)
		}
		if m.AuthorAi {
			if err := q.MarkAiDraftDiscarded(ctx, store.MarkAiDraftDiscardedParams{WorkspaceID: p.workspaceID, MessageID: m.ID, Now: s.now()}); err != nil {
				return err
			}
		}
		if _, err := q.DeleteDraft(ctx, store.DeleteDraftParams{WorkspaceID: p.workspaceID, ID: m.ID}); err != nil {
			return err
		}
		events.conversation(realtime.DraftDeleted, c, messageBody(messageRow(m), atts))
		return nil
	})
	if err != nil {
		return nil, err
	}
	s.deleteObjects(ctx, keys)
	return oas.DeleteMessage204Response{}, nil
}

func (s *Server) deleteDraftConversation(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation) ([]string, error) {
	ids := []uuid.UUID{c.ID}
	exports, err := forgetConversations(ctx, q, c.WorkspaceID, ids)
	if err != nil {
		return nil, err
	}
	keys, err := q.ListConversationsStorageKeys(ctx, store.ListConversationsStorageKeysParams{WorkspaceID: c.WorkspaceID, Ids: ids})
	if err != nil {
		return nil, err
	}
	raw, err := q.ListConversationsRawKeys(ctx, store.ListConversationsRawKeysParams{WorkspaceID: c.WorkspaceID, Ids: ids})
	if err != nil {
		return nil, err
	}
	if _, err := q.DeleteConversations(ctx, store.DeleteConversationsParams{WorkspaceID: c.WorkspaceID, Ids: ids}); err != nil {
		return nil, err
	}
	events.addFor(realtime.ConversationDeleted, &c.InboxID, &c.ID, c.DraftOf, oas.ConversationDeleted{Id: c.ID, InboxId: c.InboxID, ContactId: c.ContactID})
	return append(append(keys, raw...), exports...), nil
}

func (s *Server) SendMessage(ctx context.Context, req oas.SendMessageRequestObject) (oas.SendMessageResponseObject, error) {
	p := principalFrom(ctx)
	if !mayDeliver(p) {
		return nil, deliveryRefused(p)
	}
	var to, cc, bcc copyList
	var from *string
	var macroID *uuid.UUID
	var then *oas.ConversationUpdate
	if req.Body != nil {
		to, cc, bcc = copiesOf(req.Body.To), copiesOf(req.Body.Cc), copiesOf(req.Body.Bcc)
		from = (*string)(req.Body.FromAddress)
		macroID, then = req.Body.MacroId, req.Body.Then
	}
	if to.set && len(to.addrs) != 1 {
		return nil, errOneTo
	}
	changes := macroID != nil || then != nil
	if changes {
		if req.Body.SendAt != nil {
			return nil, errValidation("macro_id and then are applied when a message is sent, not when it is scheduled")
		}
		if err := requireScope(p, oas.ConversationsWrite); err != nil {
			return nil, err
		}
	}
	if req.Body != nil && req.Body.SendAt != nil {
		return s.scheduleDraft(ctx, p, req.MessageId, *req.Body.SendAt, to, cc, bcc, from)
	}
	if m, err := s.st.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: req.MessageId}); err == nil && m.Kind == string(oas.MessageKindForward) {
		if from != nil {
			return nil, errValidation("a forward goes from the channel's address and takes no from_address")
		}
		if changes {
			return nil, errValidation("a forward takes neither macro_id nor then")
		}
		return s.sendForwardDraft(ctx, p, req)
	}
	var out oas.Message
	var inbox uuid.UUID
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := keepAccessForFollows(ctx, q, p, nil); err != nil {
			return err
		}
		if err := lockThenTeam(ctx, q, p.workspaceID, then); err != nil {
			return err
		}
		if err := holdDraftArticles(ctx, q, p.workspaceID, req.MessageId); err != nil {
			return err
		}
		c, err := lockDraft(ctx, q, p, req.MessageId)
		if err != nil {
			return err
		}
		inbox = c.InboxID
		cur, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: req.MessageId})
		if err != nil {
			return err
		}
		if err := checkMailFiles(ctx, q, c, cur.ID); err != nil {
			return err
		}
		if err := draftCardsGo(ctx, q, cur); err != nil {
			return err
		}
		var source *store.GetMessageRow
		if cur.AiDraftID != nil {
			d, err := waitingAIDraft(ctx, q, c, *cur.AiDraftID, true)
			_, scheduled := ctx.Value(scheduledSendKey).(time.Time)
			switch {
			case err == nil:
				source = &d
			case errors.Is(err, errAIDraftGone) && scheduled:
				// Nobody is there to decide: what the member scheduled goes as their own reply.
			default:
				return err
			}
		}
		named := to.one()
		if named == nil && cur.DraftTo != nil {
			if named = cur.DraftTo; *named == "" {
				return errComposeNoRecipient
			}
		}
		macro, err := macroToApply(ctx, q, p, macroID, c)
		if err != nil {
			return err
		}
		from, stored := from, false
		if from == nil {
			if from, err = q.GetDraftFrom(ctx, store.GetDraftFromParams{WorkspaceID: p.workspaceID, ID: req.MessageId}); err != nil {
				return err
			}
			if from != nil {
				stored = true
				ok, err := s.storedFromApplies(ctx, q, p, c, *from)
				if err != nil {
					return err
				}
				if !ok {
					from = nil
				}
			}
		}
		var plan *emailPlan
		composed, err := q.GetComposedDraft(ctx, store.GetComposedDraftParams{WorkspaceID: p.workspaceID, MessageID: req.MessageId})
		isComposed := err == nil
		switch {
		case isComposed && to.set:
			return errComposedTo
		case isComposed:
			plan, err = s.composedDraftPlan(ctx, q, p, c, composed, cc, bcc, from)
		case store.IsNotFound(err):
			plan, err = s.planEmailFrom(ctx, q, p, c, from, named)
		}
		if err != nil {
			return err
		}
		if isComposed {
			if err := s.takeComposeRecipients(ctx, q, p, len(plan.toAll)+len(plan.cc)+len(plan.bcc)); err != nil {
				return err
			}
			if err := addComposedRecipients(ctx, q, events, c, plan, s.now()); err != nil {
				return err
			}
		} else if plan != nil {
			if err := s.setCopies(ctx, q, c, plan, cc, bcc); err != nil {
				return err
			}
		} else if named != nil {
			return errToNotEmailed
		} else if cc.set || bcc.set {
			return errCopiesNotEmailed
		}
		if plan == nil && from != nil && !stored {
			return errFromNotEmailed
		}
		if err := markdownGoes(ctx, q, c, cur); err != nil {
			return err
		}
		now := s.now()
		arg := store.SendDraftParams{WorkspaceID: p.workspaceID, ID: req.MessageId, Now: now, SentVia: p.viaClient(), FromAiDraft: source != nil}
		if p.isKey() {
			arg.SentByApiKeyID = &p.keyID
		} else {
			arg.SentByMemberID = &p.memberID
		}
		if plan != nil {
			queued := deliveryQueued
			arg.DeliveryState = &queued
		}
		if cur.AuthorAi && plan != nil && arg.SentByMemberID != nil {
			r, err := s.messageSignature(ctx, q, p, c.InboxID)
			if err != nil {
				return err
			}
			if r.html != "" {
				arg.SignatureHtml, arg.SignatureText = &r.html, &r.text
			}
		}
		sent, err := q.SendDraft(ctx, arg)
		if err != nil {
			return err
		}
		msg := messageRow(sent)
		if c, err = revealDraftConversation(ctx, q, events, c); err != nil {
			return err
		}
		if c, err = s.clearAutomatic(ctx, q, events, c, now); err != nil {
			return err
		}
		if c, err = s.clearSnoozeReturned(ctx, q, events, c, now); err != nil {
			return err
		}
		if c, _, err = s.leaveHandling(ctx, q, events, p, c, aiLeaving{}); err != nil {
			return err
		}
		summary, err := s.dispatchOutgoing(ctx, q, events, p, c, plan, msg, now)
		if err != nil {
			return err
		}
		if err := keepCopiesAsParticipants(ctx, q, events, c, plan, now); err != nil {
			return err
		}
		atts, err := q.ListAttachmentsOfMessage(ctx, store.ListAttachmentsOfMessageParams{WorkspaceID: p.workspaceID, MessageID: msg.ID})
		if err != nil {
			return err
		}
		var total int64
		for _, a := range atts {
			total += a.SizeBytes
		}
		if err := q.TouchConversation(ctx, store.TouchConversationParams{WorkspaceID: p.workspaceID, ID: c.ID, Now: now, IsMessage: true}); err != nil {
			return err
		}
		if err := s.addUsage(ctx, q, p.workspaceID, 0, 1, total); err != nil {
			return err
		}
		if err := s.followBySettings(ctx, q, events, p, c.ID, nil, now); err != nil {
			return err
		}
		out = withEmail(messageBody(msg, atts), summary)
		events.conversation(realtime.MessageCreated, c, out)
		if source != nil {
			cards := helpCardsOf(cur.HelpCards)
			if err := s.useAIDraft(ctx, q, events, c, *source, msg.ID, withoutHelpCards(cur.Body, cards), withoutHelpCards(msg.Body, cards)); err != nil {
				return err
			}
		}
		out = withBcc(out, summary)
		if !p.isKey() {
			if _, err := s.moveReadCursor(ctx, q, events, p.workspaceID, p.memberID, c, msg.ID, msg.CreatedAt); err != nil {
				return err
			}
		}
		return s.applyAfterMessage(ctx, q, events, p, c, macro, then, now)
	})
	if err != nil {
		return nil, err
	}
	if out.Cards != nil {
		s.countHelpSent(ctx, p.workspaceID, inbox, *out.Cards)
	}
	return oas.SendMessage200JSONResponse(out), nil
}

func (s *Server) ListDrafts(ctx context.Context, req oas.ListDraftsRequestObject) (oas.ListDraftsResponseObject, error) {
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
	var kind *string
	if prm.Author != nil {
		if !prm.Author.Valid() {
			return nil, errValidation("author must be bot, ai, assistant or member")
		}
		k := string(*prm.Author)
		kind = &k
	}
	if prm.InboxId != nil {
		if _, err := visibleInbox(ctx, s.st.Queries, p, *prm.InboxId); err != nil {
			return nil, err
		}
	}
	mine := prm.Mine != nil && *prm.Mine
	rows, err := s.st.ListDrafts(ctx, store.ListDraftsParams{
		WorkspaceID: p.workspaceID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), ViewerMemberID: p.memberRef(),
		InboxID: prm.InboxId, ConversationID: prm.ConversationId, Mine: mine, Scheduled: prm.Scheduled,
		AuthorKind: kind, CursorAt: at, CursorID: cid, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	total, err := s.st.CountDrafts(ctx, store.CountDraftsParams{
		WorkspaceID: p.workspaceID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), ViewerMemberID: p.memberRef(),
		InboxID: prm.InboxId, ConversationID: prm.ConversationId, Mine: mine, Scheduled: prm.Scheduled, AuthorKind: kind,
	})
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
	convIDs := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i], convIDs[i] = r.ID, r.ConversationID
	}
	atts, err := messageAttachments(ctx, s.st.Queries, p.workspaceID, ids)
	if err != nil {
		return nil, err
	}
	convs, err := s.conversationSummaries(ctx, p.workspaceID, convIDs)
	if err != nil {
		return nil, err
	}
	waiting, err := s.st.WaitingConversationsPlanned(ctx, store.WaitingConversationsParams{WorkspaceID: p.workspaceID, Ids: convIDs, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), ViewerMemberID: p.memberRef()})
	if err != nil {
		return nil, err
	}
	for _, w := range waiting {
		if c, ok := convs[w.ID]; ok {
			c.WaitingSince = &w.Since
			convs[w.ID] = c
		}
	}
	items := make([]oas.DraftItem, len(rows))
	msgs := make([]oas.Message, len(rows))
	for i, r := range rows {
		msgs[i] = messageBody(messageRow(r), atts[r.ID])
	}
	composed, err := attachRecipients(ctx, s.st.Queries, p, msgs)
	if err != nil {
		return nil, err
	}
	for i, r := range rows {
		items[i] = oas.DraftItem{Draft: msgs[i], Conversation: convs[r.ConversationID], Composed: composed[r.ID]}
	}
	return oas.ListDrafts200JSONResponse{Items: items, NextCursor: next, Total: total}, nil
}
