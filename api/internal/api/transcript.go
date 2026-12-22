package api

import (
	"context"
	"crypto/sha256"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	transcriptMessages = 200
	transcriptMaxBytes = 1 << 20
	transcriptAttempts = 8
	transcriptTime     = "2006-01-02 15:04"
)

var (
	limitTranscriptPerHour = limit{3, time.Hour}
	limitTranscriptPerDay  = limit{3, 24 * time.Hour}
	limitTranscriptContact = limit{5, 24 * time.Hour}

	errTranscriptsOff        = problem(http.StatusForbidden, "forbidden", "transcripts are off")
	errTranscriptNoChannel   = problem(http.StatusConflict, "no_email_channel", "the inbox has no e-mail channel that can send")
	errTranscriptNoAddress   = problem(http.StatusConflict, "no_contact_address", "the contact has no e-mail address")
	errTranscriptSuppressed  = problem(http.StatusConflict, "suppressed", "mail to this address bounced or was reported as spam")
	errTranscriptEmpty       = problem(http.StatusConflict, "transcript_empty", "there is nothing to send yet")
	errTranscriptNotContacts = errValidation("to must be one of the contact's addresses")

	errJustConfirmed = errors.New("the address was confirmed meanwhile")
)

func (s *Server) SendConversationTranscript(ctx context.Context, req oas.SendConversationTranscriptRequestObject) (oas.SendConversationTranscriptResponseObject, error) {
	p := principalFrom(ctx)
	for _, scope := range []oas.ApiKeyScope{oas.ConversationsRead, oas.MessagesWrite} {
		if err := requireScope(p, scope); err != nil {
			return nil, err
		}
	}
	if !mayDeliver(p) {
		return nil, deliveryRefused(p)
	}
	var to string
	if req.Body != nil && req.Body.To != nil {
		var err error
		if to, err = normalizeEmail(*req.Body.To); err != nil {
			return nil, err
		}
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		c, err := visibleConversation(ctx, q, p, req.ConversationId, true)
		if err != nil {
			return err
		}
		if to == "" {
			if to, err = contactAddress(ctx, q, c); err != nil {
				return err
			}
		} else if own, err := contactAddresses(ctx, q, c); err != nil {
			return err
		} else if !slices.Contains(own, to) {
			return errTranscriptNotContacts
		}
		author, member, key := authorFor(p)
		msg := store.CreateMessageParams{AuthorType: author, AuthorMemberID: member, AuthorApiKeyID: key, Via: p.viaClient(), Rule: p.ruleJSON()}
		if err := s.queueTranscript(ctx, q, events, c, to, msg); err != nil {
			return err
		}
		if err := s.rateLimitTx(ctx, q, rateCheck{"transcript:member:" + c.ID.String(), limitTranscriptPerHour}); err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditConversationTranscriptSent, oas.AuditTargetConversation, c.ID, auditDetails{"inbox_id": c.InboxID})
	})
	if err != nil {
		return nil, err
	}
	return oas.SendConversationTranscript202JSONResponse{To: oas.Email(to)}, nil
}

func (s *Server) SendClientTranscript(ctx context.Context, req oas.SendClientTranscriptRequestObject) (oas.SendClientTranscriptResponseObject, error) {
	cp := contactFrom(ctx)
	if len(cp.chat.AllowedOrigins) == 0 || !cp.chat.Transcript {
		return nil, errTranscriptsOff
	}
	if err := s.rateLimit(ctx, s.writeChecks(ctx, cp)...); err != nil {
		return nil, err
	}
	var given string
	if req.Body != nil && req.Body.Email != nil {
		var err error
		if given, err = normalizeEmail(*req.Body.Email); err != nil {
			return nil, err
		}
	}
	var confirm *typedConfirmation
	var state oas.ClientTranscriptState
	ask := func(q *store.Queries, events *eventBatch) error {
		state = oas.ClientTranscriptSent
		if err := q.ShareLockSpamSender(ctx, store.ShareLockSpamSenderParams{WorkspaceID: cp.workspaceID, ContactID: cp.contactID}); err != nil {
			return err
		}
		c, err := clientConversation(ctx, q, cp, req.ConversationId, false)
		if err != nil {
			return err
		}
		to := given
		if to == "" {
			if to, err = contactAddress(ctx, q, c); err != nil {
				return err
			}
		} else if own, err := contactAddresses(ctx, q, c); err != nil {
			return err
		} else if !slices.Contains(own, to) {
			state = oas.ClientTranscriptConfirmEmail
		}
		// Only one of the two is locked here: a message locks its conversation and then its author.
		if state == oas.ClientTranscriptSent {
			if c, err = clientConversation(ctx, q, cp, req.ConversationId, true); err != nil {
				return err
			}
			err = s.queueTranscript(ctx, q, events, c, to, contactEvent(c.ContactID))
		} else {
			confirm, err = s.confirmForTranscript(ctx, q, events, cp, c, to)
		}
		if err != nil {
			return err
		}
		return s.rateLimitTx(ctx, q, rateCheck{"transcript:conversation:" + c.ID.String(), limitTranscriptPerDay},
			rateCheck{"transcript:contact:" + cp.contactID.String(), limitTranscriptContact})
	}
	err := s.inTx(ctx, cp.workspaceID, ask)
	if errors.Is(err, errJustConfirmed) {
		err = s.inTx(ctx, cp.workspaceID, ask)
	}
	if err != nil {
		return nil, err
	}
	if _, err := s.sendTypedConfirmation(ctx, confirm); err != nil {
		return nil, err
	}
	return oas.SendClientTranscript202JSONResponse{State: state}, nil
}

func contactEvent(contact uuid.UUID) store.CreateMessageParams {
	return store.CreateMessageParams{AuthorType: string(oas.AuthorTypeContact), AuthorContactID: &contact}
}

// confirmForTranscript keeps an address the visitor typed and links its confirmation to c. Nothing
// tells whether the address is another contact's or suppressed: the answer is the same.
func (s *Server) confirmForTranscript(ctx context.Context, q *store.Queries, events *eventBatch, cp contactPrincipal, c store.Conversation, addr string) (*typedConfirmation, error) {
	if _, err := transcriptChannel(ctx, q, c); err != nil {
		return nil, err
	}
	if err := s.transcriptHasMessages(ctx, q, c); err != nil {
		return nil, err
	}
	if _, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: cp.workspaceID, ID: cp.contactID}); err != nil {
		return nil, err
	}
	if own, err := contactAddresses(ctx, q, c); err != nil {
		return nil, err
	} else if slices.Contains(own, addr) {
		return nil, errJustConfirmed
	}
	now := s.now()
	row, err := q.SetContactTypedEmail(ctx, store.SetContactTypedEmailParams{WorkspaceID: cp.workspaceID, ID: cp.contactID, TypedEmail: &addr, Now: now})
	if err != nil {
		return nil, err
	}
	confirm, err := s.confirmTypedEmail(ctx, q, cp, addr)
	if err != nil {
		return nil, err
	}
	if err := q.SetConfirmationTranscript(ctx, store.SetConfirmationTranscriptParams{
		WorkspaceID: cp.workspaceID, ContactID: cp.contactID, Email: addr, ConversationID: c.ID, Now: now,
	}); err != nil {
		return nil, err
	}
	body, err := s.contactBody(ctx, q, cp.workspaceID, allInboxScope, contactRow(row))
	if err != nil {
		return nil, err
	}
	events.add(realtime.ContactUpdated, nil, nil, body)
	return confirm, nil
}

// queueConfirmedTranscripts queues the transcripts that waited for the address of a confirmation. A job
// each, because the confirmation holds the contact, which a message locks after its conversation.
func queueConfirmedTranscripts(ctx context.Context, q *store.Queries, events *eventBatch, ws, confirmation uuid.UUID, asked []uuid.UUID) error {
	for _, id := range asked {
		to, merged, err := mergedInto(ctx, q, ws, id)
		if err != nil {
			return err
		}
		if merged {
			id = to
		}
		events.jobOnce(ConfirmedTranscriptArgs{WorkspaceID: ws, ConfirmationID: confirmation, ConversationID: id}, nil)
	}
	return nil
}

// ConfirmedTranscriptArgs names a conversation whose transcript waited for an address and the
// confirmation that holds the address.
type ConfirmedTranscriptArgs struct {
	WorkspaceID    uuid.UUID `json:"workspace_id"`
	ConfirmationID uuid.UUID `json:"confirmation_id"`
	ConversationID uuid.UUID `json:"conversation_id"`
}

func (ConfirmedTranscriptArgs) Kind() string { return "confirmed_transcript" }

func (ConfirmedTranscriptArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.EmailQueue, MaxAttempts: transcriptAttempts}
}

type confirmedTranscriptWorker struct {
	river.WorkerDefaults[ConfirmedTranscriptArgs]
	s *Server
}

func (w *confirmedTranscriptWorker) Work(ctx context.Context, job *river.Job[ConfirmedTranscriptArgs]) error {
	return w.s.QueueConfirmedTranscript(ctx, job.Args)
}

// QueueConfirmedTranscript queues a transcript whose address was confirmed; one that can no longer be
// sent is left out.
func (s *Server) QueueConfirmedTranscript(ctx context.Context, a ConfirmedTranscriptArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return err
	}
	err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		id := a.ConversationID
		var c store.Conversation
		// A merge can take the conversation away while its lock is waited for, the one it went into as well.
		for {
			if err := shareLockConversationContact(ctx, q, ws, id); err != nil {
				return err
			}
			var err error
			if c, err = q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: ws, ID: id}); err == nil {
				break
			}
			if !store.IsNotFound(err) {
				return err
			}
			to, merged, err := mergedInto(ctx, q, ws, id)
			if err != nil || !merged {
				return err
			}
			id = to
		}
		confirmed, err := q.GetConfirmedEmail(ctx, store.GetConfirmedEmailParams{WorkspaceID: ws, ID: a.ConfirmationID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if c.ContactID != confirmed.ContactID || c.TrashedAt != nil || c.DraftOf != nil {
			return nil
		}
		if c.ChannelID != nil {
			chat, err := q.GetChatChannel(ctx, store.GetChatChannelParams{WorkspaceID: ws, ChannelID: *c.ChannelID})
			if err == nil && !chat.Transcript {
				return nil
			}
			if err != nil && !store.IsNotFound(err) {
				return err
			}
		}
		msg := contactEvent(c.ContactID)
		// The job may run again after it committed; its event has the same id each time.
		sum := sha256.Sum256(slices.Concat(a.ConfirmationID[:], a.ConversationID[:]))
		msg.ID = uuid.UUID(sum[:len(msg.ID)])
		if _, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: msg.ID}); err == nil || !store.IsNotFound(err) {
			return err
		}
		return s.queueTranscript(ctx, q, events, c, confirmed.Email, msg)
	})
	var refused *apiError
	if errors.As(err, &refused) {
		return nil
	}
	return err
}

// clientTranscriptOn tells a chat channel's visitors whether they may ask for a transcript.
func clientTranscriptOn(ctx context.Context, q *store.Queries, in store.Inbox, chat store.ChatChannel) (*bool, error) {
	if len(chat.AllowedOrigins) == 0 || !chat.Transcript {
		return new(false), nil
	}
	ch, err := q.InboxSendingEmailChannel(ctx, store.InboxSendingEmailChannelParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID})
	if store.IsNotFound(err) {
		return new(false), nil
	}
	if err != nil {
		return nil, err
	}
	_, ok := listSender(ch)
	return &ok, nil
}

// transcriptChannel is the e-mail channel of c, else the inbox's first one that can send.
func transcriptChannel(ctx context.Context, q *store.Queries, c store.Conversation) (store.EmailChannel, error) {
	var ch store.EmailChannel
	if c.ChannelID != nil {
		own, err := q.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: c.WorkspaceID, ChannelID: *c.ChannelID})
		if err != nil && !store.IsNotFound(err) {
			return ch, err
		}
		ch = own
	}
	if ch.SmtpHost == "" {
		var err error
		ch, err = q.InboxSendingEmailChannel(ctx, store.InboxSendingEmailChannelParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
		if store.IsNotFound(err) {
			return ch, errTranscriptNoChannel
		}
		if err != nil {
			return ch, err
		}
	}
	if _, err := sendingAddress(ch, c); err != nil {
		return ch, errTranscriptNoChannel
	}
	return ch, nil
}

func (s *Server) transcriptHasMessages(ctx context.Context, q *store.Queries, c store.Conversation) error {
	rows, err := q.ListTranscriptMessages(ctx, store.ListTranscriptMessagesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Until: s.now(), Lim: 1})
	if err == nil && len(rows) == 0 {
		return errTranscriptEmpty
	}
	return err
}

// queueTranscript writes the timeline event of a transcript to `to`, an address of the contact of the
// locked conversation c, and queues its mail. The mail's record hangs on the event, so answers and
// bounces find the conversation.
func (s *Server) queueTranscript(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, to string, msg store.CreateMessageParams) error {
	ch, err := transcriptChannel(ctx, q, c)
	if err != nil {
		return err
	}
	if to == "" {
		return errTranscriptNoAddress
	}
	suppressed, err := q.IsEmailSuppressed(ctx, store.IsEmailSuppressedParams{WorkspaceID: c.WorkspaceID, Email: to})
	if err != nil {
		return err
	}
	if suppressed {
		return errTranscriptSuppressed
	}
	if err := s.transcriptHasMessages(ctx, q, c); err != nil {
		return err
	}
	plan, err := s.emailPlanFor(ctx, q, c, ch, to, "")
	if err != nil {
		return err
	}
	plan.auto, plan.subject, plan.inReplyTo, plan.references = true, "", nil, nil
	if msg.ID == uuid.Nil() {
		msg.ID = newID()
	}
	msg.WorkspaceID, msg.ConversationID, msg.Kind, msg.CreatedAt = c.WorkspaceID, c.ID, string(oas.MessageKindEvent), s.now()
	msg.Event = mustJSON(oas.MessageEvent{Type: oas.TranscriptSent, Email: new(oas.Email(to))})
	row, err := q.CreateMessage(ctx, msg)
	if err != nil {
		return err
	}
	if err := s.recordOutboundEmail(ctx, q, plan, messageRow(row)); err != nil {
		return err
	}
	events.conversation(realtime.MessageCreated, c, messageBody(row, nil))
	events.job(TranscriptArgs{WorkspaceID: c.WorkspaceID, MessageID: row.ID}, &river.InsertOpts{MaxAttempts: transcriptAttempts})
	return nil
}

// TranscriptArgs names the timeline event of a transcript; its mail record holds the address.
type TranscriptArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	MessageID   uuid.UUID `json:"message_id"`
}

func (TranscriptArgs) Kind() string { return "transcript_mail" }

func (TranscriptArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{Queue: jobs.EmailQueue} }

type transcriptWorker struct {
	river.WorkerDefaults[TranscriptArgs]
	s *Server
}

func (w *transcriptWorker) Work(ctx context.Context, job *river.Job[TranscriptArgs]) error {
	return w.s.SendTranscript(ctx, job.Args, job.Attempt >= job.MaxAttempts)
}

func (w *transcriptWorker) Timeout(*river.Job[TranscriptArgs]) time.Duration { return 2 * time.Minute }

type transcriptEntry struct {
	Author, Time, Text string
	Own                bool
	Files              []string
}

// SendTranscript mails the transcript a timeline event stands for, with the messages as they are now
// up to the event. One that no longer fits (the address left the contact or bounced, the channel went
// away, everything was redacted) is dropped; a temporary SMTP failure is retried.
func (s *Server) SendTranscript(ctx context.Context, a TranscriptArgs, lastAttempt bool) error {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil || !live {
		return err
	}
	ws := a.WorkspaceID
	msg, err := s.st.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: a.MessageID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	me, err := s.st.GetMessageEmail(ctx, store.GetMessageEmailParams{WorkspaceID: ws, MessageID: a.MessageID})
	if err != nil {
		return err
	}
	if me.RelayMessageID != nil {
		return nil
	}
	skip := func(reason string) error {
		s.log.InfoContext(ctx, "transcript not sent", slog.String("conversation_id", msg.ConversationID.String()), slog.String("reason", mail.RedactAddresses(reason)))
		return nil
	}
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: msg.ConversationID})
	if err != nil {
		return err
	}
	if c.TrashedAt != nil {
		return skip("the conversation is in the trash")
	}
	own, err := contactAddresses(ctx, s.st.Queries, c)
	if err != nil {
		return err
	}
	if len(me.ToAddresses) != 1 || !slices.Contains(own, me.ToAddresses[0]) {
		return skip("the address is no longer the contact's")
	}
	to := me.ToAddresses[0]
	if suppressed, err := s.st.IsEmailSuppressed(ctx, store.IsEmailSuppressedParams{WorkspaceID: ws, Email: to}); err != nil {
		return err
	} else if suppressed {
		return skip("the address is suppressed")
	}
	if me.ChannelID == nil {
		return skip("the e-mail channel was removed")
	}
	ch, err := s.st.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: ws, ChannelID: *me.ChannelID})
	if store.IsNotFound(err) {
		return skip("the e-mail channel was removed")
	}
	if err != nil {
		return err
	}
	if ch.SmtpHost == "" {
		return skip("the e-mail channel has no SMTP account")
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: c.InboxID})
	if err != nil {
		return err
	}
	body, err := s.renderTranscript(ctx, in, c, msg.CreatedAt)
	if err != nil {
		return err
	}
	if body == nil {
		return skip("there is nothing to send")
	}
	name := ch.DisplayName
	if name == "" {
		name = in.Name
	}
	replyTo := ch.Address
	if isCatchAll(replyTo) {
		replyTo = me.FromAddress
	}
	cfg, err := s.channelSMTP(ws, ch)
	if err != nil {
		s.noteSend(ctx, ch, err)
		return skip(err.Error())
	}
	headers := []email.Header{{Name: "Auto-Submitted", Value: "auto-generated"}, {Name: "X-Auto-Response-Suppress", Value: "All"}}
	sesH, err := s.sesHeaders(ctx, ch, cfg)
	if err != nil {
		return err
	}
	raw, err := email.Build(email.Outgoing{
		From: email.Address{Name: name, Email: me.FromAddress}, ReplyTo: email.Address{Name: name, Email: replyTo},
		To: email.Address{Email: to}, Subject: body.Subject, Text: body.Text, HTML: body.HTML, Date: msg.CreatedAt,
		MessageID: me.HeaderMessageID, Headers: append(headers, sesH...),
	})
	if err != nil {
		return skip(err.Error())
	}
	key, err := s.dkimKey(ch, me.FromAddress, ch.SmtpHost)
	if err != nil {
		return skip(err.Error())
	}
	if raw, err = signWith(key, raw); err != nil {
		return err
	}
	sendCtx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	relayID, err := email.SendRelayed(sendCtx, s.sender, cfg, me.FromAddress, []string{to}, raw)
	s.noteSend(ctx, ch, err, me.FromAddress)
	if err != nil {
		if email.IsPermanent(err) || lastAttempt {
			return skip(err.Error())
		}
		return mail.RedactError(err)
	}
	// The id also says that the mail is out: a job that runs again sends no second one. A relay that keeps our id
	// gives none, and a server that stops now still records it.
	if relayID == "" {
		relayID = me.HeaderMessageID
	}
	if err := s.st.SetRelayMessageID(context.WithoutCancel(ctx), store.SetRelayMessageIDParams{WorkspaceID: ws, MessageID: a.MessageID, RelayMessageID: &relayID}); err != nil {
		s.log.WarnContext(ctx, "transcript relay id", slog.Any("error", err))
	}
	return nil
}

// renderTranscript is the transcript mail of c up to until, nil when no message is left to show.
func (s *Server) renderTranscript(ctx context.Context, in store.Inbox, c store.Conversation, until time.Time) (*mail.Message, error) {
	rows, err := s.st.ListTranscriptMessages(ctx, store.ListTranscriptMessagesParams{
		WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Until: until, Lim: transcriptMessages + 1,
	})
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	shortened := len(rows) > transcriptMessages
	rows = rows[:min(len(rows), transcriptMessages)]
	size := 0
	for i, r := range rows {
		if size += len(r.Body); size > transcriptMaxBytes && i > 0 {
			rows, shortened = rows[:i], true
			break
		}
	}
	slices.Reverse(rows)
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	atts, err := s.st.ListAttachments(ctx, store.ListAttachmentsParams{WorkspaceID: c.WorkspaceID, MessageIds: ids})
	if err != nil {
		return nil, err
	}
	files := map[uuid.UUID][]string{}
	for _, a := range atts {
		files[a.MessageID] = append(files[a.MessageID], oneLine(a.Filename))
	}
	zone, err := time.LoadLocation(in.Timezone)
	if err != nil {
		zone = time.UTC
	}
	entries := make([]transcriptEntry, len(rows))
	for i, r := range rows {
		author := strings.Join(strings.Fields(r.Author), " ")
		if author == "" && !r.Own {
			author = in.Name
		}
		entries[i] = transcriptEntry{Author: author, Own: r.Own, Time: r.CreatedAt.In(zone).Format(transcriptTime), Text: strings.TrimSpace(r.Body), Files: files[r.ID]}
	}
	locale := in.DefaultLocale
	if l := s.contactLocale(ctx, c.WorkspaceID, c.ContactID); l != nil && *l != "" {
		locale = *l
	}
	msg, err := mail.RenderAs(inboxMailBrand(in), "transcript", locale, map[string]any{
		"Inbox": oneLine(in.Name), "Number": c.Number, "Zone": zone.String(), "Shortened": shortened, "Entries": entries,
	})
	return &msg, err
}
