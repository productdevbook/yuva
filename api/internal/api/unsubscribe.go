package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
	"github.com/productdevbook/yuva/api/internal/webhook"
)

const unsubscribeTimeout = 10 * time.Second

// limitUnsubscribePerMessage outlasts one request, so two clicks never send two.
var limitUnsubscribePerMessage = limit{1, 15 * time.Second}

var (
	errAlreadyUnsubscribed = problem(http.StatusConflict, "already_unsubscribed", "this mailing list was already left from this message")
	errUnsubscribeFailed   = problem(http.StatusBadGateway, "unsubscribe_failed", "the mailing list did not accept the request; open its link instead")
)

func errNotUnsubscribable(detail string) *apiError {
	return problem(http.StatusConflict, "not_unsubscribable", detail)
}

func messageUnsubscribe(e *store.ListMessageEmailsRow) *oas.MessageUnsubscribe {
	if e.Direction != string(oas.In) {
		return nil
	}
	u, ok := email.ParseUnsubscribe(e.ListUnsubscribe, e.ListUnsubscribePost)
	if !ok {
		return nil
	}
	return &oas.MessageUnsubscribe{
		OneClick: u.OneClick && e.Dmarc == email.DMARCPass, Url: nonEmpty(u.URL), Mailto: nonEmpty(u.Mailto), UnsubscribedAt: e.UnsubscribedAt,
	}
}

func (s *Server) UnsubscribeFromMessage(ctx context.Context, req oas.UnsubscribeFromMessageRequestObject) (oas.UnsubscribeFromMessageResponseObject, error) {
	p := principalFrom(ctx)
	me, err := s.visibleMessageEmail(ctx, p, req.MessageId)
	if err != nil {
		return nil, err
	}
	c, err := visibleConversation(ctx, s.st.Queries, p, me.ConversationID, false)
	if errors.Is(err, errConversationGone) {
		return nil, errMessageGone
	}
	if err != nil {
		return nil, err
	}
	if err := requireWrite(ctx, s.st.Queries, p, c.InboxID); err != nil {
		return nil, err
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: c.InboxID})
	if err != nil {
		return nil, err
	}
	if in.Purpose != purposeMail {
		return nil, errNotUnsubscribable("only mail in a mail inbox can be unsubscribed from here")
	}
	ems, err := emailSummaries(ctx, s.st.Queries, p.workspaceID, []uuid.UUID{me.MessageID})
	if err != nil {
		return nil, err
	}
	var how *oas.MessageUnsubscribe
	if e := ems[me.MessageID]; e != nil {
		how = messageUnsubscribe(e)
	}
	switch {
	case how == nil:
		return nil, errNotUnsubscribable("the message names no mailing list to leave")
	case !how.OneClick:
		return nil, errNotUnsubscribable("the message does not offer one click, or its sender did not pass DMARC; open its link instead")
	case how.UnsubscribedAt != nil:
		return nil, errAlreadyUnsubscribed
	}
	if ok, wait := s.limits.allowWait(ctx, nil, "unsubscribe:"+me.MessageID.String(), limitUnsubscribePerMessage); !ok {
		return nil, rateLimited(wait)
	}
	// The member closing the panel must not leave a request that was sent unrecorded.
	ctx = context.WithoutCancel(ctx)
	if err := s.sendOneClick(ctx, *how.Url); err != nil {
		s.log.InfoContext(ctx, "one-click unsubscribe failed", slog.String("message_id", me.MessageID.String()), slog.Any("error", err))
		return nil, errUnsubscribeFailed
	}
	var out oas.Message
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		conv, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: p.workspaceID, ID: c.ID})
		if store.IsNotFound(err) {
			return errMessageGone
		}
		if err != nil {
			return err
		}
		now := s.now()
		n, err := q.SetMessageUnsubscribed(ctx, store.SetMessageUnsubscribedParams{WorkspaceID: p.workspaceID, MessageID: me.MessageID, Now: now})
		if err != nil {
			return err
		}
		m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: me.MessageID})
		if store.IsNotFound(err) {
			return errMessageGone
		}
		if err != nil {
			return err
		}
		if out, err = s.oneMessage(ctx, q, messageRow(m)); err != nil || n == 0 {
			return err
		}
		events.conversation(realtime.MessageUpdated, conv, out)
		return s.writeEvent(ctx, q, events, p, conv, oas.MessageEvent{Type: oas.EventTypeUnsubscribed, MessageId: &m.ID}, now)
	})
	if err != nil {
		return nil, err
	}
	return oas.UnsubscribeFromMessage200JSONResponse(out), nil
}

// sendOneClick sends the RFC 8058 request under the webhook client's address rules. Its errors
// never carry the address, which may hold the reader's token.
func (s *Server) sendOneClick(ctx context.Context, raw string) error {
	u, err := webhook.CheckURL(raw, s.webhooks.AllowPrivate)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, unsubscribeTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.String(), strings.NewReader("List-Unsubscribe=One-Click"))
	if err != nil {
		return errors.New("the address could not be used")
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Yuva/"+s.version)
	res, err := s.hooks.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) {
			return ue.Err
		}
		return err
	}
	res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return errors.New("answered " + res.Status)
	}
	return nil
}
