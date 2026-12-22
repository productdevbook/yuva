package api

import (
	"context"
	"errors"
	"log/slog"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxHelpComment      = 2000
	maxHelpCommentBytes = 32 << 10
	helpCommentHoneypot = "website"
)

var (
	limitHelpCommentPerIP = limit{5, time.Hour}
	budgetHelpComments    = budget{limit{30, time.Hour}, limit{300, time.Hour}}

	errHelpCommentsOff   = problem(http.StatusForbidden, "comments_off", "this help center takes no article comments")
	errHelpCommentOrigin = problem(http.StatusForbidden, "origin_not_allowed", "send the comment from the article's own page")
	errHelpArticleRef    = errValidation("help_article_id must be a published article of the inbox's help center")
)

func (s *Server) feedbackArticleOf(c store.HelpCenter, a store.GetPublicHelpArticleRow) *oas.FeedbackArticle {
	return &oas.FeedbackArticle{Id: a.ID, Number: a.Number, Title: a.Title, Locale: a.Locale, Url: s.helpArticleURL(c, a.Number, a.Locale, a.Slug)}
}

// feedbackArticle is the published article id of the inbox's published center, in locale when it
// has that translation, or nil.
func (s *Server) feedbackArticle(ctx context.Context, q *store.Queries, ws, inboxID, id uuid.UUID, locale string) (*oas.FeedbackArticle, error) {
	if s.help.Off {
		return nil, nil
	}
	c, err := q.GetInboxHelpCenter(ctx, store.GetInboxHelpCenterParams{WorkspaceID: ws, InboxID: inboxID})
	if store.IsNotFound(err) || (err == nil && !c.Published) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	published, err := q.ListHelpArticleLocales(ctx, store.ListHelpArticleLocalesParams{WorkspaceID: ws, ArticleID: id})
	if err != nil {
		return nil, err
	}
	locales := []string{helpServedLocale(c, locale), c.DefaultLocale}
	for _, l := range published {
		locales = append(locales, l.Locale)
	}
	for _, l := range locales {
		a, err := q.GetPublicHelpArticle(ctx, store.GetPublicHelpArticleParams{WorkspaceID: ws, CenterID: c.ID, Locale: l, ID: id})
		if store.IsNotFound(err) {
			continue
		}
		if err != nil {
			return nil, err
		}
		return s.feedbackArticleOf(c, a), nil
	}
	return nil, nil
}

func readHelpComment(w http.ResponseWriter, r *http.Request) (comment, addr string, trapped, ok bool) {
	if ct, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || ct != "application/x-www-form-urlencoded" {
		return "", "", false, false
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxHelpCommentBytes)
	if err := r.ParseForm(); err != nil {
		return "", "", false, false
	}
	comment = strings.TrimSpace(strings.ReplaceAll(r.PostForm.Get("comment"), "\r\n", "\n"))
	addr = strings.TrimSpace(r.PostForm.Get("email"))
	for _, v := range []string{comment, addr} {
		if !utf8.ValidString(v) || strings.ContainsRune(v, 0) {
			return "", "", false, false
		}
	}
	return comment, addr, strings.TrimSpace(r.PostForm.Get(helpCommentHoneypot)) != "", true
}

func (s *Server) serveHelpComment(w http.ResponseWriter, r *http.Request, c store.HelpCenter, rt helpRoute) {
	ctx := context.WithValue(r.Context(), requestKey, r)
	fail := func(err error) {
		s.log.ErrorContext(ctx, "help comment", slog.Any("error", err))
		writeProblem(w, errInternal)
	}
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		writeProblem(w, errHelpCommentOrigin)
		return
	}
	if live, err := s.workspaceLive(ctx, c.WorkspaceID); err != nil {
		fail(err)
		return
	} else if !live {
		helpGone(w, rt.locale)
		return
	}
	a, err := s.st.GetPublicHelpArticleByNumber(ctx, store.GetPublicHelpArticleByNumberParams{WorkspaceID: c.WorkspaceID, CenterID: c.ID, Locale: rt.locale, Number: rt.number})
	if store.IsNotFound(err) {
		helpGone(w, rt.locale)
		return
	}
	if err != nil {
		fail(err)
		return
	}
	if !c.ArticleComments {
		writeProblem(w, errHelpCommentsOff)
		return
	}
	comment, addr, trapped, ok := readHelpComment(w, r)
	refuse := func(status int, form helpCommentView) {
		form.Text, form.Email = comment, addr
		if err := s.writeHelpCommentPage(w, r, c, rt.locale, a, status, form); err != nil {
			fail(err)
		}
	}
	words, shared := helpWordsFor(rt.locale), listWordsFor(rt.locale)
	if !ok {
		refuse(http.StatusBadRequest, helpCommentView{Error: words.CommentUnread})
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	sent := s.helpArticleURL(c, a.Number, rt.locale, a.Slug) + "?thanks=" + string(oas.PageRatingDown) + "&sent=1#helpful"
	if trapped {
		http.Redirect(w, r, sent, http.StatusSeeOther)
		return
	}
	if comment == "" {
		refuse(http.StatusBadRequest, helpCommentView{Error: words.CommentEmpty})
		return
	}
	if utf8.RuneCountInString(comment) > maxHelpComment {
		refuse(http.StatusBadRequest, helpCommentView{Error: words.CommentLong})
		return
	}
	email := ""
	if addr != "" {
		if email, err = normalizeEmail(oas.Email(addr)); err != nil {
			refuse(http.StatusBadRequest, helpCommentView{Error: shared.InvalidEmail, BadEmail: true})
			return
		}
	}
	ip := s.clientIP(r)
	if err := s.rateLimit(ctx, append([]rateCheck{{"help-comment:ip:" + rateIP(ip), limitHelpCommentPerIP}},
		sharedChecks(ip, "help-comment:center:"+c.ID.String(), budgetHelpComments)...)...); err != nil {
		var ae *apiError
		if errors.As(err, &ae) && ae.RetryAfter > 0 {
			w.Header().Set("Retry-After", strconv.Itoa(ae.RetryAfter))
		}
		refuse(http.StatusTooManyRequests, helpCommentView{Error: shared.TooMany})
		return
	}
	switch err := s.saveHelpComment(ctx, c, a.ID, rt.locale, comment, email); {
	case err == errHelpArticleGone:
		helpGone(w, rt.locale)
		return
	case err == errHelpCommentsOff:
		writeProblem(w, errHelpCommentsOff)
		return
	case err != nil:
		fail(err)
		return
	}
	http.Redirect(w, r, sent, http.StatusSeeOther)
}

// commentedArticle is the article as the public sees it now, held until the transaction ends: the page was
// read before the visitor's text arrived.
func commentedArticle(ctx context.Context, q *store.Queries, ws, centerID, id uuid.UUID, locale string) (store.HelpCenter, store.GetPublicHelpArticleRow, error) {
	var a store.GetPublicHelpArticleRow
	if err := holdHelpArticles(ctx, q, ws, []uuid.UUID{id}); err != nil {
		return store.HelpCenter{}, a, err
	}
	c, err := q.GetHelpCenter(ctx, store.GetHelpCenterParams{WorkspaceID: ws, ID: centerID})
	if store.IsNotFound(err) || (err == nil && !c.Published) {
		return c, a, errHelpArticleGone
	}
	if err != nil {
		return c, a, err
	}
	a, err = q.GetPublicHelpArticle(ctx, store.GetPublicHelpArticleParams{WorkspaceID: ws, CenterID: c.ID, Locale: locale, ID: id})
	if store.IsNotFound(err) {
		return c, a, errHelpArticleGone
	}
	if err == nil && !c.ArticleComments {
		err = errHelpCommentsOff
	}
	return c, a, err
}

func (s *Server) saveHelpComment(ctx context.Context, c store.HelpCenter, articleID uuid.UUID, locale, comment, addr string) error {
	ws := c.WorkspaceID
	fb := oas.Feedback{
		Category: feedbackFallbackCategory, AllowEmail: addr != "", Locale: &locale, Rating: new(oas.PageRatingDown),
	}
	var confirm *typedConfirmation
	err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		now := s.now()
		contact, err := q.CreateContact(ctx, store.CreateContactParams{ID: newID(), WorkspaceID: ws, Attributes: []byte("{}"), Now: now})
		if err != nil {
			return err
		}
		if _, err := q.SetContactIdentity(ctx, store.SetContactIdentityParams{WorkspaceID: ws, ID: contact.ID, Locale: &locale, Attributes: contact.Attributes, Now: now}); err != nil {
			return err
		}
		inbox, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: c.InboxID})
		if err != nil {
			return err
		}
		ch, err := s.inboxAPIChannel(ctx, q, inbox)
		if err != nil {
			return err
		}
		if err := s.requireInboxCategory(ctx, q, ws, inbox.ID, fb.Category); err != nil {
			return err
		}
		c, a, err := commentedArticle(ctx, q, ws, c.ID, articleID, locale)
		if err != nil {
			return err
		}
		fb.Article = s.feedbackArticleOf(c, a)
		if addr != "" {
			_, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: addr})
			if err != nil && !store.IsNotFound(err) {
				return err
			}
			fb.AllowEmail = err != nil
			if _, err := q.SetContactTypedEmail(ctx, store.SetContactTypedEmailParams{WorkspaceID: ws, ID: contact.ID, TypedEmail: &addr, Now: now}); err != nil {
				return err
			}
			if confirm, err = s.requestEmailConfirmation(ctx, q, inbox, contact.ID, addr); err != nil {
				return err
			}
			if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: ws, ID: contact.ID}); err != nil {
				return err
			}
		}
		mark := len(events.items)
		conv, err := s.createFeedbackConversation(ctx, q, ws, inbox.ID, contact.ID, ch.ID, &a.Title, fb)
		if err != nil {
			return err
		}
		cp := contactPrincipal{workspaceID: ws, inboxID: inbox.ID, channelID: ch.ID, contactID: contact.ID}
		msg, _, err := s.addContactMessage(ctx, q, events, cp, conv, &messageInput{body: comment}, true)
		if err != nil {
			return err
		}
		_, err = s.feedbackCreated(ctx, q, events, mark, conv, msg)
		return err
	})
	if err != nil {
		return err
	}
	if _, err := s.sendTypedConfirmation(ctx, confirm); err != nil {
		s.log.WarnContext(ctx, "help comment confirmation", slog.Any("error", err))
	}
	return nil
}

func (s *Server) writeHelpCommentPage(w http.ResponseWriter, r *http.Request, c store.HelpCenter, locale string, a store.GetPublicHelpArticleByNumberRow, status int, form helpCommentView) error {
	ctx, q := r.Context(), s.st.Queries
	_, index, err := s.helpCollections(ctx, q, c, locale)
	if err != nil {
		return err
	}
	v, err := s.helpArticleView(ctx, q, c, locale, a, index, helpfulView{State: string(oas.PageRatingDown), Comment: &form})
	if err != nil {
		return err
	}
	v.NoIndex = true
	body, err := renderHelpPage(v)
	if err != nil {
		return err
	}
	h := w.Header()
	h.Set("Content-Type", helpPageType)
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", s.helpPageCSP(c, c.ChatChannelID != nil && !s.noWidget))
	w.WriteHeader(status)
	_, _ = w.Write(body)
	return nil
}

// Replies to a comment go out by e-mail only, so an address is asked for only where they can.
func (s *Server) helpCommentAsksEmail(ctx context.Context, q *store.Queries, c store.HelpCenter) (bool, error) {
	ch, err := q.InboxEmailChannel(ctx, store.InboxEmailChannelParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
	if store.IsNotFound(err) {
		return false, nil
	}
	return err == nil && ch.SmtpHost != "", err
}
