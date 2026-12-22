package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/email/reply"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	MaxIngressBytes           = 25 << 20
	newConversationsPerHour   = 20
	defaultSenderHourlyCap    = 500
	maxFullHTMLBytes          = 2 << 20
	defaultIngestConcurrency  = 8
	defaultIngressReadTimeout = 30 * time.Second
)

type IngestError struct {
	Status int
	Code   oas.IngressRejectionCode
	Reason string
}

func (e *IngestError) Error() string { return string(e.Code) + ": " + e.Reason }

var (
	errIngestNotConfigured = &IngestError{http.StatusServiceUnavailable, oas.NotConfigured, "Mail for this server is not set up yet"}
	errIngestUnavailable   = &IngestError{http.StatusServiceUnavailable, oas.Unavailable, "Temporary failure, try again later"}
	errIngestBusy          = &IngestError{http.StatusServiceUnavailable, oas.Unavailable, "Busy, try again later"}
	errIngestTooLarge      = &IngestError{http.StatusRequestEntityTooLarge, oas.TooLarge, "Message too large"}
	errIngestBadSignature  = &IngestError{http.StatusUnauthorized, oas.BadSignature, "Rejected by recipient server"}
	errIngestStale         = &IngestError{http.StatusUnauthorized, oas.StaleTimestamp, "Rejected by recipient server"}
	errIngestUnknown       = &IngestError{http.StatusNotFound, oas.UnknownRecipient, "No such recipient"}
	errIngestBlocked       = &IngestError{http.StatusForbidden, oas.BlockedSender, "Messages from this sender are not accepted"}
	errIngestMalformed     = &IngestError{http.StatusBadRequest, oas.Malformed, "The message could not be read"}
	errIngestRateLimited   = &IngestError{http.StatusTooManyRequests, oas.RateLimited, "Too many messages from this sender in the last hour; this message was not accepted"}
)

const (
	IngestStored    = string(oas.IngressResultStatusStored)
	IngestDuplicate = string(oas.IngressResultStatusDuplicate)
	IngestBounce    = string(oas.IngressResultStatusBounce)
	IngestDropped   = string(oas.IngressResultStatusDropped)
)

type IngestResult struct {
	Status         string
	ConversationID *uuid.UUID
	MessageID      *uuid.UUID
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeIngestError(w http.ResponseWriter, e *IngestError) {
	writeJSON(w, e.Status, oas.IngressRejection{Code: e.Code, Reason: e.Reason})
}

func (s *Server) serveIngressEmail(w http.ResponseWriter, r *http.Request) {
	if s.ingress.Secret == "" {
		writeIngestError(w, errIngestNotConfigured)
		return
	}
	if r.ContentLength > MaxIngressBytes {
		writeIngestError(w, errIngestTooLarge)
		return
	}
	to, from := r.Header.Get("X-Yuva-Envelope-To"), r.Header.Get("X-Yuva-Envelope-From")
	legacy := email.Legacy{V1: s.ingress.AcceptV1, V2: s.ingress.AcceptV2}
	check, err := email.StartIngress(s.ingress.Secret, r.Header.Get("X-Yuva-Timestamp"), to, from, r.Header.Get("X-Yuva-Signature"), r.ContentLength, s.now(), legacy)
	switch {
	case errors.Is(err, email.ErrStaleTimestamp):
		writeIngestError(w, errIngestStale)
		return
	case err != nil:
		writeIngestError(w, errIngestBadSignature)
		return
	}
	select {
	case s.ingestQ <- struct{}{}:
		defer func() { <-s.ingestQ }()
	default:
		writeIngestError(w, errIngestBusy)
		return
	}
	readTimeout := s.ingress.ReadTimeout
	if readTimeout <= 0 {
		readTimeout = defaultIngressReadTimeout
	}
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Now().Add(readTimeout))
	body, err := io.ReadAll(io.TeeReader(io.LimitReader(r.Body, MaxIngressBytes+1), check))
	// An expired deadline would cancel the request context once the server reads ahead for the next request.
	_ = rc.SetReadDeadline(time.Time{})
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) || len(body) > MaxIngressBytes {
		writeIngestError(w, errIngestTooLarge)
		return
	}
	if errors.Is(err, os.ErrDeadlineExceeded) {
		writeIngestError(w, errIngestUnavailable)
		return
	}
	if err != nil {
		writeIngestError(w, errIngestMalformed)
		return
	}
	if err := check.Verify(); err != nil {
		writeIngestError(w, errIngestBadSignature)
		return
	}
	res, err := s.IngestEmail(r.Context(), to, from, !check.V1(), body)
	var ie *IngestError
	if errors.As(err, &ie) {
		writeIngestError(w, ie)
		return
	}
	if err != nil {
		s.log.ErrorContext(r.Context(), "ingest email", slog.Any("error", err))
		writeIngestError(w, errIngestUnavailable)
		return
	}
	out := oas.IngressResult{Status: oas.IngressResultStatus(res.Status), ConversationId: res.ConversationID, MessageId: res.MessageID}
	status := http.StatusAccepted
	if res.Status == IngestDuplicate {
		status = http.StatusOK
	}
	writeJSON(w, status, out)
}

// findEmailChannel returns the channel for the envelope recipient and the recipient address itself,
// normalized: on the forwarding domain the channel whose token is the local part, else the proven
// exact address, then local@ for local+tag@, then the domain's proven catch-all channel (never on a
// shared domain). forwarded reports a recipient that matched a forwarding token.
func (s *Server) findEmailChannel(ctx context.Context, to string) (ch store.FindEmailChannelByAddressRow, addr string, forwarded bool, err error) {
	addr = strings.ToLower(strings.Trim(strings.TrimSpace(to), "<>"))
	local, domain, ok := strings.Cut(addr, "@")
	if ok && s.ingress.ForwardingDomain != "" && domain == s.ingress.ForwardingDomain {
		token, _, _ := strings.Cut(local, "+")
		row, err := s.st.FindEmailChannelByForwardToken(ctx, token)
		if err == nil {
			return store.FindEmailChannelByAddressRow(row), addr, true, nil
		}
		if !store.IsNotFound(err) {
			return ch, addr, false, err
		}
	}
	ch, err = s.st.FindEmailChannelByAddress(ctx, addr)
	if store.IsNotFound(err) {
		if base, _, tagged := strings.Cut(local, "+"); ok && tagged {
			ch, err = s.st.FindEmailChannelByAddress(ctx, base+"@"+domain)
		}
	}
	if store.IsNotFound(err) && ok && local != "" && local != catchAllLocal && domain != "" && !s.sharedMailDomain(domain) {
		ch, err = s.st.FindEmailChannelByAddress(ctx, catchAllLocal+"@"+domain)
	}
	if store.IsNotFound(err) {
		return ch, addr, false, errIngestUnknown
	}
	return ch, addr, false, err
}

func (s *Server) ownSender(ctx context.Context, ch store.FindEmailChannelByAddressRow, sender string) (bool, error) {
	if sender == "" {
		return false, nil
	}
	if sender == ch.Address || (ch.FromAddress != nil && sender == *ch.FromAddress) || slices.Contains(s.ingress.OwnAddresses, sender) {
		return true, nil
	}
	return s.st.IsEmailChannelSender(ctx, store.IsEmailChannelSenderParams{WorkspaceID: ch.WorkspaceID, Address: sender})
}

func nullSender(envelopeFrom string) bool {
	v := strings.TrimSpace(envelopeFrom)
	return v == "" || v == "<>"
}

// ownMessageID reports mail that carries a Message-ID we generated for this channel's domain:
// our own outbound mail coming back.
func ownMessageID(id string, ch store.FindEmailChannelByAddressRow) bool {
	_, domain, ok := email.TokenFromID(id)
	if !ok {
		return false
	}
	if domain == email.Domain(ch.Address) {
		return true
	}
	return ch.FromAddress != nil && domain == email.Domain(*ch.FromAddress)
}

type storedFile struct {
	id          uuid.UUID
	key         string
	filename    string
	contentType string
	size        int64
	contentID   *string
	inline      bool
}

func (s *Server) inboundAttachments(ctx context.Context, workspaceID uuid.UUID, atts []email.Attachment, limits attachLimits) ([]storedFile, []oas.SkippedAttachment, error) {
	return s.keepAttachments(ctx, workspaceID, atts, limits, func(int) uuid.UUID { return newID() })
}

const maxInboundAttachments = 50

// attachmentName is the name an attachment is stored or reported under, one by its position and
// type when the mail gives none.
func attachmentName(i int, filename, ct string) string {
	if filename == "" {
		filename = "attachment-" + strconv.Itoa(i+1)
		if exts, _ := mime.ExtensionsByType(ct); len(exts) > 0 {
			filename += exts[0]
		}
	}
	return cleanFilename(filename)
}

// keepAttachments stores the attachments the server keeps, at most maxInboundAttachments, under the
// ids idFor gives by position, and reports the ones it left out.
func (s *Server) keepAttachments(ctx context.Context, workspaceID uuid.UUID, atts []email.Attachment, limits attachLimits, idFor func(int) uuid.UUID) ([]storedFile, []oas.SkippedAttachment, error) {
	var (
		out     []storedFile
		skipped []oas.SkippedAttachment
	)
	for i, a := range atts {
		size := int64(len(a.Data))
		if size == 0 {
			continue
		}
		skip := func(reason oas.SkippedAttachmentReason) {
			skipped = append(skipped, oas.SkippedAttachment{Filename: attachmentName(i, a.Filename, a.ContentType), Size: size, Reason: reason})
		}
		if len(out) == maxInboundAttachments {
			skip(oas.SkippedTooMany)
			continue
		}
		if size > limits.maxBytes {
			skip(oas.SkippedTooLarge)
			continue
		}
		ct, err := contentType(a.ContentType, bytes.NewReader(a.Data), limits)
		if err != nil {
			var apiErr *apiError
			if errors.As(err, &apiErr) {
				skip(oas.SkippedType)
				continue
			}
			return out, skipped, err
		}
		f := storedFile{id: idFor(i), filename: attachmentName(i, a.Filename, ct), contentType: ct, size: size, inline: a.Inline}
		if cid := truncateRunes(a.ContentID, 998); cid != "" {
			f.contentID = &cid
		}
		f.key = workspaceID.String() + "/attachments/" + f.id.String()
		if err := s.objects.Put(ctx, f.key, bytes.NewReader(a.Data), size, ct); err != nil {
			return out, skipped, err
		}
		out = append(out, f)
	}
	return out, skipped, nil
}

// mailContent is what ingest stores of a parsed message besides its addresses: the visible
// text and HTML with quotes removed and sanitised, and the full message.
type mailContent struct {
	visible   string
	html      *string
	fullHTML  *string
	quoted    bool
	subject   string
	headers   []byte
	inReplyTo *string
	refs      []string
}

func (s *Server) mailContent(m *email.Message) mailContent {
	visible, textQuoted := reply.Strip(m.Text)
	out := mailContent{visible: truncateRunes(visible, maxMessageBodyRunes), quoted: textQuoted}
	if m.HTML != "" && len(m.HTML) <= maxFullHTMLBytes {
		stripped, removed := email.StripHTMLQuotes(m.HTML)
		out.quoted = out.quoted || removed
		out.html = s.sanitizeHTML(stripped, maxMessageHTMLBytes)
		out.fullHTML = s.sanitizeHTML(m.HTML, maxFullHTMLBytes)
	}
	out.subject = truncateRunes(strings.Join(strings.Fields(m.Subject), " "), 500)
	out.headers, _ = json.Marshal(m.Headers)
	if len(m.InReplyTo) > 0 {
		out.inReplyTo = &m.InReplyTo[0]
	}
	out.refs = m.References
	if out.refs == nil {
		out.refs = []string{}
	}
	return out
}

func (s *Server) sanitizeHTML(v string, limit int) *string {
	if strings.TrimSpace(v) == "" {
		return nil
	}
	clean := strings.TrimSpace(s.sanitize.Sanitize(v))
	if clean == "" || len(clean) > limit {
		return nil
	}
	return &clean
}

// IngestEmail stores one inbound message for the channel that receives mail at envelopeTo. It is
// called by /ingress/email after the signature check and by `yuva ingest-email`. An envelope sender
// that is not fromTrusted (a deprecated v1 signature does not cover it) never marks the message as
// a delivery report or automatic.
func (s *Server) IngestEmail(ctx context.Context, envelopeTo, envelopeFrom string, fromTrusted bool, raw []byte) (IngestResult, error) {
	if len(raw) > MaxIngressBytes {
		return IngestResult{}, errIngestTooLarge
	}
	ch, recipient, forwarded, err := s.findEmailChannel(ctx, envelopeTo)
	if err == errIngestUnknown {
		return s.ingestToMemberAddress(ctx, recipient, envelopeFrom, fromTrusted, raw)
	}
	if err != nil {
		return IngestResult{}, err
	}
	if from, authResults := email.HeaderSender(raw); from != "" {
		if err := s.checkKnownSenderCap(ctx, ch.WorkspaceID, from, email.TrustedDMARC(authResults, s.ingress.AuthservID) == email.DMARCPass); err != nil {
			return IngestResult{}, err
		}
	}
	m, err := email.Parse(raw)
	if err != nil {
		return IngestResult{}, errIngestMalformed
	}
	if probe, err := s.takeProbe(ctx, ch.WorkspaceID, m); err != nil {
		return IngestResult{}, err
	} else if probe {
		return IngestResult{Status: IngestDropped}, nil
	}
	route := verifiedDirect
	if forwarded {
		route = verifiedForwarding
	}
	if probe, err := s.takeMigrationProbe(ctx, ch, m, route); err != nil {
		return IngestResult{}, err
	} else if probe {
		return IngestResult{Status: IngestDropped}, nil
	}
	if forwarded {
		if taken, err := s.takeAddressCode(ctx, ch, m); err != nil {
			return IngestResult{}, err
		} else if taken {
			return IngestResult{Status: IngestDropped}, nil
		}
		if taken, err := s.takeForwardingConfirmation(ctx, ch, m); err != nil {
			return IngestResult{}, err
		} else if taken {
			return IngestResult{Status: IngestDropped}, nil
		}
	}
	return s.ingestToChannel(ctx, ch, recipient, envelopeFrom, fromTrusted, raw, m, ingestOptions{trustedReceiver: true})
}

// Every refusal and drop on this path answers like an unknown address, so nobody learns which
// addresses are members'.
func (s *Server) ingestToMemberAddress(ctx context.Context, recipient, envelopeFrom string, fromTrusted bool, raw []byte) (IngestResult, error) {
	owners, err := s.st.FindVerifiedMemberAddresses(ctx, recipient)
	if err != nil {
		return IngestResult{}, err
	}
	if len(owners) == 0 {
		return IngestResult{}, errIngestUnknown
	}
	m, err := email.Parse(raw)
	if err != nil {
		return IngestResult{}, errIngestUnknown
	}
	var tokens []string
	for _, id := range slices.Concat(m.InReplyTo, m.References) {
		if t, _, ok := email.TokenFromID(id); ok {
			tokens = append(tokens, t)
		}
	}
	if len(tokens) == 0 {
		return IngestResult{}, errIngestUnknown
	}
	for _, o := range owners {
		c, err := s.st.FindConversationByEmailTokenAnyInbox(ctx, store.FindConversationByEmailTokenAnyInboxParams{WorkspaceID: o.WorkspaceID, Tokens: tokens})
		if store.IsNotFound(err) {
			c, err = s.st.FindRedirectedConversationByEmailTokenAnyInbox(ctx, store.FindRedirectedConversationByEmailTokenAnyInboxParams{WorkspaceID: o.WorkspaceID, Tokens: tokens})
		}
		if store.IsNotFound(err) {
			continue
		}
		if err != nil {
			return IngestResult{}, err
		}
		row, err := s.st.GetIngestChannel(ctx, store.GetIngestChannelParams{WorkspaceID: o.WorkspaceID, ChannelID: *c.ChannelID})
		if store.IsNotFound(err) {
			continue
		}
		if err != nil {
			return IngestResult{}, err
		}
		ch := store.FindEmailChannelByAddressRow(row)
		if from, authResults := email.HeaderSender(raw); from != "" {
			if err := s.checkKnownSenderCap(ctx, ch.WorkspaceID, from, email.TrustedDMARC(authResults, s.ingress.AuthservID) == email.DMARCPass); err != nil {
				return IngestResult{}, asUnknownRecipient(err)
			}
		}
		to := ch.Address
		if c.EmailAddress != nil {
			to = *c.EmailAddress
		}
		res, err := s.ingestToChannel(ctx, ch, to, envelopeFrom, fromTrusted, raw, m, ingestOptions{trustedReceiver: true})
		if err != nil {
			return res, asUnknownRecipient(err)
		}
		if res.Status == IngestDropped {
			return IngestResult{}, errIngestUnknown
		}
		return res, nil
	}
	return IngestResult{}, errIngestUnknown
}

func asUnknownRecipient(err error) error {
	var ie *IngestError
	if errors.As(err, &ie) && ie.Status != http.StatusServiceUnavailable {
		return errIngestUnknown
	}
	return err
}

// ingestOptions: noGreeting leaves out the channel's and the mailbox's automatic replies, for new mail
// catch-up sync found in a mailbox whose provider may have answered it already. trustedReceiver is set only for mail
// that came through our own receiver, whose Authentication-Results may be believed; mail read from
// another mailbox is DMARC unknown whatever its headers say.
type ingestOptions struct {
	noGreeting      bool
	trustedReceiver bool
}

// ingestToChannel stores a parsed inbound message for the channel as live mail.
func (s *Server) ingestToChannel(ctx context.Context, ch store.FindEmailChannelByAddressRow, recipient, envelopeFrom string, fromTrusted bool, raw []byte, m *email.Message, opts ingestOptions) (IngestResult, error) {
	sender := m.From.Email
	if sender == "" {
		if a, ok := email.ParseAddress(envelopeFrom); ok {
			sender = a.Email
		}
	}
	if own, err := s.ownSender(ctx, ch, sender); err != nil {
		return IngestResult{}, err
	} else if own {
		return IngestResult{Status: IngestDropped}, nil
	}
	if err := s.refuseBlockedSender(ctx, ch.WorkspaceID, sender); err != nil {
		return IngestResult{}, err
	}
	nullFrom := fromTrusted && nullSender(envelopeFrom)
	dmarc := email.DMARCUnknown
	if opts.trustedReceiver {
		dmarc = m.DMARC(s.ingress.AuthservID)
	}
	if m.Feedback != nil {
		res, handled, err := s.applyFeedbackReport(ctx, ch, m, dmarc)
		if err != nil || handled {
			return res, err
		}
	}
	if m.Bounce != nil && nullFrom {
		res, handled, err := s.applyDSN(ctx, ch, m)
		if err != nil || handled {
			return res, err
		}
		if sender == "" {
			return IngestResult{Status: IngestDropped}, nil
		}
	}
	if sender == "" {
		return IngestResult{}, errIngestMalformed
	}
	unanswerable := nullFrom || ownMessageID(m.MessageID, ch)
	auto := m.Auto || unanswerable
	if auto {
		if counted, err := s.broadcastAutoReply(ctx, ch, m); err != nil || counted {
			return IngestResult{Status: IngestDropped}, err
		}
	}
	ws := ch.WorkspaceID
	headerID := m.MessageID
	if headerID == "" {
		headerID = email.SynthesizedID(raw)
	}
	if prev, err := s.st.FindInboundEmailByHeader(ctx, store.FindInboundEmailByHeaderParams{WorkspaceID: ws, ChannelID: &ch.ChannelID, HeaderMessageID: headerID}); err == nil {
		return IngestResult{Status: IngestDuplicate, ConversationID: &prev.ConversationID, MessageID: &prev.MessageID}, nil
	} else if !store.IsNotFound(err) {
		return IngestResult{}, err
	}

	rawKey := ws.String() + "/raw/" + newID().String() + ".eml"
	if err := s.objects.Put(ctx, rawKey, bytes.NewReader(raw), int64(len(raw)), "message/rfc822"); err != nil {
		return IngestResult{}, err
	}
	stored := []string{rawKey}
	limits, err := s.channelLimits(ctx, s.st.Queries, ws, &ch.ChannelID)
	if err != nil {
		s.deleteObjects(ctx, stored)
		return IngestResult{}, err
	}
	files, skipped, err := s.inboundAttachments(ctx, ws, m.Attachments, limits)
	for _, f := range files {
		stored = append(stored, f.key)
	}
	if err != nil {
		s.deleteObjects(ctx, stored)
		return IngestResult{}, err
	}

	content := s.mailContent(m)
	subject := content.subject
	var authResults *string
	if m.AuthResults != "" {
		authResults = &m.AuthResults
	}
	replyTo, err := s.inboundReplyTo(ctx, s.st.Queries, ws, m, sender)
	if err != nil {
		s.deleteObjects(ctx, stored)
		return IngestResult{}, err
	}
	spam := dmarc == email.DMARCFail
	automatic := m.MachineSent(sender, unanswerable)
	rawSize := int64(len(raw))
	flooded := false
	if !auto && !automatic && !spam && !opts.noGreeting {
		if flooded, err = s.aiFlooded(ctx, ws, ch.ChannelID, "ai:mail:"+ch.ChannelID.String(), limitAIMail); err != nil {
			s.deleteObjects(ctx, stored)
			return IngestResult{}, err
		}
	}

	var res IngestResult
	err = s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		now := s.now()
		contact, unverified, err := s.contactForMail(ctx, q, ch, m, sender, spam, now)
		if err != nil {
			return err
		}
		if err := s.checkSenderCap(ctx, q, ws, contact.ID, dmarc == email.DMARCPass, now); err != nil {
			return err
		}
		var convAddress *string
		if isCatchAll(ch.Address) {
			convAddress = &recipient
		}
		verified := dmarc == email.DMARCPass
		if err := q.ShareLockSpamSender(ctx, store.ShareLockSpamSenderParams{WorkspaceID: ws, ContactID: contact.ID}); err != nil {
			return err
		}
		senderSpam, err := q.IsSpamSender(ctx, store.IsSpamSenderParams{WorkspaceID: ws, ContactID: contact.ID, InboxID: ch.InboxID})
		if err != nil {
			return err
		}
		reason, err := s.automaticSpam(ctx, q, ch, contact.ID, m, spam, senderSpam, opts.trustedReceiver)
		if err != nil {
			return err
		}
		conv, isNew, err := s.threadFor(ctx, q, events, ch, m, contact.ID, sender, subject, spam, senderSpam || reason != "", automatic, verified, convAddress, now)
		if err != nil {
			return err
		}
		if isNew && senderSpam && !spam {
			if err := q.SetConversationSpamSender(ctx, store.SetConversationSpamSenderParams{WorkspaceID: ws, ID: conv.ID, SpamSender: true}); err != nil {
				return err
			}
		}
		forwardThread, err := s.forwardThread(ctx, q, events, conv, m, contact.ID, sender, now)
		if err != nil {
			return err
		}
		if !auto && !spam {
			role := participantCc
			if forwardThread {
				role = participantForwarded
			}
			if err := s.addParticipants(ctx, q, events, conv, m, sender, verified && !forwardThread, role, now); err != nil {
				return err
			}
		}
		direction := string(oas.In)
		kind := string(oas.MessageKindMessage)
		if forwardThread {
			kind = string(oas.MessageKindForward)
		}
		msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
			ID: newID(), WorkspaceID: ws, ConversationID: conv.ID, Kind: kind, Direction: &direction,
			AuthorType: string(oas.AuthorTypeContact), AuthorContactID: &contact.ID, Body: content.visible, Html: content.html, CreatedAt: now,
		})
		if err != nil {
			return err
		}
		summary := store.ListMessageEmailsRow{
			MessageID: msg.ID, Direction: direction, HeaderMessageID: headerID, FromAddress: sender,
			ToAddresses: normalizedAddressList(m.To), CcAddresses: normalizedAddressList(m.Cc), Subject: subject,
			Quoted: content.quoted, HasRaw: true, Auto: auto, Dmarc: dmarc, UnverifiedSender: unverified, ReplyTo: replyTo,
			ListUnsubscribe: m.Headers["List-Unsubscribe"], ListUnsubscribePost: m.Headers["List-Unsubscribe-Post"],
		}
		if len(skipped) > 0 {
			summary.SkippedAttachments = mustJSON(skipped)
		}
		inbound := store.CreateMessageEmailParams{
			WorkspaceID: ws, MessageID: msg.ID, ConversationID: conv.ID, ChannelID: &ch.ChannelID, Direction: direction,
			HeaderMessageID: headerID, InReplyTo: content.inReplyTo, ReferencesIds: content.refs, FromAddress: sender,
			ToAddresses: summary.ToAddresses, CcAddresses: summary.CcAddresses, Subject: subject, FullText: m.Text,
			FullHtml: content.fullHTML, Quoted: summary.Quoted, Headers: content.headers, RawKey: &rawKey,
			RawSize: &rawSize, AuthenticationResults: authResults, Dmarc: dmarc, Auto: auto, ReplyTo: replyTo, CreatedAt: now,
			SkippedAttachments: summary.SkippedAttachments,
		}
		if err := q.CreateMessageEmail(ctx, inbound); err != nil {
			return err
		}
		var atts []store.Attachment
		var total int64
		for _, f := range files {
			a, err := q.CreateAttachment(ctx, store.CreateAttachmentParams{
				ID: f.id, WorkspaceID: ws, ConversationID: conv.ID, MessageID: msg.ID, StorageKey: f.key,
				Filename: f.filename, ContentType: f.contentType, SizeBytes: f.size, ContentID: f.contentID, Inline: f.inline, CreatedAt: now,
			})
			if err != nil {
				return err
			}
			atts = append(atts, a)
			total += f.size
		}
		if err := q.TouchConversation(ctx, store.TouchConversationParams{WorkspaceID: ws, ID: conv.ID, Now: now, IsMessage: !forwardThread}); err != nil {
			return err
		}
		if !automatic {
			if conv, err = s.clearAutomatic(ctx, q, events, conv, now); err != nil {
				return err
			}
		}
		newConversations := int64(0)
		if isNew {
			newConversations = 1
		}
		if err := s.addUsage(ctx, q, ws, newConversations, 1, total); err != nil {
			return err
		}
		n := len(events.items)
		events.conversation(realtime.MessageCreated, conv, withEmail(messageBody(messageRow(msg), atts), &summary))
		if len(events.items) > n {
			events.items[n].bounce = m.Bounce != nil && nullFrom
		}
		if isNew && reason != "" {
			if err := s.systemEvent(ctx, q, events, conv, oas.MessageEvent{Type: oas.SpamFlagged, SpamReason: &reason}, now.Add(time.Microsecond)); err != nil {
				return err
			}
		}
		res = IngestResult{Status: IngestStored, ConversationID: &conv.ID, MessageID: &msg.ID}
		if err := tellOfHeldWith(ctx, q, events, conv, msg.ID); err != nil {
			return err
		}
		if !auto && !automatic && !opts.noGreeting {
			how := aiArrival{flooded: flooded, mail: true}
			if verified && !unverified && !forwardThread && conv.ContactID == contact.ID && m.OnlyBetween(sender, channelAddress(ch, recipient)) {
				if how.proven, err = aloneInConversation(ctx, q, conv, sender); err != nil {
					return err
				}
			}
			if conv, err = s.claimAI(ctx, q, events, conv, messageRow(msg), how); err != nil {
				return err
			}
		}
		if auto || conv.Spam || !verified || opts.noGreeting {
			return nil
		}
		if isNew && ch.AutoReplyEnabled && !aiHandles(conv) {
			if err := s.autoReply(ctx, q, events, ch, conv, contact.ID, now); err != nil {
				return err
			}
		}
		if automatic || senderSpam || forwardThread {
			return nil
		}
		return s.awayReply(ctx, q, events, ch, conv, recipient, m, inbound, contact.ID, now)
	})
	if err != nil {
		s.deleteObjects(ctx, stored)
		if store.IsUniqueViolation(err) {
			if prev, err := s.st.FindInboundEmailByHeader(ctx, store.FindInboundEmailByHeaderParams{WorkspaceID: ws, ChannelID: &ch.ChannelID, HeaderMessageID: headerID}); err == nil {
				return IngestResult{Status: IngestDuplicate, ConversationID: &prev.ConversationID, MessageID: &prev.MessageID}, nil
			}
		}
		return IngestResult{}, err
	}
	return res, nil
}

// inboundReplyTo is the one other address the mail asks to be answered at. It is only shown: the
// sender may name anyone there, so nothing goes to it unless a caller names it.
func (s *Server) inboundReplyTo(ctx context.Context, q *store.Queries, ws uuid.UUID, m *email.Message, sender string) (*string, error) {
	addr, ok := m.ReplyToAddress()
	if !ok || strings.EqualFold(addr, sender) || !plainAddress.MatchString(addr) {
		return nil, nil
	}
	addr, err := s.copyAddress(ctx, q, ws, "reply_to", addr)
	var refused *apiError
	if errors.As(err, &refused) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &addr, nil
}

// automaticSpam is why mail that starts a conversation starts it in Spam without a member having
// asked for it; empty when it does not. A failed DMARC check always counts; the receiving server's
// mark and a borrowed brand name do not for a sender who already has a conversation that is not spam,
// nor for an answer to our own mail.
func (s *Server) automaticSpam(ctx context.Context, q *store.Queries, ch store.FindEmailChannelByAddressRow, contactID uuid.UUID, m *email.Message, dmarcFail, senderSpam, trustedReceiver bool) (oas.SpamReason, error) {
	var reason oas.SpamReason
	switch {
	case dmarcFail:
		return oas.SpamReasonDmarc, nil
	case senderSpam || !trustedReceiver:
		return "", nil
	case s.ingress.SpamHeader != "" && m.HasHeader(s.ingress.SpamHeader, s.ingress.SpamValue):
		reason = oas.SpamReasonRelay
	case email.BorrowsBrand(m.From):
		reason = oas.SpamReasonBrand
	default:
		return "", nil
	}
	genuine, err := q.ContactHasGenuineConversation(ctx, store.ContactHasGenuineConversationParams{WorkspaceID: ch.WorkspaceID, ContactID: contactID})
	if err != nil || genuine {
		return "", err
	}
	if answers, err := answersOurs(ctx, q, ch, m, contactID); err != nil || answers {
		return "", err
	}
	return reason, nil
}

// answersOurs reports whether the mail names a conversation of the inbox, whether or not it may join
// it, or a broadcast, triggered or status notice delivery.
func answersOurs(ctx context.Context, q *store.Queries, ch store.FindEmailChannelByAddressRow, m *email.Message, contactID uuid.UUID) (bool, error) {
	if c, err := threadOf(ctx, q, ch, m, contactID); err != nil || c != nil {
		return c != nil, err
	}
	if d, err := deliveryOfTokens(ctx, q, ch, m, contactID); err != nil || d != nil {
		return d != nil, err
	}
	d, err := noticeDeliveryOfTokens(ctx, q, ch, m, contactID)
	return d != nil, err
}

// clearAutomatic takes c out of the automatic mail for good once a person wrote in it.
func (s *Server) clearAutomatic(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, now time.Time) (store.Conversation, error) {
	if !c.Automatic {
		return c, nil
	}
	updated, err := q.ClearConversationAutomatic(ctx, store.ClearConversationAutomaticParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Now: now})
	if err != nil {
		return c, err
	}
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return c, err
	}
	events.conversation(realtime.ConversationUpdated, updated, body)
	return updated, nil
}

func (s *Server) clearSnoozeReturned(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, now time.Time) (store.Conversation, error) {
	if c.SnoozeReturnedAt == nil {
		return c, nil
	}
	updated, err := q.ClearSnoozeReturned(ctx, store.ClearSnoozeReturnedParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Now: now})
	if err != nil {
		return c, err
	}
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return c, err
	}
	events.conversation(realtime.ConversationUpdated, updated, body)
	return updated, nil
}

const (
	automaticCorrectionWindow = 48 * time.Hour
	automaticCorrectionBatch  = 1000
)

// CorrectAutomatic clears the flag where a server of the previous version, still running while a new
// one had started, stored a person's message without clearing it.
func (s *Server) CorrectAutomatic(ctx context.Context) error {
	rows, err := s.st.ListMisfiledAutomatic(ctx, store.ListMisfiledAutomaticParams{
		Since: s.now().Add(-automaticCorrectionWindow), MachineSender: email.MachineSenderPattern, MaxRows: automaticCorrectionBatch,
	})
	if err != nil {
		return err
	}
	for _, r := range rows {
		err := s.inTx(ctx, r.WorkspaceID, func(q *store.Queries, events *eventBatch) error {
			c, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: r.WorkspaceID, ID: r.ID})
			if err != nil {
				return err
			}
			_, err = s.clearAutomatic(ctx, q, events, c, s.now())
			return err
		})
		if err != nil && !store.IsNotFound(err) {
			return err
		}
	}
	return nil
}

func (s *Server) refuseBlockedSender(ctx context.Context, ws uuid.UUID, addr string) error {
	if addr == "" {
		return nil
	}
	id, err := s.st.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: addr})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	c, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return err
	}
	if c.Blocked {
		return errIngestBlocked
	}
	return nil
}

func (s *Server) contactForSender(ctx context.Context, q *store.Queries, ws uuid.UUID, addr, name string, now time.Time) (contactRow, error) {
	id, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: addr})
	if err == nil {
		c, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: id})
		if err != nil {
			return c, err
		}
		if c.Blocked {
			return c, errIngestBlocked
		}
		return c, nil
	}
	if !store.IsNotFound(err) {
		return contactRow{}, err
	}
	r, err := q.CreateContact(ctx, store.CreateContactParams{
		ID: newID(), WorkspaceID: ws, Name: truncateRunes(strings.TrimSpace(name), 200), Attributes: []byte("{}"), Now: now,
	})
	if err != nil {
		return contactRow{}, err
	}
	if err := q.AddContactEmail(ctx, store.AddContactEmailParams{WorkspaceID: ws, ContactID: r.ID, Email: addr, Position: 0}); err != nil {
		return contactRow{}, err
	}
	if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: ws, ID: r.ID}); err != nil {
		return contactRow{}, err
	}
	return contactRow(r), nil
}

// threadOf is the conversation of the inbox that the mail's In-Reply-To and References name, by
// stored Message-IDs and then by the conversation token inside our own Message-IDs, a merged
// conversation's token naming the one it was merged into, preferring one of contactID, then the
// message In-Reply-To names: after a split References still lists messages of the original.
func threadOf(ctx context.Context, q *store.Queries, ch store.FindEmailChannelByAddressRow, m *email.Message, contactID uuid.UUID) (*store.Conversation, error) {
	ws := ch.WorkspaceID
	ids := slices.Concat(m.InReplyTo, m.References)
	if len(ids) == 0 {
		return nil, nil
	}
	c, err := q.FindConversationByHeaders(ctx, store.FindConversationByHeadersParams{WorkspaceID: ws, InboxID: ch.InboxID, Ids: ids, InReplyTo: m.InReplyTo, ContactID: contactID})
	if err == nil {
		return &c, nil
	}
	if !store.IsNotFound(err) {
		return nil, err
	}
	var tokens []string
	for _, id := range ids {
		if t, _, ok := email.TokenFromID(id); ok {
			tokens = append(tokens, t)
		}
	}
	if len(tokens) == 0 {
		return nil, nil
	}
	c, err = q.FindConversationByEmailToken(ctx, store.FindConversationByEmailTokenParams{WorkspaceID: ws, InboxID: ch.InboxID, Tokens: tokens, ContactID: contactID})
	if store.IsNotFound(err) {
		c, err = q.FindRedirectedConversationByEmailToken(ctx, store.FindRedirectedConversationByEmailTokenParams{WorkspaceID: ws, InboxID: ch.InboxID, Tokens: tokens, ContactID: contactID})
	}
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

// contactForMail is the contact the mail is from: the contact with the sender's address, else the
// contact of the thread it answers when that contact typed the address in the widget and has not
// confirmed it (the message joins their conversation from an unverified address and links
// nothing; confirming the address later makes it theirs), else a new contact. Mail that fails
// DMARC never takes the typed-address path.
func (s *Server) contactForMail(ctx context.Context, q *store.Queries, ch store.FindEmailChannelByAddressRow, m *email.Message, sender string, spam bool, now time.Time) (contactRow, bool, error) {
	ws := ch.WorkspaceID
	if _, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: sender}); err == nil || !store.IsNotFound(err) || spam {
		c, err := s.contactForSender(ctx, q, ws, sender, m.From.Name, now)
		return c, false, err
	}
	thread, err := threadOf(ctx, q, ch, m, uuid.Nil())
	if err != nil {
		return contactRow{}, false, err
	}
	if thread != nil {
		c, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: thread.ContactID})
		if err != nil {
			return c, false, err
		}
		if c.TypedEmail != nil && strings.EqualFold(*c.TypedEmail, sender) {
			if c.Blocked {
				return c, false, errIngestBlocked
			}
			return c, true, nil
		}
	}
	c, err := s.contactForSender(ctx, q, ws, sender, m.From.Name, now)
	return c, false, err
}

// threadFor finds the conversation a reply belongs to (threadOf), or starts a new one. A thread
// that belongs to another contact is joined only by mail that passed DMARC (verified) from one of
// its active participants' addresses, and mail that fails DMARC never joins a conversation not
// flagged spam: the sender gets its own conversation that points to it. startSpam starts a new
// conversation in Spam and automatic marks one in a mail inbox unless it answers mail the team sent;
// mail that joins one leaves its state alone.
func (s *Server) threadFor(ctx context.Context, q *store.Queries, events *eventBatch, ch store.FindEmailChannelByAddressRow, m *email.Message, contactID uuid.UUID, sender, subject string, spam, startSpam, automatic, verified bool, address *string, now time.Time) (store.Conversation, bool, error) {
	ws := ch.WorkspaceID
	found, err := threadOf(ctx, q, ch, m, contactID)
	if err != nil {
		return store.Conversation{}, false, err
	}
	joins := found != nil && found.ContactID == contactID
	if found != nil && !joins && verified {
		if joins, err = q.IsConversationParticipant(ctx, store.IsConversationParticipantParams{
			WorkspaceID: ws, ConversationID: found.ID, Email: strings.ToLower(sender),
		}); err != nil {
			return store.Conversation{}, false, err
		}
		if !joins {
			if joins, err = q.IsForwardRecipient(ctx, store.IsForwardRecipientParams{
				WorkspaceID: ws, ConversationID: found.ID, Ids: slices.Concat(m.InReplyTo, m.References), Email: strings.ToLower(sender),
			}); err != nil {
				return store.Conversation{}, false, err
			}
		}
	}
	var related *uuid.UUID
	if found != nil && (!joins || (spam && !found.Spam)) {
		related = &found.ID
		found = nil
	}
	var (
		delivery *store.BroadcastDelivery
		notice   *store.StatusNoticeDelivery
	)
	if found == nil && related == nil && !spam {
		if delivery, err = deliveryOfTokens(ctx, q, ch, m, contactID); err != nil {
			return store.Conversation{}, false, err
		}
		if delivery == nil {
			if notice, err = noticeDeliveryOfTokens(ctx, q, ch, m, contactID); err != nil {
				return store.Conversation{}, false, err
			}
		}
		if notice != nil && notice.ContactID == contactID && notice.ConversationID != nil {
			c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: *notice.ConversationID})
			if err == nil && c.ContactID == contactID && c.InboxID == ch.InboxID && c.TrashedAt == nil {
				found, notice = &c, nil
			} else if err != nil && !store.IsNotFound(err) {
				return c, false, err
			}
		}
		if delivery != nil && delivery.ContactID == contactID && delivery.ConversationID != nil {
			c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: *delivery.ConversationID})
			if err == nil && c.ContactID == contactID && c.InboxID == ch.InboxID && c.TrashedAt == nil {
				found, delivery = &c, nil
			} else if err != nil && !store.IsNotFound(err) {
				return c, false, err
			}
		}
	}
	if found == nil {
		n, err := q.CountRecentConversations(ctx, store.CountRecentConversationsParams{
			WorkspaceID: ws, ChannelID: &ch.ChannelID, ContactID: contactID, Since: now.Add(-time.Hour),
		})
		if err != nil {
			return store.Conversation{}, false, err
		}
		if n >= newConversationsPerHour {
			latest, err := q.LatestContactConversation(ctx, store.LatestContactConversationParams{WorkspaceID: ws, ChannelID: &ch.ChannelID, ContactID: contactID})
			if store.IsNotFound(err) {
				return latest, false, errIngestRateLimited
			}
			if err != nil {
				return latest, false, err
			}
			if !spam || latest.Spam {
				found, delivery, notice = &latest, nil, nil
			}
		}
	}
	if found != nil {
		c, err := s.reopenConversation(ctx, q, events, ws, found.ID, now)
		return c, false, err
	}
	c, err := q.CreateConversation(ctx, store.CreateConversationParams{
		ID: newID(), WorkspaceID: ws, InboxID: ch.InboxID, ContactID: contactID, ChannelID: &ch.ChannelID,
		Subject: subject, Priority: string(oas.Normal), Spam: spam || startSpam, RelatedConversationID: related,
		EmailAddress: address, Automatic: automatic && delivery == nil, Now: now,
	})
	if err != nil {
		return c, false, err
	}
	var reply func() error
	if delivery != nil {
		created := c
		if c, err = q.SetConversationBroadcast(ctx, store.SetConversationBroadcastParams{WorkspaceID: ws, ID: c.ID, BroadcastID: &delivery.BroadcastID}); err != nil {
			return created, false, err
		}
		d := *delivery
		reply = func() error {
			_, err := s.broadcastReplyStart(ctx, q, events, c, d, contactID, now)
			return err
		}
	}
	if notice != nil {
		if err := s.noticeReplyStart(ctx, q, c, *notice, contactID, now); err != nil {
			return c, false, err
		}
	}
	body, err := conversationBody(ctx, q, c, nil)
	if err != nil {
		return c, false, err
	}
	events.conversation(realtime.ConversationCreated, c, body)
	if reply != nil {
		if err := reply(); err != nil {
			return c, false, err
		}
	}
	return c, true, nil
}

// forwardThread reports whether mail from sender that joined c, a conversation of another contact
// (so it passed DMARC), belongs to the members-only thread of a forward: it answers a forward the
// sender received, whatever participant row they have (even when the address resolved to the
// conversation's own contact, as an unconfirmed typed address does), or the sender is a forwarded
// participant.
// An answer makes an unknown or suggested address a forwarded participant; an active cc stays cc.
func (s *Server) forwardThread(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, m *email.Message, contactID uuid.UUID, sender string, now time.Time) (bool, error) {
	addr := strings.ToLower(sender)
	answer, err := q.IsForwardRecipient(ctx, store.IsForwardRecipientParams{
		WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Ids: slices.Concat(m.InReplyTo, m.References), Email: addr,
	})
	if err != nil || c.ContactID == contactID {
		return answer, err
	}
	p, err := q.GetConversationParticipant(ctx, store.GetConversationParticipantParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Email: addr})
	if err != nil && !store.IsNotFound(err) {
		return false, err
	}
	found := err == nil
	if !answer {
		return found && p.Role == participantForwarded, nil
	}
	var n int64
	switch {
	case !found:
		n, err = putParticipant(ctx, q, c, addr, participantActive, participantForwarded, now)
	case p.Status == participantSuggested:
		n, err = q.PromoteSuggestedToForwarded(ctx, store.PromoteSuggestedToForwardedParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Email: addr})
	}
	if err != nil || n == 0 {
		return true, err
	}
	return true, emitParticipants(ctx, q, events, c)
}

// checkKnownSenderCap refuses mail from an existing contact over the hourly cap before the message
// is parsed; checkSenderCap in the transaction stays the check that counts.
func (s *Server) checkKnownSenderCap(ctx context.Context, ws uuid.UUID, addr string, authenticated bool) error {
	id, err := s.st.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: addr})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	return s.checkSenderCap(ctx, s.st.Queries, ws, id, authenticated, s.now())
}

// checkSenderCap counts mail that passed DMARC and other mail separately, so forged mail in a
// customer's name cannot use up the cap of the customer's own mail.
func (s *Server) checkSenderCap(ctx context.Context, q *store.Queries, ws, contactID uuid.UUID, authenticated bool, now time.Time) error {
	limit := s.ingress.SenderHourlyCap
	if limit <= 0 {
		limit = defaultSenderHourlyCap
	}
	n, err := q.CountRecentInboundEmails(ctx, store.CountRecentInboundEmailsParams{WorkspaceID: ws, ContactID: contactID, Authenticated: authenticated, Since: now.Add(-time.Hour)})
	if err != nil {
		return err
	}
	if n >= int64(limit) {
		return errIngestRateLimited
	}
	return nil
}

func (s *Server) systemEvent(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, ev oas.MessageEvent, at time.Time) error {
	_, err := s.systemEventMessage(ctx, q, events, c, ev, at)
	return err
}

func (s *Server) systemEventMessage(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, ev oas.MessageEvent, at time.Time) (uuid.UUID, error) {
	msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
		ID: newID(), WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Kind: string(oas.MessageKindEvent),
		AuthorType: string(oas.AuthorTypeSystem), Event: mustJSON(ev), CreatedAt: at,
	})
	if err != nil {
		return uuid.UUID{}, err
	}
	events.conversation(realtime.MessageCreated, c, messageBody(msg, nil))
	return msg.ID, nil
}

func (s *Server) autoReply(ctx context.Context, q *store.Queries, events *eventBatch, ch store.FindEmailChannelByAddressRow, c store.Conversation, contactID uuid.UUID, now time.Time) error {
	if in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID}); err != nil || in.Purpose == purposeMail {
		return err
	}
	plan, err := s.planEmail(ctx, q, c)
	var apiErr *apiError
	if errors.As(err, &apiErr) || (err == nil && plan == nil) {
		return nil
	}
	if err != nil {
		return err
	}
	return s.sendGreeting(ctx, q, events, plan, ch, c, contactID, newID(), now)
}

// sendGreeting sends the channel's greeting as the message id, once for the contact in its interval.
func (s *Server) sendGreeting(ctx context.Context, q *store.Queries, events *eventBatch, plan *emailPlan, ch store.FindEmailChannelByAddressRow, c store.Conversation, contactID, id uuid.UUID, now time.Time) error {
	_, err := q.ClaimAutoReply(ctx, store.ClaimAutoReplyParams{
		WorkspaceID: c.WorkspaceID, ChannelID: ch.ChannelID, ContactID: contactID, Now: now,
		NotAfter: now.Add(-time.Duration(ch.AutoReplyIntervalHours) * time.Hour),
	})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	if subject := greetingSubject(c.Subject); subject != "" {
		plan.subject = subject
	}
	return s.sendAutomatic(ctx, q, events, plan, c, id, ch.AutoReplyText, now)
}

// sendAutomatic stores and queues a system message that answers mail by itself.
func (s *Server) sendAutomatic(ctx context.Context, q *store.Queries, events *eventBatch, plan *emailPlan, c store.Conversation, id uuid.UUID, text string, now time.Time) error {
	plan.auto = true
	direction, queued := string(oas.Out), deliveryQueued
	at := now.Add(time.Microsecond)
	msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
		ID: id, WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Kind: string(oas.MessageKindMessage),
		Direction: &direction, AuthorType: string(oas.AuthorTypeSystem), Body: text, CreatedAt: at,
		DeliveryState: &queued,
	})
	if err != nil {
		return err
	}
	summary, err := s.queueEmail(ctx, q, events, plan, msg)
	if err != nil {
		return err
	}
	if err := q.TouchConversation(ctx, store.TouchConversationParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Now: at, IsMessage: true}); err != nil {
		return err
	}
	if err := s.addUsage(ctx, q, c.WorkspaceID, 0, 1, 0); err != nil {
		return err
	}
	events.conversation(realtime.MessageCreated, c, withEmail(messageBody(msg, nil), summary))
	return nil
}

const greetingSubjectRunes = 60

// greetingSubject is the sender's subject without control or format characters and cut to
// greetingSubjectRunes at a word, so a greeting never repeats a long text verbatim.
func greetingSubject(subject string) string {
	clean := []rune(strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return ' '
		}
		return r
	}, subject)), " "))
	if len(clean) <= greetingSubjectRunes {
		return email.ReplySubject(string(clean))
	}
	cut := clean[:greetingSubjectRunes]
	for i := len(cut) - 1; i > greetingSubjectRunes/2; i-- {
		if cut[i] == ' ' {
			cut = cut[:i]
			break
		}
	}
	return email.ReplySubject(strings.TrimSpace(string(cut)) + "…")
}

// reopenConversation opens a conversation a contact wrote in again, with the events of the change.
func (s *Server) reopenConversation(ctx context.Context, q *store.Queries, events *eventBatch, ws, id uuid.UUID, now time.Time) (store.Conversation, error) {
	c, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return c, err
	}
	if c.Status == string(oas.ConversationStatusOpen) {
		return c, nil
	}
	updated, _, err := s.openConversation(ctx, q, events, c, nil, now)
	return updated, err
}

// openConversation opens a conversation that is not open; with the reason snooze_ended it is marked
// as returned. It also gives the id of the status_changed event.
func (s *Server) openConversation(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, reason *oas.EventReason, now time.Time) (store.Conversation, uuid.UUID, error) {
	var event uuid.UUID
	var returned *time.Time
	if snoozeEnded(reason) {
		returned = &now
	}
	updated, err := q.UpdateConversation(ctx, store.UpdateConversationParams{
		WorkspaceID: c.WorkspaceID, ID: c.ID, Subject: c.Subject, Status: string(oas.ConversationStatusOpen), Priority: c.Priority,
		AssigneeID: c.AssigneeID, Spam: c.Spam, FeedbackProgress: c.FeedbackProgress, SnoozeReturnedAt: returned, Now: now,
	})
	if err != nil {
		return c, event, err
	}
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return c, event, err
	}
	events.conversation(realtime.ConversationUpdated, updated, body)
	st, prev := oas.ConversationStatusOpen, oas.ConversationStatus(c.Status)
	event, err = s.systemEventMessage(ctx, q, events, updated, oas.MessageEvent{Type: oas.StatusChanged, Status: &st, PreviousStatus: &prev, Reason: reason}, now)
	if err != nil {
		return c, event, err
	}
	return updated, event, nil
}
