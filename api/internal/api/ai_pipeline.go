package api

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiWholeEconomy  = 30_000
	aiWholeStronger = 3_000

	aiTurnsMax      = 12
	aiTurnRunes     = 2000
	aiTurnRead      = 40_000
	aiTurnTokens    = 1500
	aiThanksRunes   = 80
	aiAskRunes      = 300
	aiTextRunes     = 2000
	aiQuestionRunes = 500

	aiConceptsMax   = 8
	aiFormsMax      = 6
	aiPicksMax      = 5
	aiPlaces        = 6
	aiPickPlaces    = 2
	aiFoundWords    = 20
	aiFoundTokens   = 3000
	aiSmallSource   = 1500
	aiRankSmoothing = 60
	aiCheckTokens   = 4000

	aiPromptMax  = 60_000
	aiRunTimeout = 90 * time.Second
	aiRetryUntil = 60 * time.Second
)

var aiRetryWaits = [...]time.Duration{2 * time.Second, 10 * time.Second}

var (
	errAIRefused        = problem(http.StatusConflict, "ai_paused", "the provider refuses the key")
	errAINoKnowledge    = problem(http.StatusConflict, "ai_no_knowledge", "publish an article or add a document before the AI can answer")
	errAIConsentMissing = problem(http.StatusConflict, "ai_consent_missing", "the customer has not agreed to the AI agent yet")
	errAINoQuestion     = errValidation("the conversation has no message of the customer to answer")
)

// aiStop ends a run with a handover for its reason.
type aiStop oas.AiHandoverReason

func (e aiStop) Error() string { return "ai: handover: " + string(e) }

// aiRun is one question to the agent of an inbox, the same for tries, drafts and automatic answers.
type aiRun struct {
	conn    store.AiConnection
	inbox   store.Inbox
	agent   store.AiInbox
	model   ai.Choice
	purpose aiPurpose
	// customer says that a customer's message started the run.
	customer bool
	// teamToo lets it use what only the team may read, for drafts.
	teamToo bool
	// check compares the text with its sources before anybody gets it.
	check bool
	// mail: the text goes out as a mail by itself, which answers everything asked or nothing.
	mail bool
	// released says whether the agent may send a text in the language by itself; nil when a person reads it first.
	released func(language string) bool
	// asked says that the agent's last text in the conversation was a question or a greeting.
	asked bool
	// turns end with the customer's last message.
	turns     []aiTurn
	situation aiSituation
	// conversation is where the turns were read.
	conversation uuid.UUID
	// knowledge forces the whole or the search mode and think lets Claude's Economy think, for the release test.
	knowledge oas.AiKnowledgeUse
	think     bool
	// gate runs before every call to the model, and so does the check that its turns still stand. It is nil only
	// when nothing the run holds is stored.
	gate func(ctx context.Context) error
}

type aiStep struct {
	step   oas.AiStepStep
	model  string
	usage  ai.Usage
	micros int64
	ms     int64
	fault  ai.ErrorKind
}

type aiResult struct {
	outcome oas.AiOutcome
	reason  oas.AiHandoverReason
	text    string
	// refused is the text nobody but the team may read.
	refused  string
	language string
	// heard says that language is the customer's, not the inbox's.
	heard    bool
	question string
	sources  []store.ReadAiPassagesRow
	// given is what the model wrote from; with whole, contextHash names the built text it stood in.
	given       []store.ReadAiPassagesRow
	whole       bool
	contextHash string
	steps       []aiStep
	// stale: what it was given was changed or withdrawn before it was done.
	stale bool
}

type aiWork struct {
	aiRun
	s      *Server
	parent context.Context
	began  time.Time
	res    aiResult
	// titles is the hash of the titles in step A's prompt while it is asked.
	titles string
	// quoted are the passages in the prompts from step B on.
	quoted []uuid.UUID
	// barred: the last call was not made because what allowed the run has changed.
	barred bool
}

func (w *aiWork) reach() aiReach {
	return aiReach{workspaceID: w.inbox.WorkspaceID, inboxID: w.inbox.ID, teamToo: w.teamToo}
}

// answerAI writes the agent's answer or finds the reason to hand over. It stores and sends nothing. An error
// means that there is no result: the conversation may not be used, or the database failed.
func (s *Server) answerAI(ctx context.Context, run aiRun) (aiResult, error) {
	runCtx, cancel := context.WithTimeout(ctx, aiRunTimeout)
	defer cancel()
	w := &aiWork{aiRun: run, s: s, parent: ctx, began: time.Now()}
	w.res.language, w.res.question = run.inbox.DefaultLocale, run.turns[len(run.turns)-1].text
	err := w.run(runCtx)
	if err != nil && runCtx.Err() != nil && ctx.Err() == nil {
		err = aiStop(oas.AiHandoverProvider)
	}
	if stop, ok := errors.AsType[aiStop](err); ok {
		w.res.outcome, w.res.reason, w.res.text = oas.AiOutcomeHandOver, oas.AiHandoverReason(stop), ""
		err = nil
	}
	return w.res, err
}

func (w *aiWork) run(ctx context.Context) error {
	known, err := aiPassages(ctx, w.s.st.Queries, w.reach(), aiSearch{})
	if err != nil {
		return err
	}
	if len(known) == 0 {
		return errAINoKnowledge
	}
	var tokens int64
	for _, k := range known {
		tokens += int64(k.Tokens)
	}
	var stable string
	var given []store.ReadAiPassagesRow
	question := false
	w.res.whole = tokens <= aiWholeMost(w.model)
	if w.knowledge != "" {
		w.res.whole = w.knowledge == oas.AiKnowledgeWhole
	}
	if w.res.whole {
		stable, given, err = w.everything(ctx)
	} else {
		stable, question = aiAbout(w.inbox, w.agent), true
		var line oas.AiOutcome
		if given, line, err = w.find(ctx, known); err == nil && line != "" {
			return w.say(line)
		}
	}
	if err != nil {
		return err
	}
	w.res.given = given
	for _, r := range given {
		w.quoted = append(w.quoted, r.ID)
	}
	out, err := w.write(ctx, stable, given, question)
	if err != nil {
		return err
	}
	if out.Action == aiThanks && !believedThanks(w.turns) {
		if out, err = w.write(ctx, stable, given, true); err != nil {
			return err
		}
	}
	return w.judge(ctx, out, given)
}

// aiWholeMost is how many tokens the agent may know for the model to be given all of them.
func aiWholeMost(model ai.Choice) int64 {
	if model == ai.Stronger {
		return aiWholeStronger
	}
	return aiWholeEconomy
}

// everything gives the passages in the order of their numbers in the built text.
func (w *aiWork) everything(ctx context.Context) (string, []store.ReadAiPassagesRow, error) {
	for range 2 {
		c, err := w.s.aiContext(ctx, w.conn, w.reach(), aiContextWhole)
		if err != nil {
			return "", nil, err
		}
		rows, err := aiPassages(ctx, w.s.st.Queries, w.reach(), aiSearch{bodies: true})
		if err != nil {
			return "", nil, err
		}
		if slices.EqualFunc(rows, c.RefIds, func(r store.ReadAiPassagesRow, id uuid.UUID) bool { return r.ID == id }) {
			w.res.contextHash = c.Hash
			return c.Body, rows, nil
		}
	}
	return "", nil, aiStop(oas.AiHandoverUnsure)
}

// find is step A and the search. line is set when the message needs no search but a fixed line.
func (w *aiWork) find(ctx context.Context, known []store.ReadAiPassagesRow) (found []store.ReadAiPassagesRow, line oas.AiOutcome, err error) {
	titles, err := w.s.aiContext(ctx, w.conn, w.reach(), aiContextTitles)
	if err != nil {
		return nil, "", err
	}
	var a aiUnderstood
	w.titles = titles.Hash
	if err := w.call(ctx, oas.AiStepUnderstand, ai.Request{
		Model: ai.Economy, Stable: aiUnderstandRules + titles.Body, Input: w.situation.line() + aiTurnLines(w.turns),
		Schema: aiUnderstandSchema, MaxOutput: aiUnderstandOutput,
	}, &a); err != nil {
		return nil, "", err
	}
	w.titles = ""
	w.understood(a.Language, a.Question)
	switch {
	case a.Intent == aiPerson:
		return nil, "", aiStop(oas.AiHandoverAsked)
	case a.Intent == aiGreeting:
		return nil, oas.AiOutcomeGreeting, nil
	case a.Intent == aiThanks && believedThanks(w.turns):
		return nil, oas.AiOutcomeThanks, nil
	}
	search := aiSearch{locale: w.res.language, limit: aiFoundWords}
	for _, c := range a.Concepts[:min(len(a.Concepts), aiConceptsMax)] {
		search.concepts = append(search.concepts, c.Forms[:min(len(c.Forms), aiFormsMax)])
	}
	if len(search.concepts) == 0 {
		words := aiWords(w.res.question)
		for _, word := range words[:min(len(words), aiConceptsMax)] {
			search.concepts = append(search.concepts, []string{word})
		}
	}
	var byWords []store.ReadAiPassagesRow
	if len(search.concepts) > 0 {
		if byWords, err = w.s.searchAIPassages(ctx, w.reach(), search); err != nil {
			return nil, "", err
		}
	}
	// The search reads an article in the customer's language where it has one, so the picks are read in it too.
	inLanguage, err := aiPassages(ctx, w.s.st.Queries, w.reach(), aiSearch{locale: w.res.language})
	if err != nil {
		return nil, "", err
	}
	ids := choosePassages(inLanguage, byWords, pickedPassages(inLanguage, known, titles.RefIds, a.Picks))
	if len(ids) == 0 {
		return nil, "", aiStop(oas.AiHandoverNotInSources)
	}
	rows, err := aiPassages(ctx, w.s.st.Queries, w.reach(), aiSearch{locale: w.res.language, bodies: true, ids: ids})
	if err != nil {
		return nil, "", err
	}
	if len(rows) == 0 {
		return nil, "", aiStop(oas.AiHandoverNotInSources)
	}
	return rows, "", nil
}

func aiSourceID(r store.ReadAiPassagesRow) uuid.UUID {
	if r.ArticleID != nil {
		return *r.ArticleID
	}
	return *r.DocumentID
}

// pickedPassages ranks what the picked titles bring: first one passage of each, the one under the picked
// heading or else its first, then the others under the headings and the first ones. The titles were listed from
// listed, in the center's language, so a heading stands for the section of the same place in known.
func pickedPassages(known, listed []store.ReadAiPassagesRow, titles []uuid.UUID, picks []aiPick) []store.ReadAiPassagesRow {
	var leads, rest []store.ReadAiPassagesRow
	seen := map[uuid.UUID]bool{}
	for _, p := range picks[:min(len(picks), aiPicksMax)] {
		n, err := strconv.Atoi(strings.TrimSpace(p.Number))
		if err != nil || n < 1 || n > len(titles) || seen[titles[n-1]] {
			continue
		}
		source := titles[n-1]
		seen[source] = true
		all := ofSource(known, source)
		if len(all) == 0 {
			continue
		}
		var mine []store.ReadAiPassagesRow
		if heading := foldHelpText(strings.TrimSpace(p.Heading)); heading != "" {
			named := func(h string) bool { return foldHelpText(h) == heading }
			theirs, ours := aiSectionNames(ofSource(listed, source)), aiSectionNames(all)
			if i := slices.IndexFunc(theirs, named); i >= 0 && len(theirs) == len(ours) {
				heading = foldHelpText(ours[i])
			}
			for _, r := range all {
				if slices.ContainsFunc(aiHeadings(r.Heading), func(h string) bool { return slices.ContainsFunc(strings.Split(h, aiHeadingSep), named) }) {
					mine = append(mine, r)
				}
			}
		}
		if !slices.ContainsFunc(mine, func(r store.ReadAiPassagesRow) bool { return r.ID == all[0].ID }) {
			mine = append(mine, all[0])
		}
		leads, rest = append(leads, mine[0]), append(rest, mine[1:]...)
	}
	return append(leads, rest...)
}

func ofSource(rows []store.ReadAiPassagesRow, source uuid.UUID) []store.ReadAiPassagesRow {
	var out []store.ReadAiPassagesRow
	for _, r := range rows {
		if aiSourceID(r) == source {
			out = append(out, r)
		}
	}
	return out
}

// choosePassages joins the two rankings by reciprocal rank. The best passage and two that the picks brought come
// first, so the tokens never run out before them; then the next best, up to six. What is left of the tokens
// completes the short sources among them.
func choosePassages(known, byWords, picked []store.ReadAiPassagesRow) []uuid.UUID {
	score := map[uuid.UUID]float64{}
	isPick := map[uuid.UUID]bool{}
	var ranked []store.ReadAiPassagesRow
	for i, list := range [][]store.ReadAiPassagesRow{byWords, picked} {
		for rank, r := range list {
			if score[r.ID] == 0 {
				ranked = append(ranked, r)
			}
			score[r.ID] += 1 / float64(aiRankSmoothing+rank+1)
			isPick[r.ID] = isPick[r.ID] || i == 1
		}
	}
	slices.SortStableFunc(ranked, func(a, b store.ReadAiPassagesRow) int { return cmp.Compare(score[b.ID], score[a.ID]) })

	var ids []uuid.UUID
	left := int64(aiFoundTokens)
	take := func(r store.ReadAiPassagesRow) bool {
		if int64(r.Tokens) > left || slices.Contains(ids, r.ID) {
			return false
		}
		ids, left = append(ids, r.ID), left-int64(r.Tokens)
		return true
	}
	picks := 0
	for i, r := range ranked {
		if (i == 0 || isPick[r.ID] && picks < aiPickPlaces) && take(r) && isPick[r.ID] {
			picks++
		}
	}
	for _, r := range ranked {
		if len(ids) < aiPlaces {
			take(r)
		}
	}

	size := map[uuid.UUID]int64{}
	for _, k := range known {
		size[aiSourceID(k)] += int64(k.Tokens)
	}
	for _, r := range ranked {
		source := aiSourceID(r)
		if !slices.Contains(ids, r.ID) || size[source] >= aiSmallSource {
			continue
		}
		for _, k := range known {
			if aiSourceID(k) == source {
				take(k)
			}
		}
	}
	return ids
}

// write is step B.
func (w *aiWork) write(ctx context.Context, stable string, given []store.ReadAiPassagesRow, question bool) (aiAnswered, error) {
	req := ai.Request{Model: w.model, Stable: aiAnswerRules + stable, Schema: aiAnyAnswerSchema, MaxOutput: aiAnswerOutput}
	req.Think = w.think
	if w.think || w.model == ai.Stronger && w.conn.Provider == ai.Anthropic {
		req.MaxOutput = aiAnswerThinkingOutput
	}
	if !w.res.whole {
		for i, r := range given {
			req.Input += aiPassageLine(i+1, r)
		}
	}
	req.Input += w.situation.line()
	if question {
		req.Schema = aiQuestionSchema
		req.Input += aiQuestionNote
	}
	if w.mail {
		req.Input += aiMailNote
	}
	req.Input += aiTurnLines(w.turns)
	var out aiAnswered
	if err := w.call(ctx, oas.AiStepAnswer, req, &out); err != nil {
		return out, err
	}
	w.understood(out.Language, out.Question)
	return out, nil
}

// judge applies the rules no prompt is trusted with, then step C.
func (w *aiWork) judge(ctx context.Context, out aiAnswered, given []store.ReadAiPassagesRow) error {
	outcome := oas.AiOutcome(out.Action)
	switch outcome {
	case oas.AiOutcomeGreeting, oas.AiOutcomeThanks:
		return w.say(outcome)
	case oas.AiOutcomeHandOver:
		if out.Reason == aiNoReason {
			return aiStop(oas.AiHandoverUnsure)
		}
		return aiStop(out.Reason)
	}
	for _, number := range out.Sources {
		n, err := strconv.Atoi(strings.TrimSpace(number))
		if err != nil || n < 1 || n > len(given) {
			w.res.sources = nil
			return aiStop(oas.AiHandoverUnsure)
		}
		if !slices.ContainsFunc(w.res.sources, func(r store.ReadAiPassagesRow) bool { return r.ID == given[n-1].ID }) {
			w.res.sources = append(w.res.sources, given[n-1])
		}
	}
	known, err := w.knownAddresses(ctx, given)
	if err != nil {
		return err
	}
	text := cleanAIText(out.Text, known)
	length := utf8.RuneCountInString(text)
	switch {
	case length == 0, length > aiTextRunes,
		outcome == oas.AiOutcomeAnswer && len(w.res.sources) == 0,
		outcome == oas.AiOutcomeAsk && (w.asked || length > aiAskRunes):
		return aiStop(oas.AiHandoverUnsure)
	}
	if !w.speaks() {
		w.res.refused = text
		return aiStop(oas.AiHandoverLanguage)
	}
	if w.mail && outcome == oas.AiOutcomeAsk {
		w.res.refused = text
		return aiStop(oas.AiHandoverUnsure)
	}
	if w.check {
		if err := w.verify(ctx, text); err != nil {
			return err
		}
	}
	w.res.outcome, w.res.text = outcome, text
	return nil
}

// verify is step C. The text it refuses, or cannot check, is kept for the team.
func (w *aiWork) verify(ctx context.Context, text string) error {
	w.res.refused = text
	req := ai.Request{Model: ai.Economy, Stable: aiCheckRules + aiAbout(w.inbox, w.agent), Schema: aiCheckSchema, MaxOutput: aiCheckOutput}
	var tokens int64
	for i, r := range w.res.sources {
		if tokens += int64(r.Tokens); tokens > aiCheckTokens {
			return aiStop(oas.AiHandoverUnsure)
		}
		req.Input += aiPassageLine(i+1, r)
	}
	req.Input += w.situation.line()
	if w.mail {
		req.Input += aiMailCheckNote + aiTurnLines(w.turns[lastTeamTurn(w.turns)+1:])
	}
	req.Input += ai.TurnLine(ai.Customer, w.res.question) + ai.TurnLine("answer", text)
	var out aiChecked
	err := w.call(ctx, oas.AiStepCheck, req, &out)
	stop, stopped := errors.AsType[aiStop](err)
	switch {
	case stopped && (w.barred || stop == aiStop(oas.AiHandoverBudget)):
		return err
	case stopped, err == nil && !(out.Answers && out.Supported):
		return aiStop(oas.AiHandoverUnsure)
	case err == nil:
		w.res.refused = ""
	}
	return err
}

func (w *aiWork) speaks() bool { return w.released == nil || w.released(w.res.language) }

// say ends the run with one of the server's own lines. A greeting after a question or a greeting of the agent
// is the second message in a row that brought no question. A mail that only greets or thanks gets no text.
func (w *aiWork) say(outcome oas.AiOutcome) error {
	if w.mail {
		w.res.outcome, w.res.text = outcome, ""
		return nil
	}
	if outcome == oas.AiOutcomeGreeting && w.asked {
		return aiStop(oas.AiHandoverUnsure)
	}
	if !w.speaks() {
		return aiStop(oas.AiHandoverLanguage)
	}
	w.res.outcome, w.res.text = outcome, aiLineFor(w.res.language, outcome)
	return nil
}

func (w *aiWork) understood(language, question string) {
	if validHelpLocale(language, "language") == nil {
		w.res.language, w.res.heard = language, true
	}
	if q := cutRunes(strings.TrimSpace(question), aiQuestionRunes); q != "" {
		w.res.question = q
	}
}

// believedThanks says whether a message the model took for thanks may be one: a short one without a question
// mark that comes right after the team.
func believedThanks(turns []aiTurn) bool {
	last := turns[len(turns)-1]
	return len(turns) > 1 && turns[len(turns)-2].team && utf8.RuneCountInString(last.text) <= aiThanksRunes && !strings.ContainsAny(last.text, "?？؟;\u037e")
}

// knownAddresses are those a text may hold: what stands in the passages given, and the source articles' own.
func (w *aiWork) knownAddresses(ctx context.Context, given []store.ReadAiPassagesRow) (map[string]bool, error) {
	bodies := make([]string, len(given))
	for i, r := range given {
		bodies[i] = r.Body
	}
	known := addressesIn(bodies...)
	var articles []uuid.UUID
	for _, r := range w.res.sources {
		if r.ArticleID != nil {
			articles = append(articles, *r.ArticleID)
		}
	}
	if len(articles) == 0 || w.s.help.Off {
		return known, nil
	}
	c, err := w.s.st.GetInboxHelpCenter(ctx, store.GetInboxHelpCenterParams{WorkspaceID: w.inbox.WorkspaceID, InboxID: w.inbox.ID})
	if store.IsNotFound(err) || err == nil && !c.Published {
		return known, nil
	}
	if err != nil {
		return nil, err
	}
	rows, err := w.s.st.ListAiArticleAddresses(ctx, store.ListAiArticleAddressesParams{WorkspaceID: c.WorkspaceID, CenterID: c.ID, ArticleIds: articles})
	for _, r := range rows {
		known[w.s.helpArticleURL(c, r.Number, r.Locale, r.Slug)] = true
	}
	return known, err
}

// mayCall is asked before every call to the model, however long the run has held what it read. errAISilent says that
// a message of the prompt was redacted or taken away since.
func (w *aiWork) mayCall(ctx context.Context) error {
	if w.gate != nil {
		if err := w.gate(ctx); err != nil {
			return err
		}
	}
	conn, err := w.s.st.GetAiConnection(ctx, w.inbox.WorkspaceID)
	switch {
	case store.IsNotFound(err):
		err = aiStop(oas.AiHandoverTurnedOff)
	case err == nil && !sameAIConnection(conn, w.conn):
		err = aiStop(oas.AiHandoverProvider)
	case err == nil && w.res.refused != "" && !w.speaks():
		err = aiStop(oas.AiHandoverLanguage)
	}
	if err != nil {
		w.barred = true
		return err
	}
	return aiTurnsStand(ctx, w.s.st.Queries, w.inbox.WorkspaceID, w.conversation, w.turns)
}

func aiTurnsStand(ctx context.Context, q *store.Queries, ws, conversation uuid.UUID, turns []aiTurn) error {
	var ids []uuid.UUID
	for _, t := range turns {
		if t.id != uuid.Nil() {
			ids = append(ids, t.id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	usable, err := q.CountUsableAiMessages(ctx, store.CountUsableAiMessagesParams{WorkspaceID: ws, ConversationID: conversation, Ids: ids})
	if err == nil && usable != int64(len(ids)) {
		err = errAISilent
	}
	return err
}

// stillKnown ends the run when a passage or the titles it quotes were changed, withdrawn or taken from their readers
// since they were read: a model gets nothing the agent may no longer know.
func (w *aiWork) stillKnown(ctx context.Context) error {
	if w.titles != "" {
		titles, err := w.s.aiContext(ctx, w.conn, w.reach(), aiContextTitles)
		if err == nil && titles.Hash != w.titles {
			w.res.stale = true
			return aiStop(oas.AiHandoverUnsure)
		}
		return err
	}
	if len(w.quoted) == 0 {
		return nil
	}
	n, err := w.s.st.CountAiPassages(ctx, store.CountAiPassagesParams{
		WorkspaceID: w.inbox.WorkspaceID, InboxID: w.inbox.ID, Ids: w.quoted, CustomersOnly: !w.teamToo,
	})
	if err == nil && n != int64(len(w.quoted)) {
		w.res.sources, w.res.stale = nil, true
		return aiStop(oas.AiHandoverUnsure)
	}
	return err
}

// call makes a step's call to the model behind the gate, and again where that can help. What it cannot get is an
// aiStop.
func (w *aiWork) call(ctx context.Context, step oas.AiStepStep, req ai.Request, out any) error {
	sum := sha256.Sum256(slices.Concat(w.inbox.WorkspaceID[:], w.inbox.ID[:]))
	req.CacheKey = hex.EncodeToString(sum[:])
	if ai.EstimateTokens(w.conn.Provider, req.Stable)+ai.EstimateTokens(w.conn.Provider, req.Input) > aiPromptMax {
		w.s.log.WarnContext(ctx, "ai prompt too long", slog.String("workspace_id", w.inbox.WorkspaceID.String()), slog.String("inbox_id", w.inbox.ID.String()), slog.String("step", string(step)))
		return aiStop(oas.AiHandoverUnsure)
	}
	stops := ""
	if w.customer && (w.purpose == aiForAnswer || w.purpose == aiForDraft) {
		m, err := ai.ModelOf(w.conn.Provider, w.model)
		if err != nil {
			return err
		}
		stops = m.ID
	}
	waits, schemaRetried := 0, false
	for {
		if err := w.mayCall(ctx); err != nil {
			return err
		}
		if err := w.stillKnown(ctx); err != nil {
			return err
		}
		began := time.Now()
		res, micros, err := w.s.completeAI(ctx, aiCall{workspaceID: w.inbox.WorkspaceID, inboxID: &w.inbox.ID, purpose: w.purpose, customer: w.customer, stops: stops}, w.conn, req)
		if errors.Is(err, errAIPaused) || errors.Is(err, errAIDayStopped) {
			return aiStop(oas.AiHandoverBudget)
		}
		fault, isAI := errors.AsType[*ai.Error](err)
		if err != nil && !isAI {
			return err
		}
		model, merr := ai.ModelOf(w.conn.Provider, req.Model)
		if merr != nil {
			return merr
		}
		s := aiStep{step: step, model: model.ID, usage: res.Usage, micros: micros, ms: time.Since(began).Milliseconds()}
		if err == nil {
			w.res.steps = append(w.res.steps, s)
			return json.Unmarshal(res.JSON, out)
		}
		s.fault = fault.Kind
		w.res.steps = append(w.res.steps, s)
		if w.parent.Err() != nil {
			return w.parent.Err()
		}
		switch fault.Kind {
		case ai.ErrBusy, ai.ErrDown:
			if waits == len(aiRetryWaits) {
				return aiStop(oas.AiHandoverProvider)
			}
			wait := aiRetryWaits[waits]
			if fault.Wait > 0 {
				wait = fault.Wait
			}
			if waits++; time.Since(w.began)+wait > aiRetryUntil {
				return aiStop(oas.AiHandoverProvider)
			}
			if err := w.s.sleep(ctx, wait); err != nil {
				return err
			}
		case ai.ErrSchema:
			if schemaRetried {
				return aiStop(oas.AiHandoverUnsure)
			}
			schemaRetried = true
		case ai.ErrKey, ai.ErrCredit, ai.ErrModel:
			cred, err := w.s.aiCred(w.conn)
			if err != nil {
				return err
			}
			if err := w.s.recordAICheck(context.WithoutCancel(ctx), w.inbox.WorkspaceID, cred, ai.Models{}, fault); err != nil {
				return err
			}
			return aiStop(oas.AiHandoverProvider)
		default:
			return aiStop(oas.AiHandoverUnsure)
		}
	}
}

// aiConversation is the gate before a model may read a conversation: the caller sees it, it belongs to the inbox
// whose knowledge is used (nil: whichever it is in), that is a support inbox, it is neither trashed nor spam, and
// its customer agreed where the agent asks for that.
func aiConversation(ctx context.Context, q *store.Queries, p principal, inboxID *uuid.UUID, id uuid.UUID, lock bool) (store.Conversation, error) {
	c, err := visibleConversation(ctx, q, p, id, lock)
	if err != nil {
		return c, err
	}
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: c.InboxID})
	if err != nil {
		return c, err
	}
	if inboxID != nil && c.InboxID != *inboxID || c.Spam || in.Personal || in.Purpose == purposeMail {
		return c, errConversationGone
	}
	a, err := q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: p.workspaceID, InboxID: c.InboxID})
	if err != nil && !store.IsNotFound(err) {
		return c, err
	}
	if a.AskConsent && c.AiConsentAt == nil {
		return c, errAIConsentMissing
	}
	return c, nil
}

// aiTurnsOf reads what a prompt may hold of a conversation that passed the gate, up to the customer's last message.
func (s *Server) aiTurnsOf(ctx context.Context, provider string, in store.Inbox, c store.Conversation, mail *uuid.UUID) ([]aiTurn, aiSituation, error) {
	at := aiSituation{channel: string(oas.ChannelKindApi), open: inboxOpen(in, s.now())}
	rows, err := s.st.ListAiTurns(ctx, store.ListAiTurnsParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Chars: aiTurnRead, Lim: aiTurnsMax + 1, Mail: mail})
	if err != nil {
		return nil, at, err
	}
	if len(rows) == 0 {
		return nil, at, errAINoQuestion
	}
	if at.files, err = s.st.CountAiCustomerFiles(ctx, store.CountAiCustomerFilesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID}); err != nil {
		return nil, at, err
	}
	if c.ChannelKind != nil {
		at.channel = *c.ChannelKind
	}
	if info, _ := decodeClientInfo(c.ClientInfo, nil); info != nil && info.Platform != nil {
		at.platform = string(*info.Platform)
	}
	if c.HelpArticleID != nil {
		at.article, err = s.st.GetAiArticleTitle(ctx, store.GetAiArticleTitleParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID, ArticleID: *c.HelpArticleID})
		if err != nil && !store.IsNotFound(err) {
			return nil, at, err
		}
	}
	var turns []aiTurn
	left := int64(aiTurnTokens)
	waits := true
	for i, r := range rows {
		waits = waits && !r.Team
		if i == aiTurnsMax {
			at.cut = at.cut || waits
			break
		}
		text := aiTurnText(r.Body)
		if text == "" {
			// Postgres counts some spaces as text.
			if len(turns) == 0 {
				return nil, at, errAINoQuestion
			}
			continue
		}
		whole := utf8.RuneCountInString(r.Body) < aiTurnRead && utf8.RuneCountInString(maskPersonal(strings.TrimSpace(r.Body))) <= aiTurnRunes &&
			ai.EstimateTokens(provider, text) <= left
		at.cut = at.cut || waits && !whole
		if text = cutToTokens(provider, text, left); text == "" {
			break
		}
		turns = append(turns, aiTurn{id: r.ID, team: r.Team, text: text})
		left -= ai.EstimateTokens(provider, text)
	}
	slices.Reverse(turns)
	return turns, at, nil
}

func aiTurnText(s string) string { return cutRunes(maskPersonal(strings.TrimSpace(s)), aiTurnRunes) }
