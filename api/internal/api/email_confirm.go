package api

import (
	"context"
	"html/template"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"golang.org/x/net/idna"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	emailConfirmTTL      = 24 * time.Hour
	emailConfirmsPerHour = 3
	emailConfirmPath     = "/email/confirm"
	confirmInboxNameMax  = 60
)

var (
	limitTypedConfirmPerAddressNet = limit{3, 24 * time.Hour}
	limitTypedConfirmPerAddress    = limit{10, 24 * time.Hour}
	limitTypedConfirmPerContact    = limit{6, 24 * time.Hour}
	limitTypedConfirmPerNet        = limit{30, 24 * time.Hour}
	limitTypedConfirmPerWorkspace  = limit{2000, 24 * time.Hour}
)

// typedConfirmation is a confirmation mail for a typed address, to send once its transaction
// committed.
type typedConfirmation struct {
	msg             mail.Message
	ws, id, contact uuid.UUID
}

// sendMail hands a mail to the server mailer, which sends it after the request has answered
// (mail.Async), and only logs a failure.
func (s *Server) sendMail(ctx context.Context, msg mail.Message) {
	if err := s.mailer.Send(context.WithoutCancel(ctx), msg); err != nil {
		s.log.WarnContext(ctx, "mail", slog.String("subject", msg.Subject), slog.Any("error", err))
	}
}

// requestEmailConfirmation records a typed address for confirmation and returns the mail to send
// once the transaction commits, or nil when no mail is due.
func (s *Server) requestEmailConfirmation(ctx context.Context, q *store.Queries, inbox store.Inbox, contactID uuid.UUID, addr string) (*typedConfirmation, error) {
	ws, now := inbox.WorkspaceID, s.now()
	if _, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: addr}); !store.IsNotFound(err) {
		return nil, err
	}
	n, err := q.CountEmailConfirmations(ctx, store.CountEmailConfirmationsParams{WorkspaceID: ws, ContactID: contactID, Since: now.Add(-time.Hour)})
	if err != nil || n >= emailConfirmsPerHour {
		return nil, err
	}
	outcome, err := typedEmailOutcome(ctx, q, ws, addr, now)
	if err != nil {
		return nil, err
	}
	token := ws.String() + "." + randomToken(32)
	id, expires := newID(), now.Add(emailConfirmTTL)
	switch outcome {
	case typedEmailUndeliverable:
		return nil, q.CreateBouncedEmailConfirmation(ctx, store.CreateBouncedEmailConfirmationParams{
			WorkspaceID: ws, ID: id, ContactID: contactID, InboxID: inbox.ID, Email: addr, TokenHash: hashSecret(token), Now: now, ExpiresAt: expires,
		})
	case typedEmailSilent:
		return nil, q.CreateEmailConfirmation(ctx, store.CreateEmailConfirmationParams{
			WorkspaceID: ws, ID: id, ContactID: contactID, InboxID: inbox.ID, Email: addr, TokenHash: hashSecret(token), Now: now, ExpiresAt: expires,
		})
	}
	msgID := s.confirmationMessageID()
	if err := q.CreateEmailConfirmation(ctx, store.CreateEmailConfirmationParams{
		WorkspaceID: ws, ID: id, ContactID: contactID, InboxID: inbox.ID, Email: addr,
		TokenHash: hashSecret(token), HeaderMessageID: &msgID, Now: now, ExpiresAt: expires,
	}); err != nil {
		return nil, err
	}
	brand := inboxMailBrand(inbox)
	brand.Name = confirmInboxName(inbox.Name)
	msg, err := mail.RenderAs(brand, "confirm_email", inbox.DefaultLocale, map[string]any{
		"Inbox": brand.Name, "URL": s.auth.PublicURL + emailConfirmPath + "?token=" + url.QueryEscape(token),
		"Hours": int(emailConfirmTTL / time.Hour),
	})
	if err != nil {
		return nil, err
	}
	msg.To, msg.MessageID = addr, msgID
	msg.OnRelayed = func(ctx context.Context, relayID string) {
		if err := s.st.SetEmailConfirmationRelayID(ctx, store.SetEmailConfirmationRelayIDParams{WorkspaceID: ws, ID: id, RelayMessageID: &relayID}); err != nil {
			s.log.WarnContext(ctx, "confirmation relay id", slog.Any("error", err))
		}
	}
	return &typedConfirmation{msg: msg, ws: ws, id: id, contact: contactID}, nil
}

// sendTypedConfirmation sends a confirmation mail for a typed address, if one is due, within the
// limits per address from the caller's network, per address on the server, per contact, per
// network in the workspace and per workspace. All are taken together or not at all, so a refused
// request spends nobody's budget: others cannot use up an address's mails from their own networks.
// It runs after the transaction committed, so the limits count only mails that are due. A mail
// the limits hold back marks its confirmation `limited` and tells the contact's streams; it says
// whether that happened.
func (s *Server) sendTypedConfirmation(ctx context.Context, tc *typedConfirmation) (bool, error) {
	if tc == nil {
		return false, nil
	}
	addr, network := confirmAddressKey(tc.msg.To), rateNet(s.clientIP(requestFrom(ctx)))
	if ok, _ := s.limits.takeEvery(ctx,
		rateTake{"typed-confirm:address-net:" + addr + ":" + network, limitTypedConfirmPerAddressNet, 1},
		rateTake{"typed-confirm:address:" + addr, limitTypedConfirmPerAddress, 1},
		rateTake{"typed-confirm:contact:" + tc.contact.String(), limitTypedConfirmPerContact, 1},
		rateTake{"typed-confirm:net:" + tc.ws.String() + ":" + network, limitTypedConfirmPerNet, 1},
		rateTake{"typed-confirm:workspace:" + tc.ws.String(), limitTypedConfirmPerWorkspace, 1},
	); ok {
		s.sendMail(ctx, tc.msg)
		return false, nil
	}
	return true, s.inTx(ctx, tc.ws, func(q *store.Queries, events *eventBatch) error {
		if err := q.HoldEmailConfirmation(ctx, store.HoldEmailConfirmationParams{WorkspaceID: tc.ws, ID: tc.id, Now: s.now()}); err != nil {
			return err
		}
		row, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: tc.ws, ID: tc.contact})
		if err != nil {
			return err
		}
		body, err := s.contactBody(ctx, q, tc.ws, allInboxScope, row)
		if err != nil {
			return err
		}
		events.add(realtime.ContactUpdated, nil, nil, body)
		return nil
	})
}

// confirmAddressKey is an address as the per-address limits count it: without case and `+tag`,
// the domain in its ASCII (IDNA) form, and without dots where the provider ignores them, so
// spellings of one mailbox count together.
func confirmAddressKey(addr string) string {
	addr = strings.ToLower(addr)
	at := strings.LastIndexByte(addr, '@')
	if at < 0 {
		return addr
	}
	local, domain := addr[:at], addr[at+1:]
	if ascii, err := idna.Lookup.ToASCII(domain); err == nil {
		domain = strings.ToLower(ascii)
	}
	local, _, _ = strings.Cut(local, "+")
	if domain == "googlemail.com" {
		domain = "gmail.com"
	}
	if domain == "gmail.com" {
		local = strings.ReplaceAll(local, ".", "")
	}
	return local + "@" + domain
}

// confirmInboxName is the inbox name as the confirmation mail shows it: the workspace chose it, and
// the mail goes to an address nobody has confirmed, so it is one short line.
func confirmInboxName(name string) string {
	name = strings.Join(strings.Fields(oneLine(name)), " ")
	if utf8.RuneCountInString(name) <= confirmInboxNameMax {
		return name
	}
	return strings.TrimSpace(truncateRunes(name, confirmInboxNameMax-1)) + "…"
}

type typedEmailDelivery int

const (
	typedEmailSend typedEmailDelivery = iota
	typedEmailUndeliverable
	typedEmailSilent
)

// A bounce is public (anyone can mail the address); any other suppression must look like a sent link.
func typedEmailOutcome(ctx context.Context, q *store.Queries, ws uuid.UUID, addr string, now time.Time) (typedEmailDelivery, error) {
	reason, err := q.EmailSuppressionReason(ctx, store.EmailSuppressionReasonParams{WorkspaceID: ws, Email: addr, Expired: now.Add(-jobs.EmailConfirmationRetention)})
	switch {
	case store.IsNotFound(err):
		return typedEmailSend, nil
	case err != nil:
		return 0, err
	case reason == suppressBounce:
		return typedEmailUndeliverable, nil
	default:
		return typedEmailSilent, nil
	}
}

func (s *Server) confirmationMessageID() string {
	domain := "yuva.invalid"
	if len(s.ingress.OwnAddresses) > 0 {
		if _, d, ok := strings.Cut(s.ingress.OwnAddresses[0], "@"); ok && d != "" {
			domain = d
		}
	} else if u, err := url.Parse(s.auth.PublicURL); err == nil && u.Hostname() != "" {
		domain = u.Hostname()
	}
	return "confirm." + randomToken(18) + "@" + domain
}

func (s *Server) emailConfirmationState(ctx context.Context, q *store.Queries, c contactRow, current *string) (*oas.ClientEmailConfirmation, error) {
	want := c.TypedEmail
	if want == nil {
		want = current
	}
	if want == nil {
		return nil, nil
	}
	r, err := q.LatestEmailConfirmation(ctx, store.LatestEmailConfirmationParams{WorkspaceID: c.WorkspaceID, ContactID: c.ID, Email: *want})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out := &oas.ClientEmailConfirmation{Email: oas.Email(r.Email)}
	switch {
	case c.TypedEmail == nil:
		if r.ConfirmedAt == nil {
			return nil, nil
		}
		out.State = oas.EmailConfirmationConfirmed
	case r.BouncedAt != nil:
		out.State = oas.EmailConfirmationUndeliverable
	case r.ConfirmedAt == nil && r.HeldAt != nil && r.ExpiresAt.After(s.now()):
		out.State = oas.EmailConfirmationLimited
	case r.ConfirmedAt == nil && r.ExpiresAt.After(s.now()):
		out.State, out.ExpiresAt = oas.EmailConfirmationSent, &r.ExpiresAt
	default:
		return nil, nil
	}
	return out, nil
}

func confirmationWorkspace(token string) (uuid.UUID, bool) {
	head, _, ok := strings.Cut(token, ".")
	if !ok || len(token) > 200 {
		return uuid.Nil(), false
	}
	ws, err := uuid.Parse(head)
	return ws, err == nil
}

var confirmPage = template.Must(template.New("confirm").Parse(`<!doctype html>
<html lang="{{.W.Lang}}" dir="{{.W.Dir}}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{.Title}}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#222}button{font:inherit;padding:.5rem 1rem;cursor:pointer}</style>
</head><body><h1>{{.Title}}</h1>{{if .Text}}<p>{{.Text}}</p>{{end}}
{{if .Token}}<form method="post" action="{{.Action}}"><input type="hidden" name="token" value="{{.Token}}"><button type="submit">{{.W.Button}}</button></form>{{end}}
</body></html>`))

type confirmView struct {
	W                          confirmWords
	Lang                       string
	Title, Text, Token, Action string
}

func writeConfirmPage(w http.ResponseWriter, status int, v confirmView) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = confirmPage.Execute(w, v)
}

// emailConfirmView starts the page of a confirmation link, used or expired ones included.
func (s *Server) emailConfirmView(r *http.Request, token string) confirmView {
	var contact *string
	fallback := "en"
	if ws, ok := confirmationWorkspace(token); ok {
		l, err := s.st.GetEmailConfirmationLocales(r.Context(), store.GetEmailConfirmationLocalesParams{WorkspaceID: ws, TokenHash: hashSecret(token)})
		if err == nil {
			contact, fallback = l.Locale, l.DefaultLocale
		} else if !store.IsNotFound(err) {
			s.log.WarnContext(r.Context(), "email confirmation locales", slog.Any("error", err))
		}
	}
	code, keep := readerLanguage(r, contact, fallback)
	return confirmView{W: confirmWordsFor(code), Lang: keep}
}

func (v confirmView) gone(w http.ResponseWriter) {
	v.Title, v.Text = v.W.GoneTitle, v.W.GoneText
	writeConfirmPage(w, http.StatusNotFound, v)
}

func (v confirmView) failed(w http.ResponseWriter) {
	v.Title = listWordsFor(v.W.Lang).Error
	writeConfirmPage(w, http.StatusInternalServerError, v)
}

// serveEmailConfirm shows a button for a confirmation link; only the POST it sends confirms, so a
// mail scanner that opens links confirms nothing.
func (s *Server) serveEmailConfirm(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	v := s.emailConfirmView(r, token)
	ws, ok := confirmationWorkspace(token)
	if !ok {
		v.gone(w)
		return
	}
	c, err := s.st.GetEmailConfirmation(r.Context(), store.GetEmailConfirmationParams{WorkspaceID: ws, TokenHash: hashSecret(token), Now: s.now()})
	if store.IsNotFound(err) {
		v.gone(w)
		return
	}
	if err != nil {
		s.log.ErrorContext(r.Context(), "email confirmation", slog.Any("error", err))
		v.failed(w)
		return
	}
	v.Title, v.Text = v.W.Title, strings.Replace(v.W.Text, "%s", c.Email, 1)
	v.Token, v.Action = token, withLanguage(emailConfirmPath, v.Lang)
	writeConfirmPage(w, http.StatusOK, v)
}

func (s *Server) serveEmailConfirmPost(w http.ResponseWriter, r *http.Request) {
	token := r.PostFormValue("token")
	v := s.emailConfirmView(r, token)
	ws, ok := confirmationWorkspace(token)
	if !ok {
		v.gone(w)
		return
	}
	confirmed := false
	err := s.inTx(r.Context(), ws, func(q *store.Queries, events *eventBatch) error {
		var err error
		confirmed, err = s.confirmEmail(r.Context(), q, events, ws, token)
		return err
	})
	if err != nil {
		s.log.ErrorContext(r.Context(), "email confirmation", slog.Any("error", err))
		v.failed(w)
		return
	}
	if !confirmed {
		v.gone(w)
		return
	}
	v.Title, v.Text = v.W.DoneTitle, v.W.DoneText
	writeConfirmPage(w, http.StatusOK, v)
}

// confirmEmail makes a typed address one of its contact's addresses when the contact still has it
// typed and no contact owns it.
func (s *Server) confirmEmail(ctx context.Context, q *store.Queries, events *eventBatch, ws uuid.UUID, token string) (bool, error) {
	now := s.now()
	var ct store.LockContactRow
	for tries := 0; ; tries++ {
		sent, err := q.GetEmailConfirmation(ctx, store.GetEmailConfirmationParams{WorkspaceID: ws, TokenHash: hashSecret(token), Now: now})
		if store.IsNotFound(err) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		if err := q.ShareLockSpamSender(ctx, store.ShareLockSpamSenderParams{WorkspaceID: ws, ContactID: sent.ContactID}); err != nil {
			return false, err
		}
		ct, err = q.LockContact(ctx, store.LockContactParams{WorkspaceID: ws, ID: sent.ContactID})
		if err == nil {
			break
		}
		// A merge that ended meanwhile moved the link to the contact that stays.
		if !store.IsNotFound(err) {
			return false, err
		}
		if tries == 1 {
			return false, nil
		}
	}
	c, err := q.TakeEmailConfirmation(ctx, store.TakeEmailConfirmationParams{WorkspaceID: ws, TokenHash: hashSecret(token), Now: now})
	if store.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	discard := func() (bool, error) {
		if err := q.DeleteEmailConfirmation(ctx, store.DeleteEmailConfirmationParams{WorkspaceID: ws, ID: c.ID}); err != nil {
			return false, err
		}
		row, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: ct.ID})
		if err != nil {
			return false, err
		}
		body, err := s.contactBody(ctx, q, ws, allInboxScope, row)
		if err != nil {
			return false, err
		}
		events.add(realtime.ContactUpdated, nil, nil, body)
		return false, nil
	}
	if ct.TypedEmail == nil || *ct.TypedEmail != c.Email {
		return discard()
	}
	if _, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: c.Email}); err == nil {
		return discard()
	} else if !store.IsNotFound(err) {
		return false, err
	}
	n, err := q.CountContactEmails(ctx, store.CountContactEmailsParams{WorkspaceID: ws, ContactID: ct.ID})
	if err != nil {
		return false, err
	}
	if err := q.AddContactEmail(ctx, store.AddContactEmailParams{WorkspaceID: ws, ContactID: ct.ID, Email: c.Email, Position: int32(n)}); err != nil {
		return false, err
	}
	r, err := q.SetContactTypedEmail(ctx, store.SetContactTypedEmailParams{WorkspaceID: ws, ID: ct.ID, Now: now})
	if err != nil {
		return false, err
	}
	transcripts, err := q.ListConfirmationTranscripts(ctx, store.ListConfirmationTranscriptsParams{WorkspaceID: ws, ContactID: ct.ID, Email: c.Email, Now: now})
	if err != nil {
		return false, err
	}
	if err := q.DeleteContactEmailConfirmations(ctx, store.DeleteContactEmailConfirmationsParams{
		WorkspaceID: ws, ContactID: ct.ID, Keep: c.ID,
	}); err != nil {
		return false, err
	}
	if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: ws, ID: ct.ID}); err != nil {
		return false, err
	}
	waiting, err := q.ListConversationsWithPendingReplies(ctx, store.ListConversationsWithPendingRepliesParams{WorkspaceID: ws, ContactID: ct.ID})
	if err != nil {
		return false, err
	}
	for _, id := range waiting {
		s.scheduleContinuity(events, ws, id, now)
	}
	body, err := s.contactBody(ctx, q, ws, allInboxScope, contactRow(r))
	if err != nil {
		return false, err
	}
	events.add(realtime.ContactUpdated, nil, nil, body)
	return true, queueConfirmedTranscripts(ctx, q, events, ws, c.ID, transcripts)
}
