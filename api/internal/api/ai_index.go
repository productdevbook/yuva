package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	// aiCutVersion is part of every passage's hash: raise it with the cutting rules or ai_fold, and
	// ai_index_inbox writes the passages again.
	aiCutVersion    = 1
	aiPassageMin    = 200
	aiPassageTarget = 500
	aiPassageMax    = 800
	aiOverlap       = 50
	aiHeadingSep    = " › "
)

var (
	aiFence     = regexp.MustCompile("^ {0,3}(`{3,}|~{3,})(.*)$")
	aiHeading   = regexp.MustCompile(`^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$`)
	aiUnderline = regexp.MustCompile(`^ {0,3}(=+|-+)[ \t]*$`)
	aiNoHeading = regexp.MustCompile(`^( {4}|\t| {0,3}([-*+>|]|\d+[.)]))`)
)

// aiCut is a passage before it is stored. headings holds a line for each section joined in it, the
// headings it stands under before its own.
type aiCut struct {
	headings []string
	body     string
}

// aiTokens counts for the provider with more tokens, so what is stored holds for both.
func aiTokens(text string) int64 { return ai.EstimateTokens(ai.Anthropic, text) }

type aiSpan struct {
	heading    string
	start, end int
}

// cutPassages cuts Markdown at its headings down to h3 and joins small neighbours. A section over the target
// is cut between its blocks; a text without headings then repeats the end of the passage before.
func cutPassages(md string) []aiCut {
	md = strings.ReplaceAll(md, "\r\n", "\n")
	sections := aiSections(md)
	overlap := !slices.ContainsFunc(sections, func(s aiSpan) bool { return s.heading != "" })
	var out []aiCut
	start, end, headings := 0, 0, []string{}
	flush := func() {
		if body := strings.TrimSpace(md[start:end]); body != "" {
			out = append(out, aiCut{headings: headings, body: body})
		}
		headings = []string{}
	}
	for _, s := range sections {
		if aiTokens(md[s.start:s.end]) > aiPassageTarget {
			flush()
			for i, part := range aiParts(md, s, overlap) {
				if i > 0 {
					flush()
				}
				start, end = part.start, part.end
				if s.heading != "" {
					headings = append(headings, s.heading)
				}
			}
			continue
		}
		small := aiTokens(md[start:end]) < aiPassageMin || aiTokens(md[s.start:s.end]) < aiPassageMin
		if end > start && (!small || aiTokens(md[start:s.end]) > aiPassageTarget) {
			flush()
			start = s.start
		}
		end = s.end
		if s.heading != "" && !slices.Contains(headings, s.heading) {
			headings = append(headings, s.heading)
		}
	}
	flush()
	return out
}

func aiSections(md string) []aiSpan {
	var out []aiSpan
	cur := aiSpan{}
	var path [3]string
	open := func(at, level int, title string) {
		cur.end = at
		if strings.TrimSpace(md[cur.start:cur.end]) != "" {
			out = append(out, cur)
		}
		path[level-1] = strings.Join(strings.Fields(helpMdMarks.Replace(helpMdLink.ReplaceAllString(helpMdImage.ReplaceAllString(title, "$1"), "$1"))), " ")
		clear(path[level:])
		cur = aiSpan{start: at, heading: strings.Join(slices.DeleteFunc(slices.Clone(path[:]), func(p string) bool { return p == "" }), aiHeadingSep)}
	}
	fence, at, before, prev, prevAt := "", 0, "", "", 0
	for raw := range strings.Lines(md) {
		line := strings.TrimSuffix(raw, "\n")
		if m := aiFence.FindStringSubmatch(line); fence != "" {
			if m != nil && m[1][0] == fence[0] && len(m[1]) >= len(fence) && strings.TrimSpace(m[2]) == "" {
				fence = ""
			}
			line = ""
		} else if m != nil && (m[1][0] != '`' || !strings.Contains(m[2], "`")) {
			fence, line = m[1], ""
		} else if m := aiHeading.FindStringSubmatch(line); m != nil {
			if level := len(m[1]); level <= 3 {
				open(at, level, m[2])
			}
			line = ""
		} else if m := aiUnderline.FindStringSubmatch(line); m != nil && prev != "" && before == "" && !aiNoHeading.MatchString(prev) {
			level := 2
			if m[1][0] == '=' {
				level = 1
			}
			open(prevAt, level, prev)
			line = ""
		}
		before, prev, prevAt = prev, strings.TrimRight(line, " \t"), at
		at += len(raw)
	}
	cur.end = len(md)
	if strings.TrimSpace(md[cur.start:cur.end]) != "" {
		out = append(out, cur)
	}
	return out
}

// aiParts cuts one long section into spans of at most the target, between blocks where it can: a block that
// fits a passage by itself stays whole, a longer one is cut between lines, then sentences, then words.
func aiParts(md string, s aiSpan, overlap bool) []aiSpan {
	var out []aiSpan
	start, end := s.start, s.start
	for _, piece := range aiPieces(md, s.start, s.end) {
		if end > start && aiTokens(md[start:piece.end]) > aiPassageTarget {
			out = append(out, aiSpan{start: start, end: end})
			start = piece.start
			if overlap {
				if from := aiTail(md, out[len(out)-1]); aiTokens(md[from:piece.end]) <= aiPassageMax {
					start = from
				}
			}
		}
		end = piece.end
	}
	return append(out, aiSpan{start: start, end: end})
}

var aiBreaks = []*regexp.Regexp{regexp.MustCompile(`\n`), regexp.MustCompile(`[.!?…。！？]+\s*`), regexp.MustCompile(`\s+`)}

func aiPieces(md string, start, end int) []aiSpan {
	var blocks []aiSpan
	fence, from, blank := "", start, false
	for at := start; at < end; {
		next := end
		if i := strings.IndexByte(md[at:end], '\n'); i >= 0 {
			next = at + i + 1
		}
		line := strings.TrimRight(md[at:next], "\n")
		empty := strings.TrimSpace(line) == ""
		if blank && !empty && fence == "" {
			blocks = append(blocks, aiSpan{start: from, end: at})
			from = at
		}
		blank = empty
		if m := aiFence.FindStringSubmatch(line); m != nil {
			switch {
			case fence == "":
				fence = m[1]
			case m[1][0] == fence[0] && len(m[1]) >= len(fence) && strings.TrimSpace(m[2]) == "":
				fence = ""
			}
		}
		at = next
	}
	blocks = append(blocks, aiSpan{start: from, end: end})
	var out []aiSpan
	for _, b := range blocks {
		out = append(out, aiBreak(md, b, 0)...)
	}
	return out
}

func aiBreak(md string, b aiSpan, level int) []aiSpan {
	limit := int64(aiPassageMax)
	if level > 0 {
		limit = aiPassageTarget
	}
	if aiTokens(md[b.start:b.end]) <= limit {
		return []aiSpan{b}
	}
	var out []aiSpan
	if level == len(aiBreaks) {
		for at := b.start; at < b.end; {
			next, n := at, 0
			for next < b.end && n < aiPassageTarget/4 {
				_, size := utf8.DecodeRuneInString(md[next:b.end])
				next, n = next+size, n+1
			}
			out = append(out, aiSpan{start: at, end: next})
			at = next
		}
		return out
	}
	at := b.start
	for _, m := range aiBreaks[level].FindAllStringIndex(md[b.start:b.end], -1) {
		if to := b.start + m[1]; to > at {
			out = append(out, aiBreak(md, aiSpan{start: at, end: to}, level+1)...)
			at = to
		}
	}
	if at < b.end {
		out = append(out, aiBreak(md, aiSpan{start: at, end: b.end}, level+1)...)
	}
	return out
}

// aiTail is where the last words of a span start that fit in the overlap.
func aiTail(md string, s aiSpan) int {
	from := s.end
	for _, m := range slices.Backward(aiBreaks[2].FindAllStringIndex(md[s.start:s.end], -1)) {
		at := s.start + m[1]
		if aiTokens(md[at:s.end]) > aiOverlap {
			break
		}
		from = at
	}
	return from
}

// aiText is one language of an article, or a document.
type aiText struct {
	locale, title, keywords, body, config string
}

// aiSource names the article or the document that passages are of.
type aiSource struct {
	articleID, documentID *uuid.UUID
}

// storeAIPassages makes the passages of a source be those of its texts. The caller holds the inbox's agent.
func (s *Server) storeAIPassages(ctx context.Context, q *store.Queries, a store.AiInbox, src aiSource, audience string, texts []aiText) error {
	arg := store.AddAiPassagesParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, ArticleID: src.articleID, DocumentID: src.documentID, Audience: audience}
	for _, t := range texts {
		for i, c := range cutPassages(t.body) {
			heading := strings.Join(c.headings, "\n")
			sum := sha256.Sum256([]byte(strings.Join([]string{strconv.Itoa(aiCutVersion), t.config, t.title, t.keywords, heading, c.body}, "\x00")))
			arg.Ids = append(arg.Ids, newID())
			arg.Locales, arg.Positions = append(arg.Locales, t.locale), append(arg.Positions, int32(i+1))
			arg.Titles, arg.Headings, arg.Keywords = append(arg.Titles, t.title), append(arg.Headings, heading), append(arg.Keywords, t.keywords)
			arg.Bodies, arg.Hashes = append(arg.Bodies, c.body), append(arg.Hashes, hex.EncodeToString(sum[:]))
			arg.Tokens = append(arg.Tokens, int32(aiTokens(t.title+"\n"+heading+"\n"+c.body)))
			arg.SearchConfigs = append(arg.SearchConfigs, t.config)
		}
	}
	stored, err := q.AiSourceHashes(ctx, store.AiSourceHashesParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, ArticleID: src.articleID, DocumentID: src.documentID})
	if err != nil {
		return err
	}
	have := map[string]bool{}
	for _, h := range stored {
		have[aiPassageKey(h.Locale, h.Position, h.Audience, h.Hash)] = true
	}
	same := len(stored) == len(arg.Ids)
	for i := range arg.Ids {
		same = same && have[aiPassageKey(arg.Locales[i], arg.Positions[i], audience, arg.Hashes[i])]
	}
	if same {
		return nil
	}
	if _, err := q.DeleteAiSourcePassages(ctx, store.DeleteAiSourcePassagesParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID, ArticleID: src.articleID, DocumentID: src.documentID}); err != nil {
		return err
	}
	if len(arg.Ids) > 0 {
		if err := q.AddAiPassages(ctx, arg); err != nil {
			return err
		}
	}
	return q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: a.WorkspaceID, InboxID: a.InboxID})
}

func aiPassageKey(locale string, position int32, audience, hash string) string {
	return strings.Join([]string{locale, strconv.Itoa(int(position)), audience, hash}, " ")
}

// lockAIInbox locks an inbox's agent; ok is false when it was never set up.
func lockAIInbox(ctx context.Context, q *store.Queries, ws, inboxID uuid.UUID) (a store.AiInbox, ok bool, err error) {
	a, err = q.LockAiInbox(ctx, store.LockAiInboxParams{WorkspaceID: ws, InboxID: inboxID})
	if store.IsNotFound(err) {
		return a, false, nil
	}
	return a, err == nil, err
}

// dropAIContexts makes the next answer build its stable text again, after a change of what is in it.
func dropAIContexts(ctx context.Context, q *store.Queries, ws, inboxID uuid.UUID) error {
	if _, ok, err := lockAIInbox(ctx, q, ws, inboxID); err != nil || !ok {
		return err
	}
	return q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: ws, InboxID: inboxID})
}

// aiArticleAudience is who the agent may tell what an article says, empty when it does not use the article.
func aiArticleAudience(visibility, use string) string {
	switch {
	case use == string(oas.HelpAiNever):
		return ""
	case visibility == helpPublic, use == string(oas.HelpAiAnswers):
		return string(oas.AiAudienceCustomers)
	}
	return aiAudienceTeam
}

// readdressArticle follows a change of who may be told what an article says, in the transaction that makes it. The
// caller holds the center and the article.
func (s *Server) readdressArticle(ctx context.Context, q *store.Queries, ev *eventBatch, c store.HelpCenter, articleID uuid.UUID, from, to string) error {
	switch {
	case from == to:
		return nil
	case to == "":
		return s.forgetArticle(ctx, q, ev, c, articleID, nil)
	case from == "":
		return learnArticle(ctx, q, ev, c, articleID)
	}
	a, ok, err := lockAIInbox(ctx, q, c.WorkspaceID, c.InboxID)
	if err != nil || !ok || !a.UseHelpCenter {
		return err
	}
	if to == aiAudienceTeam {
		if err := s.withdrawAISources(ctx, q, ev, c.WorkspaceID, c.InboxID, []uuid.UUID{articleID}); err != nil {
			return err
		}
	}
	// Read again and not only marked: the passages can hold an older text until the job has run.
	return s.storeAIArticle(ctx, q, a, articleID, to)
}

// learnArticle queues reading an article that was just published, when the center's inbox has an agent that
// uses articles.
func learnArticle(ctx context.Context, q *store.Queries, ev *eventBatch, c store.HelpCenter, articleID uuid.UUID) error {
	a, err := q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
	if store.IsNotFound(err) || err == nil && !a.UseHelpCenter {
		return nil
	}
	if err == nil {
		ev.job(AIIndexArticleArgs{WorkspaceID: c.WorkspaceID, ArticleID: articleID}, nil)
	}
	return err
}

// forgetArticle removes what the agent knows of an article, or of one language of it, in the transaction
// that takes it from the public, and the drafts that were written from it. The caller holds the center.
func (s *Server) forgetArticle(ctx context.Context, q *store.Queries, ev *eventBatch, c store.HelpCenter, articleID uuid.UUID, locale *string) error {
	if _, ok, err := lockAIInbox(ctx, q, c.WorkspaceID, c.InboxID); err != nil || !ok {
		return err
	}
	if err := s.withdrawAISources(ctx, q, ev, c.WorkspaceID, c.InboxID, []uuid.UUID{articleID}); err != nil {
		return err
	}
	n, err := q.DeleteAiSourcePassages(ctx, store.DeleteAiSourcePassagesParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID, ArticleID: &articleID, Locale: locale})
	if err != nil || n == 0 {
		return err
	}
	return q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
}

// forgetCenter does it for every article, before the center is deleted.
func (s *Server) forgetCenter(ctx context.Context, q *store.Queries, ev *eventBatch, c store.HelpCenter) error {
	if _, ok, err := lockAIInbox(ctx, q, c.WorkspaceID, c.InboxID); err != nil || !ok {
		return err
	}
	if err := s.forgetArticles(ctx, q, ev, c.WorkspaceID, c.InboxID); err != nil {
		return err
	}
	return q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
}

// forgetArticles removes the passages of every article of an inbox whose agent the caller holds.
func (s *Server) forgetArticles(ctx context.Context, q *store.Queries, ev *eventBatch, ws, inboxID uuid.UUID) error {
	ids, err := q.DeleteAiArticlePassages(ctx, store.DeleteAiArticlePassagesParams{WorkspaceID: ws, InboxID: inboxID})
	if err != nil {
		return err
	}
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
	return s.withdrawAISources(ctx, q, ev, ws, inboxID, slices.Compact(ids))
}

func aiIndexOpts() river.InsertOpts {
	// Not unique: a job that already read the article is still running for a moment when it is published again.
	return river.InsertOpts{Queue: jobs.AIIndexQueue}
}

// AIIndexArticleArgs makes the passages of an article's published languages.
type AIIndexArticleArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ArticleID   uuid.UUID `json:"article_id"`
}

func (AIIndexArticleArgs) Kind() string                 { return "ai_index_article" }
func (AIIndexArticleArgs) InsertOpts() river.InsertOpts { return aiIndexOpts() }

type aiIndexArticleWorker struct {
	river.WorkerDefaults[AIIndexArticleArgs]
	s *Server
}

func (w *aiIndexArticleWorker) Work(ctx context.Context, job *river.Job[AIIndexArticleArgs]) error {
	return w.s.IndexAIArticle(ctx, job.Args)
}

// IndexAIArticle locks the center, the article and the agent in the order of those who publish and unpublish.
func (s *Server) IndexAIArticle(ctx context.Context, args AIIndexArticleArgs) error {
	centerID, err := s.st.GetHelpArticleCenter(ctx, store.GetHelpArticleCenterParams{WorkspaceID: args.WorkspaceID, ID: args.ArticleID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	return s.st.InTx(ctx, func(q *store.Queries) error {
		c, err := q.ShareHelpCenter(ctx, store.ShareHelpCenterParams{WorkspaceID: args.WorkspaceID, ID: centerID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		article, err := q.ShareHelpArticle(ctx, store.ShareHelpArticleParams{WorkspaceID: args.WorkspaceID, CenterID: c.ID, ID: args.ArticleID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		a, ok, err := lockAIInbox(ctx, q, c.WorkspaceID, c.InboxID)
		if err != nil || !ok || !a.UseHelpCenter {
			return err
		}
		audience := aiArticleAudience(article.Visibility, article.AiUse)
		if audience == "" {
			return nil
		}
		return s.storeAIArticle(ctx, q, a, article.ID, audience)
	})
}

// storeAIArticle makes the passages of an article be those of its published texts. The caller holds the inbox's agent.
func (s *Server) storeAIArticle(ctx context.Context, q *store.Queries, a store.AiInbox, articleID uuid.UUID, audience string) error {
	rows, err := q.ListPublishedHelpTexts(ctx, store.ListPublishedHelpTextsParams{WorkspaceID: a.WorkspaceID, ArticleID: articleID})
	if err != nil {
		return err
	}
	texts := make([]aiText, len(rows))
	for i, r := range rows {
		texts[i] = aiText{locale: r.Locale, title: deref(r.PublishedTitle), keywords: deref(r.PublishedKeywords), body: deref(r.PublishedBody), config: r.SearchConfig}
	}
	return s.storeAIPassages(ctx, q, a, aiSource{articleID: &articleID}, audience, texts)
}

// AIIndexDocumentArgs makes the passages of a document.
type AIIndexDocumentArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	DocumentID  uuid.UUID `json:"document_id"`
}

func (AIIndexDocumentArgs) Kind() string                 { return "ai_index_document" }
func (AIIndexDocumentArgs) InsertOpts() river.InsertOpts { return aiIndexOpts() }

type aiIndexDocumentWorker struct {
	river.WorkerDefaults[AIIndexDocumentArgs]
	s *Server
}

func (w *aiIndexDocumentWorker) Work(ctx context.Context, job *river.Job[AIIndexDocumentArgs]) error {
	return w.s.IndexAIDocument(ctx, job.Args)
}

func (s *Server) IndexAIDocument(ctx context.Context, args AIIndexDocumentArgs) error {
	return s.st.InTx(ctx, func(q *store.Queries) error {
		d, err := q.GetAiDocument(ctx, store.GetAiDocumentParams{WorkspaceID: args.WorkspaceID, ID: args.DocumentID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		a, ok, err := lockAIInbox(ctx, q, d.WorkspaceID, d.InboxID)
		if err != nil || !ok {
			return err
		}
		d, err = q.LockAiDocument(ctx, store.LockAiDocumentParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID, ID: d.ID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if !aiDocumentHasText(d) {
			return nil
		}
		if err := s.storeAIPassages(ctx, q, a, aiSource{documentID: &d.ID}, aiDocumentAudience(d),
			[]aiText{{locale: d.Locale, title: d.Title, body: d.Body, config: helpSearchConfig(d.Locale)}}); err != nil {
			return err
		}
		return q.SetAiDocumentState(ctx, store.SetAiDocumentStateParams{WorkspaceID: d.WorkspaceID, ID: d.ID, State: aiDocumentRead(d)})
	})
}

// AIIndexInboxArgs queues every published article of the inbox's center the agent may use, when the agent is set up or starts
// to use articles again.
type AIIndexInboxArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	InboxID     uuid.UUID `json:"inbox_id"`
}

func (AIIndexInboxArgs) Kind() string                 { return "ai_index_inbox" }
func (AIIndexInboxArgs) InsertOpts() river.InsertOpts { return aiIndexOpts() }

type aiIndexInboxWorker struct {
	river.WorkerDefaults[AIIndexInboxArgs]
	s *Server
}

func (w *aiIndexInboxWorker) Work(ctx context.Context, job *river.Job[AIIndexInboxArgs]) error {
	return w.s.IndexAIInbox(ctx, job.Args)
}

func (s *Server) IndexAIInbox(ctx context.Context, args AIIndexInboxArgs) error {
	return s.inTx(ctx, args.WorkspaceID, func(q *store.Queries, ev *eventBatch) error {
		c, err := q.GetInboxHelpCenter(ctx, store.GetInboxHelpCenterParams{WorkspaceID: args.WorkspaceID, InboxID: args.InboxID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		// Whoever published before the agent was set up queued nothing; the lock waits until they are done.
		if _, err := q.ShareHelpCenter(ctx, store.ShareHelpCenterParams{WorkspaceID: args.WorkspaceID, ID: c.ID}); store.IsNotFound(err) {
			return nil
		} else if err != nil {
			return err
		}
		ids, err := q.ListAiHelpArticleIDs(ctx, store.ListAiHelpArticleIDsParams{WorkspaceID: args.WorkspaceID, CenterID: c.ID})
		for _, id := range ids {
			ev.job(AIIndexArticleArgs{WorkspaceID: args.WorkspaceID, ArticleID: id}, nil)
		}
		return err
	})
}
