package api

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	channelFailingAfter    = 15 * time.Minute
	channelFailingAttempts = 3
)

// channelFailing reports a channel whose support SMTP account failed channelFailingAttempts times
// in a row over at least channelFailingAfter.
func channelFailing(e store.EmailChannel) bool {
	return e.SendFailures >= channelFailingAttempts && e.FailingSince != nil && e.LastSendErrorAt != nil &&
		e.LastSendErrorAt.Sub(*e.FailingSince) >= channelFailingAfter
}

func channelSendingBody(e store.EmailChannel) *oas.ChannelSending {
	if !channelFailing(e) {
		return &oas.ChannelSending{State: oas.ChannelSendingOk}
	}
	return &oas.ChannelSending{
		State: oas.ChannelSendingFailing, FailingSince: e.FailingSince, LastError: e.LastSendError, LastErrorAt: e.LastSendErrorAt,
	}
}

// noteSend records the outcome of a send through ch's support SMTP account. A server's answer may name
// the customer, so of its addresses only senders and the channel's are kept whole. Its own failure is
// only logged: returning it would send a delivered mail again.
func (s *Server) noteSend(ctx context.Context, ch store.EmailChannel, sendErr error, senders ...string) {
	if sendErr != nil && (!email.IsAccountError(sendErr) || ctx.Err() != nil) {
		return
	}
	if err := s.recordSend(ctx, ch, sendErr, senders); err != nil {
		s.log.WarnContext(ctx, "channel sending state", slog.String("channel_id", ch.ChannelID.String()), slog.Any("error", err))
	}
}

func (s *Server) recordSend(ctx context.Context, ch store.EmailChannel, sendErr error, senders []string) error {
	if sendErr == nil && ch.SendFailures == 0 {
		// ch was read before the send; another mail may have failed since.
		cur, err := s.st.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: ch.WorkspaceID, ChannelID: ch.ChannelID})
		if store.IsNotFound(err) || (err == nil && cur.SendFailures == 0) {
			return nil
		}
		if err != nil {
			return err
		}
	}
	return s.inTx(ctx, ch.WorkspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := q.LockEmailChannel(ctx, store.LockEmailChannelParams{WorkspaceID: ch.WorkspaceID, ChannelID: ch.ChannelID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if !sameSMTP(cur, ch) {
			return nil
		}
		if sendErr == nil {
			return clearSendFailures(ctx, q, events, cur)
		}
		next := cur
		at := s.now().Truncate(time.Microsecond)
		if cur.SendFailures == 0 || cur.FailingSince == nil {
			next.FailingSince = &at
		}
		if cur.LastSendErrorAt != nil && cur.LastSendErrorAt.After(at) {
			at = *cur.LastSendErrorAt
		}
		next.SendFailures++
		next.LastSendErrorAt = &at
		reason := mail.RedactAddressesExcept(sendErr.Error(), append([]string{cur.Address}, senders...)...)
		if err := q.SetEmailChannelSendFailure(ctx, store.SetEmailChannelSendFailureParams{
			WorkspaceID: cur.WorkspaceID, ChannelID: cur.ChannelID, SendFailures: next.SendFailures, FailingSince: *next.FailingSince,
			LastSendError: truncateRunes(reason, maxDeliveryError), LastSendErrorAt: at,
		}); err != nil {
			return err
		}
		if channelFailing(cur) || !channelFailing(next) {
			return nil
		}
		events.job(ChannelFailingArgs{WorkspaceID: cur.WorkspaceID, ChannelID: cur.ChannelID}, nil)
		return sendingStateChanged(ctx, q, events, cur)
	})
}

func sameSMTP(a, b store.EmailChannel) bool {
	return a.SmtpHost == b.SmtpHost && a.SmtpPort == b.SmtpPort && a.SmtpUsername == b.SmtpUsername && a.SmtpTls == b.SmtpTls &&
		string(a.SmtpPassword) == string(b.SmtpPassword)
}

// clearSendFailures starts e, read under its lock, afresh after a delivered mail or a change of its
// SMTP account.
func clearSendFailures(ctx context.Context, q *store.Queries, events *eventBatch, e store.EmailChannel) error {
	if e.SendFailures == 0 {
		return nil
	}
	if err := q.ClearEmailChannelSendFailures(ctx, store.ClearEmailChannelSendFailuresParams{WorkspaceID: e.WorkspaceID, ChannelID: e.ChannelID}); err != nil {
		return err
	}
	if !channelFailing(e) {
		return nil
	}
	return sendingStateChanged(ctx, q, events, e)
}

func sendingStateChanged(ctx context.Context, q *store.Queries, events *eventBatch, e store.EmailChannel) error {
	c, err := q.GetChannel(ctx, store.GetChannelParams{WorkspaceID: e.WorkspaceID, ID: e.ChannelID})
	if err != nil {
		return err
	}
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: e.WorkspaceID, ID: c.InboxID})
	if err != nil {
		return err
	}
	body, err := memberInbox(ctx, q, in)
	if err != nil {
		return err
	}
	events.add(realtime.InboxUpdated, &in.ID, nil, body)
	return nil
}

// ChannelFailingArgs mails the owners and admins, or a personal mailbox's owner, that a channel
// stopped sending.
type ChannelFailingArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ChannelID   uuid.UUID `json:"channel_id"`
}

func (ChannelFailingArgs) Kind() string { return "channel_failing" }

type channelFailingWorker struct {
	river.WorkerDefaults[ChannelFailingArgs]
	s *Server
}

func (w *channelFailingWorker) Work(ctx context.Context, job *river.Job[ChannelFailingArgs]) error {
	return w.s.NotifyChannelFailing(ctx, job.Args)
}

// NotifyChannelFailing sends the mail once per incident, and none when the channel recovered first.
func (s *Server) NotifyChannelFailing(ctx context.Context, a ChannelFailingArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return err
	}
	e, err := s.st.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: ws, ChannelID: a.ChannelID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil || !channelFailing(e) || e.FailingNotifiedAt != nil {
		return err
	}
	c, err := s.st.GetChannel(ctx, store.GetChannelParams{WorkspaceID: ws, ID: a.ChannelID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: c.InboxID})
	if err != nil {
		return err
	}
	to, err := s.st.ListInboxManagerAddresses(ctx, store.ListInboxManagerAddressesParams{WorkspaceID: ws, InboxID: in.ID})
	if err != nil || len(to) == 0 {
		return err
	}
	loc, err := time.LoadLocation(in.Timezone)
	if err != nil {
		loc = time.UTC
	}
	data := map[string]any{
		"Inbox": in.Name, "Channel": c.Name, "Address": e.Address, "Since": e.FailingSince.In(loc).Format("2006-01-02 15:04 MST"),
		"Error": oneLine(deref(e.LastSendError)),
		"URL":   s.auth.PublicURL + "/settings/inboxes/" + in.ID.String() + "/channels/" + c.ID.String() + "?workspace=" + ws.String(),
	}
	msgs := make([]mail.Message, len(to))
	for i, r := range to {
		if msgs[i], err = mail.Render("channel_failing", r.Locale, data); err != nil {
			return err
		}
		msgs[i].To = r.Email
	}
	n, err := s.st.ClaimChannelFailingNotice(ctx, store.ClaimChannelFailingNoticeParams{WorkspaceID: ws, ChannelID: e.ChannelID, FailingSince: *e.FailingSince, Now: s.now()})
	if err != nil || n == 0 {
		return err
	}
	for _, m := range msgs {
		s.sendMail(ctx, m)
	}
	return nil
}

// WebhookDisabledArgs mails the owners and admins that Yuva disabled a webhook endpoint.
type WebhookDisabledArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	EndpointID  uuid.UUID `json:"endpoint_id"`
}

func (WebhookDisabledArgs) Kind() string { return "webhook_disabled" }

type webhookDisabledWorker struct {
	river.WorkerDefaults[WebhookDisabledArgs]
	s *Server
}

func (w *webhookDisabledWorker) Work(ctx context.Context, job *river.Job[WebhookDisabledArgs]) error {
	return w.s.NotifyWebhookDisabled(ctx, job.Args)
}

// NotifyWebhookDisabled sends the mail once each time Yuva disables the endpoint, and none when it
// was enabled again first.
func (s *Server) NotifyWebhookDisabled(ctx context.Context, a WebhookDisabledArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return err
	}
	e, err := s.st.GetWebhookEndpoint(ctx, store.GetWebhookEndpointParams{WorkspaceID: ws, ID: a.EndpointID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil || e.Enabled || e.DisabledAt == nil || e.DisabledNotifiedAt != nil {
		return err
	}
	w, err := s.st.GetWorkspace(ctx, ws)
	if err != nil {
		return err
	}
	to, err := s.st.ListManagerAddresses(ctx, ws)
	if err != nil {
		return err
	}
	data := map[string]any{
		"Workspace": w.Name, "Host": urlHost(e.Url), "Reason": oneLine(deref(e.DisabledReason)),
		"URL": s.auth.PublicURL + "/settings/webhooks/" + e.ID.String() + "?workspace=" + ws.String(),
	}
	msgs := make([]mail.Message, len(to))
	for i, r := range to {
		if msgs[i], err = mail.Render("webhook_disabled", r.Locale, data); err != nil {
			return err
		}
		msgs[i].To = r.Email
	}
	n, err := s.st.ClaimWebhookDisabledNotice(ctx, store.ClaimWebhookDisabledNoticeParams{WorkspaceID: ws, ID: e.ID, DisabledAt: *e.DisabledAt, Now: s.now()})
	if err != nil || n == 0 {
		return err
	}
	for _, m := range msgs {
		s.sendMail(ctx, m)
	}
	return nil
}
