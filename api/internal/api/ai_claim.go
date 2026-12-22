package api

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	limitAIContact = limit{30, 24 * time.Hour}
	limitAINetwork = limit{60, time.Hour}
	limitAIMail    = limit{120, time.Hour}
)

const (
	aiAnswerDeadline  = 3 * time.Minute
	aiAnswersMost     = 10
	aiMailAnswersMost = 3
	aiMailEvery       = time.Hour
)

// aiClaim is a customer's message the agent will answer, by itself when automatic, else with a draft.
type aiClaim struct {
	conversation, message uuid.UUID
	automatic             bool
}

// aiArrival is how a customer's message came.
type aiArrival struct {
	// flooded: one too many from its network or address in an hour.
	flooded bool
	// mail: by e-mail.
	mail bool
	// proven: the mail passed DMARC, a person wrote it to us alone, and nobody else is in the conversation. Only such a
	// mail is answered by itself.
	proven bool
	// person: the customer asks for a person.
	person bool
	// agreed: the customer lets the agent read the conversation.
	agreed bool
}

// errAISilent ends a run that has nothing to do any more: it stores nothing and is no failure.
var errAISilent = errors.New("ai: nothing to answer")

// aiKeepsOut is an errAISilent with the reason the team reads when the agent was handling the conversation.
type aiKeepsOut oas.AiHandoverReason

func (e aiKeepsOut) Error() string { return "ai: may not answer: " + string(e) }

func (e aiKeepsOut) Is(target error) bool { return target == errAISilent }

// aiMailDraft is an errAISilent of a mail that may get no automatic answer but a draft.
type aiMailDraft oas.AiHandoverReason

func (e aiMailDraft) Error() string { return "ai: only a draft for this mail: " + string(e) }

func (e aiMailDraft) Is(target error) bool { return target == errAISilent }

// aiReasonOf is the reason the team reads when cause keeps the agent from answering. ok is false for errors that say
// nothing about that.
func aiReasonOf(cause error) (why oas.AiHandoverReason, ok bool) {
	if stop, ok := errors.AsType[aiStop](cause); ok {
		return oas.AiHandoverReason(stop), true
	}
	if out, ok := errors.AsType[aiKeepsOut](cause); ok {
		return oas.AiHandoverReason(out), true
	}
	if draft, ok := errors.AsType[aiMailDraft](cause); ok {
		return oas.AiHandoverReason(draft), true
	}
	return oas.AiHandoverTurnedOff, errors.Is(cause, errAIConsentMissing)
}

// aiByMail says whether what the agent says in the conversation goes out by e-mail.
func aiByMail(c store.Conversation) bool {
	return c.ChannelKind != nil && *c.ChannelKind == string(oas.ChannelKindEmail)
}

// sameAIConnection says whether b is still the connection a was read as, with the same key.
func sameAIConnection(a, b store.AiConnection) bool {
	return a.Provider == b.Provider && a.Region == b.Region && equalPtr(a.ProviderWorkspaceID, b.ProviderWorkspaceID) && bytes.Equal(a.SealedKey, b.SealedKey)
}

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
// aiKeepsOut is any of them.
func (s *Server) aiMayAnswer(ctx context.Context, q *store.Queries, c store.Conversation) (aiStanding, error) {
	var st aiStanding
	silent := func(err error) (aiStanding, error) {
		if err == nil || store.IsNotFound(err) {
			err = aiKeepsOut(oas.AiHandoverTurnedOff)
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
		return st, aiKeepsOut(oas.AiHandoverProvider)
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

// aiRests says whether a customer's message may start no run in the inbox, because the budget is spent or has no room
// for what its model was refused before. A run under way goes on: its calls reserve what they need.
func (s *Server) aiRests(ctx context.Context, q *store.Queries, conn store.AiConnection, agent store.AiInbox) (bool, error) {
	model, err := ai.ModelOf(conn.Provider, aiChoice(agent, conn))
	if err != nil {
		return false, err
	}
	month, day := aiPeriod(s.now())
	b, err := q.GetAiBudget(ctx, store.GetAiBudgetParams{WorkspaceID: conn.WorkspaceID, Month: month})
	if err != nil {
		return false, unlessNotFound(err)
	}
	budget := int64(conn.MonthlyBudgetUsd) * aiMicros
	rests, err := aiNoRoom(b.SpentMicros, budget, b.StoppedMicros, model.ID)
	if err != nil || rests || b.Day.Before(day) {
		return rests, err
	}
	return aiNoRoom(b.DayCustomerMicros, budget/aiDayShare, b.DayStoppedMicros, model.ID)
}

// claimAI gives a customer's message, just stored in the locked conversation c, to the agent where it answers, and
// returns the conversation as it is now. What it does not answer by itself goes to automatic assignment, if nobody had
// the conversation yet: that waited for a message (awaitCustomerForAI).
func (s *Server) claimAI(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, msg messageRow, how aiArrival) (store.Conversation, error) {
	if s.ai.Off || msg.Kind != string(oas.MessageKindMessage) || msg.ImportedAt != nil {
		return c, nil
	}
	c, err := s.takeForAI(ctx, q, ev, c, msg, how)
	if err != nil || how.mail || c.ChannelID == nil || c.AssigneeID != nil || c.AiState != nil || c.AssignWaitingSince != nil || ev.answersItself(c.ID) {
		return c, err
	}
	if _, err := q.GetAiChannel(ctx, store.GetAiChannelParams{WorkspaceID: c.WorkspaceID, ChannelID: *c.ChannelID}); err != nil {
		return c, unlessNotFound(err)
	}
	was, err := q.ConversationWasAssigned(ctx, store.ConversationWasAssignedParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err == nil && !was {
		ev.aiLeft = append(ev.aiLeft, c.ID)
	}
	return c, err
}

// awaitCustomerForAI holds the assignment of c, just created without a message, where the agent answers by itself: who
// takes it is then decided by the channel's mode when the customer writes, not by which request comes first.
func (s *Server) awaitCustomerForAI(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation) error {
	if aiByMail(c) {
		return nil
	}
	st, err := s.aiMayAnswer(ctx, q, c)
	if _, silent := errors.AsType[aiKeepsOut](err); silent {
		return nil
	}
	if err == nil && st.mode == oas.AiModeAutomatic {
		ev.aiAwaits = append(ev.aiAwaits, c.ID)
	}
	return err
}

// answersItself says whether the agent took a message of the conversation in this batch to answer it by itself.
func (b *eventBatch) answersItself(conversation uuid.UUID) bool {
	return slices.ContainsFunc(b.aiClaims, func(claim aiClaim) bool { return claim.automatic && claim.conversation == conversation })
}

// takeForAI makes the message the one the agent answers next. The job is queued with the batch's events. A message that
// may start no run leaves the draft before it claimed, but passes a conversation the agent is handling to the team at
// once.
func (s *Server) takeForAI(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, msg messageRow, how aiArrival) (store.Conversation, error) {
	if how.agreed {
		if err := s.agreeToAI(ctx, q, c); err != nil {
			return c, err
		}
	}
	// The caller read its copy before the message reopened the conversation.
	c, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: c.WorkspaceID, ID: c.ID})
	if err != nil {
		return c, err
	}
	if how.person {
		left, passed, err := s.askForPerson(ctx, q, ev, c, msg)
		if err != nil || passed {
			return left, err
		}
	}
	st, why, err := s.aiTakes(ctx, q, c, msg, how)
	if err != nil {
		return c, err
	}
	if aiHandles(c) {
		leaves := why
		if leaves == "" {
			if leaves, err = s.aiGoesOn(ctx, q, c, st, how); err != nil {
				return c, err
			}
		}
		if leaves == "" {
			return s.claimHandling(ctx, q, ev, c, msg)
		}
		told, err := s.handOver(ctx, q, ev, c, leaves, "")
		if err != nil {
			return c, err
		}
		if told != nil {
			ev.aiQuiet = append(ev.aiQuiet, msg.ID)
		}
		if c, err = q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: c.WorkspaceID, ID: c.ID}); err != nil {
			return c, err
		}
	}
	drafts := st.mode == oas.AiModeDrafts
	if why == "" && st.mode == oas.AiModeAutomatic && aiByMail(c) {
		alone, err := s.aiAnswersMail(ctx, q, c, how)
		if err != nil {
			return c, err
		}
		if alone {
			return s.claimHandling(ctx, q, ev, c, msg)
		}
		drafts = true
	}
	switch {
	case why != "":
	case drafts:
		if err := q.SetConversationAiMessage(ctx, store.SetConversationAiMessageParams{WorkspaceID: c.WorkspaceID, ID: c.ID, MessageID: msg.ID}); err != nil {
			return c, err
		}
		ev.aiClaims = append(ev.aiClaims, aiClaim{conversation: c.ID, message: msg.ID})
	case st.mode == oas.AiModeAutomatic && !how.mail && c.AssigneeID == nil && c.AiState == nil:
		replied, err := q.TeamRepliedSinceClose(ctx, store.TeamRepliedSinceCloseParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
		if err != nil || replied {
			return c, err
		}
		return s.claimHandling(ctx, q, ev, c, msg)
	}
	return c, nil
}

// aiAnswersMail says whether the agent takes a mail nobody has yet to answer it by itself; else it gets a draft.
func (s *Server) aiAnswersMail(ctx context.Context, q *store.Queries, c store.Conversation, how aiArrival) (bool, error) {
	if !how.proven || c.AssigneeID != nil || c.AiState != nil {
		return false, nil
	}
	replied, err := q.TeamRepliedSinceClose(ctx, store.TeamRepliedSinceCloseParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil || replied {
		return false, err
	}
	why, err := s.aiMailLimit(ctx, q, c)
	return err == nil && why == "", err
}

// aiMailLimit says why no further mail may go out by itself in the conversation; empty when one may.
func (s *Server) aiMailLimit(ctx context.Context, q *store.Queries, c store.Conversation) (oas.AiHandoverReason, error) {
	n, err := q.AiMailStanding(ctx, store.AiMailStandingParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, ContactID: c.ContactID, Since: s.now().Add(-aiMailEvery)})
	if err != nil || n.Recent == 0 && n.Answers < aiMailAnswersMost {
		return "", err
	}
	return oas.AiHandoverLimit, nil
}

// aiMailStands is nil while the claimed mail may still get an automatic answer: the sender is proven, nothing else
// answered it, and the limits leave room for it.
func (s *Server) aiMailStands(ctx context.Context, q *store.Queries, c store.Conversation, message uuid.UUID) error {
	m, err := q.GetMessageEmail(ctx, store.GetMessageEmailParams{WorkspaceID: c.WorkspaceID, MessageID: message})
	if store.IsNotFound(err) || err == nil && (m.Auto || m.Dmarc != email.DMARCPass) {
		return aiMailDraft(oas.AiHandoverUnsure)
	}
	if err != nil {
		return err
	}
	replied, err := q.AutomaticReplyAfter(ctx, store.AutomaticReplyAfterParams{WorkspaceID: c.WorkspaceID, MessageID: message})
	if err != nil {
		return err
	}
	if replied {
		return aiMailDraft(oas.AiHandoverLimit)
	}
	why, err := s.aiMailLimit(ctx, q, c)
	if err == nil && why != "" {
		err = aiMailDraft(why)
	}
	return err
}

// aiTakes says why the message may start no run in either mode; empty when it may.
func (s *Server) aiTakes(ctx context.Context, q *store.Queries, c store.Conversation, msg messageRow, how aiArrival) (aiStanding, oas.AiHandoverReason, error) {
	st, err := s.aiMayAnswer(ctx, q, c)
	if why, ok := errors.AsType[aiKeepsOut](err); ok {
		return st, oas.AiHandoverReason(why), nil
	}
	if err != nil {
		return st, "", err
	}
	if strings.TrimSpace(msg.Body) == "" {
		return st, oas.AiHandoverAttachment, nil
	}
	if how.flooded {
		return st, oas.AiHandoverLimit, nil
	}
	rests, err := s.aiRests(ctx, q, st.conn, st.agent)
	if err != nil || !rests {
		return st, "", err
	}
	return st, oas.AiHandoverBudget, nil
}

// aiGoesOn says why the agent may not answer once more in a conversation it is handling; empty when it may.
func (s *Server) aiGoesOn(ctx context.Context, q *store.Queries, c store.Conversation, st aiStanding, how aiArrival) (oas.AiHandoverReason, error) {
	if st.mode != oas.AiModeAutomatic {
		return oas.AiHandoverTurnedOff, nil
	}
	if aiByMail(c) && how.proven {
		return s.aiMailLimit(ctx, q, c)
	}
	if aiByMail(c) || how.mail {
		return oas.AiHandoverUnsure, nil
	}
	n, err := q.CountAiAnswersSinceClose(ctx, store.CountAiAnswersSinceCloseParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil || n < aiAnswersMost {
		return "", err
	}
	return oas.AiHandoverLimit, nil
}

// claimHandling gives the locked conversation to the agent until its deadline.
func (s *Server) claimHandling(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, msg messageRow) (store.Conversation, error) {
	now := s.now()
	c, err := q.ClaimAiHandling(ctx, store.ClaimAiHandlingParams{WorkspaceID: c.WorkspaceID, ID: c.ID, MessageID: msg.ID, Now: now, Deadline: now.Add(aiAnswerDeadline)})
	if err != nil {
		return c, err
	}
	body, err := oneConversation(ctx, q, c)
	if err != nil {
		return c, err
	}
	ev.conversation(realtime.ConversationUpdated, c, body)
	ev.aiClaims = append(ev.aiClaims, aiClaim{conversation: c.ID, message: msg.ID, automatic: true})
	ev.aiQuiet = append(ev.aiQuiet, msg.ID)
	return c, nil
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
