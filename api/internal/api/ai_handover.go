package api

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiLetGoBatch    = 500
	aiSummaryOutput = 400
	aiSummaryRunes  = 800
	aiSummaryAfter  = 2

	eventAIHandedOver = string(oas.ConversationHandedOverEvent)
)

// aiLeaving is how a conversation leaves the AI agent. Zero: somebody else took it over.
type aiLeaving struct {
	// handover is the agent's own reason to pass it to the team.
	handover oas.AiHandoverReason
	// keep is the state of a merged conversation that wins over stopped.
	keep *store.Conversation
	// gone: the conversation goes to the trash, where nobody waits and nothing is announced.
	gone bool
	// status: the same change set the status, which stays as it is.
	status bool
	// greeted: the caller ran greetAfterAI before it moved messages.
	greeted bool
}

func aiHandles(c store.Conversation) bool {
	return c.AiState != nil && *c.AiState == string(oas.AiHandling)
}

// leaveHandling is the only way out of `handling`. It runs after the change that caused it, with the conversation
// locked. When a customer's message still waits, the team hears of it now, but for the member who acted, and
// automatic assignment looks for somebody when nobody is assigned. waits is that message.
func (s *Server) leaveHandling(ctx context.Context, q *store.Queries, ev *eventBatch, p principal, c store.Conversation, how aiLeaving) (left store.Conversation, waits *uuid.UUID, err error) {
	if !aiHandles(c) {
		return c, nil, nil
	}
	if !how.greeted {
		if err := s.greetAfterAI(ctx, q, ev, c); err != nil {
			return c, nil, err
		}
	}
	now := s.now()
	arg := store.LeaveAiHandlingParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Now: now, State: new(string(oas.AiStateStopped)), Since: &now,
		Held: c.Status != string(oas.ConversationStatusClosed) && (how.gone || aiRests(c))}
	switch {
	case c.Status == string(oas.ConversationStatusClosed):
		arg.State, arg.Since = nil, nil
	case how.handover != "":
		arg.State, arg.Reason = new(string(oas.AiStateHandedOver)), new(string(how.handover))
	case how.keep != nil:
		arg.State, arg.Reason, arg.Since = how.keep.AiState, how.keep.AiReason, how.keep.AiSince
	}
	if left, err = q.LeaveAiHandling(ctx, arg); err != nil || how.gone {
		return left, nil, err
	}
	if waits, err = aiWaits(ctx, q, c); err != nil {
		return left, nil, err
	}
	if waits != nil && left.Status == string(oas.ConversationStatusPending) && !how.status {
		from := len(ev.items)
		if left, _, err = s.openConversation(ctx, q, ev, left, nil, now); err != nil {
			return left, nil, err
		}
		for i := from; i < len(ev.items); i++ {
			ev.items[i].noRules = true
		}
	} else {
		body, err := oneConversation(ctx, q, left)
		if err != nil {
			return left, nil, err
		}
		ev.conversation(realtime.ConversationUpdated, left, body)
	}
	if how.handover != "" {
		err = s.announceHandover(ctx, q, ev, p, left, how.handover, waits, now)
	} else if left.Status != string(oas.ConversationStatusClosed) {
		err = s.writeEvent(ctx, q, ev, p, left, oas.MessageEvent{Type: oas.AiStopped}, now)
	}
	if err != nil || waits == nil {
		return left, waits, err
	}
	tellOfWaiting(ev, left, *waits, p.memberRef())
	return left, waits, nil
}

// announceHandover writes the timeline event, which triggers the rules, and the event feeds and webhooks carry.
func (s *Server) announceHandover(ctx context.Context, q *store.Queries, ev *eventBatch, p principal, c store.Conversation, reason oas.AiHandoverReason, waits *uuid.UUID, now time.Time) error {
	if err := s.writeEvent(ctx, q, ev, p, c, oas.MessageEvent{Type: oas.AiHandedOver, AiReason: &reason}, now); err != nil {
		return err
	}
	body, err := oneConversation(ctx, q, c)
	if err != nil {
		return err
	}
	ev.conversation(eventAIHandedOver, c, oas.ConversationAiHandedOverData{Conversation: body, Reason: reason, MessageId: waits})
	return nil
}

func aiWaits(ctx context.Context, q *store.Queries, c store.Conversation) (*uuid.UUID, error) {
	last, err := q.LastWaitingMessage(ctx, store.LastWaitingMessageParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &last, nil
}

func tellOfWaiting(ev *eventBatch, c store.Conversation, message uuid.UUID, except *uuid.UUID) {
	ev.job(NotifyArgs{WorkspaceID: c.WorkspaceID, MessageID: message, Handover: true, Except: except}, nil)
	if c.AssigneeID == nil {
		ev.aiLeft = append(ev.aiLeft, c.ID)
	}
}

// aiRests: nobody waits in the conversation as long as it is like this.
func aiRests(c store.Conversation) bool {
	return c.Status == string(oas.ConversationStatusSnoozed) || c.Status == string(oas.ConversationStatusClosed) || c.Spam || c.TrashedAt != nil
}

// tellOfHeld sends the notification that was held when the agent left a conversation that rested, once it is back.
// except is the member who brought it back or hears of it otherwise.
func (s *Server) tellOfHeld(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, except *uuid.UUID) (store.Conversation, error) {
	if !c.AiHeld || aiRests(c) {
		return c, nil
	}
	c, err := q.ClearAiHeld(ctx, store.ClearAiHeldParams{WorkspaceID: c.WorkspaceID, ID: c.ID})
	if err != nil {
		return c, err
	}
	waits, err := aiWaits(ctx, q, c)
	if err == nil && waits != nil {
		tellOfWaiting(ev, c, *waits, except)
	}
	return c, err
}

// tellOfHeldWith lets the notification of a new message stand for the one that was held.
func tellOfHeldWith(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, message uuid.UUID) error {
	if !c.AiHeld || c.Spam || c.TrashedAt != nil {
		return nil
	}
	if _, err := q.ClearAiHeld(ctx, store.ClearAiHeldParams{WorkspaceID: c.WorkspaceID, ID: c.ID}); err != nil {
		return err
	}
	ev.heldWith = append(ev.heldWith, message)
	return nil
}

// leaveAIAfterChange lets go of a conversation that a change assigned, marked as spam, snoozed or closed.
func (s *Server) leaveAIAfterChange(ctx context.Context, q *store.Queries, ev *eventBatch, p principal, after store.Conversation, status bool) (store.Conversation, error) {
	resting := after.Status == string(oas.ConversationStatusSnoozed) || after.Status == string(oas.ConversationStatusClosed)
	if after.AssigneeID == nil && !after.Spam && !resting {
		return after, nil
	}
	left, _, err := s.leaveHandling(ctx, q, ev, p, after, aiLeaving{status: status})
	return left, err
}

// mergeAI ends what the agent did in the conversations merged into c. A handover on any side wins, then a stop.
func (s *Server) mergeAI(ctx context.Context, q *store.Queries, ev *eventBatch, p principal, c store.Conversation, from []store.Conversation) (store.Conversation, error) {
	var keep *store.Conversation
	handled := aiHandles(c)
	for _, side := range append([]store.Conversation{c}, from...) {
		handled = handled || aiHandles(side) || side.AiHeld
		if side.AiState == nil || aiHandles(side) {
			continue
		}
		over := *side.AiState == string(oas.AiStateHandedOver)
		if keep == nil || over && *keep.AiState != string(oas.AiStateHandedOver) || *keep.AiState == *side.AiState && side.AiSince.After(*keep.AiSince) {
			keep = &side
		}
	}
	if !aiHandles(c) && (handled || keep != nil) {
		arg := store.SetConversationAiStateParams{WorkspaceID: c.WorkspaceID, ID: c.ID}
		if handled {
			arg.State, arg.Since = new(string(oas.AiHandling)), new(s.now())
		} else {
			arg.State, arg.Reason, arg.Since = keep.AiState, keep.AiReason, keep.AiSince
		}
		var err error
		if c, err = q.SetConversationAiState(ctx, arg); err != nil {
			return c, err
		}
	}
	left, _, err := s.leaveHandling(ctx, q, ev, p, c, aiLeaving{keep: keep, greeted: true})
	return left, err
}

// handOver passes the locked conversation from the agent to the team: the customer reads that a person answers, in
// language or, when that is empty, in the one of the last answer. The reason stays with the team. waits is the
// customer's message the team was told of.
func (s *Server) handOver(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, reason oas.AiHandoverReason, language string) (waits *uuid.UUID, err error) {
	agent := principal{workspaceID: c.WorkspaceID, ai: true}
	left, waits, err := s.leaveHandling(ctx, q, ev, agent, c, aiLeaving{handover: reason})
	if err != nil || waits == nil {
		return nil, err
	}
	if !aiByMail(c) {
		if err := s.noticeOfHandover(ctx, q, ev, left, language); err != nil {
			return nil, err
		}
	}
	ev.job(AISummaryArgs{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, MessageID: *waits}, nil)
	return waits, nil
}

// greetAfterAI queues the channel's greeting that waited while the agent had c, which it is about to leave.
func (s *Server) greetAfterAI(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation) error {
	if !aiHandles(c) {
		return nil
	}
	mail, err := q.AiHeldGreeting(ctx, store.AiHeldGreetingParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Since: *c.AiSince})
	if err != nil {
		return unlessNotFound(err)
	}
	ev.job(AIGreetingArgs{WorkspaceID: c.WorkspaceID, MessageID: mail, ReplyID: newID()}, nil)
	return nil
}

// AIGreetingArgs sends the greeting for a mail the AI agent left unanswered, as the message ReplyID. It is a job because
// what ends the agent's turn does not always hold the contact's lock, which comes before the conversation's.
type AIGreetingArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	MessageID   uuid.UUID `json:"message_id"`
	ReplyID     uuid.UUID `json:"reply_id"`
}

func (AIGreetingArgs) Kind() string { return "ai_greeting" }

type aiGreetingWorker struct {
	river.WorkerDefaults[AIGreetingArgs]
	s *Server
}

func (w *aiGreetingWorker) Work(ctx context.Context, job *river.Job[AIGreetingArgs]) error {
	return w.s.GreetForAI(ctx, job.Args)
}

var errAIGreetingMoved = errors.New("ai: the mail to greet moved to another conversation meanwhile")

// GreetForAI sends the greeting once, unless a member, a key, a rule or the agent answered the mail by now.
func (s *Server) GreetForAI(ctx context.Context, a AIGreetingArgs) error {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil || !live {
		return err
	}
	return s.inTx(ctx, a.WorkspaceID, func(q *store.Queries, ev *eventBatch) error {
		arg := store.AiGreetedMailParams{WorkspaceID: a.WorkspaceID, MessageID: a.MessageID}
		mail, err := q.AiGreetedMail(ctx, arg)
		if err != nil {
			return unlessNotFound(err)
		}
		if err := shareLockConversationContact(ctx, q, a.WorkspaceID, mail.ConversationID); err != nil {
			return err
		}
		c, gone := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: a.WorkspaceID, ID: mail.ConversationID})
		if gone != nil && !store.IsNotFound(gone) {
			return gone
		}
		if mail, err = q.AiGreetedMail(ctx, arg); err != nil {
			return unlessNotFound(err)
		}
		if gone != nil || mail.ConversationID != c.ID {
			return errAIGreetingMoved
		}
		if mail.Answered || mail.ChannelID == nil || c.Spam {
			return nil
		}
		if _, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: a.WorkspaceID, ID: a.ReplyID}); err == nil || !store.IsNotFound(err) {
			return err
		}
		ch, err := q.GetIngestChannel(ctx, store.GetIngestChannelParams{WorkspaceID: a.WorkspaceID, ChannelID: *mail.ChannelID})
		if err != nil || !ch.AutoReplyEnabled {
			return unlessNotFound(err)
		}
		contact := c.ContactID
		if mail.AuthorContactID != nil {
			contact = *mail.AuthorContactID
		}
		ct, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: a.WorkspaceID, ID: contact})
		if err != nil || ct.Blocked {
			return unlessNotFound(err)
		}
		from := c
		from.ChannelID = mail.ChannelID
		plan, err := s.planAIMail(ctx, q, from, a.MessageID)
		if err != nil || plan == nil {
			return err
		}
		// Mail that comes in counts its usage before it claims a greeting.
		if err := s.addUsage(ctx, q, a.WorkspaceID, 0, 0, 0); err != nil {
			return err
		}
		return s.sendGreeting(ctx, q, ev, plan, store.FindEmailChannelByAddressRow(ch), c, contact, a.ReplyID, s.now())
	})
}

// noticeOfHandover is written by the system, so the customer still waits for an answer. Nothing goes out by e-mail,
// where the person's answer is the next mail.
func (s *Server) noticeOfHandover(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, language string) error {
	if c.ChannelKind == nil {
		return nil
	}
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID})
	if err != nil {
		return err
	}
	if language == "" {
		if language, err = aiLanguageOf(ctx, q, c, in); err != nil {
			return err
		}
	}
	agent, err := q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
	if err != nil && !store.IsNotFound(err) {
		return err
	}
	now, direction := s.now(), string(oas.Out)
	msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
		ID: newID(), WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Kind: string(oas.MessageKindMessage), Direction: &direction,
		AuthorType: string(oas.AuthorTypeSystem), Body: handoverText(agent, in, language, inboxOpen(in, now)), CreatedAt: now.Add(time.Microsecond),
	})
	if err != nil {
		return err
	}
	if _, err := s.dispatchOutgoing(ctx, q, ev, principal{workspaceID: c.WorkspaceID, auto: true}, c, nil, msg, now); err != nil {
		return err
	}
	if err := q.TouchConversationByRule(ctx, store.TouchConversationByRuleParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Now: now, IsMessage: true}); err != nil {
		return err
	}
	if err := s.addUsage(ctx, q, c.WorkspaceID, 0, 1, 0); err != nil {
		return err
	}
	ev.conversation(realtime.MessageCreated, c, messageBody(msg, nil))
	return nil
}

func aiLanguageOf(ctx context.Context, q *store.Queries, c store.Conversation, in store.Inbox) (string, error) {
	language, err := q.AiAnswerLanguage(ctx, store.AiAnswerLanguageParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err == nil && language != "" || err != nil && !store.IsNotFound(err) {
		return language, err
	}
	ct, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: c.WorkspaceID, ID: c.ContactID})
	if err != nil {
		return "", err
	}
	if ct.Locale != nil && *ct.Locale != "" {
		return *ct.Locale, nil
	}
	return in.DefaultLocale, nil
}

// handoverText is the team's own text in the customer's language, else the built-in one in it, else the team's own.
func handoverText(agent store.AiInbox, in store.Inbox, language string, open bool) string {
	if text, ok := inOwnLanguage(languageTexts(agent.HandoverTranslations), language); ok {
		return text
	}
	code, known := publicLanguage(language)
	if own, _ := publicLanguage(in.DefaultLocale); agent.HandoverText != "" && (!known || code == own) {
		return agent.HandoverText
	}
	return aiNoticeIn(language, open)
}

// AILetGoArgs hands over what the agent of a workspace was handling when its key or its answering went away.
type AILetGoArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
}

func (AILetGoArgs) Kind() string { return "ai_let_go" }

type aiLetGoWorker struct {
	river.WorkerDefaults[AILetGoArgs]
	s *Server
}

func (w *aiLetGoWorker) Work(ctx context.Context, job *river.Job[AILetGoArgs]) error {
	return w.s.LetGoOfAI(ctx, &job.Args.WorkspaceID)
}

// LetGoOfAI hands over the conversations whose answer is past its deadline and those the agent may not answer any
// more, all of them when it is turned off for the server. Without a workspace it looks at every one.
func (s *Server) LetGoOfAI(ctx context.Context, workspaceID *uuid.UUID) error {
	for {
		due, err := s.st.ListAiHandlingDue(ctx, store.ListAiHandlingDueParams{Off: s.ai.Off, Now: s.now(), WorkspaceID: workspaceID, Lim: aiLetGoBatch})
		if err != nil {
			return err
		}
		var errs []error
		for _, d := range due {
			if err := s.letGoOfConversation(ctx, d.WorkspaceID, d.ID); err != nil {
				errs = append(errs, fmt.Errorf("conversation %s: %w", d.ID, err))
			}
		}
		if len(errs) > 0 || len(due) < aiLetGoBatch {
			return errors.Join(errs...)
		}
	}
}

func (s *Server) letGoOfConversation(ctx context.Context, ws, id uuid.UUID) error {
	return s.inTx(ctx, ws, func(q *store.Queries, ev *eventBatch) error {
		if err := shareLockConversationContact(ctx, q, ws, id); err != nil {
			return err
		}
		c, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: ws, ID: id})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		due, err := q.ListAiHandlingDue(ctx, store.ListAiHandlingDueParams{Off: s.ai.Off, Now: s.now(), WorkspaceID: &ws, ID: &id, Lim: 1})
		if err != nil || len(due) == 0 {
			return err
		}
		reason := oas.AiHandoverProvider
		if due[0].TurnedOff {
			reason = oas.AiHandoverTurnedOff
		}
		_, err = s.handOver(ctx, q, ev, c, reason, "")
		return err
	})
}

// AISummaryArgs writes the note that tells the team what a conversation handed over is about.
type AISummaryArgs struct {
	WorkspaceID    uuid.UUID `json:"workspace_id"`
	ConversationID uuid.UUID `json:"conversation_id"`
	MessageID      uuid.UUID `json:"message_id"`
}

func (AISummaryArgs) Kind() string { return "ai_summary" }

func (AISummaryArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.AIQueue, MaxAttempts: aiJobAttempts}
}

type aiSummaryWorker struct {
	river.WorkerDefaults[AISummaryArgs]
	s *Server
}

func (w *aiSummaryWorker) Work(ctx context.Context, job *river.Job[AISummaryArgs]) error {
	return w.s.SummarizeForTeam(ctx, job.Args)
}

func (w *aiSummaryWorker) Timeout(*river.Job[AISummaryArgs]) time.Duration { return aiSlotLease }

// SummarizeForTeam writes the summary of a handover once. One message needs none, and one that fails is left out.
func (s *Server) SummarizeForTeam(ctx context.Context, a AISummaryArgs) error {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil || !live || s.ai.Off {
		return err
	}
	err := func() error {
		if _, _, err := s.aiSummaryWanted(ctx, s.st.Queries, a, false); err != nil {
			return err
		}
		return s.inAISlot(ctx, a.WorkspaceID, aiForSummary, func(ctx context.Context) error { return s.writeAISummary(ctx, a) })
	}()
	var refused *apiError
	if errors.Is(err, errAISilent) || errors.As(err, &refused) {
		return nil
	}
	return err
}

func (s *Server) aiSummaryWanted(ctx context.Context, q *store.Queries, a AISummaryArgs, lock bool) (store.Conversation, aiStanding, error) {
	c, err := aiConversation(ctx, q, principal{workspaceID: a.WorkspaceID, ai: true}, nil, a.ConversationID, lock)
	if err != nil {
		return c, aiStanding{}, err
	}
	st, err := aiReady(ctx, q, c)
	if err != nil {
		return c, st, err
	}
	finished, err := q.HasAiRun(ctx, store.HasAiRunParams{WorkspaceID: a.WorkspaceID, MessageID: a.MessageID, Purpose: string(aiForSummary)})
	if err != nil {
		return c, st, err
	}
	usable, err := q.CountUsableAiMessages(ctx, store.CountUsableAiMessagesParams{WorkspaceID: a.WorkspaceID, ConversationID: c.ID, Ids: []uuid.UUID{a.MessageID}})
	if err == nil && (finished || usable == 0 || c.Status == string(oas.ConversationStatusClosed)) {
		err = errAISilent
	}
	return c, st, err
}

func (s *Server) writeAISummary(ctx context.Context, a AISummaryArgs) error {
	c, st, err := s.aiSummaryWanted(ctx, s.st.Queries, a, false)
	if err != nil {
		return err
	}
	turns, situation, err := s.aiTurnsOf(ctx, st.conn.Provider, st.inbox, c, nil)
	if err != nil {
		return err
	}
	asked := 0
	for _, t := range turns {
		if !t.team {
			asked++
		}
	}
	if asked < aiSummaryAfter {
		return nil
	}
	work, cancel := context.WithTimeout(ctx, aiRunTimeout)
	defer cancel()
	w := &aiWork{s: s, parent: ctx, began: time.Now(), aiRun: aiRun{
		conn: st.conn, inbox: st.inbox, agent: st.agent, model: ai.Economy, purpose: aiForSummary, customer: true, turns: turns, situation: situation, conversation: c.ID,
		gate: func(ctx context.Context) error {
			_, _, err := s.aiSummaryWanted(ctx, s.st.Queries, a, false)
			return err
		},
	}}
	w.res.outcome, w.res.language = oas.AiOutcomeAnswer, st.inbox.DefaultLocale
	var out aiSummarized
	err = w.call(work, oas.AiStepAnswer, ai.Request{
		Model: ai.Economy, Stable: aiSummaryRules(st.inbox), Input: situation.line() + aiTurnLines(turns), Schema: aiSummarySchema, MaxOutput: aiSummaryOutput,
	}, &out)
	if err != nil && work.Err() != nil && ctx.Err() == nil {
		err = aiStop(oas.AiHandoverProvider)
	}
	if err == nil {
		if w.res.text = cutRunes(cleanAIText(out.Summary, nil), aiSummaryRunes); w.res.text == "" {
			err = aiStop(oas.AiHandoverUnsure)
		}
	}
	if stop, ok := errors.AsType[aiStop](err); ok {
		if len(w.res.steps) == 0 {
			return nil
		}
		w.res.outcome, w.res.reason, err = oas.AiOutcomeHandOver, oas.AiHandoverReason(stop), nil
	}
	if err != nil {
		return err
	}
	return s.storeAISummary(ctx, a, st, turns, w.res)
}

// storeAISummary writes the run and, when there is a text, its note, unless a message it read was redacted since.
func (s *Server) storeAISummary(ctx context.Context, a AISummaryArgs, st aiStanding, turns []aiTurn, res aiResult) error {
	return s.inTx(ctx, a.WorkspaceID, func(q *store.Queries, ev *eventBatch) error {
		if err := shareLockConversationContact(ctx, q, a.WorkspaceID, a.ConversationID); err != nil {
			return err
		}
		if _, err := q.ShareInboxPurpose(ctx, store.ShareInboxPurposeParams{WorkspaceID: a.WorkspaceID, ID: st.inbox.ID}); store.IsNotFound(err) {
			return errAISilent
		} else if err != nil {
			return err
		}
		c, _, err := s.aiSummaryWanted(ctx, q, a, true)
		if errors.Is(err, errAIRefused) && res.reason == oas.AiHandoverProvider {
			// The refused key this run found has turned the connection failing.
			err = nil
		}
		if err != nil {
			return err
		}
		if c.InboxID != st.inbox.ID {
			return errAISilent
		}
		if err := aiTurnsStand(ctx, q, a.WorkspaceID, c.ID, turns); err != nil {
			return err
		}
		now := s.now()
		arg := aiRunRow(aiDraft{workspaceID: a.WorkspaceID, run: newID()}, c, st, res)
		arg.Purpose, arg.Mode, arg.MessageID, arg.CreatedAt = string(aiForSummary), string(oas.AiModeAutomatic), a.MessageID, now
		n, err := q.CreateAiRun(ctx, arg)
		if err != nil || n == 0 || res.text == "" || res.outcome == oas.AiOutcomeHandOver {
			return err
		}
		author, _, _ := authorFor(principal{workspaceID: a.WorkspaceID, ai: true})
		msg, err := q.CreateMessage(ctx, store.CreateMessageParams{
			ID: newID(), WorkspaceID: a.WorkspaceID, ConversationID: c.ID, Kind: string(oas.MessageKindNote),
			AuthorType: author, AuthorAi: true, Body: res.text, CreatedAt: now,
		})
		if err != nil {
			return err
		}
		if err := q.SetAiRunReply(ctx, store.SetAiRunReplyParams{WorkspaceID: a.WorkspaceID, ID: arg.ID, MessageID: msg.ID}); err != nil {
			return err
		}
		if err := q.TouchConversationByRule(ctx, store.TouchConversationByRuleParams{WorkspaceID: a.WorkspaceID, ID: c.ID, Now: now}); err != nil {
			return err
		}
		if err := s.addUsage(ctx, q, a.WorkspaceID, 0, 1, 0); err != nil {
			return err
		}
		ev.conversation(realtime.MessageCreated, c, messageBody(msg, nil))
		return nil
	})
}

func conversationAi(c store.Conversation) *oas.ConversationAi {
	if c.AiState == nil {
		return nil
	}
	return &oas.ConversationAi{State: oas.AiState(*c.AiState), Reason: (*oas.AiHandoverReason)(c.AiReason), Since: *c.AiSince}
}
