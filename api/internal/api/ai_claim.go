package api

import (
	"context"
	"errors"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	limitAIContact = limit{30, 24 * time.Hour}
	limitAINetwork = limit{60, time.Hour}
	limitAIMail    = limit{120, time.Hour}
)

// aiAutomatic is the mode in which the agent answers customers by itself.
const aiAutomatic = "automatic"

// aiClaim is a customer's message the agent will answer.
type aiClaim struct{ conversation, message uuid.UUID }

// errAISilent ends a run that has nothing to do any more: it stores nothing and is no failure.
var errAISilent = errors.New("ai: nothing to answer")

// aiStanding is what a run needs besides the conversation.
type aiStanding struct {
	inbox store.Inbox
	agent store.AiInbox
	conn  store.AiConnection
	mode  oas.AiMode
}

func aiModeNow(ch store.AiChannel, in store.Inbox, now time.Time) oas.AiMode {
	if ch.ClosedMode != nil && !inboxOpen(in, now) {
		return oas.AiMode(*ch.ClosedMode)
	}
	return oas.AiMode(ch.Mode)
}

// aiMayAnswer holds the reasons to stay silent that can change after a message arrived: the channel's mode, the
// agent, the connection, the budget, the consent, and a conversation or contact the agent keeps away from.
// errAISilent is any of them.
func (s *Server) aiMayAnswer(ctx context.Context, q *store.Queries, c store.Conversation) (aiStanding, error) {
	var st aiStanding
	silent := func(err error) (aiStanding, error) {
		if err == nil || store.IsNotFound(err) {
			err = errAISilent
		}
		return st, err
	}
	if s.ai.Off || c.ChannelID == nil || c.Spam || c.Automatic || c.TrashedAt != nil || c.DraftOf != nil || c.Kind == string(oas.ConversationKindFeedback) {
		return silent(nil)
	}
	ch, err := q.GetAiChannel(ctx, store.GetAiChannelParams{WorkspaceID: c.WorkspaceID, ChannelID: *c.ChannelID})
	if err != nil {
		return silent(err)
	}
	if st.inbox, err = q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID}); err != nil {
		return silent(err)
	}
	if st.mode = aiModeNow(ch, st.inbox, s.now()); st.mode == oas.AiModeOff || st.inbox.Personal || st.inbox.Purpose == purposeMail {
		return silent(nil)
	}
	if st.agent, err = q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID}); err != nil {
		return silent(err)
	}
	if st.agent.AskConsent && c.AiConsentAt == nil {
		return silent(nil)
	}
	if st.conn, err = q.GetAiConnection(ctx, c.WorkspaceID); err != nil {
		return silent(err)
	}
	if st.conn.State == string(oas.AiConnectionFailing) {
		return silent(nil)
	}
	contact, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: c.WorkspaceID, ID: c.ContactID})
	if err != nil {
		return silent(err)
	}
	if contact.Blocked {
		return silent(nil)
	}
	return st, nil
}

// aiSpent says whether the month's budget or, for runs of customers, the day's share is used up.
func (s *Server) aiSpent(ctx context.Context, q *store.Queries, conn store.AiConnection, customer bool) (bool, error) {
	month, day := aiPeriod(s.now())
	b, err := q.GetAiBudget(ctx, store.GetAiBudgetParams{WorkspaceID: conn.WorkspaceID, Month: month})
	if store.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	budget := int64(conn.MonthlyBudgetUsd) * aiMicros
	return b.SpentMicros >= budget || customer && !b.Day.Before(day) && b.DayCustomerMicros >= budget/aiDayShare, nil
}

// claimAI makes a customer's message, just stored in the locked conversation c, the one the agent answers next. The
// job is queued with the batch's events. A message that may start no run leaves the one before it claimed.
func (s *Server) claimAI(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, msg messageRow, flooded bool) error {
	if flooded || msg.Kind != string(oas.MessageKindMessage) || msg.ImportedAt != nil || strings.TrimSpace(msg.Body) == "" {
		return nil
	}
	st, err := s.aiMayAnswer(ctx, q, c)
	if errors.Is(err, errAISilent) {
		return nil
	}
	if err != nil {
		return err
	}
	if spent, err := s.aiSpent(ctx, q, st.conn, true); err != nil || spent {
		return err
	}
	if err := q.SetConversationAiMessage(ctx, store.SetConversationAiMessageParams{WorkspaceID: c.WorkspaceID, ID: c.ID, MessageID: msg.ID}); err != nil {
		return err
	}
	ev.aiClaims = append(ev.aiClaims, aiClaim{conversation: c.ID, message: msg.ID})
	return nil
}

func (s *Server) aiAnswerJob(ws uuid.UUID, claim aiClaim) river.InsertManyParams {
	return river.InsertManyParams{
		Args:       AIAnswerArgs{WorkspaceID: ws, ConversationID: claim.conversation, MessageID: claim.message},
		InsertOpts: &river.InsertOpts{ScheduledAt: s.now().Add(aiAnswerDelay)},
	}
}

// aiFlooded counts a message against key where the channel's agent is on, and says whether it is one too many. It
// runs before the transaction that stores the message.
func (s *Server) aiFlooded(ctx context.Context, ws, channelID uuid.UUID, key string, lim limit) (bool, error) {
	if s.ai.Off {
		return false, nil
	}
	ch, err := s.st.GetAiChannel(ctx, store.GetAiChannelParams{WorkspaceID: ws, ChannelID: channelID})
	if store.IsNotFound(err) || err == nil && ch.Mode == string(oas.AiModeOff) && (ch.ClosedMode == nil || *ch.ClosedMode == string(oas.AiModeOff)) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return !s.limits.allow(ctx, nil, key, lim), nil
}

// meterAIVisitor counts a message of a visitor who is not signed in against the network it came from.
func (s *Server) meterAIVisitor(ctx context.Context, cp *contactPrincipal) error {
	r := requestFrom(ctx)
	if cp.identified || r == nil {
		return nil
	}
	var err error
	cp.aiFlooded, err = s.aiFlooded(ctx, cp.workspaceID, cp.channelID, "ai:net:"+cp.workspaceID.String()+":"+rateNet(s.clientIP(r)), limitAINetwork)
	return err
}

// aiChoice is the inbox's model, or the cheaper one while the key has no access to it.
func aiChoice(a store.AiInbox, conn store.AiConnection) ai.Choice {
	if c := ai.Choice(a.Model); c != ai.Stronger || conn.HasStronger {
		return c
	}
	return ai.Economy
}
