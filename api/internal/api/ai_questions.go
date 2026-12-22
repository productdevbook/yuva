package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiQuestionsMax       = 200
	aiQuestionSourcesMax = 20
	aiExpectAnswer       = string(oas.AiExpectAnswer)
	aiExpectHandOver     = string(oas.AiExpectHandOver)
	// aiQuestionsStale is how long a run may stand still before another one may take its place.
	aiQuestionsStale = 15 * time.Minute
)

var (
	errAIQuestionGone     = problem(http.StatusNotFound, "not_found", "question not found")
	errAIQuestionLimit    = problem(http.StatusConflict, "limit_reached", "an inbox has at most 200 saved questions")
	errAIQuestionAnswered = problem(http.StatusConflict, "ai_question_answered_again", "a newer run answered the question; look at its text first")
	errAIQuestionSource   = problem(http.StatusConflict, "ai_question_source_gone", "the message was redacted or is no longer in the conversation")
	errAICostMismatch     = problem(http.StatusConflict, "confirm_cost_mismatch", "the run is expected to cost more than confirm_cost_usd")
)

// aiHandedOverAsExpected is the rule for a run's outcome: it hands over exactly when it should.
func aiHandedOverAsExpected(expect, outcome string) bool {
	return (expect == aiExpectHandOver) == (outcome == string(oas.AiOutcomeHandOver))
}

func (s *Server) aiQuestionsOut(ctx context.Context, q *store.Queries, p principal, rows []store.AiQuestion) ([]oas.AiQuestion, error) {
	titles, conversations := map[uuid.UUID]string{}, map[uuid.UUID]uuid.UUID{}
	var sources, messages []uuid.UUID
	for _, r := range rows {
		sources = slices.Concat(sources, r.ExpectedArticleIds, r.ExpectedDocumentIds, r.ArticleIds, r.DocumentIds)
		if r.MessageID != nil {
			messages = append(messages, *r.MessageID)
		}
	}
	if len(sources) > 0 {
		found, err := q.ListAiSourceTitles(ctx, store.ListAiSourceTitlesParams{WorkspaceID: p.workspaceID, Ids: sources})
		if err != nil {
			return nil, err
		}
		for _, t := range found {
			titles[t.ID] = t.Title
		}
	}
	if len(messages) > 0 {
		found, err := q.ListAiQuestionConversations(ctx, store.ListAiQuestionConversationsParams{WorkspaceID: p.workspaceID, MessageIds: messages})
		if err != nil {
			return nil, err
		}
		for _, m := range found {
			conversations[m.ID] = m.ConversationID
		}
	}
	named := func(articles, documents []uuid.UUID) []oas.AiRunSource {
		out := []oas.AiRunSource{}
		for _, id := range articles {
			out = append(out, oas.AiRunSource{ArticleId: new(id), Title: nonEmpty(titles[id])})
		}
		for _, id := range documents {
			out = append(out, oas.AiRunSource{DocumentId: new(id), Title: nonEmpty(titles[id])})
		}
		return out
	}
	managing := memberSession(p) && requireManager(p) == nil
	out := make([]oas.AiQuestion, len(rows))
	for i, r := range rows {
		out[i] = oas.AiQuestion{
			Id: r.ID, InboxId: r.InboxID, Question: r.Question, Locale: r.Locale, Expect: oas.AiQuestionExpect(r.Expect),
			ExpectedSources: named(r.ExpectedArticleIds, r.ExpectedDocumentIds), MessageId: r.MessageID, Waiting: r.RunID != nil,
			RunError: (*oas.AiQuestionRunError)(r.RunError), CreatedByMemberId: r.CreatedByMemberID, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		}
		if r.MessageID != nil {
			if c, ok := conversations[*r.MessageID]; ok {
				out[i].ConversationId = &c
			}
		}
		if r.RanAt != nil {
			last := oas.AiQuestionResult{
				Outcome: oas.AiOutcome(*r.Outcome), Reason: (*oas.AiHandoverReason)(r.Reason), AsExpected: aiHandedOverAsExpected(r.Expect, *r.Outcome),
				Text: r.Answer, Language: deref(r.Language), Sources: named(r.ArticleIds, r.DocumentIds), Model: r.Model,
				Verdict: (*oas.AiVerdict)(r.Verdict), VerdictByMemberId: r.VerdictByMemberID, RanAt: *r.RanAt,
			}
			if len(r.ExpectedArticleIds)+len(r.ExpectedDocumentIds) > 0 {
				used := func(expected, named []uuid.UUID) bool {
					return slices.ContainsFunc(expected, func(id uuid.UUID) bool { return slices.Contains(named, id) })
				}
				last.SourceAsExpected = new(used(r.ExpectedArticleIds, r.ArticleIds) || used(r.ExpectedDocumentIds, r.DocumentIds))
			}
			if managing {
				last.CostUsd = new(float64(r.CostMicros) / aiMicros)
			}
			out[i].Last = &last
		}
		if r.PreviousRanAt != nil {
			out[i].Previous = &oas.AiQuestionPrevious{
				Outcome: oas.AiOutcome(*r.PreviousOutcome), Reason: (*oas.AiHandoverReason)(r.PreviousReason),
				AsExpected: aiHandedOverAsExpected(r.Expect, *r.PreviousOutcome), Text: r.PreviousAnswer,
				Verdict: (*oas.AiVerdict)(r.PreviousVerdict), RanAt: *r.PreviousRanAt,
			}
		}
	}
	return out, nil
}

func (s *Server) aiQuestionOut(ctx context.Context, q *store.Queries, p principal, r store.AiQuestion) (oas.AiQuestion, error) {
	out, err := s.aiQuestionsOut(ctx, q, p, []store.AiQuestion{r})
	if err != nil {
		return oas.AiQuestion{}, err
	}
	return out[0], nil
}

func (s *Server) ListAiQuestions(ctx context.Context, req oas.ListAiQuestionsRequestObject) (oas.ListAiQuestionsResponseObject, error) {
	p := principalFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	before, beforeID, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	in, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListAiQuestions(ctx, store.ListAiQuestionsParams{WorkspaceID: p.workspaceID, InboxID: in.ID, Before: before, BeforeID: beforeID, Lim: lim + 1})
	if err != nil {
		return nil, err
	}
	out := oas.AiQuestionPage{}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		last := rows[len(rows)-1]
		out.NextCursor = new(encodeCursor(last.CreatedAt, last.ID))
	}
	if out.Items, err = s.aiQuestionsOut(ctx, s.st.Queries, p, rows); err != nil {
		return nil, err
	}
	return oas.ListAiQuestions200JSONResponse(out), nil
}

// visibleAIQuestion reads a question of an inbox the caller sees, locked when it is to be changed.
func visibleAIQuestion(ctx context.Context, q *store.Queries, p principal, id uuid.UUID, lock bool) (store.AiQuestion, error) {
	var r store.AiQuestion
	var err error
	if lock {
		r, err = q.LockAiQuestion(ctx, store.LockAiQuestionParams{WorkspaceID: p.workspaceID, ID: id})
	} else {
		r, err = q.GetAiQuestion(ctx, store.GetAiQuestionParams{WorkspaceID: p.workspaceID, ID: id})
	}
	if store.IsNotFound(err) {
		return r, errAIQuestionGone
	}
	if err != nil {
		return r, err
	}
	ok, err := canSeeInbox(ctx, q, p, r.InboxID)
	if err == nil && !ok {
		err = errAIQuestionGone
	}
	return r, err
}

func (s *Server) GetAiQuestion(ctx context.Context, req oas.GetAiQuestionRequestObject) (oas.GetAiQuestionResponseObject, error) {
	p := principalFrom(ctx)
	r, err := visibleAIQuestion(ctx, s.st.Queries, p, req.QuestionId, false)
	if err != nil {
		return nil, err
	}
	out, err := s.aiQuestionOut(ctx, s.st.Queries, p, r)
	if err != nil {
		return nil, err
	}
	return oas.GetAiQuestion200JSONResponse(out), nil
}

// aiQuestionSources checks the sources a member newly named for a question of the inbox.
func aiQuestionSources(ctx context.Context, q *store.Queries, ws, inboxID uuid.UUID, articles, documents []uuid.UUID) error {
	if len(articles) > aiQuestionSourcesMax || len(documents) > aiQuestionSourcesMax {
		return errValidation("article_ids and document_ids take at most 20 ids each")
	}
	if len(articles)+len(documents) == 0 {
		return nil
	}
	n, err := q.CountAiQuestionSources(ctx, store.CountAiQuestionSourcesParams{WorkspaceID: ws, InboxID: inboxID, ArticleIds: articles, DocumentIds: documents})
	if err != nil {
		return err
	}
	if n.Articles != int64(len(articles)) {
		return errValidation("article_ids must name articles of this inbox's help center")
	}
	if n.Documents != int64(len(documents)) {
		return errValidation("document_ids must name documents of this inbox")
	}
	return nil
}

func idsGiven(ids *[]uuid.UUID) []uuid.UUID {
	if ids == nil {
		return []uuid.UUID{}
	}
	return append([]uuid.UUID{}, uniqueIDs(*ids)...)
}

func (s *Server) CreateAiQuestion(ctx context.Context, req oas.CreateAiQuestionRequestObject) (oas.CreateAiQuestionResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	b := req.Body
	if b.ConversationId != nil && b.RunId != nil {
		return nil, errValidation("give either conversation_id or run_id")
	}
	if b.Question == nil && b.ConversationId == nil && b.RunId == nil {
		return nil, errValidation("give question, conversation_id or run_id")
	}
	if b.MessageId != nil && b.ConversationId == nil {
		return nil, errValidation("message_id needs conversation_id")
	}
	if !b.Expect.Valid() {
		return nil, errValidation("expect must be answer or hand_over")
	}
	arg := store.CreateAiQuestionParams{
		ID: newID(), WorkspaceID: p.workspaceID, Expect: string(b.Expect), ExpectedArticleIds: idsGiven(b.ArticleIds), ExpectedDocumentIds: idsGiven(b.DocumentIds),
		ReadMessageIds: []uuid.UUID{}, MemberID: p.memberRef(), Now: s.now(),
	}
	if arg.Expect == aiExpectHandOver && len(arg.ExpectedArticleIds)+len(arg.ExpectedDocumentIds) > 0 {
		return nil, errValidation("article_ids and document_ids are only for expect answer")
	}
	var err error
	if b.Question != nil {
		if arg.Question, err = aiPlain(*b.Question, 1, aiTurnRunes, "question"); err != nil {
			return nil, err
		}
	}
	if b.Locale != nil {
		if err := validHelpLocale(*b.Locale, "locale"); err != nil {
			return nil, err
		}
		arg.Locale = *b.Locale
	}
	var out oas.AiQuestion
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		in, err := visibleInbox(ctx, q, p, req.InboxId)
		if err != nil {
			return err
		}
		if _, err := s.setUpAI(ctx, q, ev, in); err != nil {
			return err
		}
		arg.InboxID = in.ID
		if arg.Locale == "" {
			arg.Locale = in.DefaultLocale
		}
		if b.ConversationId != nil || b.RunId != nil {
			if err := aiQuestionFrom(ctx, q, p, in.ID, b, &arg); err != nil {
				return err
			}
		}
		if err := aiQuestionSources(ctx, q, p.workspaceID, in.ID, arg.ExpectedArticleIds, arg.ExpectedDocumentIds); err != nil {
			return err
		}
		n, err := q.CountAiQuestions(ctx, store.CountAiQuestionsParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
		if err != nil {
			return err
		}
		if n >= aiQuestionsMax {
			return errAIQuestionLimit
		}
		r, err := q.CreateAiQuestion(ctx, arg)
		if err != nil {
			return err
		}
		out, err = s.aiQuestionOut(ctx, q, p, r)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateAiQuestion201JSONResponse(out), nil
}

// aiQuestionFrom fills arg from a customer's message, with its conversation locked, so that a redaction either comes
// first or finds the question. A text the member wrote may repeat any message before it.
func aiQuestionFrom(ctx context.Context, q *store.Queries, p principal, inboxID uuid.UUID, b *oas.AiQuestionCreate, arg *store.CreateAiQuestionParams) error {
	var message uuid.UUID
	var body string
	if b.RunId != nil {
		r, err := q.GetAiRun(ctx, store.GetAiRunParams{WorkspaceID: p.workspaceID, ID: *b.RunId})
		if store.IsNotFound(err) {
			return errAIRunGone
		}
		if err != nil {
			return err
		}
		if _, err := aiConversation(ctx, q, p, &inboxID, r.ConversationID, true); errors.Is(err, errConversationGone) {
			return errAIRunGone
		} else if err != nil {
			return err
		}
		if r.Verdict == nil || *r.Verdict != string(oas.AiVerdictWrong) {
			return errValidation("run_id must be a run with the verdict wrong")
		}
		m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: r.MessageID})
		if store.IsNotFound(err) || err == nil && m.ConversationID != r.ConversationID {
			return errAIRunGone
		}
		if err != nil {
			return err
		}
		if m.RedactedAt != nil {
			return errAIQuestionSource
		}
		message, body = m.ID, m.Body
	} else if b.MessageId != nil {
		c, err := aiConversation(ctx, q, p, &inboxID, *b.ConversationId, true)
		if err != nil {
			return err
		}
		m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: p.workspaceID, ID: *b.MessageId})
		if store.IsNotFound(err) || err == nil && (m.ConversationID != c.ID || m.RedactedAt != nil) {
			return errAIQuestionSource
		}
		if err != nil {
			return err
		}
		if m.Kind != string(oas.MessageKindMessage) || m.Direction == nil || *m.Direction != string(oas.In) || m.Draft {
			return errValidation("message_id must be a message of the customer")
		}
		message, body = m.ID, m.Body
	} else {
		c, err := aiConversation(ctx, q, p, &inboxID, *b.ConversationId, true)
		if err != nil {
			return err
		}
		rows, err := q.ListAiTurns(ctx, store.ListAiTurnsParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Chars: aiTurnRead, Lim: 1})
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			return errAINoQuestion
		}
		message, body = rows[0].ID, rows[0].Body
	}
	arg.MessageID = &message
	if arg.Question != "" {
		body = arg.Question
		read, err := q.ListAiReadMessages(ctx, store.ListAiReadMessagesParams{WorkspaceID: p.workspaceID, MessageID: message})
		if err != nil {
			return err
		}
		arg.ReadMessageIds = append(arg.ReadMessageIds, read...)
	}
	if arg.Question = strings.TrimSpace(aiTurnText(body)); arg.Question == "" {
		return errAINoQuestion
	}
	return nil
}

// lockAIQuestionConversation locks the conversation a question was made from, before the question as a redaction does.
func lockAIQuestionConversation(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) error {
	r, err := visibleAIQuestion(ctx, q, p, id, false)
	if err != nil || r.MessageID == nil {
		return err
	}
	at, err := q.ListAiQuestionConversations(ctx, store.ListAiQuestionConversationsParams{WorkspaceID: r.WorkspaceID, MessageIds: []uuid.UUID{*r.MessageID}})
	if err != nil || len(at) == 0 {
		return err
	}
	_, err = q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: r.WorkspaceID, ID: at[0].ConversationID})
	if store.IsNotFound(err) {
		return errAIQuestionGone
	}
	return err
}

func (s *Server) UpdateAiQuestion(ctx context.Context, req oas.UpdateAiQuestionRequestObject) (oas.UpdateAiQuestionResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	b := req.Body
	if b.Expect != nil && !b.Expect.Valid() {
		return nil, errValidation("expect must be answer or hand_over")
	}
	if b.Verdict != nil && !b.Verdict.Valid() {
		return nil, errValidation("verdict must be right or wrong")
	}
	if (b.Verdict == nil) != (b.RanAt == nil) {
		return nil, errValidation("verdict needs the ran_at of the run it is about")
	}
	var out oas.AiQuestion
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, _ *eventBatch) error {
		if b.Question != nil {
			if err := lockAIQuestionConversation(ctx, q, p, req.QuestionId); err != nil {
				return err
			}
		}
		cur, err := visibleAIQuestion(ctx, q, p, req.QuestionId, true)
		if err != nil {
			return err
		}
		arg := store.UpdateAiQuestionParams{
			ReadMessageIds: cur.ReadMessageIds,
			WorkspaceID:    cur.WorkspaceID, ID: cur.ID, Question: cur.Question, Locale: cur.Locale, Expect: cur.Expect, ExpectedArticleIds: cur.ExpectedArticleIds,
			ExpectedDocumentIds: cur.ExpectedDocumentIds, Verdict: cur.Verdict, VerdictByMemberID: cur.VerdictByMemberID, Now: s.now(),
		}
		if b.Question != nil {
			if arg.Question, err = aiPlain(*b.Question, 1, aiTurnRunes, "question"); err != nil {
				return err
			}
			if cur.MessageID != nil {
				arg.Question = aiTurnText(arg.Question)
			}
			if cur.MessageID != nil && arg.Question != cur.Question {
				read, err := q.ListAiReadMessages(ctx, store.ListAiReadMessagesParams{WorkspaceID: cur.WorkspaceID, MessageID: *cur.MessageID})
				if err != nil {
					return err
				}
				// The text may still repeat messages that a split has left in another conversation.
				arg.ReadMessageIds = append(arg.ReadMessageIds, read...)
				slices.SortFunc(arg.ReadMessageIds, func(a, b uuid.UUID) int { return a.Compare(b) })
				arg.ReadMessageIds = slices.Compact(arg.ReadMessageIds)
			}
		}
		if b.Locale != nil {
			if err := validHelpLocale(*b.Locale, "locale"); err != nil {
				return err
			}
			arg.Locale = *b.Locale
		}
		if b.Expect != nil {
			arg.Expect = string(*b.Expect)
		}
		if arg.Expect == aiExpectHandOver {
			if len(idsGiven(b.ArticleIds))+len(idsGiven(b.DocumentIds)) > 0 {
				return errValidation("article_ids and document_ids are only for expect answer")
			}
			arg.ExpectedArticleIds, arg.ExpectedDocumentIds = []uuid.UUID{}, []uuid.UUID{}
		} else {
			// Only what is new is checked: an expected article may have been deleted since.
			if err := aiQuestionSources(ctx, q, cur.WorkspaceID, cur.InboxID, idsGiven(b.ArticleIds), idsGiven(b.DocumentIds)); err != nil {
				return err
			}
			if b.ArticleIds != nil {
				arg.ExpectedArticleIds = idsGiven(b.ArticleIds)
			}
			if b.DocumentIds != nil {
				arg.ExpectedDocumentIds = idsGiven(b.DocumentIds)
			}
		}
		if b.Verdict != nil {
			switch {
			case arg.Question != cur.Question:
				return errValidation("a changed question has no answer to judge")
			case cur.RanAt == nil || cur.Answer == nil:
				return errValidation("the last run wrote no text to judge")
			case !cur.RanAt.Equal(*b.RanAt):
				return errAIQuestionAnswered
			}
			arg.Verdict, arg.VerdictByMemberID = (*string)(b.Verdict), p.memberRef()
		}
		r, err := q.UpdateAiQuestion(ctx, arg)
		if err != nil {
			return err
		}
		out, err = s.aiQuestionOut(ctx, q, p, r)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateAiQuestion200JSONResponse(out), nil
}

func (s *Server) DeleteAiQuestion(ctx context.Context, req oas.DeleteAiQuestionRequestObject) (oas.DeleteAiQuestionResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, _ *eventBatch) error {
		r, err := visibleAIQuestion(ctx, q, p, req.QuestionId, true)
		if err != nil {
			return err
		}
		return q.DeleteAiQuestion(ctx, store.DeleteAiQuestionParams{WorkspaceID: r.WorkspaceID, ID: r.ID})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteAiQuestion204Response{}, nil
}

// aiQuestionsPlan is what a run of the inbox's questions needs, and what it is expected to cost. lock keeps the
// texts it counted until the run has started.
func (s *Server) aiQuestionsPlan(ctx context.Context, q *store.Queries, in store.Inbox, lock bool) (oas.AiQuestionRun, aiStanding, int64, error) {
	var out oas.AiQuestionRun
	st, err := aiReady(ctx, q, store.Conversation{WorkspaceID: in.WorkspaceID, InboxID: in.ID})
	if err != nil {
		return out, st, 0, err
	}
	known, err := aiPassages(ctx, q, aiReach{workspaceID: in.WorkspaceID, inboxID: in.ID}, aiSearch{})
	if err != nil {
		return out, st, 0, err
	}
	if len(known) == 0 {
		return out, st, 0, errAINoKnowledge
	}
	list := q.ListAiQuestionTexts
	if lock {
		list = func(ctx context.Context, arg store.ListAiQuestionTextsParams) ([]string, error) {
			return q.LockAiQuestionTexts(ctx, store.LockAiQuestionTextsParams(arg))
		}
	}
	questions, err := list(ctx, store.ListAiQuestionTextsParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID})
	if err != nil {
		return out, st, 0, err
	}
	under, err := q.AiQuestionRunUnderWay(ctx, store.AiQuestionRunUnderWayParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID})
	if err != nil {
		return out, st, 0, err
	}
	est := AIEstimate{Provider: st.conn.Provider, Model: aiChoice(st.agent, st.conn), About: aiAbout(st.inbox, st.agent)}
	if st.conn.PriceFactor != nil {
		est.Factor = int64(*st.conn.PriceFactor)
	}
	titled := map[uuid.UUID]bool{}
	for _, k := range known {
		est.Knowledge += int64(k.Tokens)
		line := k.Heading
		if id := aiSourceID(k); !titled[id] {
			titled[id] = true
			line = ai.PassageLine("100", k.Title, k.Heading)
		}
		est.Titles += ai.EstimateTokens(est.Provider, line)
	}
	est.Titles, est.Whole = min(est.Titles, aiTitleTokensMax), est.Knowledge <= aiWholeMost(est.Model)
	model, err := ai.ModelOf(est.Provider, est.Model)
	if err != nil {
		return out, st, 0, err
	}
	cost, err := est.Cost(questions)
	if err != nil {
		return out, st, 0, err
	}
	out = oas.AiQuestionRun{Questions: int32(len(questions)), Waiting: int32(under.Waiting), Model: model.ID, EstimatedCostUsd: float64(cost) / aiMicros}
	if s.now().Sub(under.MovedAt) > aiQuestionsStale {
		out.Waiting = 0
	}
	return out, st, cost, nil
}

func (s *Server) GetAiQuestionRun(ctx context.Context, req oas.GetAiQuestionRunRequestObject) (oas.GetAiQuestionRunResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	in, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	out, _, _, err := s.aiQuestionsPlan(ctx, s.st.Queries, in, false)
	if err != nil {
		return nil, err
	}
	return oas.GetAiQuestionRun200JSONResponse(out), nil
}

func (s *Server) RunAiQuestions(ctx context.Context, req oas.RunAiQuestionsRequestObject) (oas.RunAiQuestionsResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	confirmed := req.Body.ConfirmCostUsd
	if math.IsNaN(confirmed) || confirmed < 0 {
		return nil, errValidation("confirm_cost_usd must be the estimated cost in dollars")
	}
	var out oas.AiQuestionRun
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		in, err := aiSupportInbox(ctx, q, p, req.InboxId)
		if err != nil {
			return err
		}
		// One start at a time.
		if _, err := q.LockAiInbox(ctx, store.LockAiInboxParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID}); err != nil && !store.IsNotFound(err) {
			return err
		}
		plan, st, cost, err := s.aiQuestionsPlan(ctx, q, in, true)
		if err != nil {
			return err
		}
		out = plan
		switch {
		case plan.Waiting > 0:
			return nil
		case plan.Questions == 0:
			return errValidation("the inbox has no saved question")
		case int64(math.Round(confirmed*aiMicros)) < cost:
			return errAICostMismatch
		}
		if spent, err := s.aiSpent(ctx, q, st.conn, false); err != nil {
			return err
		} else if spent {
			return errAIPaused
		}
		run := newID()
		if _, err := q.StartAiQuestionRun(ctx, store.StartAiQuestionRunParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID, RunID: run, Now: s.now()}); err != nil {
			return err
		}
		out.Waiting = plan.Questions
		ev.job(AIQuestionsArgs{WorkspaceID: in.WorkspaceID, InboxID: in.ID, RunID: run}, nil)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.RunAiQuestions202JSONResponse(out), nil
}

// AIQuestionsArgs answers the saved questions of an inbox that wait for the run, one each time it works.
type AIQuestionsArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	InboxID     uuid.UUID `json:"inbox_id"`
	RunID       uuid.UUID `json:"run_id"`
}

func (AIQuestionsArgs) Kind() string { return "ai_questions" }

func (AIQuestionsArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.AIQueue, MaxAttempts: aiJobAttempts}
}

type aiQuestionsWorker struct {
	river.WorkerDefaults[AIQuestionsArgs]
	s *Server
}

func (w *aiQuestionsWorker) Work(ctx context.Context, job *river.Job[AIQuestionsArgs]) error {
	err := w.s.AnswerAIQuestion(ctx, job.Args)
	if _, waits := errors.AsType[*river.JobSnoozeError](err); err != nil && !waits && job.Attempt >= job.MaxAttempts {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), aiSettleTimeout)
		defer cancel()
		return errors.Join(err, w.s.stopAIQuestions(ctx, job.Args, oas.AiQuestionErrorUnavailable, nil))
	}
	return err
}

func (w *aiQuestionsWorker) Timeout(*river.Job[AIQuestionsArgs]) time.Duration { return aiSlotLease }

func (s *Server) stopAIQuestions(ctx context.Context, a AIQuestionsArgs, reason oas.AiQuestionRunError, one *uuid.UUID) error {
	return s.st.StopAiQuestionRun(ctx, store.StopAiQuestionRunParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, RunID: a.RunID, RunError: string(reason), ID: one})
}

// AnswerAIQuestion answers the next question of a run and comes back at once for the one after it, so the runs of
// other inboxes and the answers to customers get their turn.
func (s *Server) AnswerAIQuestion(ctx context.Context, a AIQuestionsArgs) error {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil {
		return err
	} else if !live || s.ai.Off {
		return s.stopAIQuestions(ctx, a, oas.AiQuestionErrorUnavailable, nil)
	}
	err := s.inAISlot(ctx, a.WorkspaceID, aiForQuestion, func(ctx context.Context) error {
		q, err := s.st.NextAiQuestion(ctx, store.NextAiQuestionParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, RunID: a.RunID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := s.answerAIQuestion(ctx, a, q); err != nil {
			return err
		}
		return river.JobSnooze(0)
	})
	var refused *apiError
	if errors.As(err, &refused) {
		return s.stopAIQuestions(ctx, a, oas.AiQuestionErrorUnavailable, nil)
	}
	return err
}

// answerAIQuestion asks one question as an automatic answer would, always during opening hours so that runs can be
// compared. An error of the API ends the run.
func (s *Server) answerAIQuestion(ctx context.Context, a AIQuestionsArgs, q store.AiQuestion) error {
	st, err := aiReady(ctx, s.st.Queries, store.Conversation{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID})
	if err != nil {
		return err
	}
	run := aiRun{
		conn: st.conn, inbox: st.inbox, agent: st.agent, model: aiChoice(st.agent, st.conn), purpose: aiForQuestion, check: true,
		turns:     []aiTurn{{text: cutToTokens(st.conn.Provider, aiTurnText(q.Question), aiTurnTokens)}},
		situation: aiSituation{channel: string(oas.ChannelKindChat), open: true},
	}
	var barred error
	run.gate = func(ctx context.Context) error {
		barred = s.aiQuestionBarred(ctx, a, q)
		return barred
	}
	var res aiResult
	if err = run.gate(ctx); err == nil {
		res, err = s.answerAI(ctx, run)
	}
	switch {
	case errors.Is(err, errAISilent):
		return nil
	case err != nil && barred != nil:
		return s.skipAIQuestion(ctx, a, q, err)
	case err != nil:
		return err
	case res.reason == oas.AiHandoverBudget:
		return s.stopAIQuestions(ctx, a, oas.AiQuestionErrorBudget, nil)
	case res.reason == oas.AiHandoverProvider:
		return s.stopAIQuestions(ctx, a, oas.AiQuestionErrorProvider, nil)
	}
	row := aiRunRow(aiDraft{}, store.Conversation{}, aiStanding{}, res)
	return s.st.SaveAiQuestionResult(ctx, store.SaveAiQuestionResultParams{
		WorkspaceID: a.WorkspaceID, ID: q.ID, RunID: a.RunID, Question: q.Question, Outcome: &row.Outcome, Reason: row.Reason, Answer: nonEmpty(res.text),
		Language: res.language, ArticleIds: row.ArticleIds, DocumentIds: row.DocumentIds, Model: row.Model, CostMicros: row.CostMicros, Now: s.now(),
	})
}

// aiQuestionBarred is the gate for a saved question. errAISilent says that it was deleted, as the redaction of a message
// it may repeat does, changed or taken over by a newer run.
func (s *Server) aiQuestionBarred(ctx context.Context, a AIQuestionsArgs, q store.AiQuestion) error {
	now, err := s.st.GetAiQuestion(ctx, store.GetAiQuestionParams{WorkspaceID: a.WorkspaceID, ID: q.ID})
	if store.IsNotFound(err) {
		return errAISilent
	}
	if err != nil {
		return err
	}
	if now.RunID == nil || *now.RunID != a.RunID || now.Question != q.Question {
		return errAISilent
	}
	if q.MessageID == nil {
		return nil
	}
	// A split can have put the messages its text may repeat into several conversations.
	messages := uniqueIDs(append([]uuid.UUID{*q.MessageID}, now.ReadMessageIds...))
	at, err := s.st.ListAiQuestionConversations(ctx, store.ListAiQuestionConversationsParams{WorkspaceID: a.WorkspaceID, MessageIds: messages})
	if err != nil {
		return err
	}
	if len(at) != len(messages) {
		return errConversationGone
	}
	conversations := make([]uuid.UUID, len(at))
	for i, m := range at {
		conversations[i] = m.ConversationID
	}
	for _, id := range uniqueIDs(conversations) {
		if _, err := aiConversation(ctx, s.st.Queries, principal{workspaceID: a.WorkspaceID, ai: true}, &a.InboxID, id, false); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) skipAIQuestion(ctx context.Context, a AIQuestionsArgs, q store.AiQuestion, err error) error {
	var refused *apiError
	if !errors.As(err, &refused) {
		return err
	}
	return s.stopAIQuestions(ctx, a, oas.AiQuestionErrorUnavailable, &q.ID)
}
