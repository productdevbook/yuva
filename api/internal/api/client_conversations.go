package api

import (
	"context"
	"encoding/json"
	"errors"
	"mime"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	clientMessageFields      = []string{"body", "client_id", "page_url", "page_title", "client_info", "ask_person", "ai_consent"}
	clientConversationFields = []string{"subject", "body", "client_id", "page_url", "page_title", "help_article_id", "proactive_message_id", "client_info", "ask_person", "ai_consent"}
)

func clientAttachmentBody(a store.Attachment) oas.ClientAttachment {
	return oas.ClientAttachment{
		Id: a.ID, Filename: a.Filename, ContentType: a.ContentType, Size: a.SizeBytes, ContentId: a.ContentID, Inline: a.Inline,
	}
}

func clientAuthor(a oas.MessageAuthor, names map[uuid.UUID]string) oas.ClientMessageAuthor {
	out := oas.ClientMessageAuthor{Type: a.Type, Ai: a.Ai}
	switch a.Type {
	case oas.AuthorTypeMember:
		var name string
		if a.MemberId != nil {
			name = names[*a.MemberId]
		}
		ini := initials(name)
		out.Name, out.Initials = &name, &ini
	case oas.AuthorTypeBot:
		var name string
		if a.Name != nil {
			name = *a.Name
		}
		ini := initials(name)
		out.Name, out.Initials, out.AvatarUrl = &name, &ini, a.AvatarUrl
	}
	return out
}

func clientMessageBody(m messageRow, atts []store.Attachment, names map[uuid.UUID]string) oas.ClientMessage {
	out := oas.ClientMessage{
		Id: m.ID, ConversationId: m.ConversationID, Direction: oas.In, Body: m.Body, Html: m.Html, CreatedAt: m.CreatedAt,
		Author: clientAuthor(messageAuthor(m), names), Attachments: make([]oas.ClientAttachment, 0, len(atts)),
	}
	if m.Direction != nil {
		out.Direction = oas.Direction(*m.Direction)
	}
	if m.AuthorType == string(oas.AuthorTypeContact) {
		out.ClientId = m.ClientID
	}
	for _, a := range atts {
		out.Attachments = append(out.Attachments, clientAttachmentBody(a))
	}
	if cards := helpCardsOf(m.HelpCards); len(cards) > 0 {
		out.Cards = &cards
	}
	out.Redacted = trueOrNil(m.RedactedAt != nil)
	return out
}

func memberNames(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]string, error) {
	out := map[uuid.UUID]string{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.ListMemberNames(ctx, store.ListMemberNamesParams{WorkspaceID: workspaceID, Ids: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[r.ID] = r.Name
	}
	return out, nil
}

func clientConversationBody(c store.Conversation) oas.ClientConversation {
	return oas.ClientConversation{
		Id: c.ID, Kind: oas.ConversationKind(c.Kind), Feedback: conversationFeedback(c), Subject: c.Subject, Status: oas.ConversationStatus(c.Status), LastMessageAt: c.LastMessageAt, SplitAt: c.SplitAt, CreatedAt: c.CreatedAt,
		AiHandling: new(aiHandles(c)),
	}
}

// clientConversation is one of the contact's conversations in the session's inbox that is not in
// the trash.
func clientConversation(ctx context.Context, q *store.Queries, cp contactPrincipal, id uuid.UUID, lock bool) (store.Conversation, error) {
	c, err := clientConversationFollowing(ctx, q, cp, id, lock)
	if err == nil && c.TrashedAt != nil {
		return c, errConversationGone
	}
	return c, err
}

func clientConversationOrTrashed(ctx context.Context, q *store.Queries, cp contactPrincipal, id uuid.UUID, lock bool) (store.Conversation, error) {
	var (
		c   store.Conversation
		err error
	)
	if lock {
		c, err = q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: cp.workspaceID, ID: id})
	} else {
		c, err = q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: cp.workspaceID, ID: id})
	}
	if store.IsNotFound(err) || (err == nil && (c.InboxID != cp.inboxID || c.ContactID != cp.contactID || c.DraftOf != nil)) {
		return c, errConversationGone
	}
	return c, err
}

func clientConversationItems(ctx context.Context, q *store.Queries, cp contactPrincipal, rows []store.Conversation, now time.Time) ([]oas.ClientConversation, error) {
	workspaceID := cp.workspaceID
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: workspaceID, ID: cp.inboxID})
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	previews, err := q.ListConversationPreviews(ctx, store.ListConversationPreviewsParams{WorkspaceID: workspaceID, ConversationIds: ids})
	if err != nil {
		return nil, err
	}
	byConv := map[uuid.UUID]*oas.ClientMessagePreview{}
	for _, m := range previews {
		byConv[m.ConversationID] = &oas.ClientMessagePreview{Id: m.ID, AuthorType: oas.AuthorType(m.AuthorType), Text: previewText(m.Body), Redacted: trueOrNil(m.Redacted), CreatedAt: m.CreatedAt}
	}
	unreadIDs, err := q.ListUnreadForContact(ctx, store.ListUnreadForContactParams{WorkspaceID: workspaceID, ConversationIds: ids})
	if err != nil {
		return nil, err
	}
	unread := map[uuid.UUID]bool{}
	for _, id := range unreadIDs {
		unread[id] = true
	}
	reads, err := q.ListMemberReadPositions(ctx, store.ListMemberReadPositionsParams{WorkspaceID: workspaceID, ConversationIds: ids})
	if err != nil {
		return nil, err
	}
	readAt := map[uuid.UUID]*time.Time{}
	for _, r := range reads {
		readAt[r.ConversationID] = &r.ReadAt
	}
	out := make([]oas.ClientConversation, len(rows))
	for i, r := range rows {
		out[i] = clientConversationBody(r)
		out[i].Feedback = clientFeedback(ctx, in, out[i].Feedback)
		out[i].LastMessage, out[i].Unread, out[i].LastReadByMemberAt = byConv[r.ID], unread[r.ID], readAt[r.ID]
		out[i].CanRate, out[i].Rating = ratingState(ratingSince(in), r.Kind, r.Status, r.ClosedAt, r.RatedAt, r.Rating, now)
	}
	return out, nil
}

func (s *Server) ListClientConversations(ctx context.Context, req oas.ListClientConversationsRequestObject) (oas.ListClientConversationsResponseObject, error) {
	cp := contactFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	at, id, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	kinds, err := enumList(req.Params.Kind, "kind must be conversation or feedback")
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListContactConversations(ctx, store.ListContactConversationsParams{
		WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID, Kinds: kinds, CursorAt: at, CursorID: id, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	var next *string
	if len(rows) > int(lim) {
		rows = rows[:lim]
		last := rows[lim-1]
		pos := last.CreatedAt
		if last.LastMessageAt != nil {
			pos = *last.LastMessageAt
		}
		c := encodeCursor(pos, last.ID)
		next = &c
	}
	items, err := clientConversationItems(ctx, s.st.Queries, cp, rows, s.now())
	if err != nil {
		return nil, err
	}
	return oas.ListClientConversations200JSONResponse{Items: items, NextCursor: next}, nil
}

func (s *Server) GetClientUnread(ctx context.Context, _ oas.GetClientUnreadRequestObject) (oas.GetClientUnreadResponseObject, error) {
	cp := contactFrom(ctx)
	n, err := s.st.CountUnreadForContact(ctx, store.CountUnreadForContactParams{WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID})
	if err != nil {
		return nil, err
	}
	return oas.GetClientUnread200JSONResponse{Conversations: int32(n)}, nil
}

func (s *Server) GetClientConversation(ctx context.Context, req oas.GetClientConversationRequestObject) (oas.GetClientConversationResponseObject, error) {
	cp := contactFrom(ctx)
	c, err := clientConversation(ctx, s.st.Queries, cp, req.ConversationId, false)
	if err != nil {
		return nil, err
	}
	items, err := clientConversationItems(ctx, s.st.Queries, cp, []store.Conversation{c}, s.now())
	if err != nil {
		return nil, err
	}
	return oas.GetClientConversation200JSONResponse(items[0]), nil
}

func (s *Server) ListClientMessages(ctx context.Context, req oas.ListClientMessagesRequestObject) (oas.ListClientMessagesResponseObject, error) {
	cp := contactFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	at, id, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	c, err := clientConversation(ctx, s.st.Queries, cp, req.ConversationId, false)
	if err != nil {
		return nil, err
	}
	var rows []messageRow
	switch order := req.Params.Order; {
	case order == nil || *order == oas.ListClientMessagesParamsOrderAsc:
		var asc []store.ListPublicMessagesRow
		asc, err = s.st.ListPublicMessages(ctx, store.ListPublicMessagesParams{
			WorkspaceID: cp.workspaceID, ConversationID: c.ID, CursorAt: at, CursorID: id, Lim: lim + 1,
		})
		for _, r := range asc {
			rows = append(rows, messageRow(r))
		}
	case *order == oas.ListClientMessagesParamsOrderDesc:
		var desc []store.ListPublicMessagesDescRow
		desc, err = s.st.ListPublicMessagesDesc(ctx, store.ListPublicMessagesDescParams{
			WorkspaceID: cp.workspaceID, ConversationID: c.ID, CursorAt: at, CursorID: id, Lim: lim + 1,
		})
		for _, r := range desc {
			rows = append(rows, messageRow(r))
		}
	default:
		return nil, errValidation("order must be asc or desc")
	}
	if err != nil {
		return nil, err
	}
	var next *string
	if len(rows) > int(lim) {
		rows = rows[:lim]
		cur := encodeCursor(rows[lim-1].CreatedAt, rows[lim-1].ID)
		next = &cur
	}
	out, err := s.clientMessages(ctx, s.st.Queries, cp.workspaceID, rows)
	if err != nil {
		return nil, err
	}
	return oas.ListClientMessages200JSONResponse{Items: out, NextCursor: next}, nil
}

func (s *Server) clientMessages(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, rows []messageRow) ([]oas.ClientMessage, error) {
	ids := make([]uuid.UUID, len(rows))
	var members []uuid.UUID
	for i, r := range rows {
		ids[i] = r.ID
		if r.AuthorMemberID != nil {
			members = append(members, *r.AuthorMemberID)
		}
	}
	atts, err := messageAttachments(ctx, q, workspaceID, ids)
	if err != nil {
		return nil, err
	}
	names, err := memberNames(ctx, q, workspaceID, members)
	if err != nil {
		return nil, err
	}
	out := make([]oas.ClientMessage, len(rows))
	for i, r := range rows {
		out[i] = clientMessageBody(r, atts[r.ID], names)
	}
	return out, nil
}

func (s *Server) validateClientInput(in *messageInput) error {
	if len([]rune(in.body)) > maxMessageBodyRunes {
		return errValidation("body must be at most 65536 characters")
	}
	if strings.TrimSpace(in.body) == "" && len(in.files) == 0 {
		return errValidation("body is required unless files are attached")
	}
	if in.clientID != nil {
		id, err := trimmed(*in.clientID, 1, 200, "client_id")
		if err != nil {
			return err
		}
		in.clientID = &id
	}
	if in.subject != nil {
		v, err := trimmed(*in.subject, 0, 500, "subject")
		if err != nil {
			return err
		}
		in.subject = &v
	}
	return nil
}

func (s *Server) putUpload(ctx context.Context, f *upload) error {
	if f.saved == nil {
		return s.objects.Put(ctx, f.key, f.file, f.size, f.contentType)
	}
	r, err := s.objects.Open(ctx, f.saved.key)
	if errors.Is(err, storage.ErrNotFound) {
		return savedFileGone(f.saved.id)
	}
	if err != nil {
		return err
	}
	defer r.Close()
	return s.objects.Put(ctx, f.key, r, f.size, f.contentType)
}

func (s *Server) putUploads(ctx context.Context, in *messageInput) ([]string, error) {
	var stored []string
	for _, f := range in.files {
		if err := s.putUpload(ctx, f); err != nil {
			s.deleteObjects(ctx, stored)
			return nil, err
		}
		stored = append(stored, f.key)
	}
	return stored, nil
}

// addContactMessage writes the contact's message into c, reopening c when it is not open.
func (s *Server) addContactMessage(ctx context.Context, q *store.Queries, events *eventBatch, cp contactPrincipal, c store.Conversation, in *messageInput, isNew bool) (messageRow, []store.Attachment, error) {
	now := s.now()
	direction := string(oas.In)
	msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
		ID: newID(), WorkspaceID: cp.workspaceID, ConversationID: c.ID, Kind: string(oas.MessageKindMessage), Direction: &direction,
		AuthorType: string(oas.AuthorTypeContact), AuthorContactID: &cp.contactID, Body: in.body, ClientID: in.clientID, CreatedAt: now,
	})
	if err != nil {
		return msg, nil, err
	}
	var (
		atts  []store.Attachment
		total int64
	)
	for _, f := range in.files {
		a, err := q.CreateAttachment(ctx, store.CreateAttachmentParams{
			ID: f.id, WorkspaceID: cp.workspaceID, ConversationID: c.ID, MessageID: msg.ID, StorageKey: f.key,
			Filename: f.filename, ContentType: f.contentType, SizeBytes: f.size, CreatedAt: now,
		})
		if err != nil {
			return msg, nil, err
		}
		atts = append(atts, a)
		total += f.size
	}
	if c.Status != string(oas.ConversationStatusOpen) {
		updated, err := q.UpdateConversation(ctx, store.UpdateConversationParams{
			WorkspaceID: cp.workspaceID, ID: c.ID, Subject: c.Subject, Status: string(oas.ConversationStatusOpen), Priority: c.Priority,
			AssigneeID: c.AssigneeID, Spam: c.Spam, FeedbackProgress: c.FeedbackProgress, Now: now,
		})
		if err != nil {
			return msg, nil, err
		}
		body, err := oneConversation(ctx, q, updated)
		if err != nil {
			return msg, nil, err
		}
		events.conversation(realtime.ConversationUpdated, updated, body)
		st, prev := oas.ConversationStatusOpen, oas.ConversationStatus(c.Status)
		if err := s.systemEvent(ctx, q, events, updated, oas.MessageEvent{Type: oas.StatusChanged, Status: &st, PreviousStatus: &prev}, now.Add(time.Microsecond)); err != nil {
			return msg, nil, err
		}
	}
	if err := q.TouchConversation(ctx, store.TouchConversationParams{WorkspaceID: cp.workspaceID, ID: c.ID, Now: now, IsMessage: true}); err != nil {
		return msg, nil, err
	}
	var convs int64
	if isNew {
		convs = 1
	}
	if err := s.addUsage(ctx, q, cp.workspaceID, convs, 1, total); err != nil {
		return msg, nil, err
	}
	events.conversation(realtime.MessageCreated, c, messageBody(msg, atts))
	if err := tellOfHeldWith(ctx, q, events, c, msg.ID); err != nil {
		return msg, nil, err
	}
	_, err = s.claimAI(ctx, q, events, c, msg, aiArrival{flooded: cp.aiFlooded, person: in.askPerson, agreed: in.aiConsent})
	return msg, atts, err
}

func (s *Server) CreateClientConversation(ctx context.Context, req oas.CreateClientConversationRequestObject) (oas.CreateClientConversationResponseObject, error) {
	cp := contactFrom(ctx)
	if err := s.rateLimit(ctx, s.writeChecks(ctx, cp)...); err != nil {
		return nil, err
	}
	var in *messageInput
	var rawPage, rawTitle *string
	var rawArticle, rawProactive *uuid.UUID
	var info []byte
	switch {
	case req.JSONBody != nil:
		b := req.JSONBody
		in = &messageInput{clientID: b.ClientId, subject: b.Subject, askPerson: boolOr(b.AskPerson, false), aiConsent: boolOr(b.AiConsent, false)}
		if b.Body != nil {
			in.body = *b.Body
		}
		rawPage, rawTitle, rawArticle, rawProactive = b.PageUrl, b.PageTitle, b.HelpArticleId, b.ProactiveMessageId
		var err error
		if info, err = cleanClientInfo(b.ClientInfo); err != nil {
			return nil, err
		}
	case req.MultipartBody != nil:
		var err error
		if in, err = s.readMultipart(req.MultipartBody, cp.workspaceID, clientConversationFields, cp.attach); err != nil {
			return nil, err
		}
		if err := in.aiChoices(); err != nil {
			in.close()
			return nil, err
		}
		if v, ok := in.extra["client_info"]; ok {
			if info, err = parseClientInfoField(v); err != nil {
				in.close()
				return nil, err
			}
		}
		if v, ok := in.extra["page_url"]; ok {
			rawPage = &v
		}
		if v, ok := in.extra["page_title"]; ok {
			rawTitle = &v
		}
		if v, ok := in.extra["help_article_id"]; ok {
			if id, err := uuid.Parse(strings.TrimSpace(v)); err == nil {
				rawArticle = &id
			}
		}
		if v, ok := in.extra["proactive_message_id"]; ok {
			if id, err := uuid.Parse(strings.TrimSpace(v)); err == nil {
				rawProactive = &id
			}
		}
	default:
		return nil, errValidation("send application/json or multipart/form-data")
	}
	defer in.close()
	if err := s.validateClientInput(in); err != nil {
		return nil, err
	}
	if err := s.useClientInfo(ctx, &cp, info); err != nil {
		return nil, err
	}
	page, title := visitorPage(cp, rawPage, rawTitle)
	if in.clientID != nil {
		prev, err := s.st.FindContactMessageByClientID(ctx, store.FindContactMessageByClientIDParams{
			WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID, ClientID: *in.clientID,
		})
		if err == nil {
			out, err := s.clientConversationCreated(ctx, cp, prev.ConversationID, prev.ID)
			if err != nil {
				return nil, err
			}
			return oas.CreateClientConversation201JSONResponse(out), nil
		}
		if !store.IsNotFound(err) {
			return nil, err
		}
	}
	var article *uuid.UUID
	var articleCenter store.HelpCenter
	var articleLocale string
	if rawArticle != nil && !s.help.Off {
		rows, err := s.helpArticleLocales(ctx, s.st.Queries, cp.workspaceID, cp.inboxID, *rawArticle)
		if err != nil {
			return nil, err
		}
		if len(rows) > 0 {
			article, articleCenter, articleLocale = rawArticle, store.HelpCenter{WorkspaceID: cp.workspaceID, ID: rows[0].CenterID}, helpConversationLocale(rows)
		}
	}
	if err := s.meterAIVisitor(ctx, &cp); err != nil {
		return nil, err
	}
	stored, err := s.putUploads(ctx, in)
	if err != nil {
		return nil, err
	}
	var convID, msgID uuid.UUID
	created := true
	err = s.inTx(ctx, cp.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if in.clientID != nil || article != nil {
			if _, err := q.HoldContact(ctx, store.HoldContactParams{WorkspaceID: cp.workspaceID, ID: cp.contactID}); err != nil && !store.IsNotFound(err) {
				return err
			}
		}
		if in.clientID != nil {
			prev, err := q.FindContactMessageByClientID(ctx, store.FindContactMessageByClientIDParams{
				WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID, ClientID: *in.clientID,
			})
			if err == nil {
				convID, msgID, created = prev.ConversationID, prev.ID, false
			}
			if err == nil || !store.IsNotFound(err) {
				return err
			}
		}
		if article != nil {
			if err := holdHelpArticles(ctx, q, cp.workspaceID, []uuid.UUID{*article}); err != nil {
				return err
			}
			rows, err := s.helpArticleLocales(ctx, q, cp.workspaceID, cp.inboxID, *article)
			if err != nil {
				return err
			}
			if len(rows) == 0 {
				article = nil
			}
		}
		subject := ""
		if in.subject != nil {
			subject = *in.subject
		}
		proactive, err := answeredProactive(ctx, q, cp, rawProactive)
		if err != nil {
			return err
		}
		var proactiveID *uuid.UUID
		if proactive != nil {
			proactiveID = &proactive.ID
		}
		channelID, now := cp.channelID, s.now()
		c, err := q.CreateConversation(ctx, store.CreateConversationParams{
			ID: newID(), WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID, ChannelID: &channelID,
			Subject: subject, Priority: string(oas.Normal), PageUrl: page, PageTitle: title,
			LatestPageUrl: page, LatestPageTitle: title, LatestPageAt: pageSeenAt(page, now), HelpArticleID: article, ProactiveMessageID: proactiveID, Now: now,
		})
		if err != nil {
			return err
		}
		if c, err = s.writeClientInfo(ctx, q, events, cp, c, true); err != nil {
			return err
		}
		var opener messageRow
		if proactive != nil {
			if c, opener, err = s.addProactiveMessage(ctx, q, c, *proactive, now); err != nil {
				return err
			}
		}
		body, err := conversationBody(ctx, q, c, nil)
		if err != nil {
			return err
		}
		events.conversation(realtime.ConversationCreated, c, body)
		if proactive != nil {
			events.conversation(realtime.MessageCreated, c, messageBody(opener, nil))
		}
		msg, _, err := s.addContactMessage(ctx, q, events, cp, c, in, true)
		convID, msgID = c.ID, msg.ID
		return err
	})
	if err != nil || !created {
		s.deleteObjects(ctx, stored)
	}
	if err != nil {
		return nil, err
	}
	if article != nil && created {
		s.countHelpArticle(articleCenter, *article, articleLocale, helpArticleCount{conversations: 1})
	}
	out, err := s.clientConversationCreated(ctx, cp, convID, msgID)
	if err != nil {
		return nil, err
	}
	return oas.CreateClientConversation201JSONResponse(out), nil
}

// visitorPage is the page a conversation starts on or a message is sent from, without query and
// fragment, kept only for a chat channel that allows the page's origin; anything else is dropped, so
// the page never refuses a conversation or message.
func visitorPage(cp contactPrincipal, rawPage, rawTitle *string) (*string, *string) {
	if rawPage == nil || strings.TrimSpace(*rawPage) == "" {
		return nil, nil
	}
	page, err := channelPage(*rawPage, cp.kind, cp.chat.AllowedOrigins)
	if err != nil {
		return nil, nil
	}
	title, err := pageTitle(rawTitle)
	if err != nil || (title != nil && (strings.ContainsRune(*title, 0) || !utf8.ValidString(*title))) {
		return &page, nil
	}
	return &page, title
}

func pageSeenAt(page *string, now time.Time) *time.Time {
	if page == nil {
		return nil
	}
	return &now
}

// setLatestPage keeps the page of the contact's message on its conversation. One that existed before
// hears conversation.updated when the URL changed.
func (s *Server) setLatestPage(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, page, title *string, isNew bool) (store.Conversation, error) {
	if page == nil {
		return c, nil
	}
	updated, err := q.SetConversationLatestPage(ctx, store.SetConversationLatestPageParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Url: *page, Title: title, Now: s.now()})
	if err != nil || isNew || sameString(c.LatestPageUrl, updated.LatestPageUrl) {
		return updated, err
	}
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return updated, err
	}
	events.conversation(realtime.ConversationUpdated, updated, body)
	return updated, nil
}

func (s *Server) clientConversationCreated(ctx context.Context, cp contactPrincipal, convID, msgID uuid.UUID) (oas.ClientConversationCreated, error) {
	var out oas.ClientConversationCreated
	c, err := clientConversation(ctx, s.st.Queries, cp, convID, false)
	if err != nil {
		return out, err
	}
	items, err := clientConversationItems(ctx, s.st.Queries, cp, []store.Conversation{c}, s.now())
	if err != nil {
		return out, err
	}
	m, err := s.st.GetMessage(ctx, store.GetMessageParams{WorkspaceID: cp.workspaceID, ID: msgID})
	if err != nil {
		return out, err
	}
	msgs, err := s.clientMessages(ctx, s.st.Queries, cp.workspaceID, []messageRow{messageRow(m)})
	if err != nil {
		return out, err
	}
	out.Conversation, out.Message = items[0], msgs[0]
	return out, nil
}

var errOtherArticle = errors.New("the conversation came to name another article before it was locked")

func (s *Server) CreateClientMessage(ctx context.Context, req oas.CreateClientMessageRequestObject) (oas.CreateClientMessageResponseObject, error) {
	cp := contactFrom(ctx)
	if err := s.rateLimit(ctx, s.writeChecks(ctx, cp)...); err != nil {
		return nil, err
	}
	if _, err := clientConversationFollowing(ctx, s.st.Queries, cp, req.ConversationId, false); err != nil {
		return nil, err
	}
	var in *messageInput
	var rawPage, rawTitle *string
	var info []byte
	switch {
	case req.JSONBody != nil:
		b := req.JSONBody
		in = &messageInput{clientID: b.ClientId, askPerson: boolOr(b.AskPerson, false), aiConsent: boolOr(b.AiConsent, false)}
		rawPage, rawTitle = b.PageUrl, b.PageTitle
		if b.Body != nil {
			in.body = *b.Body
		}
		var err error
		if info, err = cleanClientInfo(b.ClientInfo); err != nil {
			return nil, err
		}
	case req.MultipartBody != nil:
		var err error
		if in, err = s.readMultipart(req.MultipartBody, cp.workspaceID, clientMessageFields, cp.attach); err != nil {
			return nil, err
		}
		if err := in.aiChoices(); err != nil {
			in.close()
			return nil, err
		}
		if v, ok := in.extra["page_url"]; ok {
			rawPage = &v
		}
		if v, ok := in.extra["page_title"]; ok {
			rawTitle = &v
		}
		if v, ok := in.extra["client_info"]; ok {
			if info, err = parseClientInfoField(v); err != nil {
				in.close()
				return nil, err
			}
		}
	default:
		return nil, errValidation("send application/json or multipart/form-data")
	}
	defer in.close()
	if err := s.validateClientInput(in); err != nil {
		return nil, err
	}
	if err := s.useClientInfo(ctx, &cp, info); err != nil {
		return nil, err
	}
	page, title := visitorPage(cp, rawPage, rawTitle)
	if err := s.meterAIVisitor(ctx, &cp); err != nil {
		return nil, err
	}
	stored, err := s.putUploads(ctx, in)
	if err != nil {
		return nil, err
	}
	var (
		msg     messageRow
		atts    []store.Attachment
		created = true
	)
	reply := func(q *store.Queries, events *eventBatch) error {
		if err := q.ShareLockSpamSender(ctx, store.ShareLockSpamSenderParams{WorkspaceID: cp.workspaceID, ContactID: cp.contactID}); err != nil {
			return err
		}
		var held *uuid.UUID
		if before, err := clientConversationFollowing(ctx, q, cp, req.ConversationId, false); err == nil && before.HelpArticleID != nil {
			held = before.HelpArticleID
			if err := holdHelpArticles(ctx, q, cp.workspaceID, []uuid.UUID{*before.HelpArticleID}); err != nil {
				return err
			}
		}
		c, err := clientConversationFollowing(ctx, q, cp, req.ConversationId, true)
		if err != nil {
			return err
		}
		isNew := false
		if c.TrashedAt != nil {
			if c.HelpArticleID != nil && (held == nil || *held != *c.HelpArticleID) {
				return errOtherArticle
			}
			if c, isNew, err = s.replaceTrashedConversation(ctx, q, cp, c, in); err != nil {
				return err
			}
		}
		if in.clientID != nil {
			prev, err := q.GetMessageByClientID(ctx, store.GetMessageByClientIDParams{WorkspaceID: cp.workspaceID, ConversationID: c.ID, ClientID: in.clientID})
			if err == nil {
				msg, created = messageRow(prev), false
				m, err := messageAttachments(ctx, q, cp.workspaceID, []uuid.UUID{prev.ID})
				atts = m[prev.ID]
				return err
			}
			if !store.IsNotFound(err) {
				return err
			}
			if in.clientID, err = freeClientID(ctx, q, cp.workspaceID, c.ID, in.clientID); err != nil {
				return err
			}
		}
		mark := len(events.items)
		if c, err = s.setLatestPage(ctx, q, events, c, page, title, isNew); err != nil {
			return err
		}
		if c, err = s.writeClientInfo(ctx, q, events, cp, c, isNew); err != nil {
			return err
		}
		if msg, atts, err = s.addContactMessage(ctx, q, events, cp, c, in, isNew); err != nil || !isNew {
			return err
		}
		if c.Kind == string(oas.ConversationKindFeedback) {
			_, err = s.feedbackCreated(ctx, q, events, mark, c, msg)
			return err
		}
		body, err := conversationBody(ctx, q, c, nil)
		if err != nil {
			return err
		}
		events.conversationAt(mark, realtime.ConversationCreated, c, body)
		return nil
	}
	for range 3 {
		if err = s.inTx(ctx, cp.workspaceID, reply); !errors.Is(err, errOtherArticle) {
			break
		}
	}
	if err != nil || !created {
		s.deleteObjects(ctx, stored)
	}
	if err != nil {
		return nil, err
	}
	body := clientMessageBody(msg, atts, nil)
	if !created {
		return oas.CreateClientMessage200JSONResponse(body), nil
	}
	return oas.CreateClientMessage201JSONResponse(body), nil
}

// replaceTrashedConversation is where a message to a conversation in the trash goes: the
// conversation that already holds a message with its client_id, the trashed one included, so a
// retry answers the original; else a new conversation with the trashed one's kind, subject, pages
// and feedback context, whose conversation.created the caller queues once the message exists.
func (s *Server) replaceTrashedConversation(ctx context.Context, q *store.Queries, cp contactPrincipal, trashed store.Conversation, in *messageInput) (store.Conversation, bool, error) {
	if in.clientID != nil {
		prev, err := q.FindContactMessageByClientID(ctx, store.FindContactMessageByClientIDParams{
			WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID, ClientID: *in.clientID,
		})
		if err == nil {
			if prev.ConversationID == trashed.ID {
				return trashed, false, nil
			}
			c, err := clientConversationOrTrashed(ctx, q, cp, prev.ConversationID, true)
			return c, false, err
		}
		if !store.IsNotFound(err) {
			return store.Conversation{}, false, err
		}
	}
	var feedback []byte
	if trashed.Kind == string(oas.ConversationKindFeedback) && trashed.Feedback != nil {
		var f map[string]any
		if err := json.Unmarshal(trashed.Feedback, &f); err != nil {
			return store.Conversation{}, false, err
		}
		delete(f, "text")
		delete(f, "attachment_count")
		feedback = mustJSON(f)
	}
	channelID := cp.channelID
	c, err := q.CreateConversation(ctx, store.CreateConversationParams{
		ID: newID(), WorkspaceID: cp.workspaceID, InboxID: cp.inboxID, ContactID: cp.contactID, ChannelID: &channelID,
		Subject: trashed.Subject, Priority: string(oas.Normal), Kind: &trashed.Kind, Feedback: feedback,
		PageUrl: trashed.PageUrl, PageTitle: trashed.PageTitle,
		LatestPageUrl: trashed.LatestPageUrl, LatestPageTitle: trashed.LatestPageTitle, LatestPageAt: trashed.LatestPageAt, HelpArticleID: trashed.HelpArticleID, Now: s.now(),
	})
	return c, err == nil, err
}

func (s *Server) MarkClientConversationRead(ctx context.Context, req oas.MarkClientConversationReadRequestObject) (oas.MarkClientConversationReadResponseObject, error) {
	cp := contactFrom(ctx)
	c, err := clientConversation(ctx, s.st.Queries, cp, req.ConversationId, false)
	if err != nil {
		return nil, err
	}
	out := oas.ClientReadState{ConversationId: c.ID}
	var read *store.ContactRead
	err = s.inTx(ctx, cp.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if _, err := q.LockConversationForRead(ctx, store.LockConversationForReadParams{WorkspaceID: cp.workspaceID, ID: c.ID}); store.IsNotFound(err) {
			return errConversationGone
		} else if err != nil {
			return err
		}
		var (
			msgID uuid.UUID
			msgAt time.Time
		)
		if req.Body != nil && req.Body.MessageId != nil {
			m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: cp.workspaceID, ID: *req.Body.MessageId})
			if store.IsNotFound(err) || (err == nil && (m.ConversationID != c.ID || m.Kind != string(oas.MessageKindMessage))) {
				return errValidation("message_id must be a message of the conversation")
			}
			if err != nil {
				return err
			}
			msgID, msgAt = m.ID, m.CreatedAt
		} else {
			m, err := q.GetLatestPublicMessagePosition(ctx, store.GetLatestPublicMessagePositionParams{WorkspaceID: cp.workspaceID, ConversationID: c.ID})
			if store.IsNotFound(err) {
				return nil
			}
			if err != nil {
				return err
			}
			msgID, msgAt = m.ID, m.CreatedAt
		}
		r, err := q.MarkContactRead(ctx, store.MarkContactReadParams{
			WorkspaceID: cp.workspaceID, ConversationID: c.ID, MessageID: msgID, MessageAt: msgAt, Now: s.now(),
		})
		moved := err == nil
		if store.IsNotFound(err) {
			r, err = q.GetContactRead(ctx, store.GetContactReadParams{WorkspaceID: cp.workspaceID, ConversationID: c.ID})
		}
		if err != nil {
			return err
		}
		read = &r
		if !moved {
			return nil
		}
		shown, err := q.SetConversationContactRead(ctx, store.SetConversationContactReadParams{WorkspaceID: cp.workspaceID, ID: c.ID, ReadAt: &r.LastReadAt})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		events.conversation(realtime.ContactRead, shown, oas.ContactRead{ConversationId: c.ID, LastReadMessageId: r.LastReadMessageID, ReadAt: r.LastReadAt})
		return nil
	})
	if err != nil {
		return nil, err
	}
	if read == nil {
		return oas.MarkClientConversationRead200JSONResponse(out), nil
	}
	out.LastReadMessageId = &read.LastReadMessageID
	unread, err := s.st.ListUnreadForContact(ctx, store.ListUnreadForContactParams{WorkspaceID: cp.workspaceID, ConversationIds: []uuid.UUID{c.ID}})
	if err != nil {
		return nil, err
	}
	out.Unread = len(unread) > 0
	return oas.MarkClientConversationRead200JSONResponse(out), nil
}

func (s *Server) SetClientTyping(ctx context.Context, req oas.SetClientTypingRequestObject) (oas.SetClientTypingResponseObject, error) {
	cp := contactFrom(ctx)
	if err := s.rateLimit(ctx, rateCheck{"typing:" + cp.sessionID.String(), limitTypingPerSession}); err != nil {
		return nil, err
	}
	c, err := clientConversation(ctx, s.st.Queries, cp, req.ConversationId, false)
	if err != nil {
		return nil, err
	}
	typing := req.Body == nil || req.Body.Typing == nil || *req.Body.Typing
	contactID := cp.contactID
	data := oas.Typing{ConversationId: c.ID, Typing: typing, Author: oas.TypingAuthor{Type: oas.TypingAuthorTypeContact, ContactId: &contactID}}
	inbox, conv := c.InboxID, c.ID
	s.signal(ctx, realtime.Event{Type: realtime.Typing, WorkspaceID: cp.workspaceID, InboxID: &inbox, ConversationID: &conv, Data: mustJSON(data)})
	return oas.SetClientTyping204Response{}, nil
}

func (s *Server) DownloadClientAttachment(ctx context.Context, req oas.DownloadClientAttachmentRequestObject) (oas.DownloadClientAttachmentResponseObject, error) {
	cp := contactFrom(ctx)
	a, err := s.st.GetClientAttachment(ctx, store.GetClientAttachmentParams{
		WorkspaceID: cp.workspaceID, ID: req.AttachmentId, InboxID: cp.inboxID, ContactID: cp.contactID,
	})
	if store.IsNotFound(err) {
		return nil, errAttachmentGone
	}
	if err != nil {
		return nil, err
	}
	body, err := s.objects.Open(ctx, a.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, errAttachmentGone
	}
	if err != nil {
		return nil, err
	}
	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": a.Filename})
	if disposition == "" {
		disposition = "attachment"
	}
	nosniff := "nosniff"
	return oas.DownloadClientAttachment200AsteriskResponse{
		Body: body, ContentType: a.ContentType, ContentLength: a.SizeBytes,
		Headers: oas.DownloadClientAttachment200ResponseHeaders{ContentDisposition: &disposition, XContentTypeOptions: &nosniff},
	}, nil
}
