package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	hostedPagePathPrefix = "/l/"
	hostedPageHoneypot   = "website"
)

var hostedFormContext = []byte("yuva hosted list form v1")

var (
	errHostedNotPublic = problem(http.StatusConflict, "hosted_page_unavailable", "the hosted sign-up page needs a public list")
	errHostedArchived  = problem(http.StatusConflict, "hosted_page_unavailable", "an archived list has no hosted sign-up page")
	errHostedNoSender  = problem(http.StatusConflict, "hosted_page_unavailable", "the hosted sign-up page needs the list's e-mail channel with an SMTP account to send confirmations")
)

func (s *Server) hostedPageURL(l store.MailingList) string {
	return s.linkBase() + hostedPagePathPrefix + l.PageToken
}

func hostedPageBody(s *Server, l store.MailingList) oas.MailingListHostedPage {
	out := oas.MailingListHostedPage{Enabled: l.HostedPage}
	if l.HostedPage {
		out.Url = new(s.hostedPageURL(l))
	}
	return out
}

// hostedPageAllowed is why a list may not have its page on now; ready is whether its channel can send.
func hostedPageAllowed(l store.MailingList, ready bool) error {
	switch {
	case l.Kind != listKindList:
		return errListKind
	case !l.Public:
		return errHostedNotPublic
	case l.ArchivedAt != nil:
		return errHostedArchived
	case l.ChannelID == nil || !ready:
		return errHostedNoSender
	}
	return nil
}

type hostedForm struct {
	list  store.MailingList
	inbox store.Inbox
	words listWords
}

// hostedList finds the list a page token names; nil when the page is not served, whatever the reason.
func (s *Server) hostedList(ctx context.Context, token string) (*hostedForm, error) {
	l, err := s.st.FindMailingListByPageToken(ctx, token)
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !l.HostedPage {
		return nil, nil
	}
	ready, err := s.readyChannels(ctx, s.st.Queries, l.WorkspaceID, []store.MailingList{l})
	if err != nil {
		return nil, err
	}
	if hostedPageAllowed(l, l.ChannelID != nil && ready[*l.ChannelID]) != nil {
		return nil, nil
	}
	if live, err := s.workspaceLive(ctx, l.WorkspaceID); err != nil || !live {
		return nil, err
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: l.WorkspaceID, ID: l.InboxID})
	if err != nil {
		return nil, err
	}
	return &hostedForm{list: l, inbox: in, words: listWordsFor(in.DefaultLocale)}, nil
}

func (f hostedForm) consentText() string {
	return fill(f.words.ListConsent, f.list.Name, f.inbox.Name, "")
}

func (s *Server) hostedView(f hostedForm) listPageView {
	v := s.listPageView(f.inbox, nil)
	v.W, v.Heading = f.words, f.list.Name
	return v
}

func writeHostedPage(w http.ResponseWriter, status int, v listPageView) {
	w.Header().Set("X-Robots-Tag", "noindex")
	writeListPage(w, status, v)
}

func (s *Server) hostedFormPage(w http.ResponseWriter, f hostedForm, status int, note, name, typed string) {
	v := s.hostedView(f)
	if f.list.Description != "" {
		v.Texts = []string{f.list.Description}
	}
	if note != "" {
		v.Texts = append(v.Texts, note)
	}
	v.Target = hostedPagePathPrefix + f.list.PageToken
	v.Forms = []pageForm{{
		Action: "subscribe", Button: f.words.SubscribeButton,
		Hidden: map[string]string{"token": s.sealToken(hostedFormContext, []uuid.UUID{f.list.ID}, new(s.now()))},
		Inputs: []formInput{
			{Name: "name", Type: "text", Label: f.words.NameLabel, Value: name, Auto: "name", Optional: true},
			{Name: "email", Type: "email", Label: f.words.EmailLabel, Value: typed, Auto: "email"},
		},
		Trap:    hostedPageHoneypot,
		Consent: f.consentText(),
	}}
	writeHostedPage(w, status, v)
}

func (s *Server) serveHostedPage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if err := s.rateLimit(ctx, rateCheck{"hosted-page:ip:" + rateIP(s.clientIP(r)), limitChannelPerIP}); err != nil {
		s.hostedTooMany(w, err, listPageView{W: listWordsFor("en"), Heading: listWordsFor("en").TooMany})
		return
	}
	f, err := s.hostedList(ctx, r.PathValue("token"))
	if err != nil {
		s.listPageError(w, r, err)
		return
	}
	if f == nil {
		goneHostedPage(w)
		return
	}
	if strings.HasSuffix(r.URL.Path, "/sent") {
		v := s.hostedView(*f)
		v.Heading, v.Texts = f.words.SentTitle, []string{f.words.SentText}
		writeHostedPage(w, http.StatusOK, v)
		return
	}
	s.hostedFormPage(w, *f, http.StatusOK, "", "", "")
}

func goneHostedPage(w http.ResponseWriter) {
	w.Header().Set("X-Robots-Tag", "noindex")
	goneListPage(w)
}

func (s *Server) hostedTooMany(w http.ResponseWriter, err error, v listPageView) {
	var ae *apiError
	if errors.As(err, &ae) && ae.RetryAfter > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(ae.RetryAfter))
	}
	writeHostedPage(w, http.StatusTooManyRequests, v)
}

// serveHostedPost answers every address the same way: the same page after the same redirect, and
// a confirmation mail only where the form's own rules send one.
func (s *Server) serveHostedPost(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	ip := s.clientIP(r)
	if err := s.rateLimit(ctx, rateCheck{"subscribe:ip:" + rateIP(ip), limitSubscribePerIP}); err != nil {
		s.hostedTooMany(w, err, listPageView{W: listWordsFor("en"), Heading: listWordsFor("en").TooMany})
		return
	}
	f, err := s.hostedList(ctx, r.PathValue("token"))
	if err != nil {
		s.listPageError(w, r, err)
		return
	}
	if f == nil {
		goneHostedPage(w)
		return
	}
	if err := s.rateLimit(ctx, sharedChecks(ip, "subscribe:list:"+f.list.ID.String(), budgetSubscribe)...); err != nil {
		v := s.hostedView(*f)
		v.Texts = []string{f.words.TooMany}
		s.hostedTooMany(w, err, v)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxListFormBytes)
	_ = r.ParseForm()
	sent := hostedPagePathPrefix + f.list.PageToken + "/sent"
	if strings.TrimSpace(r.PostFormValue(hostedPageHoneypot)) != "" {
		http.Redirect(w, r, sent, http.StatusSeeOther)
		return
	}
	name, typed := truncateRunes(strings.TrimSpace(r.PostFormValue("name")), 200), r.PostFormValue("email")
	ids, issued, ok := s.openToken(r.PostFormValue("token"), hostedFormContext, 1, true)
	if age := s.now().Sub(issued); !ok || ids[0] != f.list.ID || age < formTokenMinAge || age > formTokenMaxAge {
		s.hostedFormPage(w, *f, http.StatusBadRequest, f.words.FormExpired, name, typed)
		return
	}
	addr, err := subscriptionAddress(typed)
	if err != nil {
		s.hostedFormPage(w, *f, http.StatusBadRequest, f.words.InvalidEmail, name, typed)
		return
	}
	if r.PostFormValue("consent") != "yes" {
		s.hostedFormPage(w, *f, http.StatusBadRequest, f.words.ConsentRequired, name, typed)
		return
	}
	pr := s.requestProof(r, string(oas.SubscriptionSourceForm))
	page, text := s.hostedPageURL(f.list), f.consentText()
	pr.pageURL, pr.text = &page, &text
	var locale *string
	if f.inbox.DefaultLocale != "" {
		locale = &f.inbox.DefaultLocale
	}
	l := f.list
	l.DoubleOptIn = true
	err = s.inTx(ctx, l.WorkspaceID, func(q *store.Queries, events *eventBatch) error {
		return s.subscribeFromForm(ctx, q, events, *l.ChannelID, []store.MailingList{l}, addr, name, locale, pr)
	})
	if err != nil {
		s.listPageError(w, r, err)
		return
	}
	http.Redirect(w, r, sent, http.StatusSeeOther)
}
