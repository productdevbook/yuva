package api

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (s *Server) TryAi(ctx context.Context, req oas.TryAiRequestObject) (oas.TryAiResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	b := req.Body
	if (b.Question == nil) == (b.ConversationId == nil) {
		return nil, errValidation("give either question or conversation_id")
	}
	question := strings.TrimSpace(deref(b.Question))
	if b.Question != nil && (question == "" || utf8.RuneCountInString(question) > aiTurnRunes) {
		return nil, errValidation("question must be 1 to 2000 characters")
	}
	if b.Model != nil && !b.Model.Valid() {
		return nil, errValidation("model must be economy or stronger")
	}
	in, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	run := aiRun{inbox: in, purpose: aiForTry, check: true}
	var c store.Conversation
	if b.ConversationId != nil {
		if c, err = aiConversation(ctx, s.st.Queries, p, &in.ID, *b.ConversationId, false); err != nil {
			return nil, err
		}
		run.conversation = c.ID
		run.gate = func(ctx context.Context) error {
			_, err := aiConversation(ctx, s.st.Queries, p, &in.ID, *b.ConversationId, false)
			return err
		}
	}
	run.conn, err = s.st.GetAiConnection(ctx, p.workspaceID)
	if store.IsNotFound(err) {
		return nil, errAINotConnected
	}
	if err != nil {
		return nil, err
	}
	if run.conn.State == string(oas.AiConnectionFailing) {
		return nil, errAIRefused
	}
	run.agent, err = s.st.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
	if store.IsNotFound(err) {
		return nil, errAINoKnowledge
	}
	if err != nil {
		return nil, err
	}
	run.model = ai.Choice(run.agent.Model)
	if b.Model != nil {
		run.model = ai.Choice(*b.Model)
	}
	if run.model == ai.Stronger && !run.conn.HasStronger {
		m, err := ai.ModelOf(run.conn.Provider, run.model)
		if err != nil {
			return nil, err
		}
		return nil, errAIKeyRefused("this key has no access to " + m.ID)
	}
	if b.ConversationId != nil {
		if run.turns, run.situation, err = s.aiTurnsOf(ctx, run.conn.Provider, in, c, nil); err != nil {
			return nil, err
		}
	} else {
		run.turns = []aiTurn{{text: cutToTokens(run.conn.Provider, aiTurnText(question), aiTurnTokens)}}
		run.situation = aiSituation{channel: string(oas.ChannelKindChat), open: inboxOpen(in, s.now())}
	}
	release, ok, err := s.takeAISlot(ctx, p.workspaceID, aiForTry)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, rateLimited(aiSlotRetry)
	}
	defer release()
	res, err := s.answerAI(ctx, run)
	for errors.Is(err, errAISilent) {
		// A message was redacted since: once more with what is left.
		if run.turns, run.situation, err = s.aiTurnsOf(ctx, run.conn.Provider, in, c, nil); err != nil {
			return nil, err
		}
		res, err = s.answerAI(ctx, run)
	}
	if err != nil {
		return nil, err
	}
	if res.reason == oas.AiHandoverBudget && len(res.steps) == 0 {
		return nil, errAIPaused
	}
	return oas.TryAi200JSONResponse(aiTryOut(res)), nil
}

func aiTryOut(res aiResult) oas.AiTry {
	out := oas.AiTry{
		Outcome: res.outcome, Language: res.language, Question: res.question, Sources: aiPassagesOut(res.sources),
		Knowledge: oas.AiKnowledgeSearch, PromptVersion: aiPromptVersion, Steps: make([]oas.AiStep, len(res.steps)),
	}
	if res.whole {
		out.Knowledge = oas.AiKnowledgeWhole
	}
	if res.reason != "" {
		out.Reason = &res.reason
	}
	if res.text != "" {
		out.Text = &res.text
	}
	if res.refused != "" {
		out.RefusedText = &res.refused
	}
	var micros int64
	for i, st := range res.steps {
		out.Steps[i] = oas.AiStep{
			Step: st.step, Model: st.model, InputTokens: st.usage.Input, CacheReadTokens: st.usage.CacheRead, CacheWriteTokens: st.usage.CacheWrite,
			OutputTokens: st.usage.Output, CostUsd: float64(st.micros) / aiMicros, Ms: st.ms,
		}
		if st.fault != "" {
			out.Steps[i].Error = new(oas.AiStepError(st.fault))
		}
		micros += st.micros
	}
	out.CostUsd = float64(micros) / aiMicros
	return out
}
