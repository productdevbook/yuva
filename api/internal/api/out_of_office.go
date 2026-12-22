package api

import (
	"context"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxOutOfOfficeSubject = 200
	maxOutOfOfficeBody    = 5000
)

// personalMailbox is a personal mailbox whose content the caller reads; a shared inbox answers 409.
func personalMailbox(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.Inbox, error) {
	in, err := visibleInbox(ctx, q, p, id)
	if err == nil && !in.Personal {
		return in, errPersonalMailbox("only a personal mailbox has an out-of-office message")
	}
	return in, err
}

func outOfOfficeBody(o store.MailboxOutOfOffice) oas.OutOfOffice {
	return oas.OutOfOffice{Enabled: o.Enabled, StartsAt: &o.StartsAt, EndsAt: &o.EndsAt, Subject: nonEmpty(o.Subject), Body: o.Body, UpdatedAt: &o.UpdatedAt}
}

func (s *Server) GetOutOfOffice(ctx context.Context, req oas.GetOutOfOfficeRequestObject) (oas.GetOutOfOfficeResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := personalMailbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	}
	o, err := s.st.GetOutOfOffice(ctx, store.GetOutOfOfficeParams{WorkspaceID: p.workspaceID, InboxID: req.InboxId})
	if store.IsNotFound(err) {
		return oas.GetOutOfOffice200JSONResponse{}, nil
	}
	if err != nil {
		return nil, err
	}
	return oas.GetOutOfOffice200JSONResponse(outOfOfficeBody(o)), nil
}

func (s *Server) SetOutOfOffice(ctx context.Context, req oas.SetOutOfOfficeRequestObject) (oas.SetOutOfOfficeResponseObject, error) {
	p, b := principalFrom(ctx), req.Body
	if _, err := personalMailbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	}
	if err := requireWrite(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	}
	body, err := trimmed(b.Body, 0, maxOutOfOfficeBody, "body")
	if err != nil {
		return nil, err
	}
	subject := ""
	if b.Subject != nil {
		if subject, err = trimmed(strings.Join(strings.Fields(*b.Subject), " "), 0, maxOutOfOfficeSubject, "subject"); err != nil {
			return nil, err
		}
	}
	now := s.now()
	switch {
	case b.StartsAt.IsZero() || b.EndsAt.IsZero():
		return nil, errValidation("starts_at and ends_at are required")
	case !b.EndsAt.After(b.StartsAt):
		return nil, errValidation("ends_at must be after starts_at")
	case b.Enabled && !b.EndsAt.After(now):
		return nil, errValidation("ends_at must be in the future")
	case b.Enabled && body == "":
		return nil, errValidation("body is required when the message is enabled")
	}
	var out store.MailboxOutOfOffice
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		in, err := q.LockInbox(ctx, store.LockInboxParams{WorkspaceID: p.workspaceID, ID: req.InboxId})
		if store.IsNotFound(err) {
			return errInboxGone
		}
		if err != nil {
			return err
		}
		if _, err := writableInbox(ctx, q, p, in.ID); err != nil {
			return err
		}
		if out, err = q.SetOutOfOffice(ctx, store.SetOutOfOfficeParams{
			WorkspaceID: p.workspaceID, InboxID: in.ID, Enabled: b.Enabled, StartsAt: b.StartsAt, EndsAt: b.EndsAt, Subject: subject, Body: body, Now: now,
		}); err != nil {
			return err
		}
		inbox, err := memberInbox(ctx, q, in)
		if err != nil {
			return err
		}
		events.add(realtime.InboxUpdated, &in.ID, nil, inbox)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.SetOutOfOffice200JSONResponse(outOfOfficeBody(out)), nil
}

// namesMailbox reports whether To or Cc names one of the mailbox's addresses, so that mail that only
// reached it through a list, an alias or Bcc is not answered.
func namesMailbox(ch store.FindEmailChannelByAddressRow, recipient string, m *email.Message) bool {
	ours := channelAddress(ch, recipient)
	return slices.ContainsFunc(slices.Concat(m.To, m.Cc), func(a email.Address) bool { return ours(a.Email) })
}

// channelAddress tells the channel's addresses, tagged or not, and the one the mail came to from all others.
func channelAddress(ch store.FindEmailChannelByAddressRow, recipient string) func(string) bool {
	own := []string{recipient, ch.Address}
	if ch.FromAddress != nil {
		own = append(own, *ch.FromAddress)
	}
	return func(addr string) bool {
		return addr != "" && (slices.Contains(own, addr) || slices.Contains(own, untagged(addr)))
	}
}

func untagged(addr string) string {
	local, domain, _ := strings.Cut(addr, "@")
	local, _, _ = strings.Cut(local, "+")
	return local + "@" + domain
}

// awayReply answers a person's mail with the mailbox's out-of-office message, once per sender and
// absence. It goes to the address the mail came from, which the caller knows passed DMARC, whoever
// the conversation's contact is.
func (s *Server) awayReply(ctx context.Context, q *store.Queries, events *eventBatch, ch store.FindEmailChannelByAddressRow, c store.Conversation, recipient string, m *email.Message, inbound store.CreateMessageEmailParams, senderID uuid.UUID, now time.Time) error {
	o, err := q.RunningOutOfOffice(ctx, store.RunningOutOfOfficeParams{WorkspaceID: c.WorkspaceID, InboxID: ch.InboxID, Now: now})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	if m.FromList() || !namesMailbox(ch, recipient, m) {
		return nil
	}
	channel, err := q.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: c.WorkspaceID, ChannelID: ch.ChannelID})
	if err != nil {
		return err
	}
	from, err := sendingAddress(channel, c)
	if channel.SmtpHost == "" || err != nil {
		return nil
	}
	if bounced, err := q.IsEmailSuppressed(ctx, store.IsEmailSuppressedParams{WorkspaceID: c.WorkspaceID, Email: inbound.FromAddress}); err != nil || bounced {
		return err
	}
	if n, err := q.ClaimOutOfOfficeReply(ctx, store.ClaimOutOfOfficeReplyParams{
		WorkspaceID: c.WorkspaceID, ContactID: senderID, InboxID: ch.InboxID, Now: now, AbsenceStartsAt: o.StartsAt,
	}); err != nil || n == 0 {
		return err
	}
	plan, err := s.emailPlanFor(ctx, q, c, channel, inbound.FromAddress, from)
	if err != nil {
		return err
	}
	plan.subject = o.Subject
	if plan.subject == "" {
		plan.subject = greetingSubject(inbound.Subject)
	}
	if plan.subject == "" {
		plan.subject = plan.from.Name
	}
	plan.inReplyTo = &inbound.HeaderMessageID
	plan.references = email.TrimReferences(append(slices.Clone(inbound.ReferencesIds), inbound.HeaderMessageID))
	return s.sendAutomatic(ctx, q, events, plan, c, newID(), o.Body, now)
}
