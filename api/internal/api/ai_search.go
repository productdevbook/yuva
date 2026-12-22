package api

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiSearchWords     = 20
	aiPrefixMin       = 4
	aiTitlesMax       = 500
	aiTitleTokensMax  = 10_000
	aiTitlesPickEvery = 24 * time.Hour

	aiContextTitles = "titles"
	aiContextWhole  = "whole"
)

// aiReach is what a reader of passages may see: one inbox's, and only what customers may be told unless
// teamToo.
type aiReach struct {
	workspaceID uuid.UUID
	inboxID     uuid.UUID
	teamToo     bool
}

func (r aiReach) audience() string {
	if r.teamToo {
		return aiAudienceTeam
	}
	return string(oas.AiAudienceCustomers)
}

// aiSearch looks for concepts, each given as forms of which one is enough: a word as written, its base form,
// an inflection, a synonym. locale is their language. Without concepts every passage is read, or those of ids.
type aiSearch struct {
	concepts [][]string
	locale   string
	limit    int32
	bodies   bool
	ids      []uuid.UUID
}

// aiPassages is the only way to passages. An article is read in one language: that of the search, else the
// center's default, else the first it is published in.
func aiPassages(ctx context.Context, q *store.Queries, reach aiReach, find aiSearch) ([]store.ReadAiPassagesRow, error) {
	arg := store.ReadAiPassagesParams{
		WorkspaceID: reach.workspaceID, InboxID: reach.inboxID, CustomersOnly: !reach.teamToo, WithBodies: find.bodies,
		Config: helpSearchConfig(find.locale), FallbackConfig: helpSearchConfig(find.locale),
		Locales: []string{}, Concepts: []int32{}, Forms: []string{}, Prefixes: []string{}, Ids: append([]uuid.UUID{}, find.ids...),
	}
	if find.limit > 0 {
		arg.Lim = &find.limit
	}
	c, err := q.GetInboxHelpCenter(ctx, store.GetInboxHelpCenterParams{WorkspaceID: reach.workspaceID, InboxID: reach.inboxID})
	if err != nil && !store.IsNotFound(err) {
		return nil, err
	}
	if err == nil {
		arg.FallbackConfig = helpSearchConfig(c.DefaultLocale)
		if find.locale != "" {
			base := func(l string) string { b, _, _ := strings.Cut(l, "-"); return b }
			arg.Locales = append(arg.Locales, find.locale)
			for _, l := range c.Locales {
				if base(l) == base(find.locale) {
					arg.Locales = append(arg.Locales, l)
				}
			}
		}
		arg.Locales = append(append(arg.Locales, c.DefaultLocale), c.Locales...)
	}
	for i, forms := range find.concepts {
		for _, form := range forms {
			words := aiWords(form)
			prefixes := slices.Clone(words)
			long := false
			for j, w := range words {
				if utf8.RuneCountInString(w) >= aiPrefixMin {
					prefixes[j], long = w+":*", true
				}
			}
			if !long {
				prefixes = nil
			}
			arg.Concepts, arg.Forms = append(arg.Concepts, int32(i)), append(arg.Forms, strings.Join(words, " "))
			arg.Prefixes = append(arg.Prefixes, strings.Join(prefixes, " & "))
		}
	}
	if len(find.concepts) > 0 && len(arg.Concepts) == 0 {
		return nil, nil
	}
	return q.ReadAiPassages(ctx, arg)
}

// aiWords are safe as lexemes of a tsquery, as those of helpQueryWords.
func aiWords(s string) []string {
	words := strings.FieldsFunc(s, func(r rune) bool { return !helpWordRune(r) })
	for i, w := range words {
		if r := []rune(w); len(r) > maxHelpQueryWordLen {
			words[i] = string(r[:maxHelpQueryWordLen])
		}
	}
	return words
}

func aiHeadings(heading string) []string {
	if heading == "" {
		return []string{}
	}
	return strings.Split(heading, "\n")
}

func (s *Server) SearchAiKnowledge(ctx context.Context, req oas.SearchAiKnowledgeRequestObject) (oas.SearchAiKnowledgeResponseObject, error) {
	p := principalFrom(ctx)
	prm := req.Params
	find := aiSearch{limit: 10, bodies: true}
	if prm.Limit != nil {
		if *prm.Limit < 1 || *prm.Limit > 20 {
			return nil, errValidation("limit must be 1 to 20")
		}
		find.limit = *prm.Limit
	}
	if utf8.RuneCountInString(prm.Q) > maxHelpQueryLen {
		return nil, errValidation("q must be at most 200 characters")
	}
	seen := map[string]bool{}
	for _, w := range aiWords(prm.Q) {
		if fold := foldHelpText(w); !seen[fold] && len(find.concepts) < aiSearchWords {
			seen[fold] = true
			find.concepts = append(find.concepts, []string{w})
		}
	}
	if len(find.concepts) == 0 {
		return nil, errHelpQueryEmpty
	}
	if prm.Locale != nil {
		if err := validHelpLocale(*prm.Locale, "locale"); err != nil {
			return nil, err
		}
		find.locale = *prm.Locale
	}
	in, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	if find.locale == "" {
		find.locale = in.DefaultLocale
		c, err := s.st.GetInboxHelpCenter(ctx, store.GetInboxHelpCenterParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
		if err != nil && !store.IsNotFound(err) {
			return nil, err
		}
		if err == nil {
			find.locale = c.DefaultLocale
		}
	}
	rows, err := s.searchAIPassages(ctx, aiReach{workspaceID: p.workspaceID, inboxID: in.ID, teamToo: true}, find)
	if err != nil {
		return nil, err
	}
	return oas.SearchAiKnowledge200JSONResponse{Items: aiPassagesOut(rows)}, nil
}

// searchAIPassages is aiPassages for words somebody typed, which gives up after two seconds.
func (s *Server) searchAIPassages(ctx context.Context, reach aiReach, find aiSearch) ([]store.ReadAiPassagesRow, error) {
	var rows []store.ReadAiPassagesRow
	err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		if _, err := tx.Exec(ctx, "SET LOCAL statement_timeout = '2s'"); err != nil {
			return err
		}
		var err error
		rows, err = aiPassages(ctx, q, reach, find)
		return err
	})
	if store.IsQueryCanceled(err) {
		return nil, errHelpSearchTimeout
	}
	return rows, err
}

func aiPassagesOut(rows []store.ReadAiPassagesRow) []oas.AiPassage {
	out := make([]oas.AiPassage, len(rows))
	for i, r := range rows {
		out[i] = oas.AiPassage{
			ArticleId: r.ArticleID, DocumentId: r.DocumentID, Title: r.Title, Headings: aiHeadings(r.Heading), Text: r.Body,
			Locale: r.Locale, Audience: oas.AiAudience(r.Audience),
		}
	}
	return out
}

var errAINotSetUp = errors.New("ai: the inbox has no agent")

// aiContext is the part of a prompt that stays the same from call to call, which the provider keeps in its
// cache: what the inbox is, the team's instructions and, by kind, everything the agent knows or a numbered
// list of titles. It is stored and sent byte for byte, so it holds no date and nothing about a customer. Every
// change of what is in it deletes it.
func (s *Server) aiContext(ctx context.Context, conn store.AiConnection, reach aiReach, kind string) (store.AiContext, error) {
	key := store.GetAiContextParams{WorkspaceID: reach.workspaceID, InboxID: reach.inboxID, Audience: reach.audience(), Kind: kind}
	c, err := s.st.GetAiContext(ctx, key)
	if err != nil && !store.IsNotFound(err) || err == nil && c.Provider == conn.Provider {
		return c, err
	}
	var a store.AiInbox
	built := false
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		var ok bool
		var err error
		if a, ok, err = lockAIInbox(ctx, q, reach.workspaceID, reach.inboxID); err != nil {
			return err
		}
		if !ok {
			return errAINotSetUp
		}
		if c, err = q.GetAiContext(ctx, key); err != nil && !store.IsNotFound(err) || err == nil && c.Provider == conn.Provider {
			return err
		}
		in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: reach.workspaceID, ID: reach.inboxID})
		if err != nil {
			return err
		}
		body := aiAbout(in, a)
		knowledge, refs, err := "", []uuid.UUID{}, error(nil)
		if kind == aiContextWhole {
			knowledge, refs, err = aiWhole(ctx, q, reach)
		} else {
			knowledge, refs, err = s.aiTitles(ctx, q, a, reach, conn.Provider)
		}
		if err != nil {
			return err
		}
		body += "\n" + knowledge
		sum := sha256.Sum256([]byte(body))
		built = true
		c, err = q.SaveAiContext(ctx, store.SaveAiContextParams{
			WorkspaceID: reach.workspaceID, InboxID: reach.inboxID, Audience: key.Audience, Kind: kind, Body: body, Hash: hex.EncodeToString(sum[:]),
			Tokens: aiInt32(ai.EstimateTokens(conn.Provider, body)), Provider: conn.Provider, RefIds: refs, Now: s.now(),
		})
		return err
	})
	if err != nil || !built || conn.Provider != ai.Anthropic {
		return c, err
	}
	cred, err := s.aiCred(conn)
	if err != nil {
		return c, err
	}
	// Counted after the commit, as the call can take seconds; when it fails the estimate stays.
	n, err := s.ai.Provider.CountTokens(ctx, cred, ai.Choice(a.Model), c.Body)
	if err != nil {
		s.log.WarnContext(ctx, "count the tokens of an AI context", "workspace_id", c.WorkspaceID, "inbox_id", c.InboxID, "error", err)
		return c, nil
	}
	c.Tokens = aiInt32(n)
	return c, s.st.SetAiContextTokens(ctx, store.SetAiContextTokensParams{
		WorkspaceID: c.WorkspaceID, InboxID: c.InboxID, Audience: c.Audience, Kind: c.Kind, Hash: c.Hash, Provider: c.Provider, Tokens: c.Tokens,
	})
}

func aiInt32(n int64) int32 { return int32(min(n, math.MaxInt32)) }

// aiWhole writes every passage in reach under its number, which stands for the passage of that place in refs.
func aiWhole(ctx context.Context, q *store.Queries, reach aiReach) (string, []uuid.UUID, error) {
	rows, err := aiPassages(ctx, q, reach, aiSearch{bodies: true})
	if err != nil {
		return "", nil, err
	}
	var b strings.Builder
	refs := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		refs[i] = r.ID
		b.WriteString(aiPassageLine(i+1, r))
	}
	return b.String(), refs, nil
}

func aiPassageLine(number int, r store.ReadAiPassagesRow) string {
	title := r.Title
	if h := aiHeadings(r.Heading); len(h) == 1 {
		title += aiHeadingSep + h[0]
	}
	return ai.PassageLine(strconv.Itoa(number), title, r.Body)
}

type aiListed struct {
	id       uuid.UUID
	document bool
	title    string
	headings []string
}

// aiSources lists the articles and documents in reach by id, each with its section names: the headings that
// stand first in their path, or those below when a single one stands above them all.
func aiSources(ctx context.Context, q *store.Queries, reach aiReach) ([]aiListed, error) {
	rows, err := aiPassages(ctx, q, reach, aiSearch{})
	if err != nil {
		return nil, err
	}
	var out []aiListed
	for len(rows) > 0 {
		id := aiSourceID(rows[0])
		n := slices.IndexFunc(rows, func(r store.ReadAiPassagesRow) bool { return aiSourceID(r) != id })
		if n < 0 {
			n = len(rows)
		}
		out = append(out, aiListed{id: id, document: rows[0].DocumentID != nil, title: rows[0].Title, headings: aiSectionNames(rows[:n])})
		rows = rows[n:]
	}
	return out, nil
}

// aiSectionNames names the sections of one source in their order.
func aiSectionNames(rows []store.ReadAiPassagesRow) []string {
	var first, second []string
	for _, r := range rows {
		for _, h := range aiHeadings(r.Heading) {
			path := strings.Split(h, aiHeadingSep)
			if !slices.Contains(first, path[0]) {
				first = append(first, path[0])
			}
			if len(path) > 1 && !slices.Contains(second, path[1]) {
				second = append(second, path[1])
			}
		}
	}
	if len(first) == 1 && len(second) > 0 {
		return second
	}
	return first
}

// aiTitles writes the titles in reach under their numbers, at most aiTitlesMax, with their section names
// while the list stays short.
func (s *Server) aiTitles(ctx context.Context, q *store.Queries, a store.AiInbox, reach aiReach, provider string) (string, []uuid.UUID, error) {
	list, err := aiSources(ctx, q, reach)
	if err != nil {
		return "", nil, err
	}
	if len(list) > aiTitlesMax {
		if list, err = s.pickAITitles(ctx, q, a, list); err != nil {
			return "", nil, err
		}
	}
	refs := make([]uuid.UUID, len(list))
	lines := make([]string, len(list))
	var total int64
	for i, l := range list {
		refs[i], lines[i] = l.id, ai.PassageLine(strconv.Itoa(i+1), l.title, "")
		total += ai.EstimateTokens(provider, lines[i])
	}
	for i, l := range list {
		full := ai.PassageLine(strconv.Itoa(i+1), l.title, strings.Join(l.headings, "; "))
		more := total + ai.EstimateTokens(provider, full) - ai.EstimateTokens(provider, lines[i])
		if more > aiTitleTokensMax {
			break
		}
		lines[i], total = full, more
	}
	return strings.Join(lines, ""), refs, nil
}

// pickAITitles keeps the documents and the most viewed articles, in the order of list. The choice is made
// anew at most once a day; what came since is last in it.
func (s *Server) pickAITitles(ctx context.Context, q *store.Queries, a store.AiInbox, list []aiListed) ([]aiListed, error) {
	now := s.now()
	if a.TitlesPickedAt == nil || !a.TitlesPickedAt.Add(aiTitlesPickEvery).After(now) {
		all, err := aiSources(ctx, q, aiReach{workspaceID: a.WorkspaceID, inboxID: a.InboxID, teamToo: true})
		if err != nil {
			return nil, err
		}
		rows, err := q.AiArticleViews(ctx, store.AiArticleViewsParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, Since: utcDay(now).AddDate(0, 0, -helpViewsWindow+1)})
		if err != nil {
			return nil, err
		}
		views := make(map[uuid.UUID]int64, len(rows))
		for _, r := range rows {
			views[r.ArticleID] = r.Views
		}
		slices.SortStableFunc(all, func(x, y aiListed) int {
			if x.document != y.document {
				if x.document {
					return -1
				}
				return 1
			}
			return cmp.Compare(views[y.id], views[x.id])
		})
		a.TitleIds = make([]uuid.UUID, len(all))
		for i, l := range all {
			a.TitleIds[i] = l.id
		}
		if err := q.SetAiTitleIDs(ctx, store.SetAiTitleIDsParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, TitleIds: a.TitleIds, Now: now}); err != nil {
			return nil, err
		}
	}
	place := make(map[uuid.UUID]int, len(a.TitleIds))
	for i, id := range a.TitleIds {
		place[id] = i
	}
	at := func(l aiListed) int {
		if i, ok := place[l.id]; ok {
			return i
		}
		return len(place)
	}
	picked := slices.Clone(list)
	slices.SortStableFunc(picked, func(x, y aiListed) int { return cmp.Compare(at(x), at(y)) })
	keep := map[uuid.UUID]bool{}
	for _, l := range picked[:aiTitlesMax] {
		keep[l.id] = true
	}
	return slices.DeleteFunc(slices.Clone(list), func(l aiListed) bool { return !keep[l.id] }), nil
}
