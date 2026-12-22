package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"
	"uuid"

	openapi_types "github.com/oapi-codegen/runtime/types"
	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiMicros        = 1_000_000
	aiDayShare      = 5
	aiSettleTimeout = 10 * time.Second

	aiAnswerSlots = 3
	aiOtherSlots  = 1
	aiSlotRetry   = 2 * time.Second
	aiWorkTimeout = 150 * time.Second
	aiSlotLease   = aiWorkTimeout + 2*aiSettleTimeout
)

// aiPurpose is what a call to a model is for, as ai_usage_daily keeps it.
type aiPurpose string

const (
	aiForAnswer   aiPurpose = "answer"
	aiForDraft    aiPurpose = "draft"
	aiForSummary  aiPurpose = "summary"
	aiForTry      aiPurpose = "try"
	aiForQuestion aiPurpose = "question"
	aiForFile     aiPurpose = "file"
	aiForTest     aiPurpose = "test"
)

var (
	errAIPaused     = problem(http.StatusConflict, "ai_paused", "the monthly budget is spent")
	errAIDayStopped = errors.New("ai: today's share of the budget is spent")
)

type aiCall struct {
	workspaceID uuid.UUID
	inboxID     *uuid.UUID
	purpose     aiPurpose
	// customer says that a customer's message started the run, so the daily share applies.
	customer bool
	// stops is the model of the inbox whose new runs rest once the call is refused; empty when none do.
	stops string
}

// aiHold is what the budget holds for a call under way.
type aiHold struct {
	aiCall
	model      ai.Model
	micros     int64
	month, day time.Time
	// shareDay is the day whose share holds it.
	shareDay time.Time
}

func aiPeriod(now time.Time) (month, day time.Time) {
	y, m, d := now.UTC().Date()
	return time.Date(y, m, 1, 0, 0, 0, 0, time.UTC), time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// completeAI makes one call to the model within the budget and says what it cost. A retry is another
// completeAI. It returns errAIPaused or errAIDayStopped when the budget does not cover the call, and no
// call is made on any error before it. Never call it in a transaction.
func (s *Server) completeAI(ctx context.Context, call aiCall, conn store.AiConnection, req ai.Request) (ai.Result, int64, error) {
	cred, err := s.aiCred(conn)
	if err != nil {
		return ai.Result{}, 0, err
	}
	model, err := ai.ModelOf(conn.Provider, req.Model)
	if err != nil {
		return ai.Result{}, 0, err
	}
	var knownFactor int64
	if conn.PriceFactor != nil {
		knownFactor = int64(*conn.PriceFactor)
	}
	most, err := ai.MaxCost(conn.Provider, req, knownFactor)
	if err != nil {
		return ai.Result{}, 0, err
	}
	hold, err := s.reserveAI(ctx, call, model, most, false)
	if err != nil {
		return ai.Result{}, 0, err
	}
	res, callErr := s.ai.Provider.Complete(ctx, cred, req)
	cost := s.settleAI(ctx, hold, res, callErr)
	if f := res.PriceFactor; f != 0 && f != knownFactor {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), aiSettleTimeout)
		defer cancel()
		if err := s.st.SetAiPriceFactor(ctx, store.SetAiPriceFactorParams{WorkspaceID: call.workspaceID, SealedKey: conn.SealedKey, PriceFactor: int16(f)}); err != nil {
			s.log.WarnContext(ctx, "ai price factor", slog.Any("error", err))
		}
	}
	return res, cost, callErr
}

// checkAI tests a key within the budget. The budget belongs to the connection, so the test that comes
// before the first connection is counted and never refused. checkErr is the provider's answer.
func (s *Server) checkAI(ctx context.Context, ws uuid.UUID, cred ai.Cred, connected bool) (found ai.Models, checkErr, err error) {
	model, err := ai.ModelOf(cred.Provider, ai.Economy)
	if err != nil {
		return found, nil, err
	}
	most, err := ai.MaxCheckCost(cred.Provider)
	if err != nil {
		return found, nil, err
	}
	hold, err := s.reserveAI(ctx, aiCall{workspaceID: ws, purpose: aiForTest}, model, most, !connected)
	if err != nil {
		return found, nil, err
	}
	found, checkErr = s.ai.Provider.Check(ctx, cred)
	s.settleAI(ctx, hold, found.Probe, checkErr)
	return found, checkErr, nil
}

func (s *Server) reserveAI(ctx context.Context, call aiCall, model ai.Model, micros int64, unlimited bool) (aiHold, error) {
	h := aiHold{aiCall: call, model: model, micros: micros}
	h.month, h.day = aiPeriod(s.now())
	var err error
	h.shareDay, err = s.st.ReserveAiBudget(ctx, store.ReserveAiBudgetParams{
		WorkspaceID: call.workspaceID, Month: h.month, Day: h.day, Micros: micros, Customer: call.customer, Unlimited: unlimited,
	})
	if store.IsNotFound(err) {
		return h, s.refuseAI(ctx, h)
	}
	return h, err
}

// refuseAI finds out which limit refused h, marks it and queues its mail.
func (s *Server) refuseAI(ctx context.Context, h aiHold) error {
	refusal := error(errAIPaused)
	err := s.inTx(ctx, h.workspaceID, func(q *store.Queries, events *eventBatch) error {
		c, err := q.GetAiConnection(ctx, h.workspaceID)
		if store.IsNotFound(err) {
			refusal = errAINotConnected
			return nil
		}
		if err != nil {
			return err
		}
		b, err := q.OpenAiBudget(ctx, store.OpenAiBudgetParams{WorkspaceID: h.workspaceID, Month: h.month, Day: h.day})
		if err != nil {
			return err
		}
		budget := int64(c.MonthlyBudgetUsd) * aiMicros
		switch {
		case b.SpentMicros+h.micros > budget:
			if err := q.StopAiMonth(ctx, store.StopAiMonthParams{WorkspaceID: h.workspaceID, Month: h.month, Model: h.stops, Micros: h.micros, Now: s.now()}); err != nil {
				return err
			}
			return s.warnAI(ctx, q, events, h.workspaceID, h.month)
		case h.customer && b.DayCustomerMicros+h.micros > budget/aiDayShare:
			refusal = errAIDayStopped
			if b.DayStoppedAt == nil {
				events.job(AIBudgetArgs{WorkspaceID: h.workspaceID, Mail: aiDayMail, BudgetUsd: c.MonthlyBudgetUsd}, nil)
			}
			return q.StopAiDay(ctx, store.StopAiDayParams{WorkspaceID: h.workspaceID, Month: h.month, Model: h.stops, Micros: h.micros, Now: s.now()})
		}
		return nil
	})
	if err != nil {
		return err
	}
	return refusal
}

// warnAI queues the month's one warning once 80% of the budget is spent.
func (s *Server) warnAI(ctx context.Context, q *store.Queries, events *eventBatch, ws uuid.UUID, month time.Time) error {
	w, err := q.ClaimAiWarning(ctx, store.ClaimAiWarningParams{WorkspaceID: ws, Month: month, Now: s.now()})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	events.job(AIBudgetArgs{WorkspaceID: ws, Mail: aiMonthMail, SpentMicros: w.SpentMicros, BudgetUsd: w.MonthlyBudgetUsd}, nil)
	return nil
}

// aiCost is the cost of a call that ended with res and err, or most when nobody can tell: the provider may
// bill a call that got no answer.
func aiCost(model ai.Model, res ai.Result, err error, most int64) int64 {
	e, isAI := errors.AsType[*ai.Error](err)
	billed := err == nil || isAI && (e.Kind == ai.ErrCut || e.Kind == ai.ErrSchema || e.Kind == ai.ErrRefused && e.Status == http.StatusOK)
	switch {
	case isAI && e.Uncertain, billed && res.Usage == ai.Usage{}:
		return most
	case res.Usage == ai.Usage{}:
		return 0
	}
	return model.Cost(res.Usage, res.PriceFactor)
}

// settleAI replaces what h holds by the call's real cost and returns that. When it fails, the call stays
// counted in full.
func (s *Server) settleAI(ctx context.Context, h aiHold, res ai.Result, callErr error) int64 {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), aiSettleTimeout)
	defer cancel()
	cost := aiCost(h.model, res, callErr, h.micros)
	err := s.inTx(ctx, h.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := q.SettleAiBudget(ctx, store.SettleAiBudgetParams{
			WorkspaceID: h.workspaceID, Month: h.month, Day: h.shareDay, Customer: h.customer, Delta: cost - h.micros,
		}); err != nil {
			return err
		}
		if err := q.AddAiUsage(ctx, store.AddAiUsageParams{
			WorkspaceID: h.workspaceID, Day: h.day, InboxID: h.inboxID, Purpose: string(h.purpose), Model: h.model.ID,
			InputTokens: res.Usage.Input, CacheReadTokens: res.Usage.CacheRead, CacheWriteTokens: res.Usage.CacheWrite,
			OutputTokens: res.Usage.Output, CostMicros: cost,
		}); err != nil {
			return err
		}
		if month, _ := aiPeriod(s.now()); !month.Equal(h.month) {
			return nil
		}
		return s.warnAI(ctx, q, events, h.workspaceID, h.month)
	})
	if err != nil {
		s.log.ErrorContext(ctx, "ai cost not settled", slog.String("workspace_id", h.workspaceID.String()), slog.Any("error", err))
	}
	return cost
}

func (s *Server) takeAISlot(ctx context.Context, ws uuid.UUID, purpose aiPurpose) (func(), bool, error) {
	key, n := "ai-other:", aiOtherSlots
	switch purpose {
	case aiForAnswer, aiForDraft, aiForSummary:
		key, n = "ai-answer:", aiAnswerSlots
	}
	return s.limits.trySlot(ctx, key+ws.String(), n, aiSlotLease)
}

// inAISlot runs work, one paid call or one answer, in a slot of the workspace, and snoozes the job when none is
// free. It fails, and work never starts, when the database cannot tell. The time limit ends work before the
// lease, so no more of them ever run than there are slots.
func (s *Server) inAISlot(ctx context.Context, ws uuid.UUID, purpose aiPurpose, work func(context.Context) error) error {
	release, ok, err := s.takeAISlot(ctx, ws, purpose)
	if err != nil {
		return err
	}
	if !ok {
		return river.JobSnooze(aiSlotRetry)
	}
	defer release()
	ctx, cancel := context.WithTimeout(ctx, aiWorkTimeout)
	defer cancel()
	return work(ctx)
}

// aiNoRoom says whether the sum leaves less of the limit than the smallest call of model that was refused needed: a call
// is refused before the sum reaches the limit. Any model counts when model is empty.
func aiNoRoom(sum, limit int64, refused []byte, model string) (bool, error) {
	var smallest map[string]int64
	if err := json.Unmarshal(refused, &smallest); err != nil {
		return false, fmt.Errorf("refused ai calls: %w", err)
	}
	room := int64(1)
	for m, micros := range smallest {
		if model == "" || m == model {
			room = max(room, micros)
		}
	}
	return sum+room > limit, nil
}

func (s *Server) aiSpending(ctx context.Context, c store.AiConnection) (*oas.AiSpending, error) {
	month, day := aiPeriod(s.now())
	b, err := s.st.GetAiBudget(ctx, store.GetAiBudgetParams{WorkspaceID: c.WorkspaceID, Month: month})
	if err != nil && !store.IsNotFound(err) {
		return nil, err
	}
	usd := func(micros int64) float64 { return float64(micros) / aiMicros }
	budget := int64(c.MonthlyBudgetUsd) * aiMicros
	out := &oas.AiSpending{
		Month: openapi_types.Date{Time: month}, State: oas.AiBudgetOk,
		SpentUsd: usd(b.SpentMicros), CustomerDayLimitUsd: usd(budget / aiDayShare),
	}
	if b.SpentMicros*100 >= budget*80 {
		out.State = oas.AiBudgetWarning
		if b.StoppedAt != nil {
			out.State = oas.AiBudgetSpent
		}
	}
	if b.Month.IsZero() {
		return out, nil
	}
	if spent, err := aiNoRoom(b.SpentMicros, budget, b.StoppedMicros, ""); err != nil {
		return nil, err
	} else if spent {
		out.State = oas.AiBudgetSpent
	}
	if !b.Day.Before(day) {
		out.CustomerDaySpentUsd = usd(b.DayCustomerMicros)
		if spent, err := aiNoRoom(b.DayCustomerMicros, budget/aiDayShare, b.DayStoppedMicros, ""); err != nil {
			return nil, err
		} else if spent {
			out.CustomerRestUntil = new(b.Day.AddDate(0, 0, 1))
		}
	}
	return out, nil
}

const (
	aiMonthMail = "ai_budget_warning"
	aiDayMail   = "ai_day_spent"
)

// AIBudgetArgs mails the owners and admins about the budget, with the figures of the moment it was queued.
type AIBudgetArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	Mail        string    `json:"mail"`
	SpentMicros int64     `json:"spent_micros,omitempty"`
	BudgetUsd   int32     `json:"budget_usd"`
}

func (AIBudgetArgs) Kind() string { return "ai_budget" }

type aiBudgetWorker struct {
	river.WorkerDefaults[AIBudgetArgs]
	s *Server
}

func (w *aiBudgetWorker) Work(ctx context.Context, job *river.Job[AIBudgetArgs]) error {
	return w.s.NotifyAIBudget(ctx, job.Args)
}

func (s *Server) NotifyAIBudget(ctx context.Context, a AIBudgetArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live || s.ai.Off {
		return err
	}
	w, err := s.st.GetWorkspace(ctx, ws)
	if err != nil {
		return err
	}
	to, err := s.st.ListManagerAddresses(ctx, ws)
	if err != nil {
		return err
	}
	data := map[string]any{
		"Workspace": w.Name, "Spent": fmt.Sprintf("$%.2f", float64(a.SpentMicros)/aiMicros), "Budget": fmt.Sprintf("$%d", a.BudgetUsd),
		"Share": fmt.Sprintf("$%.2f", float64(a.BudgetUsd)/aiDayShare), "URL": s.auth.PublicURL + "/settings/ai?workspace=" + ws.String(),
	}
	msgs := make([]mail.Message, len(to))
	for i, r := range to {
		if msgs[i], err = mail.Render(a.Mail, r.Locale, data); err != nil {
			return err
		}
		msgs[i].To = r.Email
	}
	for _, m := range msgs {
		s.sendMail(ctx, m)
	}
	return nil
}
