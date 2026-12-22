package api

import (
	"context"
	"maps"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxProactiveMessages = 20
	maxProactivePatterns = 10
	maxProactiveDelay    = 3600
)

var (
	errNotProactive     = errValidation("only chat channels have proactive messages")
	errProactiveGone    = problem(http.StatusNotFound, "not_found", "no such proactive message")
	errProactiveLimit   = problem(http.StatusConflict, "limit_reached", "a chat channel has at most 20 proactive messages")
	errProactivePattern = errValidation("url_patterns must list 1 to 10 paths such as /pricing or /billing/*")
	errProactiveOrder   = errValidation("ids must list every proactive message of the channel once")
)

func proactiveBody(m store.ProactiveMessage, conversations int64) oas.ProactiveMessage {
	return oas.ProactiveMessage{
		Id: m.ID, Name: m.Name, Text: m.Text, Translations: languageTexts(m.Translations), UrlPatterns: m.UrlPatterns,
		DelaySeconds: m.DelaySeconds, BusinessHoursOnly: m.BusinessHoursOnly, Enabled: m.Enabled, Position: m.Position,
		Revision: m.Revision, Conversations: conversations, CreatedAt: m.CreatedAt, UpdatedAt: m.UpdatedAt,
	}
}

type proactiveFields struct {
	name, text   string
	translations map[string]string
	patterns     []string
	delay        int32
	hoursOnly    bool
	enabled      bool
}

func (f *proactiveFields) check() error {
	var err error
	if f.name, err = proactiveText(f.name, 80, "name"); err != nil {
		return err
	}
	if f.text, err = proactiveText(f.text, 500, "text"); err != nil {
		return err
	}
	if f.translations, err = textsByLanguage("translations", f.translations); err != nil {
		return err
	}
	if f.patterns, err = proactivePatterns(f.patterns); err != nil {
		return err
	}
	if f.delay < 0 || f.delay > maxProactiveDelay {
		return errValidation("delay_seconds must be 0 to 3600")
	}
	return nil
}

func proactiveText(v string, max int, field string) (string, error) {
	out, err := trimmed(v, 1, max, field)
	if err == nil && strings.ContainsRune(out, 0) {
		err = errValidation(field + " must be plain text")
	}
	return out, err
}

func proactivePatterns(in []string) ([]string, error) {
	if len(in) == 0 || len(in) > maxProactivePatterns {
		return nil, errProactivePattern
	}
	out := make([]string, 0, len(in))
	for _, v := range in {
		v = strings.TrimSpace(v)
		if !strings.HasPrefix(v, "/") || len([]rune(v)) > 500 || strings.ContainsAny(v, "?#") || strings.ContainsFunc(v, unicode.IsControl) {
			return nil, errProactivePattern
		}
		if !slices.Contains(out, v) {
			out = append(out, v)
		}
	}
	return out, nil
}

// clientProactiveMessages lists what a chat channel offers visitors now, nil when that is nothing.
func (s *Server) clientProactiveMessages(ctx context.Context, q *store.Queries, chat store.ChatChannel, accept string, open bool) (*[]oas.ClientProactiveMessage, error) {
	rows, err := q.ListEnabledProactiveMessages(ctx, store.ListEnabledProactiveMessagesParams{WorkspaceID: chat.WorkspaceID, ChannelID: chat.ChannelID})
	if err != nil {
		return nil, err
	}
	var out []oas.ClientProactiveMessage
	for _, m := range rows {
		if m.BusinessHoursOnly && !open {
			continue
		}
		out = append(out, oas.ClientProactiveMessage{
			Id: m.ID, Revision: m.Revision, UrlPatterns: m.UrlPatterns, DelaySeconds: m.DelaySeconds, Text: proactiveTextIn(accept, m),
		})
	}
	if len(out) == 0 {
		return nil, nil
	}
	return &out, nil
}

func proactiveTextIn(accept string, m store.ProactiveMessage) string {
	return greetingIn(accept, m.Text, languageTexts(m.Translations))
}

// answeredProactive is the proactive message a visitor answers, nil unless it is an enabled one of the
// session's channel.
func answeredProactive(ctx context.Context, q *store.Queries, cp contactPrincipal, id *uuid.UUID) (*store.ProactiveMessage, error) {
	if id == nil {
		return nil, nil
	}
	row, err := q.HoldEnabledProactiveMessage(ctx, store.HoldEnabledProactiveMessageParams{WorkspaceID: cp.workspaceID, ChannelID: cp.channelID, ContactID: cp.contactID, ID: *id})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row.ProactiveMessage, nil
}

// addProactiveMessage stores the text the visitor answers before their message, which is written at or
// after now, and marks it read: they saw it before the conversation existed.
func (s *Server) addProactiveMessage(ctx context.Context, q *store.Queries, c store.Conversation, m store.ProactiveMessage, now time.Time) (store.Conversation, messageRow, error) {
	var accept string
	if r := requestFrom(ctx); r != nil {
		accept = r.Header.Get("Accept-Language")
	}
	direction := string(oas.Out)
	msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
		ID: newID(), WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Kind: string(oas.MessageKindMessage), Direction: &direction,
		AuthorType: string(oas.AuthorTypeSystem), Body: proactiveTextIn(accept, m), CreatedAt: now.Add(-time.Microsecond),
	})
	if err != nil {
		return c, msg, err
	}
	read, err := q.MarkContactRead(ctx, store.MarkContactReadParams{
		WorkspaceID: c.WorkspaceID, ConversationID: c.ID, MessageID: msg.ID, MessageAt: msg.CreatedAt, Now: now,
	})
	if err != nil {
		return c, msg, err
	}
	if c, err = q.SetConversationContactRead(ctx, store.SetConversationContactReadParams{WorkspaceID: c.WorkspaceID, ID: c.ID, ReadAt: &read.LastReadAt}); err != nil {
		return c, msg, err
	}
	return c, msg, s.addUsage(ctx, q, c.WorkspaceID, 0, 1, 0)
}

func (s *Server) proactiveChannel(ctx context.Context, p principal, id uuid.UUID) (store.Channel, error) {
	c, err := s.visibleChannel(ctx, p, id)
	if err == nil && c.Kind != string(oas.ChannelKindChat) {
		err = errNotProactive
	}
	return c, err
}

func (s *Server) managedProactiveChannel(ctx context.Context, p principal, id uuid.UUID) (store.Channel, error) {
	if err := s.requireChannelManager(ctx, p, uuid.Nil(), id); err != nil {
		return store.Channel{}, err
	}
	return s.proactiveChannel(ctx, p, id)
}

func (s *Server) changeProactive(ctx context.Context, p principal, c store.Channel, change func(q *store.Queries) error) error {
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, _ *eventBatch) error {
		if _, err := q.LockChatChannel(ctx, store.LockChatChannelParams{WorkspaceID: p.workspaceID, ChannelID: c.ID}); store.IsNotFound(err) {
			return errChannelGone
		} else if err != nil {
			return err
		}
		return change(q)
	})
	if err != nil {
		return err
	}
	s.signal(ctx, realtime.Event{Type: realtime.ChannelUpdated, WorkspaceID: p.workspaceID, InboxID: &c.InboxID, Data: mustJSON(channelRef{ID: c.ID})})
	return nil
}

func proactiveBodies(ctx context.Context, q *store.Queries, workspaceID, channelID uuid.UUID) ([]oas.ProactiveMessage, error) {
	rows, err := q.ListProactiveMessages(ctx, store.ListProactiveMessagesParams{WorkspaceID: workspaceID, ChannelID: channelID})
	if err != nil {
		return nil, err
	}
	out := make([]oas.ProactiveMessage, len(rows))
	for i, r := range rows {
		out[i] = proactiveBody(r.ProactiveMessage, r.Conversations)
	}
	return out, nil
}

func (s *Server) ListProactiveMessages(ctx context.Context, req oas.ListProactiveMessagesRequestObject) (oas.ListProactiveMessagesResponseObject, error) {
	p := principalFrom(ctx)
	c, err := s.proactiveChannel(ctx, p, req.ChannelId)
	if err != nil {
		return nil, err
	}
	items, err := proactiveBodies(ctx, s.st.Queries, p.workspaceID, c.ID)
	if err != nil {
		return nil, err
	}
	return oas.ListProactiveMessages200JSONResponse{Items: items}, nil
}

func (s *Server) CreateProactiveMessage(ctx context.Context, req oas.CreateProactiveMessageRequestObject) (oas.CreateProactiveMessageResponseObject, error) {
	p := principalFrom(ctx)
	c, err := s.managedProactiveChannel(ctx, p, req.ChannelId)
	if err != nil {
		return nil, err
	}
	b := req.Body
	f := proactiveFields{name: b.Name, text: b.Text, patterns: b.UrlPatterns, enabled: b.Enabled == nil || *b.Enabled}
	if b.Translations != nil {
		f.translations = *b.Translations
	}
	if b.DelaySeconds != nil {
		f.delay = *b.DelaySeconds
	}
	if b.BusinessHoursOnly != nil {
		f.hoursOnly = *b.BusinessHoursOnly
	}
	if err := f.check(); err != nil {
		return nil, err
	}
	var out store.ProactiveMessage
	err = s.changeProactive(ctx, p, c, func(q *store.Queries) error {
		n, err := q.CountProactiveMessages(ctx, store.CountProactiveMessagesParams{WorkspaceID: p.workspaceID, ChannelID: c.ID})
		if err != nil {
			return err
		}
		if n >= maxProactiveMessages {
			return errProactiveLimit
		}
		out, err = q.CreateProactiveMessage(ctx, store.CreateProactiveMessageParams{
			WorkspaceID: p.workspaceID, ID: newID(), ChannelID: c.ID, Name: f.name, Text: f.text, Translations: mustJSON(f.translations),
			UrlPatterns: f.patterns, DelaySeconds: f.delay, BusinessHoursOnly: f.hoursOnly, Enabled: f.enabled, Now: s.now(),
		})
		if err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditChannelProactiveMessageCreated, oas.AuditTargetChannel, c.ID, auditDetails{"name": out.Name})
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateProactiveMessage201JSONResponse(proactiveBody(out, 0)), nil
}

func (s *Server) UpdateProactiveMessage(ctx context.Context, req oas.UpdateProactiveMessageRequestObject) (oas.UpdateProactiveMessageResponseObject, error) {
	p := principalFrom(ctx)
	c, err := s.managedProactiveChannel(ctx, p, req.ChannelId)
	if err != nil {
		return nil, err
	}
	b := req.Body
	var out oas.ProactiveMessage
	err = s.changeProactive(ctx, p, c, func(q *store.Queries) error {
		row, err := q.GetProactiveMessage(ctx, store.GetProactiveMessageParams{WorkspaceID: p.workspaceID, ChannelID: c.ID, ID: req.ProactiveMessageId})
		if store.IsNotFound(err) {
			return errProactiveGone
		}
		if err != nil {
			return err
		}
		cur := row.ProactiveMessage
		was := languageTexts(cur.Translations)
		f := proactiveFields{
			name: cur.Name, text: cur.Text, translations: was, patterns: cur.UrlPatterns, delay: cur.DelaySeconds,
			hoursOnly: cur.BusinessHoursOnly, enabled: cur.Enabled,
		}
		if b.Name != nil {
			f.name = *b.Name
		}
		if b.Text != nil {
			f.text = *b.Text
		}
		if b.Translations != nil {
			f.translations = *b.Translations
		}
		if b.UrlPatterns != nil {
			f.patterns = *b.UrlPatterns
		}
		if b.DelaySeconds != nil {
			f.delay = *b.DelaySeconds
		}
		if b.BusinessHoursOnly != nil {
			f.hoursOnly = *b.BusinessHoursOnly
		}
		if b.Enabled != nil {
			f.enabled = *b.Enabled
		}
		if err := f.check(); err != nil {
			return err
		}
		var fields []string
		changed := func(field string, differs bool) bool {
			if differs {
				fields = append(fields, field)
			}
			return differs
		}
		changed("name", f.name != cur.Name)
		text := changed("text", f.text != cur.Text)
		translations := changed("translations", !maps.Equal(f.translations, was))
		patterns := changed("url_patterns", !slices.Equal(f.patterns, cur.UrlPatterns))
		changed("delay_seconds", f.delay != cur.DelaySeconds)
		changed("business_hours_only", f.hoursOnly != cur.BusinessHoursOnly)
		changed("enabled", f.enabled != cur.Enabled)
		if len(fields) == 0 {
			out = proactiveBody(cur, row.Conversations)
			return nil
		}
		revision := cur.Revision
		if text || translations || patterns {
			revision++
		}
		saved, err := q.UpdateProactiveMessage(ctx, store.UpdateProactiveMessageParams{
			WorkspaceID: p.workspaceID, ChannelID: c.ID, ID: cur.ID, Name: f.name, Text: f.text, Translations: mustJSON(f.translations),
			UrlPatterns: f.patterns, DelaySeconds: f.delay, BusinessHoursOnly: f.hoursOnly, Enabled: f.enabled, Revision: revision, Now: s.now(),
		})
		if err != nil {
			return err
		}
		out = proactiveBody(saved, row.Conversations)
		return s.audit(ctx, q, p, oas.AuditChannelProactiveMessageUpdated, oas.AuditTargetChannel, c.ID, auditDetails{"name": saved.Name, "fields": fields})
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateProactiveMessage200JSONResponse(out), nil
}

func (s *Server) DeleteProactiveMessage(ctx context.Context, req oas.DeleteProactiveMessageRequestObject) (oas.DeleteProactiveMessageResponseObject, error) {
	p := principalFrom(ctx)
	c, err := s.managedProactiveChannel(ctx, p, req.ChannelId)
	if err != nil {
		return nil, err
	}
	err = s.changeProactive(ctx, p, c, func(q *store.Queries) error {
		name, err := q.DeleteProactiveMessage(ctx, store.DeleteProactiveMessageParams{WorkspaceID: p.workspaceID, ChannelID: c.ID, ID: req.ProactiveMessageId})
		if store.IsNotFound(err) {
			return errProactiveGone
		}
		if err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditChannelProactiveMessageDeleted, oas.AuditTargetChannel, c.ID, auditDetails{"name": name})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteProactiveMessage204Response{}, nil
}

func (s *Server) OrderProactiveMessages(ctx context.Context, req oas.OrderProactiveMessagesRequestObject) (oas.OrderProactiveMessagesResponseObject, error) {
	p := principalFrom(ctx)
	c, err := s.managedProactiveChannel(ctx, p, req.ChannelId)
	if err != nil {
		return nil, err
	}
	var items []oas.ProactiveMessage
	err = s.changeProactive(ctx, p, c, func(q *store.Queries) error {
		cur, err := proactiveBodies(ctx, q, p.workspaceID, c.ID)
		if err != nil {
			return err
		}
		ids := req.Body.Ids
		if len(ids) != len(cur) {
			return errProactiveOrder
		}
		for _, m := range cur {
			if !slices.Contains(ids, m.Id) {
				return errProactiveOrder
			}
		}
		for i, id := range ids {
			if err := q.SetProactiveMessagePosition(ctx, store.SetProactiveMessagePositionParams{WorkspaceID: p.workspaceID, ChannelID: c.ID, ID: id, Position: int32(i)}); err != nil {
				return err
			}
		}
		items, err = proactiveBodies(ctx, q, p.workspaceID, c.ID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.OrderProactiveMessages200JSONResponse{Items: items}, nil
}
