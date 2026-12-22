package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	slugPattern     = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	languagePattern = regexp.MustCompile(`^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$`)
	colorPattern    = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	clockPattern    = regexp.MustCompile(`^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$`)
	errSlugTaken    = problem(http.StatusConflict, "slug_taken", "another inbox uses this slug")
	weekdays        = map[oas.Weekday]bool{oas.Mon: true, oas.Tue: true, oas.Wed: true, oas.Thu: true, oas.Fri: true, oas.Sat: true, oas.Sun: true}
)

const identitySecretPrefix = "yuva_is_"

func inboxBody(in store.Inbox) oas.Inbox {
	out := oas.Inbox{
		Id: in.ID, Name: in.Name, Slug: in.Slug, Description: in.Description, Languages: in.Languages, Purpose: oas.InboxPurpose(in.Purpose),
		DefaultLocale: in.DefaultLocale, Timezone: in.Timezone,
		Mode: oas.InboxMode(in.Mode), ExpectedReplyMinutes: in.ExpectedReplyMinutes, AskForRating: in.AskForRating,
		AssignmentMode: oas.AssignmentMode(in.AssignmentMode), AssignmentCap: in.AssignmentCap,
		Sender: inboxSenderBody(in), Signature: in.Signature, CreatedAt: in.CreatedAt, UpdatedAt: in.UpdatedAt,
	}
	out.OwnerMemberId = nullable.NewNullNullable[uuid.UUID]()
	if in.OwnerMemberID != nil {
		out.OwnerMemberId = nullable.NewNullableWithValue(*in.OwnerMemberID)
	}
	out.ProductInboxId = nullable.NewNullNullable[uuid.UUID]()
	if in.ProductInboxID != nil {
		out.ProductInboxId = nullable.NewNullableWithValue(*in.ProductInboxID)
	}
	if out.Languages == nil {
		out.Languages = []string{}
	}
	out.FeedbackCategories = inboxCategories(in)
	_ = json.Unmarshal(in.Branding, &out.Branding)
	_ = json.Unmarshal(in.BusinessHours, &out.BusinessHours)
	if out.BusinessHours.Intervals == nil {
		out.BusinessHours.Intervals = []oas.BusinessHoursInterval{}
	}
	if out.BusinessHours.Closures == nil {
		out.BusinessHours.Closures = &[]oas.BusinessHoursClosure{}
	}
	return out
}

// withChannelCounts counts the channels of each kind of the inboxes in one grouped read.
func withChannelCounts(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, items []oas.Inbox) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(items))
	for i := range items {
		ids[i] = items[i].Id
		items[i].ChannelCounts = &oas.InboxChannelCounts{}
	}
	rows, err := q.CountInboxChannels(ctx, store.CountInboxChannelsParams{WorkspaceID: workspaceID, InboxIds: ids})
	if err != nil {
		return err
	}
	for _, r := range rows {
		i := slices.IndexFunc(items, func(in oas.Inbox) bool { return in.Id == r.InboxID })
		if i < 0 {
			continue
		}
		switch oas.ChannelKind(r.Kind) {
		case oas.ChannelKindEmail:
			items[i].ChannelCounts.Email = r.N
		case oas.ChannelKindChat:
			items[i].ChannelCounts.Chat = r.N
		case oas.ChannelKindApp:
			items[i].ChannelCounts.App = r.N
		case oas.ChannelKindApi:
			items[i].ChannelCounts.Api = r.N
		}
	}
	return nil
}

func inboxImportPercent(state string, c oas.MigrationCounts) int32 {
	switch {
	case state == migrationSyncing:
		return 100
	case state == migrationScanning || c.Total <= 0:
		return 0
	}
	return int32(min(100, done(c)*100/c.Total))
}

func withImports(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, items []oas.Inbox) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(items))
	for i, in := range items {
		ids[i] = in.Id
	}
	rows, err := q.ListInboxImports(ctx, store.ListInboxImportsParams{WorkspaceID: workspaceID, InboxIds: ids})
	if err != nil {
		return err
	}
	for _, r := range rows {
		for i := range items {
			if items[i].Id == r.InboxID {
				items[i].Import = &oas.InboxImport{
					Address: r.SourceAddress, State: oas.InboxImportState(r.State),
					Percent: inboxImportPercent(r.State, migrationCounts(r.Counts)),
				}
			}
		}
	}
	return nil
}

// withMailboxes adds the size and addresses of the personal mailboxes in items, and leaves of one
// the caller does not read only what owners and admins see.
func withMailboxes(ctx context.Context, q *store.Queries, p principal, now time.Time, items []oas.Inbox) error {
	var ids []uuid.UUID
	for _, in := range items {
		if in.Purpose == oas.InboxPurposeMail {
			ids = append(ids, in.Id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.ListInboxMailboxes(ctx, store.ListInboxMailboxesParams{WorkspaceID: p.workspaceID, Ids: ids, Now: now})
	if err != nil {
		return err
	}
	delegated := map[uuid.UUID]oas.MailboxAccess{}
	if !p.isKey() && p.rule == nil && p.memberID != uuid.Nil() {
		access, err := q.ListMailboxDelegateAccess(ctx, store.ListMailboxDelegateAccessParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, InboxIds: ids})
		if err != nil {
			return err
		}
		for _, a := range access {
			delegated[a.InboxID] = oas.MailboxAccess(a.Access)
		}
	}
	for _, r := range rows {
		for i := range items {
			if items[i].Id != r.ID {
				continue
			}
			addresses := r.Addresses
			if addresses == nil {
				addresses = []string{}
			}
			items[i].Mailbox = &oas.InboxMailbox{Addresses: addresses, Conversations: r.Conversations, StorageBytes: r.StorageBytes, Orphaned: r.OwnerMemberID == nil}
			var away *oas.MailboxAbsence
			if r.AwayStartsAt != nil && r.AwayEndsAt != nil {
				away = &oas.MailboxAbsence{StartsAt: *r.AwayStartsAt, EndsAt: *r.AwayEndsAt}
			}
			if ownsMailbox(p, store.Inbox{OwnerMemberID: r.OwnerMemberID, Personal: true}) {
				items[i].Mailbox.Access, items[i].Mailbox.OutOfOffice = new(oas.MailboxAccessOwner), away
				continue
			}
			items[i].Import = nil
			items[i].SesTenant = nil
			if a, ok := delegated[r.ID]; ok {
				items[i].Mailbox.Access, items[i].Mailbox.OutOfOffice = &a, away
			} else {
				items[i].Signature = ""
			}
		}
	}
	return nil
}

func memberInbox(ctx context.Context, q *store.Queries, in store.Inbox) (oas.Inbox, error) {
	out := []oas.Inbox{inboxBody(in)}
	err := withImports(ctx, q, in.WorkspaceID, out)
	return out[0], err
}

func validSlug(s string, field string) error {
	if len(s) > 64 || !slugPattern.MatchString(s) {
		return errValidation(field + " must be lowercase letters, digits and single dashes, at most 64 characters")
	}
	return nil
}

func validBranding(b *oas.InboxBranding) error {
	if b.Color != nil && !colorPattern.MatchString(*b.Color) {
		return errValidation("branding.color must be #rrggbb")
	}
	if b.LogoUrl != nil {
		u, err := url.Parse(*b.LogoUrl)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || len(*b.LogoUrl) > 2000 {
			return errValidation("branding.logo_url must be an absolute http(s) URL")
		}
	}
	if b.Greeting != nil && len([]rune(*b.Greeting)) > 500 {
		return errValidation("branding.greeting must be at most 500 characters")
	}
	if b.GreetingTranslations != nil {
		texts, err := greetingTranslations("branding", deref(b.Greeting), *b.GreetingTranslations)
		if err != nil {
			return err
		}
		b.GreetingTranslations = nil
		if len(texts) > 0 {
			b.GreetingTranslations = new(oas.GreetingTranslations(texts))
		}
	}
	return nil
}

func validBusinessHours(h oas.BusinessHours) error {
	if len(h.Intervals) > 50 {
		return errValidation("business_hours has more than 50 intervals")
	}
	for _, iv := range h.Intervals {
		if !weekdays[iv.Day] {
			return errValidation("business_hours day must be mon to sun")
		}
		if !clockPattern.MatchString(iv.Start) || iv.Start == "24:00" || !clockPattern.MatchString(iv.End) || iv.End <= iv.Start {
			return errValidation("business_hours intervals need HH:MM start and a later end")
		}
	}
	return validClosures(*h.Closures)
}

func validTimezone(tz string) error {
	if tz == "" || tz == "Local" {
		return errValidation("timezone must be an IANA time zone name")
	}
	if _, err := time.LoadLocation(tz); err != nil {
		return errValidation("timezone must be an IANA time zone name")
	}
	return nil
}

type inboxFields struct {
	name, slug, purpose, locale, timezone, mode string
	description                                 string
	languages                                   []string
	branding                                    oas.InboxBranding
	hours                                       oas.BusinessHours
	replyMinutes                                *int32
	assignment                                  assignmentSettings
}

func (f *inboxFields) validate() error {
	var err error
	if f.name, err = trimmed(f.name, 1, 200, "name"); err != nil {
		return err
	}
	if err := validSlug(f.slug, "slug"); err != nil {
		return err
	}
	if len(f.locale) > 35 || !languagePattern.MatchString(f.locale) {
		return errValidation("default_locale must be a language tag such as en or tr")
	}
	f.description = strings.TrimSpace(f.description)
	if utf8.RuneCountInString(f.description) > 1000 {
		return errValidation("description must be at most 1000 characters")
	}
	langs := []string{}
	for _, l := range f.languages {
		if len(l) > 35 || !languagePattern.MatchString(l) {
			return errValidation("languages must hold language tags such as en or tr")
		}
		if !slices.Contains(langs, l) {
			langs = append(langs, l)
		}
	}
	if len(langs) > 20 {
		return errValidation("languages holds at most 20 languages")
	}
	f.languages = langs
	if err := validTimezone(f.timezone); err != nil {
		return err
	}
	if f.mode != string(oas.Live) && f.mode != string(oas.Async) {
		return errValidation("mode must be live or async")
	}
	if f.replyMinutes != nil && (*f.replyMinutes < 1 || *f.replyMinutes > 43200) {
		return errValidation("expected_reply_minutes must be 1 to 43200")
	}
	if err := validBranding(&f.branding); err != nil {
		return err
	}
	if err := f.assignment.validate(); err != nil {
		return err
	}
	if err := validPurpose(f.purpose); err != nil {
		return err
	}
	if f.purpose == purposeMail && f.assignment.mode != oas.AssignmentOff {
		return errPurposeMismatch("a mail inbox assigns nothing automatically: assignment_mode must be off")
	}
	if f.hours.Intervals == nil {
		f.hours.Intervals = []oas.BusinessHoursInterval{}
	}
	if f.hours.Closures == nil {
		f.hours.Closures = &[]oas.BusinessHoursClosure{}
	}
	return validBusinessHours(f.hours)
}

func (s *Server) sealIdentitySecret(workspaceID, inboxID uuid.UUID) (string, []byte) {
	plain := identitySecretPrefix + randomToken(32)
	return plain, s.secrets.Seal([]byte(plain), append(workspaceID[:], inboxID[:]...))
}

func (s *Server) ListInboxes(ctx context.Context, _ oas.ListInboxesRequestObject) (oas.ListInboxesResponseObject, error) {
	p := principalFrom(ctx)
	rows, err := s.st.ListInboxes(ctx, store.ListInboxesParams{WorkspaceID: p.workspaceID, AllInboxes: p.seesAllInboxes(), WithPersonal: true, ViewerID: p.viewerID()})
	if err != nil {
		return nil, err
	}
	out := oas.ListInboxes200JSONResponse{Items: make([]oas.Inbox, 0, len(rows))}
	for _, r := range rows {
		out.Items = append(out.Items, inboxBody(r))
	}
	if err := withImports(ctx, s.st.Queries, p.workspaceID, out.Items); err != nil {
		return nil, err
	}
	if err := withSESTenants(ctx, s.st.Queries, p, out.Items); err != nil {
		return nil, err
	}
	if err := withMailboxes(ctx, s.st.Queries, p, s.now(), out.Items); err != nil {
		return nil, err
	}
	if err := withChannelCounts(ctx, s.st.Queries, p.workspaceID, out.Items); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Server) CreateInbox(ctx context.Context, req oas.CreateInboxRequestObject) (oas.CreateInboxResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if b.OwnerMemberId == nil {
		if err := requireManagerOrKey(p); err != nil {
			return nil, err
		}
	} else if err := s.mayOwnMailbox(ctx, p, *b.OwnerMemberId); err != nil {
		return nil, err
	}
	if b.ProductInboxId != nil {
		if err := requireManagerOrKey(p); err != nil {
			return nil, err
		}
	}
	f := inboxFields{
		name: b.Name, slug: b.Slug, purpose: purposeSupport, locale: "en", timezone: "UTC", mode: string(oas.Async),
		hours: oas.BusinessHours{Intervals: []oas.BusinessHoursInterval{}}, replyMinutes: b.ExpectedReplyMinutes,
		assignment: assignmentSettings{mode: oas.AssignmentOff, cap: b.AssignmentCap},
	}
	if b.AssignmentMode != nil {
		f.assignment.mode = *b.AssignmentMode
	}
	if b.Purpose != nil {
		f.purpose = string(*b.Purpose)
	}
	if b.OwnerMemberId != nil {
		if b.Purpose != nil && *b.Purpose != oas.InboxPurposeMail {
			return nil, errPurposeMismatch("a personal mailbox is a mail inbox: purpose must be mail")
		}
		f.purpose = purposeMail
	}
	if b.DefaultLocale != nil {
		f.locale = *b.DefaultLocale
	}
	if b.Timezone != nil {
		f.timezone = *b.Timezone
	}
	if b.Mode != nil {
		f.mode = string(*b.Mode)
	}
	if b.Branding != nil {
		f.branding = *b.Branding
	}
	if b.BusinessHours != nil {
		f.hours = *b.BusinessHours
	}
	if b.Description != nil {
		f.description = *b.Description
	}
	if b.Languages != nil {
		f.languages = *b.Languages
	}
	if err := f.validate(); err != nil {
		return nil, err
	}
	if b.ProductInboxId != nil && f.purpose != purposeMail {
		return nil, errNotProductMail
	}
	id := newID()
	plain, sealed := s.sealIdentitySecret(p.workspaceID, id)
	var in store.Inbox
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if b.OwnerMemberId != nil {
			if err := q.LockInboxAccess(ctx, p.workspaceID); err != nil {
				return err
			}
		}
		if b.ProductInboxId != nil {
			if err := productInbox(ctx, q, p, *b.ProductInboxId); err != nil {
				return err
			}
		}
		var err error
		in, err = q.CreateInbox(ctx, store.CreateInboxParams{
			ID: id, WorkspaceID: p.workspaceID, Name: f.name, Slug: f.slug, Description: f.description, Languages: f.languages,
			Purpose: f.purpose, Branding: mustJSON(f.branding),
			DefaultLocale: f.locale, Timezone: f.timezone, Mode: f.mode, ExpectedReplyMinutes: f.replyMinutes,
			BusinessHours: mustJSON(f.hours), IdentitySecret: sealed, AskForRating: b.AskForRating,
			AssignmentMode: string(f.assignment.mode), AssignmentCap: f.assignment.cap, OwnerMemberID: b.OwnerMemberId,
			ProductInboxID: b.ProductInboxId, Now: s.now(),
		})
		if store.IsUniqueViolation(err) {
			return errSlugTaken
		}
		if store.IsForeignKeyViolation(err) {
			return errMemberGone
		}
		if err != nil {
			return err
		}
		if in.OwnerMemberID != nil {
			if err := s.audit(ctx, q, p, oas.AuditInboxCreated, oas.AuditTargetInbox, in.ID, auditDetails{"name": in.Name, "owner_member_id": *in.OwnerMemberID}); err != nil {
				return err
			}
		}
		events.add(realtime.InboxCreated, &in.ID, nil, inboxBody(in))
		return nil
	})
	if err != nil {
		return nil, err
	}
	items := []oas.Inbox{inboxBody(in)}
	if err := withMailboxes(ctx, s.st.Queries, p, s.now(), items); err != nil {
		return nil, err
	}
	return oas.CreateInbox201JSONResponse{Inbox: items[0], IdentitySecret: plain}, nil
}

// mayOwnMailbox lets a member make a personal mailbox for themself and owners and admins make one
// for any member; keys never do.
func (s *Server) mayOwnMailbox(ctx context.Context, p principal, memberID uuid.UUID) error {
	if p.isKey() {
		return errForbidden
	}
	if memberID == p.memberID && p.memberID != uuid.Nil() {
		return nil
	}
	if p.role != roleOwner && p.role != roleAdmin {
		return errForbidden
	}
	if _, err := s.st.GetMember(ctx, store.GetMemberParams{WorkspaceID: p.workspaceID, ID: memberID}); store.IsNotFound(err) {
		return errMemberGone
	} else if err != nil {
		return err
	}
	return nil
}

// manageInbox reports whether p changes the inbox's settings: owners, admins and keys for a shared
// inbox, its owner whatever their role for a personal mailbox. meta is set when p may change only
// the mailbox's name or delete it.
func manageInbox(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (in store.Inbox, meta bool, err error) {
	in, err = q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return in, false, errInboxGone
	}
	if err != nil {
		return in, false, err
	}
	if !in.Personal {
		return in, false, requireManagerOrKey(p)
	}
	if ownsMailbox(p, in) {
		return in, false, nil
	}
	if p.isKey() || p.rule != nil || requireManagerOrKey(p) != nil {
		return in, false, errInboxGone
	}
	return in, true, nil
}

func (s *Server) GetInbox(ctx context.Context, req oas.GetInboxRequestObject) (oas.GetInboxResponseObject, error) {
	p := principalFrom(ctx)
	in, err := visibleInboxMeta(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	out, err := memberInbox(ctx, s.st.Queries, in)
	if err != nil {
		return nil, err
	}
	items := []oas.Inbox{out}
	if err := withSESTenants(ctx, s.st.Queries, p, items); err != nil {
		return nil, err
	}
	if err := withMailboxes(ctx, s.st.Queries, p, s.now(), items); err != nil {
		return nil, err
	}
	if err := withChannelCounts(ctx, s.st.Queries, p.workspaceID, items); err != nil {
		return nil, err
	}
	return oas.GetInbox200JSONResponse(items[0]), nil
}

// inboxUpdateTries is how often a change of the inbox starts over for a conversation being changed
// before it waits for it with the inbox locked.
const inboxUpdateTries = 5

func (s *Server) UpdateInbox(ctx context.Context, req oas.UpdateInboxRequestObject) (oas.UpdateInboxResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	pre, meta, err := manageInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	if ok, err := canSeeInbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	} else if !ok && !meta {
		return nil, errInboxGone
	}
	if meta && (b.Slug != nil || b.Description != nil || b.Languages != nil || b.Purpose != nil || b.DefaultLocale != nil || b.Timezone != nil || b.Mode != nil ||
		b.Branding != nil || b.BusinessHours != nil || b.AskForRating != nil || b.ExpectedReplyMinutes.IsSpecified() ||
		b.AssignmentMode != nil || b.AssignmentCap != nil || b.FeedbackCategories != nil || b.Sender != nil || b.Signature != nil) {
		return nil, errPersonalMailbox("owners and admins change only the name and product of another member's personal mailbox")
	}
	if pre.Personal && b.Purpose != nil && *b.Purpose != oas.InboxPurposeMail {
		return nil, errPersonalMailbox("a personal mailbox stays a mail inbox")
	}
	var product *uuid.UUID
	if b.ProductInboxId.IsSpecified() {
		if err := requireManagerOrKey(p); err != nil {
			return nil, err
		}
		if !b.ProductInboxId.IsNull() {
			product = new(b.ProductInboxId.MustGet())
		}
		if product != nil && *product == req.InboxId {
			return nil, errPurposeMismatch("an inbox cannot belong to itself")
		}
	}
	var out oas.Inbox
	last := false
	update := func(q *store.Queries, events *eventBatch) error {
		// SLA writers hold their conversation before the inbox's share lock, so these go first.
		if _, _, err := lockInboxSLA(ctx, q, p.workspaceID, req.InboxId, b.Purpose != nil && *b.Purpose == oas.InboxPurposeMail, b.BusinessHours != nil || b.Timezone != nil, true); err != nil {
			return err
		}
		if product != nil {
			if err := productInbox(ctx, q, p, *product); err != nil {
				return err
			}
		}
		cur, err := q.LockInbox(ctx, store.LockInboxParams{WorkspaceID: p.workspaceID, ID: req.InboxId})
		if store.IsNotFound(err) {
			return errInboxGone
		}
		if err != nil {
			return err
		}
		f := inboxFields{
			name: cur.Name, slug: cur.Slug, purpose: cur.Purpose, locale: cur.DefaultLocale, timezone: cur.Timezone, mode: cur.Mode,
			description: cur.Description, languages: cur.Languages, replyMinutes: cur.ExpectedReplyMinutes,
			assignment: assignmentSettings{mode: oas.AssignmentMode(cur.AssignmentMode), cap: cur.AssignmentCap},
		}
		f.assignment.apply(b.AssignmentMode, b.AssignmentCap)
		_ = json.Unmarshal(cur.Branding, &f.branding)
		_ = json.Unmarshal(cur.BusinessHours, &f.hours)
		if b.Name != nil {
			f.name = *b.Name
		}
		if b.Slug != nil {
			f.slug = *b.Slug
		}
		if b.Description != nil {
			f.description = *b.Description
		}
		if b.Languages != nil {
			f.languages = *b.Languages
		}
		if b.Purpose != nil {
			f.purpose = string(*b.Purpose)
		}
		if b.DefaultLocale != nil {
			f.locale = *b.DefaultLocale
		}
		if b.Timezone != nil {
			f.timezone = *b.Timezone
		}
		if b.Mode != nil {
			f.mode = string(*b.Mode)
		}
		if b.Branding != nil {
			stored := f.branding.GreetingTranslations
			f.branding = *b.Branding
			if f.branding.GreetingTranslations == nil {
				f.branding.GreetingTranslations = stored
			}
		}
		if b.BusinessHours != nil {
			kept := f.hours.Closures
			f.hours = *b.BusinessHours
			if f.hours.Closures == nil {
				f.hours.Closures = kept
			}
		}
		ask := cur.AskForRating
		if b.AskForRating != nil {
			ask = *b.AskForRating
		}
		if b.ExpectedReplyMinutes.IsSpecified() {
			f.replyMinutes = nil
			if !b.ExpectedReplyMinutes.IsNull() {
				v := b.ExpectedReplyMinutes.MustGet()
				f.replyMinutes = &v
			}
		}
		if err := f.validate(); err != nil {
			return err
		}
		belongsTo := cur.ProductInboxID
		if b.ProductInboxId.IsSpecified() {
			belongsTo = product
		}
		if f.purpose != purposeMail {
			if product != nil {
				return errNotProductMail
			}
			belongsTo = nil
		}
		toMail := f.purpose == purposeMail && cur.Purpose != purposeMail
		if toMail {
			if err := mailBlockers(ctx, q, p.workspaceID, cur.ID); err != nil {
				return err
			}
		}
		was, clock := inboxClock(cur), inboxClock(store.Inbox{Timezone: f.timezone, BusinessHours: mustJSON(f.hours)})
		unSLA, running, err := lockInboxSLA(ctx, q, p.workspaceID, cur.ID, toMail, !clock.same(was), last)
		if err != nil {
			return err
		}
		in, err := q.UpdateInbox(ctx, store.UpdateInboxParams{
			WorkspaceID: p.workspaceID, ID: cur.ID, Name: f.name, Slug: f.slug, Description: f.description, Languages: f.languages,
			Purpose: f.purpose, Branding: mustJSON(f.branding),
			DefaultLocale: f.locale, Timezone: f.timezone, Mode: f.mode, ExpectedReplyMinutes: f.replyMinutes,
			BusinessHours: mustJSON(f.hours), AskForRating: ask,
			AssignmentMode: string(f.assignment.mode), AssignmentCap: f.assignment.cap, ProductInboxID: belongsTo, Now: s.now(),
		})
		if store.IsUniqueViolation(err) {
			return errSlugTaken
		}
		if err != nil {
			return err
		}
		if in.Name != cur.Name || in.Description != cur.Description {
			if err := dropAIContexts(ctx, q, p.workspaceID, in.ID); err != nil {
				return err
			}
		}
		if b.FeedbackCategories != nil {
			if in, err = s.setFeedbackCategories(ctx, q, in, *b.FeedbackCategories); err != nil {
				return err
			}
		}
		if b.Sender != nil {
			if in, err = s.setInboxSender(ctx, q, in, *b.Sender); err != nil {
				return err
			}
		}
		if b.Signature != nil {
			if in, err = s.setInboxSignature(ctx, q, in, *b.Signature); err != nil {
				return err
			}
		}
		if cur.Purpose == purposeMail && f.purpose != purposeMail {
			if err := q.ClearInboxAutomatic(ctx, store.ClearInboxAutomaticParams{WorkspaceID: p.workspaceID, InboxID: in.ID}); err != nil {
				return err
			}
		}
		if f.purpose != cur.Purpose {
			if err := s.audit(ctx, q, p, oas.AuditInboxPurposeChanged, oas.AuditTargetInbox, in.ID, auditDetails{"from": cur.Purpose, "to": f.purpose}); err != nil {
				return err
			}
		}
		if err := s.reclockSLA(ctx, q, events, p.workspaceID, running, was, clock); err != nil {
			return err
		}
		if err := s.syncSLAConversations(ctx, q, events, p.workspaceID, unSLA); err != nil {
			return err
		}
		if out, err = memberInbox(ctx, q, in); err != nil {
			return err
		}
		events.add(realtime.InboxUpdated, &out.Id, nil, out)
		if f.assignment.widened(cur.AssignmentMode, cur.AssignmentCap) {
			events.jobOnce(AssignWaitingArgs{WorkspaceID: p.workspaceID}, nil)
		}
		return nil
	}
	for try := 1; ; try++ {
		last = try == inboxUpdateTries
		if err = s.inTx(ctx, p.workspaceID, update); !errors.Is(err, errInboxSLABusy) {
			break
		}
	}
	if err != nil {
		return nil, err
	}
	items := []oas.Inbox{out}
	if err := withSESTenants(ctx, s.st.Queries, p, items); err != nil {
		return nil, err
	}
	if err := withMailboxes(ctx, s.st.Queries, p, s.now(), items); err != nil {
		return nil, err
	}
	if err := withChannelCounts(ctx, s.st.Queries, p.workspaceID, items); err != nil {
		return nil, err
	}
	return oas.UpdateInbox200JSONResponse(items[0]), nil
}

func (s *Server) DeleteInbox(ctx context.Context, req oas.DeleteInboxRequestObject) (oas.DeleteInboxResponseObject, error) {
	p := principalFrom(ctx)
	target, _, err := manageInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	var pages []uuid.UUID
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		pages, err = s.deleteInboxTx(ctx, q, events, p, target)
		return err
	})
	if err != nil {
		return nil, err
	}
	s.forgetStatusDomains(pages)
	return oas.DeleteInbox204Response{}, nil
}

func (s *Server) forgetStatusDomains(pages []uuid.UUID) {
	for _, page := range pages {
		s.statusDomainCache.forget(page)
	}
}

// deleteInboxTx deletes the inbox with everything in it; the caller forgets the returned status
// pages' domains after the commit.
func (s *Server) deleteInboxTx(ctx context.Context, q *store.Queries, events *eventBatch, p principal, target store.Inbox) ([]uuid.UUID, error) {
	var keys []string
	var pages []uuid.UUID
	if target.Personal {
		parts, err := s.dropMailboxMigrations(ctx, q, p, target.ID)
		if err != nil {
			return nil, err
		}
		keys = append(keys, parts...)
	}
	in, err := q.LockInbox(ctx, store.LockInboxParams{WorkspaceID: p.workspaceID, ID: target.ID})
	if store.IsNotFound(err) {
		return nil, errInboxGone
	}
	if err != nil {
		return nil, err
	}
	stored, err := q.ListInboxStorageKeys(ctx, store.ListInboxStorageKeysParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
	if err != nil {
		return nil, err
	}
	keys = append(keys, stored...)
	raw, err := q.ListInboxRawKeys(ctx, store.ListInboxRawKeysParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
	if err != nil {
		return nil, err
	}
	keys = append(keys, raw...)
	documents, err := q.ListAiDocumentKeys(ctx, store.ListAiDocumentKeysParams{WorkspaceID: p.workspaceID, InboxID: &in.ID})
	if err != nil {
		return nil, err
	}
	keys = append(keys, documents...)
	if t, err := inboxTenant(ctx, q, p.workspaceID, in.ID); err != nil {
		return nil, err
	} else if t != nil {
		events.job(SESTenantDeleteArgs{Name: t.Name, Region: t.Region}, nil)
	}
	owned, err := q.ListInboxOwnDomains(ctx, store.ListInboxOwnDomainsParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
	if err != nil {
		return nil, err
	}
	for _, o := range owned {
		releaseCloudflareHostname(events, p.workspaceID, o.CfHostnameID, o.CustomDomain)
		pages = append(pages, o.ID)
	}
	driven, err := slaConversationsOf(ctx, q, p.workspaceID, func(sp store.SlaPolicy) bool { return slices.Contains(sp.InboxIds, in.ID) })
	if err != nil {
		return nil, err
	}
	if err := lockSLAConversations(ctx, q, p.workspaceID, driven); err != nil {
		return nil, err
	}
	convs, err := q.ListInboxConversationIDs(ctx, store.ListInboxConversationIDsParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
	if err != nil {
		return nil, err
	}
	exports, err := forgetConversations(ctx, q, p.workspaceID, convs)
	if err != nil {
		return nil, err
	}
	keys = append(keys, exports...)
	if err := s.scrubSlackInbox(ctx, q, events, p.workspaceID, in.ID); err != nil {
		return nil, err
	}
	unlinked, err := q.UnlinkProductInboxes(ctx, store.UnlinkProductInboxesParams{WorkspaceID: p.workspaceID, ProductInboxID: in.ID, Now: s.now()})
	if err != nil {
		return nil, err
	}
	for _, m := range unlinked {
		body, err := memberInbox(ctx, q, m)
		if err != nil {
			return nil, err
		}
		events.add(realtime.InboxUpdated, &body.Id, nil, body)
	}
	if _, err = q.DeleteInbox(ctx, store.DeleteInboxParams{WorkspaceID: p.workspaceID, ID: in.ID}); err != nil {
		return nil, err
	}
	if err := q.DeleteAssignmentTurns(ctx, store.DeleteAssignmentTurnsParams{WorkspaceID: p.workspaceID, PoolID: in.ID}); err != nil {
		return nil, err
	}
	if err := q.StripInboxFromSLAPolicies(ctx, store.StripInboxFromSLAPoliciesParams{WorkspaceID: p.workspaceID, InboxID: in.ID, Now: s.now()}); err != nil {
		return nil, err
	}
	if err := stripInboxScopes(ctx, q, events, p.workspaceID, in.ID, s.now()); err != nil {
		return nil, err
	}
	if err := s.syncSLAConversations(ctx, q, events, p.workspaceID, driven); err != nil {
		return nil, err
	}
	if err := s.audit(ctx, q, p, oas.AuditInboxDeleted, oas.AuditTargetInbox, in.ID, auditDetails{"name": in.Name}); err != nil {
		return nil, err
	}
	id := in.ID
	events.deleteStored(p.workspaceID, keys)
	events.add(realtime.InboxDeleted, &id, nil, oas.InboxRef{Id: id})
	return pages, nil
}

func (s *Server) RotateInboxIdentitySecret(ctx context.Context, req oas.RotateInboxIdentitySecretRequestObject) (oas.RotateInboxIdentitySecretResponseObject, error) {
	p := principalFrom(ctx)
	if _, meta, err := manageInbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	} else if meta {
		return nil, errInboxGone
	}
	plain, sealed := s.sealIdentitySecret(p.workspaceID, req.InboxId)
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		n, err := q.SetInboxIdentitySecret(ctx, store.SetInboxIdentitySecretParams{
			WorkspaceID: p.workspaceID, ID: req.InboxId, IdentitySecret: sealed, Now: s.now(),
		})
		if err != nil {
			return err
		}
		if n == 0 {
			return errInboxGone
		}
		return s.audit(ctx, q, p, oas.AuditInboxIdentitySecretRotated, oas.AuditTargetInbox, req.InboxId, nil)
	})
	if err != nil {
		return nil, err
	}
	return oas.RotateInboxIdentitySecret200JSONResponse{IdentitySecret: plain}, nil
}

func (s *Server) ListInboxMembers(ctx context.Context, req oas.ListInboxMembersRequestObject) (oas.ListInboxMembersResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := ownedInbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	}
	rows, err := s.st.ListInboxMembers(ctx, store.ListInboxMembersParams{WorkspaceID: p.workspaceID, InboxID: req.InboxId})
	if err != nil {
		return nil, err
	}
	members := make([]oas.Member, len(rows))
	for i, r := range rows {
		members[i] = memberBody(store.GetMemberRow{ID: r.ID, WorkspaceID: r.WorkspaceID, PersonID: r.PersonID, Role: r.Role, Title: r.Title, CreatedAt: r.CreatedAt, Email: r.Email, Name: r.Name})
	}
	if err := s.withPresence(ctx, s.st.Queries, p.workspaceID, members); err != nil {
		return nil, err
	}
	out := oas.ListInboxMembers200JSONResponse{Items: make([]oas.InboxMember, len(rows))}
	for i, m := range members {
		via := oas.InboxAccessTeam
		if rows[i].Direct {
			via = oas.InboxAccessDirect
		}
		out.Items[i] = oas.InboxMember{
			Id: m.Id, PersonId: m.PersonId, Email: m.Email, Name: m.Name, Role: m.Role, Title: m.Title, Availability: m.Availability, Online: m.Online,
			CreatedAt: m.CreatedAt, Via: via, TeamIds: rows[i].TeamIds,
		}
	}
	return out, nil
}

func (s *Server) inboxAndMember(ctx context.Context, p principal, inboxID, memberID uuid.UUID) (store.Inbox, error) {
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: inboxID})
	if store.IsNotFound(err) {
		return in, errInboxGone
	} else if err != nil {
		return in, err
	}
	if _, err := s.st.GetMember(ctx, store.GetMemberParams{WorkspaceID: p.workspaceID, ID: memberID}); store.IsNotFound(err) {
		return in, errMemberGone
	} else if err != nil {
		return in, err
	}
	return in, nil
}

func (s *Server) GrantInboxAccess(ctx context.Context, req oas.GrantInboxAccessRequestObject) (oas.GrantInboxAccessResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	in, err := s.inboxAndMember(ctx, p, req.InboxId, req.MemberId)
	if err != nil {
		return nil, err
	}
	if in.Personal {
		return nil, errPersonalMailbox("only its owner reads a personal mailbox")
	}
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := q.LockInboxAccess(ctx, p.workspaceID); err != nil {
			return err
		}
		changed, err := changeAccess(ctx, q, events, p.workspaceID, []uuid.UUID{req.MemberId}, func() (bool, error) {
			n, err := q.GrantInboxAccess(ctx, store.GrantInboxAccessParams{WorkspaceID: p.workspaceID, InboxID: req.InboxId, MemberID: req.MemberId, Now: s.now()})
			return n > 0, err
		})
		if err != nil || !changed {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditMemberInboxAccessGranted, oas.AuditTargetMember, req.MemberId, auditDetails{"inbox_id": in.ID, "inbox_name": in.Name})
	})
	if store.IsForeignKeyViolation(err) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return oas.GrantInboxAccess204Response{}, nil
}

func (s *Server) RevokeInboxAccess(ctx context.Context, req oas.RevokeInboxAccessRequestObject) (oas.RevokeInboxAccessResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	in, err := s.inboxAndMember(ctx, p, req.InboxId, req.MemberId)
	if err != nil {
		return nil, err
	}
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := q.LockInboxAccess(ctx, p.workspaceID); err != nil {
			return err
		}
		changed, err := changeAccess(ctx, q, events, p.workspaceID, []uuid.UUID{req.MemberId}, func() (bool, error) {
			n, err := q.RevokeInboxAccess(ctx, store.RevokeInboxAccessParams{WorkspaceID: p.workspaceID, InboxID: req.InboxId, MemberID: req.MemberId})
			return n > 0, err
		})
		if err != nil || !changed {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditMemberInboxAccessRevoked, oas.AuditTargetMember, req.MemberId, auditDetails{"inbox_id": in.ID, "inbox_name": in.Name})
	})
	if err != nil {
		return nil, err
	}
	return oas.RevokeInboxAccess204Response{}, nil
}

func accessChanged(events *eventBatch, inboxID, memberID uuid.UUID, granted bool) {
	events.add(realtime.InboxAccessChanged, &inboxID, nil, oas.InboxAccessChange{InboxId: inboxID, MemberId: memberID, Granted: granted})
}
