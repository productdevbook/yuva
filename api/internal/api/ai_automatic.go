package api

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiTypingEvery = 5 * time.Second
	aiCardsMost   = 3
)

// aiReleased says whether the agent may answer in the language by itself: one the model passed the release test in, or
// where the team ticked it one not tested, but never one that failed.
func (s *Server) aiReleased(conn store.AiConnection, choice ai.Choice, agent store.AiInbox, language string) bool {
	if p, ok := s.ai.Provider.(interface{ EveryLanguage() bool }); ok && p.EveryLanguage() {
		return true
	}
	model, err := ai.ModelOf(conn.Provider, choice)
	if err != nil {
		return false
	}
	base, _, _ := strings.Cut(language, "-")
	is := func(l string) bool { return strings.EqualFold(l, language) || strings.EqualFold(l, base) }
	if slices.ContainsFunc(model.FailedLanguages, is) {
		return false
	}
	return agent.OtherLanguages || slices.ContainsFunc(model.PassedLanguages, is)
}

// aiWithheld says why the answer of an automatic run may not go out although the agent still handles the locked
// conversation: whatever allowed it is read again, wanted being what aiDraftWanted says now. The text is then left to
// the team. An error means that the run has nothing to end.
func (s *Server) aiWithheld(ctx context.Context, q *store.Queries, d aiDraft, c store.Conversation, now aiStanding, run aiRun, res aiResult, wanted error) (oas.AiHandoverReason, error) {
	if wanted != nil {
		why, ok := aiReasonOf(wanted)
		if !ok || !d.claims(c) {
			return "", wanted
		}
		return why, nil
	}
	if !sameAIConnection(now.conn, run.conn) {
		return oas.AiHandoverProvider, nil
	}
	if !s.aiReleased(now.conn, run.model, now.agent, res.language) {
		return oas.AiHandoverLanguage, nil
	}
	spent, err := s.aiSpent(ctx, q, now.conn, true)
	if err != nil || !spent {
		return "", err
	}
	return oas.AiHandoverBudget, nil
}

// planAIMail plans the answer to the claimed mail, to its sender alone. It is nil when it cannot be sent so.
func (s *Server) planAIMail(ctx context.Context, q *store.Queries, c store.Conversation, message uuid.UUID) (*emailPlan, error) {
	asked, err := q.GetMessageEmail(ctx, store.GetMessageEmailParams{WorkspaceID: c.WorkspaceID, MessageID: message})
	if err != nil {
		return nil, unlessNotFound(err)
	}
	plan, err := s.planEmail(ctx, q, c)
	var refused *apiError
	if errors.As(err, &refused) {
		return nil, nil
	}
	if err != nil || plan == nil || plan.to != asked.FromAddress || len(plan.recipients()) != 1 || len(plan.cc)+len(plan.bcc) > 0 {
		return nil, err
	}
	plan.auto, plan.inReplyTo = true, &asked.HeaderMessageID
	plan.references = email.TrimReferences(append(slices.Clone(asked.ReferencesIds), asked.HeaderMessageID))
	return plan, nil
}

// sendAIAnswer ends an automatic run whose row is written in the locked conversation: with its text to the customer, by
// mail with plan, or with the team told.
func (s *Server) sendAIAnswer(ctx context.Context, q *store.Queries, ev *eventBatch, d aiDraft, c store.Conversation, in store.Inbox, res aiResult, plan *emailPlan) ([]oas.MessageCard, error) {
	agent := principal{workspaceID: d.workspaceID, ai: true}
	switch res.outcome {
	case oas.AiOutcomeHandOver:
		if res.refused != "" {
			if err := s.draftAIText(ctx, q, ev, d, c, res.refused); err != nil {
				return nil, err
			}
		}
		_, err := s.handOver(ctx, q, ev, c, res.reason, res.language)
		return nil, err
	case oas.AiOutcomeGreeting, oas.AiOutcomeThanks:
		if aiByMail(c) {
			_, _, err := s.leaveHandling(ctx, q, ev, agent, c, aiLeaving{})
			return nil, err
		}
		if res.outcome == oas.AiOutcomeGreeting {
			break
		}
		again, err := q.AiThankedSinceClose(ctx, store.AiThankedSinceCloseParams{WorkspaceID: d.workspaceID, ConversationID: c.ID, RunID: d.run})
		if err != nil {
			return nil, err
		}
		if again {
			_, _, err := s.leaveHandling(ctx, q, ev, agent, c, aiLeaving{})
			return nil, err
		}
	}
	text := res.text
	spoke, err := q.AiSpokeBefore(ctx, store.AiSpokeBeforeParams{WorkspaceID: d.workspaceID, ConversationID: c.ID})
	if err != nil {
		return nil, err
	}
	if !spoke {
		text = aiFirstSentence(res.language, in.Name) + "\n\n" + text
	}
	now := s.now()
	arg := store.CreateMessageParams{CreatedAt: now}
	if plan != nil {
		text += "\n\n" + aiFooterIn(res.language)
		arg.DeliveryState = new(deliveryQueued)
	}
	arg.Body = text
	var cards []oas.MessageCard
	if res.outcome == oas.AiOutcomeAnswer {
		if cards, err = s.aiCards(ctx, q, c, res.sources); err != nil {
			return nil, err
		}
	}
	if len(cards) > 0 {
		arg.Body, arg.HelpCards = withHelpCards(text, cards), mustJSON(cards)
	}
	msg, err := s.writeAIText(ctx, q, d, c, arg)
	if err != nil {
		return nil, err
	}
	summary, err := s.dispatchOutgoing(ctx, q, ev, agent, c, plan, msg, now)
	if err != nil {
		return nil, err
	}
	if err := q.TouchConversation(ctx, store.TouchConversationParams{WorkspaceID: d.workspaceID, ID: c.ID, Now: now, IsMessage: true}); err != nil {
		return nil, err
	}
	if err := s.addUsage(ctx, q, d.workspaceID, 0, 1, 0); err != nil {
		return nil, err
	}
	ev.conversation(realtime.MessageCreated, c, withEmail(messageBody(msg, nil), summary))
	return cards, s.waitForCustomer(ctx, q, ev, agent, c, now)
}

// waitForCustomer leaves the conversation the agent just answered pending, still in its hands and with nothing due.
func (s *Server) waitForCustomer(ctx context.Context, q *store.Queries, ev *eventBatch, agent principal, c store.Conversation, now time.Time) error {
	c, err := q.ClearAiDeadline(ctx, store.ClearAiDeadlineParams{WorkspaceID: c.WorkspaceID, ID: c.ID})
	if err != nil || c.Status != string(oas.ConversationStatusOpen) {
		return err
	}
	updated, err := q.UpdateConversation(ctx, store.UpdateConversationParams{
		WorkspaceID: c.WorkspaceID, ID: c.ID, Subject: c.Subject, Status: string(oas.ConversationStatusPending), Priority: c.Priority,
		AssigneeID: c.AssigneeID, Spam: c.Spam, FeedbackProgress: c.FeedbackProgress, Now: now,
	})
	if err != nil {
		return err
	}
	from := len(ev.items)
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return err
	}
	ev.conversation(realtime.ConversationUpdated, updated, body)
	pending, open := oas.ConversationStatusPending, oas.ConversationStatusOpen
	if err := s.writeEvent(ctx, q, ev, agent, updated, oas.MessageEvent{Type: oas.StatusChanged, Status: &pending, PreviousStatus: &open}, now.Add(time.Microsecond)); err != nil {
		return err
	}
	for i := from; i < len(ev.items); i++ {
		ev.items[i].noRules = true
	}
	return nil
}

// aiCards are the public articles an answer names. One that cannot be shown is left out; the answer stands without it.
func (s *Server) aiCards(ctx context.Context, q *store.Queries, c store.Conversation, sources []store.ReadAiPassagesRow) ([]oas.MessageCard, error) {
	var cards []oas.MessageCard
	var seen []uuid.UUID
	for _, r := range sources {
		if r.ArticleID == nil || r.Audience == aiAudienceTeam || slices.Contains(seen, *r.ArticleID) || len(cards) == aiCardsMost {
			continue
		}
		seen = append(seen, *r.ArticleID)
		_, card, err := s.helpCards(ctx, q, c, []uuid.UUID{*r.ArticleID})
		var refused *apiError
		if errors.As(err, &refused) {
			continue
		}
		if err != nil {
			return nil, err
		}
		cards = append(cards, card...)
	}
	return cards, nil
}

// showAITyping shows the agent as typing until the returned function is called or the message is no longer its own.
func (s *Server) showAITyping(ctx context.Context, d aiDraft, c store.Conversation, name string) (stop func()) {
	signal := func(typing bool) {
		data := oas.Typing{ConversationId: c.ID, Typing: typing, Author: oas.TypingAuthor{Type: oas.TypingAuthorTypeBot, Name: &name}}
		s.signal(ctx, realtime.Event{Type: realtime.Typing, WorkspaceID: c.WorkspaceID, InboxID: &c.InboxID, ConversationID: &c.ID, Data: mustJSON(data)})
	}
	signal(true)
	watch, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		defer signal(false)
		tick := time.NewTicker(aiTypingEvery)
		defer tick.Stop()
		for {
			select {
			case <-watch.Done():
				return
			case <-tick.C:
			}
			now, err := s.st.GetConversation(watch, store.GetConversationParams{WorkspaceID: c.WorkspaceID, ID: c.ID})
			if store.IsNotFound(err) || err == nil && !d.claims(now) {
				return
			}
			signal(true)
		}
	}()
	return func() {
		cancel()
		<-done
	}
}
