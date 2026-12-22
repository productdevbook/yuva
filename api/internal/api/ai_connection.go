package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"uuid"

	openapi_types "github.com/oapi-codegen/runtime/types"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiRetestEvery  = 30 * time.Minute
	aiRetestFor    = 3 * 24 * time.Hour
	aiRetestBatch  = 500
	aiKeyMax       = 500
	aiWorkspaceMax = 100
	aiBudgetMax    = 10_000
	aiTestTimeout  = 2 * time.Minute
)

var limitAIKeyTests = limit{30, time.Hour}

// AISettings: Off removes the AI agent (YUVA_AI=off); a nil Provider calls Claude and OpenAI.
type AISettings struct {
	Off      bool
	Provider ai.Provider
	// MaxDocuments caps an inbox's documents (YUVA_AI_MAX_DOCUMENTS); 0 is 200.
	MaxDocuments int
}

var aiOperations = map[string]bool{
	"GetAi": true, "UpdateAi": true, "SetAiConnection": true, "DeleteAiConnection": true, "TestAiConnection": true,
	"GetInboxAi": true, "UpdateInboxAi": true, "ListAiDocuments": true, "CreateAiDocument": true, "GetAiDocument": true,
	"UpdateAiDocument": true, "DeleteAiDocument": true, "DownloadAiDocumentFile": true, "ReplaceAiDocumentFile": true,
	"RetryAiDocument": true, "ConfirmAiDocument": true, "SearchAiKnowledge": true, "TryAi": true,
	"SetChannelAi": true, "RequestAiDraft": true, "ListAiRuns": true, "SetAiRunVerdict": true,
	"ListAiQuestions": true, "CreateAiQuestion": true, "GetAiQuestion": true, "UpdateAiQuestion": true, "DeleteAiQuestion": true,
	"GetAiQuestionRun": true, "RunAiQuestions": true, "GetAiReport": true,
}

var (
	errAIModeChanged  = problem(http.StatusConflict, "ai_mode_changed", "somebody changed what the AI does in this channel; look at it again")
	errAINotConnected = problem(http.StatusConflict, "ai_not_connected", "connect Claude or OpenAI first")
	errAINoCredit     = problem(http.StatusBadRequest, "ai_no_credit", "the key works but the account has no credit or reached its spend limit")
	errAIProvider     = problem(http.StatusBadGateway, "ai_provider_error", "the provider did not answer; try again")
	errAIKeyRefused   = func(detail string) *apiError { return problem(http.StatusBadRequest, "ai_key_refused", detail) }
)

// Both are refused for either provider: a key sent to the wrong one is a leaked key.
var aiAdminKeyPrefixes = []string{"sk-ant-admin", "sk-admin-"}

func aiKeyContext(ws uuid.UUID) []byte { return append([]byte("ai-key:"), ws[:]...) }

func (s *Server) aiCred(c store.AiConnection) (ai.Cred, error) {
	key, err := s.secrets.Open(c.SealedKey, aiKeyContext(c.WorkspaceID))
	if err != nil {
		return ai.Cred{}, err
	}
	return ai.Cred{Provider: c.Provider, Region: c.Region, Key: string(key), WorkspaceID: deref(c.ProviderWorkspaceID)}, nil
}

func aiPrices(p ai.Prices) *oas.AiModelPrices {
	usd := func(v int64) float64 { return float64(v) / 1000 }
	return &oas.AiModelPrices{Input: usd(p.Input), CacheRead: usd(p.CacheRead), CacheWrite: usd(p.CacheWrite), Output: usd(p.Output)}
}

func (s *Server) aiBody(ctx context.Context, p principal) (oas.Ai, error) {
	managing := memberSession(p) && requireManager(p) == nil
	out := oas.Ai{Providers: []oas.AiProviderModels{}}
	for _, provider := range []string{ai.Anthropic, ai.OpenAI} {
		row := oas.AiProviderModels{Provider: oas.AiProvider(provider)}
		for _, choice := range []ai.Choice{ai.Economy, ai.Stronger} {
			m, err := ai.ModelOf(provider, choice)
			if err != nil {
				return out, err
			}
			model := oas.AiModel{
				Choice: oas.AiModelChoice(choice), Id: m.ID,
				PassedLanguages: append([]oas.LanguageTag{}, m.PassedLanguages...), FailedLanguages: append([]oas.LanguageTag{}, m.FailedLanguages...),
			}
			if managing {
				model.Prices = aiPrices(m.Prices)
			}
			row.Models = append(row.Models, model)
		}
		out.Providers = append(out.Providers, row)
	}
	if managing {
		read, err := time.Parse(time.DateOnly, ai.PricesRead)
		if err != nil {
			return out, err
		}
		out.PricesReadOn = &openapi_types.Date{Time: read}
	}
	c, err := s.st.GetAiConnection(ctx, p.workspaceID)
	if store.IsNotFound(err) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	conn := oas.AiConnection{
		Provider: oas.AiProvider(c.Provider), Models: []oas.AiModelChoice{oas.AiModelEconomy}, State: oas.AiConnectionState(c.State),
		FailingSince: c.FailingSince, LastError: (*oas.AiConnectionError)(c.LastError), LastErrorAt: c.LastErrorAt,
		CheckedAt: c.CheckedAt, ConnectedAt: c.ConnectedAt, ConnectedByMemberId: c.ConnectedByMemberID,
	}
	if c.HasStronger {
		conn.Models = append(conn.Models, oas.AiModelStronger)
	}
	if c.Provider == ai.OpenAI {
		conn.Region = new(oas.AiRegion(c.Region))
	}
	if managing {
		conn.KeyHint, conn.ProviderWorkspaceId, out.MonthlyBudgetUsd = &c.KeyHint, c.ProviderWorkspaceID, &c.MonthlyBudgetUsd
		if out.Spending, err = s.aiSpending(ctx, c); err != nil {
			return out, err
		}
	}
	out.Connection = &conn
	return out, nil
}

func (s *Server) GetAi(ctx context.Context, _ oas.GetAiRequestObject) (oas.GetAiResponseObject, error) {
	out, err := s.aiBody(ctx, principalFrom(ctx))
	if err != nil {
		return nil, err
	}
	return oas.GetAi200JSONResponse(out), nil
}

func (s *Server) UpdateAi(ctx context.Context, req oas.UpdateAiRequestObject) (oas.UpdateAiResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	budget := req.Body.MonthlyBudgetUsd
	if budget < 1 || budget > aiBudgetMax {
		return nil, errValidation("monthly_budget_usd must be 1 to 10000")
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := q.LockAiConnection(ctx, p.workspaceID)
		if store.IsNotFound(err) {
			return errAINotConnected
		}
		if err != nil || cur.MonthlyBudgetUsd == budget {
			return err
		}
		if err := q.SetAiBudget(ctx, store.SetAiBudgetParams{WorkspaceID: p.workspaceID, MonthlyBudgetUsd: budget, Now: s.now()}); err != nil {
			return err
		}
		month, _ := aiPeriod(s.now())
		if budget > cur.MonthlyBudgetUsd {
			err = q.ResumeAiBudget(ctx, store.ResumeAiBudgetParams{WorkspaceID: p.workspaceID, Month: month})
		} else {
			err = s.warnAI(ctx, q, events, p.workspaceID, month)
		}
		if err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditAiBudgetChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": cur.MonthlyBudgetUsd, "to": budget})
	})
	if err != nil {
		return nil, err
	}
	out, err := s.aiBody(ctx, p)
	if err != nil {
		return nil, err
	}
	s.presenceHint(ctx, p.workspaceID)
	return oas.UpdateAi200JSONResponse(out), nil
}

func aiCredInput(b *oas.AiConnectionInput) (ai.Cred, error) {
	c := ai.Cred{Provider: string(b.Provider), Region: ai.RegionGlobal, Key: strings.TrimSpace(b.Key)}
	if !b.Provider.Valid() {
		return c, errValidation("provider must be anthropic or openai")
	}
	if c.Key == "" || len(c.Key) > aiKeyMax {
		return c, errValidation("key must be 1 to 500 characters")
	}
	if b.Region != nil {
		if c.Provider != ai.OpenAI {
			return c, errValidation("region is only for openai")
		}
		if !b.Region.Valid() {
			return c, errValidation("region must be global, us or eu")
		}
		c.Region = string(*b.Region)
	}
	if b.ProviderWorkspaceId != nil {
		if c.Provider != ai.Anthropic {
			return c, errValidation("provider_workspace_id is only for anthropic")
		}
		c.WorkspaceID = strings.TrimSpace(*b.ProviderWorkspaceId)
		if c.WorkspaceID == "" || len(c.WorkspaceID) > aiWorkspaceMax {
			return c, errValidation("provider_workspace_id must be 1 to 100 characters")
		}
	}
	if slices.ContainsFunc(aiAdminKeyPrefixes, func(prefix string) bool { return strings.HasPrefix(c.Key, prefix) }) {
		return c, errAIKeyRefused("this is an admin key; create a normal API key")
	}
	return c, nil
}

// aiFault is the kind of error that makes a connection failing, or "" for one that says nothing about
// the key.
func aiFault(err error) string {
	if e, ok := errors.AsType[*ai.Error](err); ok && slices.Contains([]ai.ErrorKind{ai.ErrKey, ai.ErrCredit, ai.ErrModel}, e.Kind) {
		return string(e.Kind)
	}
	return ""
}

func aiKeyProblem(cred ai.Cred, err error) error {
	switch ai.ErrorKind(aiFault(err)) {
	case ai.ErrKey:
		if e, _ := errors.AsType[*ai.Error](err); e.NeedsWorkspace {
			p := errAIKeyRefused("this key needs the Claude workspace id")
			p.Field = "provider_workspace_id"
			return p
		}
		return errAIKeyRefused("the provider refused this key")
	case ai.ErrCredit:
		return errAINoCredit
	case ai.ErrModel:
		m, err := ai.ModelOf(cred.Provider, ai.Economy)
		if err != nil {
			return err
		}
		return errAIKeyRefused("this key has no access to " + m.ID)
	}
	return errAIProvider
}

func aiPriceFactor(m ai.Models) *int16 {
	if m.Probe.PriceFactor == 0 {
		return nil
	}
	return new(int16(m.Probe.PriceFactor))
}

// meterAIKeyTest counts a test that p asks for against the workspace and the person, who may own several
// workspaces: a test says whether a key works, so without a limit it would sort stolen ones.
func (s *Server) meterAIKeyTest(ctx context.Context, p principal) error {
	if ok, wait := s.limits.takeEvery(ctx,
		rateTake{"ai_key_test:workspace:" + p.workspaceID.String(), limitAIKeyTests, 1},
		rateTake{"ai_key_test:person:" + p.personID.String(), limitAIKeyTests, 1}); !ok {
		return rateLimited(wait)
	}
	return nil
}

func (s *Server) SetAiConnection(ctx context.Context, req oas.SetAiConnectionRequestObject) (oas.SetAiConnectionResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	cred, err := aiCredInput(req.Body)
	if err != nil {
		return nil, err
	}
	if err := s.meterAIKeyTest(ctx, p); err != nil {
		return nil, err
	}
	_, err = s.st.GetAiConnection(ctx, p.workspaceID)
	if err != nil && !store.IsNotFound(err) {
		return nil, err
	}
	found, checkErr, err := s.checkAI(ctx, p.workspaceID, cred, err == nil)
	if err != nil {
		return nil, err
	}
	if checkErr != nil {
		return nil, aiKeyProblem(cred, checkErr)
	}
	arg := store.SaveAiConnectionParams{
		WorkspaceID: p.workspaceID, Provider: cred.Provider, Region: cred.Region, PriceFactor: aiPriceFactor(found),
		SealedKey: s.secrets.Seal([]byte(cred.Key), aiKeyContext(p.workspaceID)), KeyHint: cred.Key[max(0, len(cred.Key)-4):],
		HasStronger: found.Stronger, MemberID: &p.memberID, Now: s.now(),
	}
	if cred.WorkspaceID != "" {
		arg.ProviderWorkspaceID = &cred.WorkspaceID
	}
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		if _, err := q.LockWorkspaceRows(ctx, p.workspaceID); err != nil {
			return err
		}
		action := oas.AuditAiKeyReplaced
		if _, err := q.LockAiConnection(ctx, p.workspaceID); store.IsNotFound(err) {
			action = oas.AuditAiConnected
		} else if err != nil {
			return err
		}
		if err := q.SaveAiConnection(ctx, arg); err != nil {
			return err
		}
		details := auditDetails{"provider": cred.Provider, "key_hint": arg.KeyHint}
		if cred.Provider == ai.OpenAI {
			details["region"] = cred.Region
		}
		return s.audit(ctx, q, p, action, oas.AuditTargetWorkspace, p.workspaceID, details)
	})
	if err != nil {
		return nil, err
	}
	out, err := s.aiBody(ctx, p)
	if err != nil {
		return nil, err
	}
	s.presenceHint(ctx, p.workspaceID)
	return oas.SetAiConnection200JSONResponse(out), nil
}

func (s *Server) DeleteAiConnection(ctx context.Context, _ oas.DeleteAiConnectionRequestObject) (oas.DeleteAiConnectionResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		provider, err := q.DeleteAiConnection(ctx, p.workspaceID)
		if store.IsNotFound(err) {
			return errAINotConnected
		}
		if err != nil {
			return err
		}
		if err := q.TurnOffAiChannels(ctx, store.TurnOffAiChannelsParams{WorkspaceID: p.workspaceID, Now: s.now()}); err != nil {
			return err
		}
		ev.job(AILetGoArgs{WorkspaceID: p.workspaceID}, nil)
		return s.audit(ctx, q, p, oas.AuditAiDisconnected, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"provider": provider})
	})
	if err != nil {
		return nil, err
	}
	s.presenceHint(ctx, p.workspaceID)
	return oas.DeleteAiConnection204Response{}, nil
}

func (s *Server) TestAiConnection(ctx context.Context, _ oas.TestAiConnectionRequestObject) (oas.TestAiConnectionResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	if err := s.meterAIKeyTest(ctx, p); err != nil {
		return nil, err
	}
	if err := s.TestAIKey(ctx, p.workspaceID); err != nil {
		return nil, err
	}
	out, err := s.aiBody(ctx, p)
	if err != nil {
		return nil, err
	}
	s.presenceHint(ctx, p.workspaceID)
	return oas.TestAiConnection200JSONResponse(out), nil
}

// TestAIKey tests the stored key and records what it found. It returns errAIProvider when the provider's
// answer says nothing about the key, and errAIPaused when the budget leaves nothing for the test.
func (s *Server) TestAIKey(ctx context.Context, ws uuid.UUID) error {
	c, err := s.st.GetAiConnection(ctx, ws)
	if store.IsNotFound(err) {
		return errAINotConnected
	}
	if err != nil {
		return err
	}
	cred, err := s.aiCred(c)
	if err != nil {
		return err
	}
	found, checkErr, err := s.checkAI(ctx, ws, cred, true)
	if err != nil {
		return err
	}
	if err := s.recordAICheck(ctx, ws, cred, found, checkErr); err != nil {
		return err
	}
	if checkErr != nil && aiFault(checkErr) == "" {
		return errAIProvider
	}
	return nil
}

// recordAICheck keeps the outcome of a test of used, unless the connection has another key by now.
func (s *Server) recordAICheck(ctx context.Context, ws uuid.UUID, used ai.Cred, found ai.Models, checkErr error) error {
	return s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		cur, err := q.LockAiConnection(ctx, ws)
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if cred, err := s.aiCred(cur); err != nil || cred != used {
			return err
		}
		if checkErr == nil {
			return q.SetAiConnectionOk(ctx, store.SetAiConnectionOkParams{WorkspaceID: ws, HasStronger: found.Stronger, PriceFactor: aiPriceFactor(found), Now: s.now()})
		}
		fault := aiFault(checkErr)
		if fault == "" {
			return q.TouchAiConnectionCheck(ctx, store.TouchAiConnectionCheckParams{WorkspaceID: ws, Now: s.now()})
		}
		return s.failAI(ctx, q, events, cur, fault)
	})
}

// failAI marks c, read under its lock, as failing, and queues the mail when that starts an incident.
func (s *Server) failAI(ctx context.Context, q *store.Queries, events *eventBatch, c store.AiConnection, fault string) error {
	if err := q.SetAiConnectionFailing(ctx, store.SetAiConnectionFailingParams{WorkspaceID: c.WorkspaceID, LastError: fault, Now: s.now()}); err != nil {
		return err
	}
	if c.State != string(oas.AiConnectionFailing) {
		events.job(AIFailingArgs{WorkspaceID: c.WorkspaceID}, nil)
	}
	return nil
}

// AIFailingArgs mails the owners and admins that the provider refuses the workspace's key.
type AIFailingArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
}

func (AIFailingArgs) Kind() string { return "ai_failing" }

type aiFailingWorker struct {
	river.WorkerDefaults[AIFailingArgs]
	s *Server
}

func (w *aiFailingWorker) Work(ctx context.Context, job *river.Job[AIFailingArgs]) error {
	return w.s.NotifyAIFailing(ctx, job.Args)
}

// NotifyAIFailing sends the mail once per incident, and none when the connection recovered first.
func (s *Server) NotifyAIFailing(ctx context.Context, a AIFailingArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live || s.ai.Off {
		return err
	}
	c, err := s.st.GetAiConnection(ctx, ws)
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil || c.State != string(oas.AiConnectionFailing) || c.FailingNotifiedAt != nil {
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
		"Workspace": w.Name, "Provider": map[string]string{ai.Anthropic: "Claude", ai.OpenAI: "OpenAI"}[c.Provider], "Error": deref(c.LastError),
		"URL": s.auth.PublicURL + "/settings/ai?workspace=" + ws.String(),
	}
	msgs := make([]mail.Message, len(to))
	for i, r := range to {
		if msgs[i], err = mail.Render("ai_failing", r.Locale, data); err != nil {
			return err
		}
		msgs[i].To = r.Email
	}
	n, err := s.st.ClaimAiFailingNotice(ctx, store.ClaimAiFailingNoticeParams{WorkspaceID: ws, Now: s.now()})
	if err != nil || n == 0 {
		return err
	}
	for _, m := range msgs {
		s.sendMail(ctx, m)
	}
	return nil
}

// AITestArgs tests a failing connection again, on the outbound queue as it calls the provider.
type AITestArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
}

func (AITestArgs) Kind() string { return "ai_test" }

func (AITestArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.OutboundQueue, UniqueOpts: river.UniqueOpts{ByArgs: true, ByState: []rivertype.JobState{
		rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRunning, rivertype.JobStateScheduled, rivertype.JobStateRetryable,
	}}}
}

type aiTestWorker struct {
	river.WorkerDefaults[AITestArgs]
	s *Server
}

func (w *aiTestWorker) Timeout(*river.Job[AITestArgs]) time.Duration { return aiTestTimeout }

func (w *aiTestWorker) Work(ctx context.Context, job *river.Job[AITestArgs]) error {
	return w.s.RetestAIKey(ctx, job.Args)
}

// RetestAIKey tests a connection that is still failing; the sweep asks again when the provider did not
// answer or the budget left nothing for the test.
func (s *Server) RetestAIKey(ctx context.Context, a AITestArgs) error {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil || !live || s.ai.Off {
		return err
	}
	c, err := s.st.GetAiConnection(ctx, a.WorkspaceID)
	if store.IsNotFound(err) || err == nil && c.State != string(oas.AiConnectionFailing) {
		return nil
	}
	if err != nil {
		return err
	}
	switch err := s.TestAIKey(ctx, a.WorkspaceID); {
	case errors.Is(err, errAIPaused):
		return s.st.TouchAiConnectionCheck(ctx, store.TouchAiConnectionCheckParams{WorkspaceID: a.WorkspaceID, Now: s.now()})
	case errors.Is(err, errAIProvider), errors.Is(err, errAINotConnected):
		return nil
	default:
		return err
	}
}

type aiSweepWorker struct {
	river.WorkerDefaults[jobs.AISweepArgs]
	s *Server
}

func (w *aiSweepWorker) Work(ctx context.Context, _ *river.Job[jobs.AISweepArgs]) error {
	// Not returned: a failed job is retried ever later, and until then no new sweep runs for anybody.
	if err := w.s.LetGoOfAI(ctx, nil); err != nil {
		w.s.log.ErrorContext(ctx, "ai handover sweep", slog.Any("error", err))
	}
	return w.s.QueueAITests(ctx)
}

// QueueAITests queues a test of every connection failing for less than aiRetestFor and not tested for
// aiRetestEvery.
func (s *Server) QueueAITests(ctx context.Context) error {
	if s.ai.Off {
		return nil
	}
	now := s.now()
	due, err := s.st.ListAiConnectionsToTest(ctx, store.ListAiConnectionsToTestParams{Due: now.Add(-aiRetestEvery), Since: now.Add(-aiRetestFor), Lim: aiRetestBatch})
	if err != nil || len(due) == 0 {
		return err
	}
	params := make([]river.InsertManyParams, len(due))
	for i, ws := range due {
		params[i] = river.InsertManyParams{Args: AITestArgs{WorkspaceID: ws}}
	}
	_, err = s.jobs.InsertMany(ctx, params)
	return err
}
