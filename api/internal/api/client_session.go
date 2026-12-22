package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const visitorPrefix = "yuva_v_"

var (
	errUnknownChannelKey  = problem(http.StatusNotFound, "not_found", "no chat or app channel has this key")
	errAnonymousForbidden = problem(http.StatusForbidden, "anonymous_not_allowed", "this channel needs an identity token")
	errAnonymousLimit     = problem(http.StatusTooManyRequests, "anonymous_limit", "too many new visitors from this address in the last hour; try again later")
)

func identitySecretContext(workspaceID, inboxID uuid.UUID) []byte {
	return append(append([]byte{}, workspaceID[:]...), inboxID[:]...)
}

func (s *Server) CreateClientSession(ctx context.Context, req oas.CreateClientSessionRequestObject) (oas.CreateClientSessionResponseObject, error) {
	b := req.Body
	addr := s.clientIP(requestFrom(ctx))
	if err := s.rateLimit(ctx, rateCheck{"session:ip:" + rateIP(addr), limitSessionPerIP}); err != nil {
		return nil, err
	}
	key := strings.TrimSpace(b.ChannelKey)
	if key == "" || len(key) > 200 {
		return nil, errValidation("channel_key is required")
	}
	ch, err := s.st.FindChatChannelByKey(ctx, key)
	if store.IsNotFound(err) {
		return nil, errUnknownChannelKey
	}
	if err != nil {
		return nil, err
	}
	if err := s.rateLimit(ctx, sharedChecks(addr, "session:channel:"+ch.ChannelID.String(), budgetSessions)...); err != nil {
		return nil, err
	}
	if !s.originAllowedFor(ctx, ch.WorkspaceID, originFrom(ctx), ch.Kind, ch.AllowedOrigins) {
		s.sawOrigin(ch.WorkspaceID, ch.ChannelID, ch.InboxID, ch.Kind, originFrom(ctx), false)
		return nil, errOriginRefused
	}
	ws := ch.WorkspaceID
	inbox, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: ch.InboxID})
	if err != nil {
		return nil, err
	}
	var claims *identityClaims
	if b.IdentityToken != nil && strings.TrimSpace(*b.IdentityToken) != "" {
		secret, err := s.secrets.Open(inbox.IdentitySecret, identitySecretContext(ws, inbox.ID))
		if err != nil {
			return nil, err
		}
		c, err := verifyIdentityToken(strings.TrimSpace(*b.IdentityToken), secret, s.now())
		if err != nil {
			return nil, err
		}
		claims = &c
	} else if !ch.AllowAnonymous {
		return nil, errAnonymousForbidden
	}
	info, err := cleanClientInfo(b.ClientInfo)
	if err != nil {
		return nil, err
	}
	var visitor string
	if b.VisitorId != nil {
		visitor = strings.TrimSpace(*b.VisitorId)
	}
	chat := chatChannelOf(ch)
	var out oas.ClientSession
	for attempt := 0; ; attempt++ {
		out, err = s.startContactSession(ctx, chat, s.effectiveLimits(ch.AttachmentMaxBytes, ch.AttachmentTypes), inbox, claims, visitor, info)
		if err == nil || attempt == 1 || !store.IsUniqueViolation(err) {
			break
		}
	}
	if err != nil {
		return nil, err
	}
	s.sawOrigin(ws, ch.ChannelID, ch.InboxID, ch.Kind, originFrom(ctx), true)
	return oas.CreateClientSession201JSONResponse(out), nil
}

func chatChannelOf(ch store.FindChatChannelByKeyRow) store.ChatChannel {
	return store.ChatChannel{
		WorkspaceID: ch.WorkspaceID, ChannelID: ch.ChannelID, PublicKey: ch.PublicKey, AllowedOrigins: ch.AllowedOrigins,
		AllowAnonymous: ch.AllowAnonymous, AskEmailOffline: ch.AskEmailOffline, Greeting: ch.Greeting,
		LauncherPosition: ch.LauncherPosition, LauncherColor: ch.LauncherColor, Platforms: ch.Platforms, Discussions: ch.Discussions, AnnounceUpdates: ch.AnnounceUpdates,
		ReplyPreview: ch.ReplyPreview, ReplySound: ch.ReplySound, Transcript: ch.Transcript,
		PreChatName: ch.PreChatName, PreChatEmail: ch.PreChatEmail, PreChatTiming: ch.PreChatTiming,
		GreetingTranslations: ch.GreetingTranslations,
	}
}

func clientDiscussionMode(chat store.ChatChannel) oas.DiscussionMode {
	if len(chat.AllowedOrigins) == 0 || chat.Discussions == "" {
		return oas.DiscussionModeOff
	}
	return oas.DiscussionMode(chat.Discussions)
}

func (s *Server) GetClientChannel(ctx context.Context, req oas.GetClientChannelRequestObject) (oas.GetClientChannelResponseObject, error) {
	if err := s.rateLimit(ctx, rateCheck{"channel:ip:" + rateIP(s.clientIP(requestFrom(ctx))), limitChannelPerIP}); err != nil {
		return nil, err
	}
	key := strings.TrimSpace(req.ChannelKey)
	if key == "" || len(key) > 200 {
		return nil, errUnknownChannelKey
	}
	ch, err := s.st.FindChatChannelByKey(ctx, key)
	if store.IsNotFound(err) {
		return nil, errUnknownChannelKey
	}
	if err != nil {
		return nil, err
	}
	if !s.originAllowedFor(ctx, ch.WorkspaceID, originFrom(ctx), ch.Kind, ch.AllowedOrigins) {
		s.sawOrigin(ch.WorkspaceID, ch.ChannelID, ch.InboxID, ch.Kind, originFrom(ctx), false)
		return nil, errOriginRefused
	}
	inbox, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ch.WorkspaceID, ID: ch.InboxID})
	if err != nil {
		return nil, err
	}
	out, err := s.clientInbox(ctx, s.st.Queries, inbox, chatChannelOf(ch), s.effectiveLimits(ch.AttachmentMaxBytes, ch.AttachmentTypes))
	if err != nil {
		return nil, err
	}
	s.sawOrigin(ch.WorkspaceID, ch.ChannelID, ch.InboxID, ch.Kind, originFrom(ctx), true)
	return oas.GetClientChannel200JSONResponse(out), nil
}

func (s *Server) startContactSession(ctx context.Context, chat store.ChatChannel, limits attachLimits, inbox store.Inbox, claims *identityClaims, visitor string, info []byte) (oas.ClientSession, error) {
	ws := chat.WorkspaceID
	var (
		out     oas.ClientSession
		confirm *typedConfirmation
		contact contactRow
	)
	err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		var err error
		if claims != nil && claims.jti != "" {
			if err := s.useTokenID(ctx, q, inbox, *claims); err != nil {
				return err
			}
		}
		if claims != nil {
			contact, err = s.identifyContact(ctx, q, events, inbox, *claims, visitor)
		} else {
			contact, visitor, err = s.anonymousContact(ctx, q, chat.ChannelID, inbox, visitor)
			out.VisitorId = &visitor
		}
		if err != nil {
			return err
		}
		if contact.Blocked {
			return errContactBlocked
		}
		if claims != nil {
			if confirm, err = s.confirmTokenEmail(ctx, q, inbox, contact, *claims); err != nil {
				return err
			}
		}
		now := s.now()
		token := contactTokenPrefix + randomToken(32)
		sess, err := q.CreateContactSession(ctx, store.CreateContactSessionParams{
			ID: newID(), WorkspaceID: ws, ChannelID: chat.ChannelID, InboxID: inbox.ID, ContactID: contact.ID,
			TokenHash: hashSecret(token), Identified: claims != nil, Now: now, ExpiresAt: now.Add(contactSessionTTL), ClientInfo: info,
		})
		if err != nil {
			return err
		}
		out.Token, out.ExpiresAt = token, sess.ExpiresAt
		if out.Contact, err = s.clientContactBody(ctx, q, contact, claims != nil); err != nil {
			return err
		}
		out.Inbox, err = s.clientInbox(ctx, q, inbox, chat, limits)
		return err
	})
	if err != nil {
		return out, err
	}
	held, err := s.sendTypedConfirmation(ctx, confirm)
	if err != nil || !held {
		return out, err
	}
	c, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: contact.ID})
	if err != nil {
		return out, err
	}
	out.Contact, err = s.clientContactBody(ctx, s.st.Queries, c, true)
	return out, err
}

// confirmTokenEmail asks once for a confirmation of the unverified e-mail an identity token
// brought, which the contact keeps like a typed address: the first session that brings it gets the
// link, later ones do not ask again.
func (s *Server) confirmTokenEmail(ctx context.Context, q *store.Queries, inbox store.Inbox, c contactRow, claims identityClaims) (*typedConfirmation, error) {
	if claims.email == "" || claims.emailVerified || c.TypedEmail == nil || *c.TypedEmail != claims.email {
		return nil, nil
	}
	_, err := q.LatestEmailConfirmation(ctx, store.LatestEmailConfirmationParams{WorkspaceID: c.WorkspaceID, ContactID: c.ID, Email: claims.email})
	if err == nil || !store.IsNotFound(err) {
		return nil, err
	}
	return s.requestEmailConfirmation(ctx, q, inbox, c.ID, claims.email)
}

var errTokenReused = errIdentity("the token's jti was already used")

// useTokenID makes a token that carries a jti single-use within its lifetime.
func (s *Server) useTokenID(ctx context.Context, q *store.Queries, inbox store.Inbox, c identityClaims) error {
	now := s.now()
	if err := q.DeleteExpiredIdentityTokenIDs(ctx, store.DeleteExpiredIdentityTokenIDsParams{WorkspaceID: inbox.WorkspaceID, InboxID: inbox.ID, Now: now.Add(-identityLeeway)}); err != nil {
		return err
	}
	n, err := q.UseIdentityTokenID(ctx, store.UseIdentityTokenIDParams{WorkspaceID: inbox.WorkspaceID, InboxID: inbox.ID, Jti: c.jti, ExpiresAt: c.exp})
	if err != nil {
		return err
	}
	if n == 0 {
		return errTokenReused
	}
	return nil
}

func (s *Server) anonymousContact(ctx context.Context, q *store.Queries, channelID uuid.UUID, inbox store.Inbox, visitor string) (contactRow, string, error) {
	ws := inbox.WorkspaceID
	if visitor != "" {
		id, err := q.GetChatVisitor(ctx, store.GetChatVisitorParams{WorkspaceID: ws, InboxID: inbox.ID, VisitorHash: hashSecret(visitor)})
		if err == nil {
			c, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: id})
			return c, visitor, err
		}
		if !store.IsNotFound(err) {
			return contactRow{}, "", err
		}
	}
	now := s.now()
	key := "anonymous:" + channelID.String() + ":" + rateIP(s.clientIP(requestFrom(ctx)))
	if !s.limits.allow(ctx, q, key, limit{s.chat.AnonymousContactsPerHour, time.Hour}) {
		return contactRow{}, "", errAnonymousLimit
	}
	r, err := q.CreateContact(ctx, store.CreateContactParams{ID: newID(), WorkspaceID: ws, Attributes: []byte("{}"), Now: now})
	if err != nil {
		return contactRow{}, "", err
	}
	visitor = visitorPrefix + randomToken(24)
	if err := q.CreateChatVisitor(ctx, store.CreateChatVisitorParams{
		WorkspaceID: ws, InboxID: inbox.ID, VisitorHash: hashSecret(visitor), ContactID: r.ID, CreatedAt: now,
	}); err != nil {
		return contactRow{}, "", err
	}
	return contactRow(r), visitor, nil
}

// identifyContact finds the contact of a verified identity token: by external id, then by the
// token's verified e-mail on a contact without an external id in this inbox, then the anonymous
// visitor of this browser, or a new contact. An anonymous visitor of this browser that is not that
// contact is merged into it.
func (s *Server) identifyContact(ctx context.Context, q *store.Queries, events *eventBatch, inbox store.Inbox, c identityClaims, visitor string) (contactRow, error) {
	ws := inbox.WorkspaceID
	now := s.now()
	var visitorContact *uuid.UUID
	if visitor != "" {
		id, err := q.GetChatVisitor(ctx, store.GetChatVisitorParams{WorkspaceID: ws, InboxID: inbox.ID, VisitorHash: hashSecret(visitor)})
		if err == nil {
			inInbox, _, err := externalIDPlaces(ctx, q, ws, inbox.ID, id)
			if err != nil {
				return contactRow{}, err
			}
			if !inInbox {
				visitorContact = &id
			}
		} else if !store.IsNotFound(err) {
			return contactRow{}, err
		}
	}
	addExternal, verify, fillOnly, created := false, false, false, false
	id, err := q.GetContactIDByExternalID(ctx, store.GetContactIDByExternalIDParams{WorkspaceID: ws, InboxID: inbox.ID, ExternalID: c.sub})
	verify = err == nil
	if store.IsNotFound(err) && c.emailVerified {
		owner, oerr := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: c.email})
		if oerr != nil && !store.IsNotFound(oerr) {
			return contactRow{}, oerr
		}
		if oerr == nil {
			inInbox, elsewhere, xerr := externalIDPlaces(ctx, q, ws, inbox.ID, owner)
			if xerr != nil {
				return contactRow{}, xerr
			}
			if !inInbox {
				addExternal, fillOnly, id, err = true, elsewhere, owner, nil
			}
		}
	}
	if store.IsNotFound(err) && visitorContact != nil {
		addExternal, id, err = true, *visitorContact, nil
	}
	if store.IsNotFound(err) {
		r, cerr := q.CreateContact(ctx, store.CreateContactParams{ID: newID(), WorkspaceID: ws, Attributes: []byte("{}"), Now: now})
		if cerr != nil {
			return contactRow{}, cerr
		}
		addExternal, created, id, err = true, true, r.ID, nil
	}
	if err != nil {
		return contactRow{}, err
	}
	merge := visitorContact != nil && *visitorContact != id
	var (
		visitorName  string
		visitorTyped bool
	)
	if merge {
		if err := lockSpamSenders(ctx, q, ws, *visitorContact, id); err != nil {
			return contactRow{}, err
		}
		if visitorContact.Compare(id) < 0 {
			v, err := q.HoldContact(ctx, store.HoldContactParams{WorkspaceID: ws, ID: *visitorContact})
			if err != nil && !store.IsNotFound(err) {
				return contactRow{}, err
			}
			visitorName = v.Name
		}
	}
	held, err := q.HoldContact(ctx, store.HoldContactParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return contactRow{}, err
	}
	cur := store.LockContactRow(held)
	if merge && visitorContact.Compare(id) > 0 {
		v, err := q.HoldContact(ctx, store.HoldContactParams{WorkspaceID: ws, ID: *visitorContact})
		if err != nil && !store.IsNotFound(err) {
			return contactRow{}, err
		}
		visitorName = v.Name
	}
	if verify {
		if err := q.VerifyContactExternalID(ctx, store.VerifyContactExternalIDParams{WorkspaceID: ws, InboxID: inbox.ID, ExternalID: c.sub}); err != nil {
			return contactRow{}, err
		}
	}
	if addExternal {
		if err := s.addExternalID(ctx, q, events, ws, inbox.ID, id, c.sub, externalIDToken, visitorContact == nil || id != *visitorContact); err != nil {
			return contactRow{}, err
		}
	}
	if merge {
		if visitorTyped, err = q.ContactNameTyped(ctx, store.ContactNameTypedParams{WorkspaceID: ws, ID: *visitorContact}); err != nil && !store.IsNotFound(err) {
			return contactRow{}, err
		}
		if err := s.mergeContact(ctx, q, events, ws, *visitorContact, id); err != nil {
			return contactRow{}, err
		}
	} else if visitorContact != nil {
		if err := q.DeleteChatVisitor(ctx, store.DeleteChatVisitorParams{WorkspaceID: ws, InboxID: inbox.ID, VisitorHash: hashSecret(visitor)}); err != nil {
			return contactRow{}, err
		}
	}
	if c.email != "" {
		owner, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: c.email})
		switch {
		case err != nil && !store.IsNotFound(err):
			return contactRow{}, err
		case err == nil && owner != id:
			s.log.InfoContext(ctx, "identity token e-mail belongs to another contact", "contact_id", id, "owner_id", owner)
		case err == nil:
		case c.emailVerified:
			n, err := q.CountContactEmails(ctx, store.CountContactEmailsParams{WorkspaceID: ws, ContactID: id})
			if err != nil {
				return contactRow{}, err
			}
			if err := q.AddContactEmail(ctx, store.AddContactEmailParams{WorkspaceID: ws, ContactID: id, Email: c.email, Position: int32(n)}); err != nil {
				return contactRow{}, err
			}
		case cur.TypedEmail == nil || *cur.TypedEmail != c.email:
			r, err := q.SetContactTypedEmail(ctx, store.SetContactTypedEmailParams{WorkspaceID: ws, ID: id, TypedEmail: &c.email, Now: now})
			if err != nil {
				return contactRow{}, err
			}
			cur = store.LockContactRow(r)
		}
	}
	name, locale, attrs := cur.Name, cur.Locale, cur.Attributes
	if c.name != nil && *c.name != "" && (!fillOnly || name == "") {
		name = *c.name
	}
	typed := name == "" && visitorName != "" && visitorTyped
	if name == "" {
		name = visitorName
	}
	if c.locale != nil && (!fillOnly || locale == nil) {
		locale = c.locale
	}
	if c.attrs != nil {
		merged := map[string]any{}
		_ = json.Unmarshal(cur.Attributes, &merged)
		var add map[string]any
		_ = json.Unmarshal(c.attrs, &add)
		defs, err := contactFieldDefs(ctx, q, ws)
		if err != nil {
			return contactRow{}, err
		}
		if _, dropped := keepValidContactFields(defs, add, false); len(dropped) > 0 {
			s.log.InfoContext(ctx, "identity token attributes dropped", "contact_id", id, "fields", dropped)
		}
		for k, v := range add {
			if _, taken := merged[k]; !fillOnly || !taken {
				merged[k] = v
			}
		}
		if attrs = mustJSON(merged); len(attrs) > maxAttributesBytes {
			attrs = mustJSON(add)
			if fillOnly {
				attrs = cur.Attributes
			}
		}
	}
	r, err := q.SetContactIdentity(ctx, store.SetContactIdentityParams{WorkspaceID: ws, ID: id, Name: name, Locale: locale, Attributes: attrs, Now: now})
	if err != nil {
		return contactRow{}, err
	}
	if typed {
		if err := q.KeepContactTypedName(ctx, store.KeepContactTypedNameParams{WorkspaceID: ws, ID: id, Name: name, Given: true}); err != nil {
			return contactRow{}, err
		}
	}
	if c.attrs != nil || created {
		previous := cur.Attributes
		if created {
			previous = nil
		}
		if err := s.attributesWritten(ctx, q, events, ws, id, []uuid.UUID{inbox.ID}, previous, r.Attributes); err != nil {
			return contactRow{}, err
		}
	}
	if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: ws, ID: id}); err != nil {
		return contactRow{}, err
	}
	body, err := s.contactBody(ctx, q, ws, allInboxScope, contactRow(r))
	if err != nil {
		return contactRow{}, err
	}
	events.add(realtime.ContactUpdated, nil, nil, body)
	return contactRow(r), nil
}

// externalIDPlaces reports whether a contact has an external id in the inbox and whether it has
// any in another inbox.
func externalIDPlaces(ctx context.Context, q *store.Queries, ws, inboxID, contactID uuid.UUID) (inInbox, elsewhere bool, err error) {
	rows, err := q.ListContactExternalIDs(ctx, store.ListContactExternalIDsParams{WorkspaceID: ws, ContactIds: []uuid.UUID{contactID}})
	for _, r := range rows {
		if r.InboxID == inboxID {
			inInbox = true
		} else {
			elsewhere = true
		}
	}
	return inInbox, elsewhere, err
}

// mergeContact moves an anonymous visitor's conversations, messages and verified addresses to the
// identified contact and deletes the visitor's contact.
func (s *Server) mergeContact(ctx context.Context, q *store.Queries, events *eventBatch, ws, from, to uuid.UUID) error {
	if _, err := s.moveContactRows(ctx, q, events, ws, from, to, false); err != nil {
		return err
	}
	if _, err := q.DeleteContact(ctx, store.DeleteContactParams{WorkspaceID: ws, ID: from}); err != nil {
		return err
	}
	events.add(realtime.ContactDeleted, nil, nil, oas.ContactRef{Id: from})
	return nil
}

// moveContactRows gives a contact's rows to the one it is merged into; the caller holds both. Rows
// others were still adding to it are waited for by locking it and moved in a second pass. The
// first pass comes before that lock, so nobody who holds a row it moves waits for the contact. It
// locks discussions before conversations, as linking feedback to an idea does.
func (s *Server) moveContactRows(ctx context.Context, q *store.Queries, events *eventBatch, ws, from, to uuid.UUID, externalIDs bool) (int, error) {
	if _, err := q.LockContactDiscussions(ctx, store.LockContactDiscussionsParams{WorkspaceID: ws, ContactID: from}); err != nil {
		return 0, err
	}
	conversations := store.MoveContactConversationsParams{WorkspaceID: ws, FromContact: from, ToContact: to, Now: s.now()}
	moved, err := q.MoveContactConversations(ctx, conversations)
	if err != nil {
		return 0, err
	}
	if err := moveContactChildren(ctx, q, events, ws, from, to, externalIDs, conversations.Now); err != nil {
		return 0, err
	}
	if _, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: ws, ID: from}); err != nil && !store.IsNotFound(err) {
		return 0, err
	}
	late, err := q.MoveContactConversations(ctx, conversations)
	if err != nil {
		return 0, err
	}
	moved = append(moved, late...)
	if err := moveContactChildren(ctx, q, events, ws, from, to, externalIDs, conversations.Now); err != nil {
		return 0, err
	}
	for _, row := range moved {
		c := store.Conversation(row)
		body, err := oneConversation(ctx, q, c)
		if err != nil {
			return 0, err
		}
		events.conversation(realtime.ConversationUpdated, c, body)
	}
	return len(moved), nil
}

func moveContactChildren(ctx context.Context, q *store.Queries, events *eventBatch, ws, from, to uuid.UUID, externalIDs bool, now time.Time) error {
	if err := q.MoveContactNotes(ctx, store.MoveContactNotesParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.MoveContactMessages(ctx, store.MoveContactMessagesParams{WorkspaceID: ws, FromContact: &from, ToContact: &to}); err != nil {
		return err
	}
	if err := q.MoveContactEmails(ctx, store.MoveContactEmailsParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.MoveContactPushDevices(ctx, store.MoveContactPushDevicesParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if externalIDs {
		if err := q.MoveContactExternalIDs(ctx, store.MoveContactExternalIDsParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
			return err
		}
	}
	if err := moveDiscussions(ctx, q, ws, from, to); err != nil {
		return err
	}
	if _, err := q.CopyContactTags(ctx, store.CopyContactTagsParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.MoveContactSubscriptions(ctx, store.MoveContactSubscriptionsParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.CopyInboxMailOptOuts(ctx, store.CopyInboxMailOptOutsParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := moveContactAnalytics(ctx, q, ws, from, to); err != nil {
		return err
	}
	if err := mergeContactCopies(ctx, q, ws, from, to, now); err != nil {
		return err
	}
	if err := q.MoveContactStatusDeliveries(ctx, store.MoveContactStatusDeliveriesParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.MoveContactEmailConfirmations(ctx, store.MoveContactEmailConfirmationsParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := dropContactDataExports(ctx, q, events, ws, from); err != nil {
		return err
	}
	if err := q.MoveOutOfOfficeReplies(ctx, store.MoveOutOfOfficeRepliesParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.MoveAutoReplies(ctx, store.MoveAutoRepliesParams{WorkspaceID: ws, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	return q.MoveSpamSenders(ctx, store.MoveSpamSendersParams{WorkspaceID: ws, FromContact: from, ToContact: to})
}

func (s *Server) clientContactBody(ctx context.Context, q *store.Queries, c contactRow, identified bool) (oas.ClientContact, error) {
	out := oas.ClientContact{Id: c.ID, Name: c.Name, Identified: identified}
	emails, err := q.ListContactEmails(ctx, store.ListContactEmailsParams{WorkspaceID: c.WorkspaceID, ContactIds: []uuid.UUID{c.ID}})
	if err != nil {
		return out, err
	}
	if len(emails) > 0 {
		e := oas.Email(emails[0].Email)
		out.Email = &e
	}
	if c.TypedEmail != nil {
		e := oas.Email(*c.TypedEmail)
		out.TypedEmail = &e
	}
	out.EmailConfirmation, err = s.emailConfirmationState(ctx, q, c, (*string)(out.Email))
	return out, err
}

func (s *Server) clientInbox(ctx context.Context, q *store.Queries, in store.Inbox, chat store.ChatChannel, limits attachLimits) (oas.ClientInbox, error) {
	b := inboxBody(in)
	web := len(chat.AllowedOrigins) > 0
	now := s.now()
	var accept string
	if r := requestFrom(ctx); r != nil {
		accept = r.Header.Get("Accept-Language")
	}
	out := oas.ClientInbox{
		Id: in.ID, Name: in.Name, Branding: clientBranding(b.Branding, accept), DefaultLocale: in.DefaultLocale, Timezone: in.Timezone,
		Mode: b.Mode, BusinessHours: clientBusinessHours(b.BusinessHours), OpenNow: inboxOpen(in, now), OpensAt: nextOpening(in, now),
		Chat: oas.ClientChatSettings{
			Greeting: greetingIn(accept, chat.Greeting, languageTexts(chat.GreetingTranslations)), LauncherPosition: oas.Right, LauncherColor: chat.LauncherColor,
			AskEmailOffline: chat.AskEmailOffline, AllowAnonymous: chat.AllowAnonymous, Discussions: clientDiscussionMode(chat),
			AnnounceUpdates: &chat.AnnounceUpdates, ReplyPreview: boolPtr(web && chat.ReplyPreview), ReplySound: boolPtr(web && chat.ReplySound),
		},
		AskForRating: in.AskForRating,
	}
	if web && (chat.PreChatName != string(oas.PreChatOff) || chat.PreChatEmail != string(oas.PreChatOff)) {
		out.Chat.PreChat = new(preChatBody(chat))
	}
	var err error
	if out.Chat.Transcript, err = clientTranscriptOn(ctx, q, in, chat); err != nil {
		return out, err
	}
	if web {
		if out.Chat.ProactiveMessages, err = s.clientProactiveMessages(ctx, q, chat, accept, out.OpenNow); err != nil {
			return out, err
		}
	}
	out.FeedbackCategories, out.FeedbackCategoryItems = clientCategories(inboxCategories(in), accept, in.DefaultLocale)
	if out.Chat.Greeting == "" && out.Branding.Greeting != nil {
		out.Chat.Greeting = *out.Branding.Greeting
	}
	if out.Chat.LauncherColor == nil {
		out.Chat.LauncherColor = b.Branding.Color
	}
	if chat.LauncherPosition != nil {
		out.Chat.LauncherPosition = oas.ChatLauncherPosition(*chat.LauncherPosition)
	}
	if in.Mode == string(oas.Async) {
		out.ExpectedReplyMinutes = in.ExpectedReplyMinutes
	}
	out.Attachments = clientAttachmentLimits(limits)
	if out.Presence, err = s.presence(ctx, q, in); err != nil {
		return out, err
	}
	if out.Status, err = s.clientStatus(ctx, q, in.ID, in.WorkspaceID); err != nil {
		return out, err
	}
	if out.Ai, err = s.clientInboxAI(ctx, q, in, chat.ChannelID); err != nil {
		return out, err
	}
	if out.Help, err = s.clientHelpInbox(ctx, q, in); err != nil {
		return out, err
	}
	if out.Roadmap, err = s.clientRoadmapInbox(ctx, q, in); err != nil {
		return out, err
	}
	if out.WhatsNew, err = s.clientWhatsNewInbox(ctx, q, in); err != nil {
		return out, err
	}
	out.AppUpdate, err = clientAppUpdate(ctx, q, chat, accept, in.DefaultLocale)
	return out, err
}

func (s *Server) clientSessionInfo(ctx context.Context, cp contactPrincipal) (oas.ClientSessionInfo, error) {
	var out oas.ClientSessionInfo
	c, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: cp.workspaceID, ID: cp.contactID})
	if err != nil {
		return out, err
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: cp.workspaceID, ID: cp.inboxID})
	if err != nil {
		return out, err
	}
	out.ExpiresAt = cp.expiresAt
	if out.Contact, err = s.clientContactBody(ctx, s.st.Queries, c, cp.identified); err != nil {
		return out, err
	}
	out.Inbox, err = s.clientInbox(ctx, s.st.Queries, in, cp.chat, cp.attach)
	return out, err
}

func (s *Server) GetClientSession(ctx context.Context, _ oas.GetClientSessionRequestObject) (oas.GetClientSessionResponseObject, error) {
	out, err := s.clientSessionInfo(ctx, contactFrom(ctx))
	if err != nil {
		return nil, err
	}
	return oas.GetClientSession200JSONResponse(out), nil
}

func (s *Server) DeleteClientSession(ctx context.Context, _ oas.DeleteClientSessionRequestObject) (oas.DeleteClientSessionResponseObject, error) {
	cp := contactFrom(ctx)
	if err := s.st.DeleteContactSession(ctx, store.DeleteContactSessionParams{WorkspaceID: cp.workspaceID, ID: cp.sessionID}); err != nil {
		return nil, err
	}
	return oas.DeleteClientSession204Response{}, nil
}

var (
	errNameNotAsked  = problem(http.StatusForbidden, "forbidden", "this channel does not ask for a name")
	errEmailNotAsked = problem(http.StatusForbidden, "forbidden", "this channel does not ask for an e-mail address")
	errNamedByToken  = problem(http.StatusForbidden, "forbidden", "a signed-in contact is named by the identity token")
)

func asksEmail(chat store.ChatChannel) bool {
	return chat.AskEmailOffline || chat.PreChatEmail != string(oas.PreChatOff)
}

func (s *Server) SetClientContactEmail(ctx context.Context, req oas.SetClientContactEmailRequestObject) (oas.SetClientContactEmailResponseObject, error) {
	cp := contactFrom(ctx)
	if !asksEmail(cp.chat) {
		return nil, errEmailNotAsked
	}
	if err := s.rateLimit(ctx, s.writeChecks(ctx, cp)...); err != nil {
		return nil, err
	}
	addr, err := normalizeEmail(req.Body.Email)
	if err != nil {
		return nil, err
	}
	out, err := s.saveTypedDetails(ctx, cp, nil, &addr)
	if err != nil {
		return nil, err
	}
	return oas.SetClientContactEmail200JSONResponse(out), nil
}

func (s *Server) UpdateClientContact(ctx context.Context, req oas.UpdateClientContactRequestObject) (oas.UpdateClientContactResponseObject, error) {
	cp := contactFrom(ctx)
	b := req.Body
	if b.Name != nil {
		if cp.chat.PreChatName == string(oas.PreChatOff) {
			return nil, errNameNotAsked
		}
		if cp.identified {
			return nil, errNamedByToken
		}
	}
	if b.Email != nil && !asksEmail(cp.chat) {
		return nil, errEmailNotAsked
	}
	if err := s.rateLimit(ctx, s.writeChecks(ctx, cp)...); err != nil {
		return nil, err
	}
	if b.Name == nil && b.Email == nil {
		return nil, errValidation("give name or email")
	}
	var name, addr *string
	if b.Name != nil {
		n, err := trimmed(strings.Join(strings.FieldsFunc(*b.Name, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " "), 1, 200, "name")
		if err != nil {
			return nil, err
		}
		name = &n
	}
	if b.Email != nil {
		a, err := normalizeEmail(oas.Email(*b.Email))
		if err != nil {
			return nil, err
		}
		addr = &a
	}
	out, err := s.saveTypedDetails(ctx, cp, name, addr)
	if err != nil {
		return nil, err
	}
	return oas.UpdateClientContact200JSONResponse(out), nil
}

// saveTypedDetails stores what a visitor typed about themselves: the name only over an empty one or
// their own earlier one, the address as an unconfirmed one that gets a confirmation link.
func (s *Server) saveTypedDetails(ctx context.Context, cp contactPrincipal, name, addr *string) (oas.ClientContact, error) {
	var (
		out     oas.ClientContact
		confirm *typedConfirmation
	)
	err := s.inTx(ctx, cp.workspaceID, func(q *store.Queries, events *eventBatch) error {
		locked, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: cp.workspaceID, ID: cp.contactID})
		if err != nil {
			return err
		}
		c, changed := contactRow(locked), false
		if name != nil {
			r, err := q.SetContactTypedName(ctx, store.SetContactTypedNameParams{WorkspaceID: cp.workspaceID, ID: cp.contactID, Name: *name, Now: s.now()})
			if err != nil && !store.IsNotFound(err) {
				return err
			}
			if err == nil {
				if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: cp.workspaceID, ID: cp.contactID}); err != nil {
					return err
				}
				c, changed = contactRow(r), true
			} else if err := q.KeepContactTypedName(ctx, store.KeepContactTypedNameParams{WorkspaceID: cp.workspaceID, ID: cp.contactID, Name: *name}); err != nil {
				return err
			}
		}
		if addr != nil {
			r, err := q.SetContactTypedEmail(ctx, store.SetContactTypedEmailParams{WorkspaceID: cp.workspaceID, ID: cp.contactID, TypedEmail: addr, Now: s.now()})
			if err != nil {
				return err
			}
			if confirm, err = s.confirmTypedEmail(ctx, q, cp, *addr); err != nil {
				return err
			}
			c, changed = contactRow(r), true
		}
		if out, err = s.clientContactBody(ctx, q, c, cp.identified); err != nil || !changed {
			return err
		}
		body, err := s.contactBody(ctx, q, cp.workspaceID, allInboxScope, c)
		if err != nil {
			return err
		}
		events.add(realtime.ContactUpdated, nil, nil, body)
		return nil
	})
	if err != nil {
		return out, err
	}
	held, err := s.sendTypedConfirmation(ctx, confirm)
	if err != nil || !held {
		return out, err
	}
	c, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: cp.workspaceID, ID: cp.contactID})
	if err != nil {
		return out, err
	}
	return s.clientContactBody(ctx, s.st.Queries, c, cp.identified)
}

func (s *Server) confirmTypedEmail(ctx context.Context, q *store.Queries, cp contactPrincipal, addr string) (*typedConfirmation, error) {
	inbox, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: cp.workspaceID, ID: cp.inboxID})
	if err != nil {
		return nil, err
	}
	return s.requestEmailConfirmation(ctx, q, inbox, cp.contactID, addr)
}

func (s *Server) writeChecks(ctx context.Context, cp contactPrincipal) []rateCheck {
	ip := s.clientIP(requestFrom(ctx))
	return append([]rateCheck{{"write:ip:" + rateIP(ip), limitWritePerIP}}, sharedChecks(ip, "write:channel:"+cp.channelID.String(), budgetWrites)...)
}
