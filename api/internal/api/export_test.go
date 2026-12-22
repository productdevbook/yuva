package api

import (
	"context"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/analytics"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

type RateTake struct {
	Key    string
	N, Lim int
	Window time.Duration
}

// TakeRates counts takes in one statement, in transaction q when it is not nil, and returns what
// each got and its wait.
func (s *Server) TakeRates(ctx context.Context, q *store.Queries, takes ...RateTake) ([]int, []time.Duration) {
	in := make([]rateTake, len(takes))
	for i, t := range takes {
		in[i] = rateTake{t.Key, limit{t.Lim, t.Window}, t.N}
	}
	g := s.limits.take(ctx, q, in...)
	n, wait := make([]int, len(g)), make([]time.Duration, len(g))
	for i := range g {
		n[i], wait[i] = g[i].n, g[i].wait
	}
	return n, wait
}

func (s *Server) TakeRate(ctx context.Context, key string, n, lim int, window time.Duration) (int, time.Duration) {
	got, wait := s.TakeRates(ctx, nil, RateTake{key, n, lim, window})
	return got[0], wait[0]
}

// MemberSessionOperations names the operations closed to API keys: those a member app may call, and
// those that need a member session.
func MemberSessionOperations() (app, session []string) {
	for op, kind := range operationAccess {
		if kind != accessPerson && kind != accessMember {
			continue
		}
		if _, ok := memberAppOperations[op]; ok {
			app = append(app, op)
		} else {
			session = append(session, op)
		}
	}
	return app, session
}

func (s *Server) RateKeyHash(key string) []byte { return s.limits.hash(key) }

func (s *Server) AcquireQuerySlot(ctx context.Context, ws uuid.UUID) (func(), error) {
	return s.analytics.slots.acquire(ctx, ws)
}

// WorkReportRollup works a report_rollup job.
func (s *Server) WorkReportRollup(ctx context.Context, ws uuid.UUID) error {
	return (&reportRollupWorker{s: s}).Work(ctx, &river.Job[ReportRollupArgs]{Args: ReportRollupArgs{WorkspaceID: ws}})
}

func SetMaxIncidentLinks(n int) (restore func()) {
	old := maxIncidentLinks
	maxIncidentLinks = n
	return func() { maxIncidentLinks = old }
}

func SetMaxContactDataExportBytes(n int64) (restore func()) {
	old := maxContactDataExportBytes
	maxContactDataExportBytes = n
	return func() { maxContactDataExportBytes = old }
}

func ExportedFilePath(used map[string]bool, messageID uuid.UUID, name string) string {
	return exportedFilePath(used, messageID, name)
}

func SetMaxConversationExportBytes(n int64) (restore func()) {
	old := maxConversationExportBytes
	maxConversationExportBytes = n
	return func() { maxConversationExportBytes = old }
}

func SetStatusReplyBatchSize(n int) (restore func()) {
	old := statusReplyBatchSize
	statusReplyBatchSize = n
	return func() { statusReplyBatchSize = old }
}

func (s *Server) RatingURL(ctx context.Context, ws, conversation uuid.UUID) (string, error) {
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: conversation})
	if err != nil {
		return "", err
	}
	return s.auth.PublicURL + ratingPathPrefix + s.ratingToken(c), nil
}

func (s *Server) OutreachURL(ctx context.Context, ws, conversation uuid.UUID) (string, error) {
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: conversation})
	if err != nil {
		return "", err
	}
	return s.outreachURL(c), nil
}

func (s *Server) UnsubscribeURL(a DiscussionDigestArgs) string {
	return s.auth.PublicURL + unsubscribePathPrefix + s.unsubscribeToken(a)
}

func (s *Server) ManageURL(ws, list, contact uuid.UUID) string {
	return s.manageURL(ws, list, contact, uuid.Nil())
}

func SetStatusClaimBudget(n int32) (restore func()) {
	old := claimBudget
	claimBudget = n
	return func() { claimBudget = old }
}

func (s *Server) CleanWorkspaceImages(ctx context.Context, ws uuid.UUID) error {
	return s.cleanUnusedImages(ctx, ws)
}

func (s *Server) CountHelpView(ws, center, article uuid.UUID, locale string) {
	s.countHelpArticle(store.HelpCenter{WorkspaceID: ws, ID: center}, article, locale, helpArticleCount{views: 1})
}

func (s *Server) CountHelpSearch(ws, center uuid.UUID, locale, query string, found bool) {
	s.countHelpSearch(store.HelpCenter{WorkspaceID: ws, ID: center}, locale, query, found)
}

func SetMaxIdeaLinks(n int) (restore func()) {
	old := maxIdeaLinks
	maxIdeaLinks = n
	return func() { maxIdeaLinks = old }
}

func SetRoadmapBatchSize(n int) (restore func()) {
	old := roadmapBatchSize
	roadmapBatchSize = n
	return func() { roadmapBatchSize = old }
}

func SetMaxPendingIdeas(n int) (restore func()) {
	old := maxPendingIdeas
	maxPendingIdeas = n
	return func() { maxPendingIdeas = old }
}

func SetIssueSweepLimits(batch, perIntegration int) (restore func()) {
	oldBatch, oldPer := issueSweepBatch, issueSweepPerIntegration
	issueSweepBatch, issueSweepPerIntegration = batch, perIntegration
	return func() { issueSweepBatch, issueSweepPerIntegration = oldBatch, oldPer }
}

func MemberTraffic(ctx context.Context) context.Context { return memberTraffic(ctx) }

// BreakRateLimits makes every database rate limit check fail with err.
func (s *Server) BreakRateLimits(err error) { s.limits.broken = func() error { return err } }

// TakeRateAs counts n requests against key as member traffic or as anonymous traffic.
func (s *Server) TakeRateAs(member bool, key string, n, lim int, window time.Duration) int {
	ctx := context.Background()
	if member {
		ctx = memberTraffic(ctx)
	}
	return s.limits.take(ctx, nil, rateTake{key, limit{lim, window}, n})[0].n
}

func (s *Server) AnalyticsKeyKnown(ctx context.Context, key string) (bool, error) {
	cp, err := s.analytics.props.get(ctx, s.st, key, s.now())
	return cp != nil, err
}

func NewAnalyticsKey() string { return newAnalyticsKey() }

const PublicCachePerPage = publicCachePerPage

type PublicCache struct{ c *publicCache }

func NewPublicCache(max int) PublicCache { return PublicCache{newPublicCache(time.Hour, max)} }

func (p PublicCache) Put(key string, at time.Time) { p.c.put(key, publicEntry{at: at}) }

func (p PublicCache) Has(key string, now time.Time) bool {
	_, ok := p.c.get(key, time.Time{}, now)
	return ok
}

func (p PublicCache) Len() int {
	p.c.mu.Lock()
	defer p.c.mu.Unlock()
	return len(p.c.entries)
}

// ForgetStatusDomains empties the own-domain cache, as its 30 seconds running out would.
func (s *Server) ForgetStatusDomains() {
	c := s.statusDomainCache
	c.mu.Lock()
	defer c.mu.Unlock()
	c.gen++
	c.verified, c.misses = map[string]statusDomainHit{}, map[string]time.Time{}
}

func ConfirmAddressKey(addr string) string { return confirmAddressKey(addr) }

func SetTypedConfirmWorkspaceLimit(n int) (restore func()) {
	old := limitTypedConfirmPerWorkspace
	limitTypedConfirmPerWorkspace = limit{n, old.window}
	return func() { limitTypedConfirmPerWorkspace = old }
}

type Sockets struct{ c *clientSockets }

type Socket struct{ s *clientSocket }

func NewSockets() Sockets { return Sockets{newClientSockets()} }

func (x Sockets) Open(session, contact uuid.UUID, addr string) Socket {
	return Socket{x.c.open(session, contact, addr)}
}

func (x Sockets) Ready(s Socket) bool { return x.c.ready(s.s) }

func (x Sockets) Close(s Socket) bool { return x.c.close(s.s) }

func SetAddressMatchCap(n int) { addressMatchCap.Store(int64(n)) }

func (s *Server) WaitOrigins() { s.origins.wg.Wait() }

func (s *Server) RefreshMigrationCounts(ctx context.Context, ws, id uuid.UUID, months bool) error {
	m, err := s.st.GetMigration(ctx, store.GetMigrationParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return err
	}
	_, _, err = s.refreshMigrationCounts(ctx, s.st.Queries, m, months)
	return err
}

func (s *Server) WrapAnalyticsStore(wrap func(analytics.Store) analytics.Store) {
	s.analytics.store = wrap(s.analytics.store)
}

func (s *Server) CheckWorkspaceRates(ctx context.Context, ws uuid.UUID) error {
	return s.checkWorkspaceRates(ctx, ws)
}

// BroadcastRateConstants are the named limits the pause and suspension checks use.
func BroadcastRateConstants() map[string]float64 {
	return map[string]float64{
		"suspend_bounce_rate": float64(suspendBounceRate) / rateScale, "suspend_bounce_min_mails": suspendBounceMinMails,
		"suspend_complaint_rate": float64(suspendComplaintRate) / rateScale, "suspend_complaint_min_mails": suspendComplaintMinMails,
		"pause_bounce_rate": float64(pauseBounceRate) / rateScale, "pause_bounce_min_mails": pauseBounceMinMails,
		"pause_complaint_rate": float64(pauseComplaintRate) / rateScale, "pause_complaint_min_mails": pauseComplaintMinMails,
		"complaint_target": float64(complaintTargetRate) / rateScale,
	}
}

// SuppressWithoutSource suppresses an address as a conversation bounce and a status notice
// complaint do, without a source broadcast.
func (s *Server) SuppressWithoutSource(ctx context.Context, ws uuid.UUID, bounce, complaint string) error {
	return s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		if err := s.suppressBounced(ctx, q, events, ws, bounce, "5.1.1 user unknown", nil); err != nil {
			return err
		}
		return q.SuppressEmailScoped(ctx, store.SuppressEmailScopedParams{
			WorkspaceID: ws, Email: complaint, Reason: suppressComplaint, Detail: "abuse", Scope: "broadcasts", Now: s.now(),
		})
	})
}

var (
	ErrAIPaused     = errAIPaused
	ErrAIDayStopped = errAIDayStopped
)

type AICall struct {
	Workspace uuid.UUID
	Inbox     *uuid.UUID
	Purpose   string
	Customer  bool
}

// CompleteAI makes one paid call with the workspace's connection.
func (s *Server) CompleteAI(ctx context.Context, c AICall, req ai.Request) (ai.Result, int64, error) {
	conn, err := s.st.GetAiConnection(context.WithoutCancel(ctx), c.Workspace)
	if err != nil {
		return ai.Result{}, 0, err
	}
	call := aiCall{workspaceID: c.Workspace, inboxID: c.Inbox, purpose: aiPurpose(c.Purpose), customer: c.Customer}
	if c.Customer {
		call.stops = string(req.Model)
	}
	return s.completeAI(ctx, call, conn, req)
}

func (s *Server) InAISlot(ctx context.Context, ws uuid.UUID, purpose string, work func(context.Context) error) error {
	return s.inAISlot(ctx, ws, aiPurpose(purpose), work)
}

// AIRanked is a passage in the choice of what the model reads: the Number-th of its source.
type AIRanked struct {
	Source         string
	Number, Tokens int
}

func ChooseAIPassages(known, words, picked []AIRanked) []AIRanked {
	ids := map[uuid.UUID]AIRanked{}
	sources := map[string]*uuid.UUID{}
	place := map[AIRanked]uuid.UUID{}
	rows := func(in []AIRanked) []store.ReadAiPassagesRow {
		out := make([]store.ReadAiPassagesRow, len(in))
		for i, p := range in {
			if _, ok := place[p]; !ok {
				place[p] = newID()
				ids[place[p]] = p
			}
			if sources[p.Source] == nil {
				sources[p.Source] = new(newID())
			}
			out[i] = store.ReadAiPassagesRow{ID: place[p], DocumentID: sources[p.Source], Tokens: int32(p.Tokens)}
		}
		return out
	}
	var out []AIRanked
	for _, id := range choosePassages(rows(known), rows(words), rows(picked)) {
		out = append(out, ids[id])
	}
	return out
}

func MaskPersonal(s string) string { return maskPersonal(s) }

// CleanAIText cleans a text whose sources hold passages.
func CleanAIText(s string, passages ...string) string {
	return cleanAIText(s, addressesIn(passages...))
}

type AIAnswer struct {
	Outcome, Reason, Text string
}

// AnswerAI asks an inbox's agent. asked says that its last text was a question or a greeting; teamToo and no check
// make it a draft.
func (s *Server) AnswerAI(ctx context.Context, ws, inbox uuid.UUID, asked, draft bool, said ...string) (AIAnswer, error) {
	run := aiRun{model: ai.Economy, purpose: aiForAnswer, customer: true, teamToo: draft, check: !draft, asked: asked, situation: aiSituation{channel: "chat"}}
	var err error
	if run.inbox, err = s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: inbox}); err != nil {
		return AIAnswer{}, err
	}
	if run.agent, err = s.st.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: ws, InboxID: inbox}); err != nil {
		return AIAnswer{}, err
	}
	if run.conn, err = s.st.GetAiConnection(ctx, ws); err != nil {
		return AIAnswer{}, err
	}
	for i, text := range said {
		run.turns = append(run.turns, aiTurn{team: (len(said)-i)%2 == 0, text: text})
	}
	res, err := s.answerAI(ctx, run)
	return AIAnswer{Outcome: string(res.outcome), Reason: string(res.reason), Text: res.text}, err
}

type AIPassage struct {
	Headings []string
	Body     string
	Tokens   int64
}

func CutPassages(md string) []AIPassage {
	var out []AIPassage
	for _, c := range cutPassages(md) {
		out = append(out, AIPassage{Headings: c.headings, Body: c.body, Tokens: aiTokens(c.body)})
	}
	return out
}

type AIFound struct {
	ID, Locale, Audience, Title, Body string
}

// FindAIPassages searches as an answer does: each concept with its forms in locale.
func (s *Server) FindAIPassages(ctx context.Context, ws, inbox uuid.UUID, teamToo bool, locale string, concepts ...[]string) ([]AIFound, error) {
	rows, err := aiPassages(ctx, s.st.Queries, aiReach{workspaceID: ws, inboxID: inbox, teamToo: teamToo}, aiSearch{concepts: concepts, locale: locale, limit: 20, bodies: true})
	var out []AIFound
	for _, r := range rows {
		out = append(out, AIFound{ID: r.ID.String(), Locale: r.Locale, Audience: r.Audience, Title: r.Title, Body: r.Body})
	}
	return out, err
}

func (s *Server) AIContext(ctx context.Context, ws, inbox uuid.UUID, teamToo bool, kind string) (store.AiContext, error) {
	conn, err := s.st.GetAiConnection(ctx, ws)
	if err != nil {
		return store.AiContext{}, err
	}
	return s.aiContext(ctx, conn, aiReach{workspaceID: ws, inboxID: inbox, teamToo: teamToo}, kind)
}

func PublicLanguage(tag string) (string, bool) { return publicLanguage(tag) }

func PublicDirection(tag string) string { return publicDirection(tag) }

func StatusLanguageOf(tag string) (string, bool) {
	w, ok := statusLanguage(tag)
	return w.Lang, ok
}

func HelpLanguageName(tag string) string { return helpLanguageName(tag) }

func PublicLanguageCodes() []string {
	out := make([]string, len(homeLocales))
	for i, l := range homeLocales {
		out[i] = l.Code
	}
	return out
}

func PublicWordTables() map[string]map[string]any {
	return map[string]map[string]any{"help": anyWords(helpLanguages), "changelog": anyWords(changelogLanguages), "roadmap": anyWords(roadmapLanguages), "status": anyWords(statusLanguages)}
}

func ReaderWordTables() map[string]map[string]any {
	return map[string]map[string]any{"list": anyWords(listLanguages), "rating": anyWords(ratingLanguages), "unsubscribe": anyWords(unsubscribeLanguages), "confirm": anyWords(confirmLanguages), "ai notice": anyWords(aiNotices), "ai line": anyWords(aiLines), "ai footer": anyWords(aiFooters)}
}

func anyWords[W any](in map[string]W) map[string]any {
	out := make(map[string]any, len(in))
	for code, w := range in {
		out[code] = w
	}
	return out
}

// HandOver ends the agent's turn as a run of it does.
func (s *Server) HandOver(ctx context.Context, ws, conversation uuid.UUID, reason, language string) error {
	return s.inTx(ctx, ws, func(q *store.Queries, ev *eventBatch) error {
		c, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: ws, ID: conversation})
		if err != nil {
			return err
		}
		_, err = s.handOver(ctx, q, ev, c, oas.AiHandoverReason(reason), language)
		return err
	})
}

// PDFMemory is what the parsing of a PDF may take under the memory limit of the process.
func PDFMemory(limit int64) uint64 {
	return pdfMemory(limit)
}

// ReadAIFile is the text found in an uploaded file.
func ReadAIFile(ctx context.Context, data []byte, name string) (string, error) {
	f, err := parseAIFile(ctx, data, name)
	return f.text, err
}
