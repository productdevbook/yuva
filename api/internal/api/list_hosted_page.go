package api

import (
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
	view  listPageView
}

// hostedList finds the list the page token names; nil when the page is not served, whatever the reason.
func (s *Server) hostedList(r *http.Request) (*hostedForm, error) {
	ctx := r.Context()
	l, err := s.st.FindMailingListByPageToken(ctx, r.PathValue("token"))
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
	v := s.listPageView(r, in, nil)
	v.Heading = l.Name
	return &hostedForm{list: l, inbox: in, view: v}, nil
}

func (f hostedForm) consentText() string {
	return fill(f.view.W.ListConsent, f.list.Name, f.inbox.Name, "")
}

// path is an address of the page in the language it is shown in.
func (f hostedForm) path(rest string) string {
	return withLanguage(hostedPagePathPrefix+f.list.PageToken+rest, f.view.Lang)
}

func writeHostedPage(w http.ResponseWriter, status int, v listPageView) {
	w.Header().Set("X-Robots-Tag", "noindex")
	writeListPage(w, status, v)
}

func (s *Server) hostedFormPage(w http.ResponseWriter, f hostedForm, status int, note, name, typed string) {
	v := f.view
	if f.list.Description != "" {
		v.Texts = []string{f.list.Description}
	}
	if note != "" {
		v.Texts = append(v.Texts, note)
	}
	v.Target = f.path("")
	v.Forms = []pageForm{{
		Action: "subscribe", Button: f.view.W.SubscribeButton,
		Hidden: map[string]string{"token": s.sealToken(hostedFormContext, []uuid.UUID{f.list.ID}, new(s.now()))},
		Inputs: []formInput{
			{Name: "name", Type: "text", Label: f.view.W.NameLabel, Value: name, Auto: "name", Optional: true},
			{Name: "email", Type: "email", Label: f.view.W.EmailLabel, Value: typed, Auto: "email"},
		},
		Trap:    hostedPageHoneypot,
		Consent: f.consentText(),
	}}
	writeHostedPage(w, status, v)
}

func (s *Server) serveHostedPage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if err := s.rateLimit(ctx, rateCheck{"hosted-page:ip:" + rateIP(s.clientIP(r)), limitChannelPerIP}); err != nil {
		words := strayListWords(r)
		s.hostedTooMany(w, err, listPageView{W: words, Heading: words.TooMany})
		return
	}
	f, err := s.hostedList(r)
	if err != nil {
		s.listPageError(w, r, err)
		return
	}
	if f == nil {
		goneHostedPage(w, r)
		return
	}
	if strings.HasSuffix(r.URL.Path, "/sent") {
		v := f.view
		v.Heading, v.Texts = f.view.W.SentTitle, []string{f.view.W.SentText}
		writeHostedPage(w, http.StatusOK, v)
		return
	}
	s.hostedFormPage(w, *f, http.StatusOK, "", "", "")
}

func goneHostedPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Robots-Tag", "noindex")
	goneListPage(w, r)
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
		words := strayListWords(r)
		s.hostedTooMany(w, err, listPageView{W: words, Heading: words.TooMany})
		return
	}
	f, err := s.hostedList(r)
	if err != nil {
		s.listPageError(w, r, err)
		return
	}
	if f == nil {
		goneHostedPage(w, r)
		return
	}
	if err := s.rateLimit(ctx, sharedChecks(ip, "subscribe:list:"+f.list.ID.String(), budgetSubscribe)...); err != nil {
		v := f.view
		v.Texts = []string{f.view.W.TooMany}
		s.hostedTooMany(w, err, v)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxListFormBytes)
	_ = r.ParseForm()
	sent := f.path("/sent")
	if strings.TrimSpace(r.PostFormValue(hostedPageHoneypot)) != "" {
		http.Redirect(w, r, sent, http.StatusSeeOther)
		return
	}
	name, typed := truncateRunes(strings.TrimSpace(r.PostFormValue("name")), 200), r.PostFormValue("email")
	ids, issued, ok := s.openToken(r.PostFormValue("token"), hostedFormContext, 1, true)
	if age := s.now().Sub(issued); !ok || ids[0] != f.list.ID || age < formTokenMinAge || age > formTokenMaxAge {
		s.hostedFormPage(w, *f, http.StatusBadRequest, f.view.W.FormExpired, name, typed)
		return
	}
	addr, err := subscriptionAddress(typed)
	if err != nil {
		s.hostedFormPage(w, *f, http.StatusBadRequest, f.view.W.InvalidEmail, name, typed)
		return
	}
	if r.PostFormValue("consent") != "yes" {
		s.hostedFormPage(w, *f, http.StatusBadRequest, f.view.W.ConsentRequired, name, typed)
		return
	}
	pr := s.requestProof(r, string(oas.SubscriptionSourceForm))
	page, text := s.hostedPageURL(f.list), f.consentText()
	pr.pageURL, pr.text = &page, &text
	var locale *string
	if f.view.Lang != "" {
		locale = &f.view.Lang
	} else if f.inbox.DefaultLocale != "" {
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
