package api

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"math"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxAttributesBytes = 16 << 10
	maxSetAttributes   = 50

	externalIDToken  = "token"
	externalIDAPI    = "api"
	externalIDImport = "import"
)

var (
	errEmailTaken      = problem(http.StatusConflict, "email_taken", "another contact has this e-mail address")
	errExternalIDTaken = problem(http.StatusConflict, "external_id_taken", "another contact has this external id in the inbox")
)

type contactRow = store.GetContactRow

type contactInput struct {
	name        string
	emails      []string
	externalIDs []oas.ExternalId
	attributes  []byte
	blocked     bool
}

type contactInboxScope struct {
	all    bool
	viewer uuid.UUID
}

var allInboxScope = contactInboxScope{all: true}

func scopeOf(p principal) contactInboxScope {
	return contactInboxScope{all: p.seesAllInboxes(), viewer: p.viewerID()}
}

func (s *Server) contactBodies(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, scope contactInboxScope, rows []contactRow) ([]oas.Contact, error) {
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	emails, err := q.ListContactEmails(ctx, store.ListContactEmailsParams{WorkspaceID: workspaceID, ContactIds: ids})
	if err != nil {
		return nil, err
	}
	externals, err := q.ListContactExternalIDs(ctx, store.ListContactExternalIDsParams{WorkspaceID: workspaceID, ContactIds: ids})
	if err != nil {
		return nil, err
	}
	byEmail := map[uuid.UUID][]oas.Email{}
	for _, e := range emails {
		byEmail[e.ContactID] = append(byEmail[e.ContactID], oas.Email(e.Email))
	}
	suppressions, err := q.ListContactSuppressions(ctx, store.ListContactSuppressionsParams{WorkspaceID: workspaceID, ContactIds: ids})
	if err != nil {
		return nil, err
	}
	byUndeliverable := map[uuid.UUID][]oas.UndeliverableEmail{}
	for _, x := range suppressions {
		u := oas.UndeliverableEmail{Email: oas.Email(x.Email), Reason: oas.UndeliverableEmailReason(x.Reason), CreatedAt: x.CreatedAt}
		if x.Detail != "" {
			d := x.Detail
			u.Detail = &d
		}
		byUndeliverable[x.ContactID] = append(byUndeliverable[x.ContactID], u)
	}
	inboxes, err := q.ListContactInboxes(ctx, store.ListContactInboxesParams{
		WorkspaceID: workspaceID, ContactIds: ids, AllInboxes: scope.all, ViewerID: scope.viewer,
	})
	if err != nil {
		return nil, err
	}
	byInbox := map[uuid.UUID][]oas.ContactInbox{}
	for _, x := range inboxes {
		byInbox[x.ContactID] = append(byInbox[x.ContactID], oas.ContactInbox{Id: x.InboxID, Name: x.Name})
	}
	tags, err := q.ListTagsOfContacts(ctx, store.ListTagsOfContactsParams{WorkspaceID: workspaceID, ContactIds: ids})
	if err != nil {
		return nil, err
	}
	byTag := map[uuid.UUID][]uuid.UUID{}
	for _, x := range tags {
		byTag[x.ContactID] = append(byTag[x.ContactID], x.TagID)
	}
	infos, err := q.ListContactClientInfo(ctx, store.ListContactClientInfoParams{WorkspaceID: workspaceID, ContactIds: ids})
	if err != nil {
		return nil, err
	}
	byInfo := map[uuid.UUID]store.ListContactClientInfoRow{}
	for _, x := range infos {
		byInfo[x.ID] = x
	}
	byExternal := map[uuid.UUID][]oas.ExternalId{}
	for _, x := range externals {
		byExternal[x.ContactID] = append(byExternal[x.ContactID], oas.ExternalId{InboxId: x.InboxID, ExternalId: x.ExternalID, Verified: new(x.Source == externalIDToken)})
	}
	out := make([]oas.Contact, len(rows))
	for i, r := range rows {
		c := oas.Contact{
			Id: r.ID, Name: r.Name, Blocked: r.Blocked, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
			Emails: byEmail[r.ID], ExternalIds: byExternal[r.ID], Attributes: oas.Attributes{},
			Undeliverable: byUndeliverable[r.ID], Locale: r.Locale, TagIds: byTag[r.ID],
		}
		if c.TagIds == nil {
			c.TagIds = []uuid.UUID{}
		}
		if c.Undeliverable == nil {
			c.Undeliverable = []oas.UndeliverableEmail{}
		}
		c.Inboxes = byInbox[r.ID]
		if c.Inboxes == nil {
			c.Inboxes = []oas.ContactInbox{}
		}
		if c.Emails == nil {
			c.Emails = []oas.Email{}
		}
		if c.ExternalIds == nil {
			c.ExternalIds = []oas.ExternalId{}
		}
		_ = json.Unmarshal(r.Attributes, &c.Attributes)
		if x, ok := byInfo[r.ID]; ok {
			c.ClientInfo, c.ClientInfoAt = decodeClientInfo(x.ClientInfo, x.ClientInfoAt)
		}
		out[i] = c
	}
	return out, nil
}

func (s *Server) contactBody(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, scope contactInboxScope, r contactRow) (oas.Contact, error) {
	out, err := s.contactBodies(ctx, q, workspaceID, scope, []contactRow{r})
	if err != nil {
		return oas.Contact{}, err
	}
	return out[0], nil
}

// contactBodyAndEvent adds the full contact.updated event and returns the body the caller may see.
func (s *Server) contactBodyAndEvent(ctx context.Context, q *store.Queries, p principal, events *eventBatch, r contactRow) (oas.Contact, error) {
	full, err := s.contactBody(ctx, q, p.workspaceID, allInboxScope, r)
	if err != nil {
		return oas.Contact{}, err
	}
	events.add(realtime.ContactUpdated, nil, nil, full)
	allowed, err := agentInboxes(ctx, q, p)
	if err != nil || allowed == nil {
		return full, err
	}
	mine := full
	mine.Inboxes = slices.DeleteFunc(slices.Clone(full.Inboxes), func(x oas.ContactInbox) bool { return !allowed[x.Id] })
	return mine, nil
}

func contactEmails(in []oas.Email) ([]string, error) {
	if len(in) > 20 {
		return nil, errValidation("at most 20 emails")
	}
	seen := map[string]bool{}
	var out []string
	for _, e := range in {
		n, err := normalizeEmail(e)
		if err != nil {
			return nil, err
		}
		if !seen[n] {
			seen[n] = true
			out = append(out, n)
		}
	}
	return out, nil
}

func contactExternalIDs(in []oas.ExternalId) ([]oas.ExternalId, error) {
	if len(in) > 20 {
		return nil, errValidation("at most 20 external_ids")
	}
	type key struct {
		inbox uuid.UUID
		id    string
	}
	seen := map[key]bool{}
	var out []oas.ExternalId
	for _, x := range in {
		id, err := trimmed(x.ExternalId, 1, 200, "external_id")
		if err != nil {
			return nil, err
		}
		k := key{x.InboxId, id}
		if !seen[k] {
			seen[k] = true
			out = append(out, oas.ExternalId{InboxId: x.InboxId, ExternalId: id})
		}
	}
	return out, nil
}

func contactAttributes(a *oas.Attributes) ([]byte, error) {
	if a == nil || *a == nil {
		return []byte("{}"), nil
	}
	b := mustJSON(*a)
	if len(b) > maxAttributesBytes {
		return nil, errValidation("attributes must be at most 16 KiB")
	}
	return b, nil
}

func mergeAttributes(stored []byte, set map[string]any) ([]byte, error) {
	if len(set) > maxSetAttributes {
		return nil, errValidation("set_attributes takes at most 50 keys")
	}
	merged := map[string]json.RawMessage{}
	if err := json.Unmarshal(stored, &merged); err != nil {
		return nil, err
	}
	for k, v := range set {
		if !attributeName.MatchString(k) {
			return nil, errValidation("set_attributes keys are letters, digits, _, . or -, at most 64")
		}
		if v == nil {
			delete(merged, k)
		} else {
			merged[k] = mustJSON(v)
		}
	}
	b := mustJSON(merged)
	if len(b) > maxAttributesBytes {
		return nil, errValidation("attributes must be at most 16 KiB")
	}
	return b, nil
}

// visibleContact refuses an agent a contact that has conversations or external ids only in inboxes
// the agent cannot access. A contact with neither is visible to the agent who created it. A contact
// known only from personal mailboxes the caller does not read is refused to everyone.
func visibleContact(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) error {
	if p.seesAllInboxes() {
		if p.auto {
			return nil
		}
		hidden, err := q.ContactPersonalOnly(ctx, store.ContactPersonalOnlyParams{WorkspaceID: p.workspaceID, ContactID: id, ViewerID: p.viewerID()})
		if err != nil {
			return err
		}
		if hidden {
			return errContactGone
		}
		return nil
	}
	ok, err := q.ContactVisibleToViewer(ctx, store.ContactVisibleToViewerParams{WorkspaceID: p.workspaceID, ViewerID: p.viewerID(), CreatorID: p.sightCreator(), ContactID: id})
	if err != nil {
		return err
	}
	if !ok {
		return errContactGone
	}
	return nil
}

var prefixWordCut = regexp.MustCompile(`[^\p{L}\p{N}@._+-]+`)

// prefixQuery matches every word of q, the last one as a prefix, so a recipient field finds
// "alice@example.com" from "ali".
func prefixQuery(q *string) *string {
	if q == nil {
		return nil
	}
	var terms []string
	for _, w := range strings.Fields(strings.NewReplacer("İ", "i", "ı", "i").Replace(strings.ToLower(*q))) {
		if w = prefixWordCut.ReplaceAllString(w, ""); w != "" {
			terms = append(terms, "'"+w+"'")
		}
	}
	if len(terms) == 0 {
		return nil
	}
	terms[len(terms)-1] += ":*"
	v := strings.Join(terms, " & ")
	return &v
}

// agentInboxes is the set of inboxes an agent can access, nil for principals that see all.
func agentInboxes(ctx context.Context, q *store.Queries, p principal) (map[uuid.UUID]bool, error) {
	if p.seesAllInboxes() {
		return nil, nil
	}
	ids, err := q.ListViewerInboxIDs(ctx, store.ListViewerInboxIDsParams{WorkspaceID: p.workspaceID, ViewerID: p.viewerID()})
	out := make(map[uuid.UUID]bool, len(ids))
	for _, id := range ids {
		out[id] = true
	}
	return out, err
}

var errExternalIDInbox = errValidation("external_ids names an inbox that does not exist")

// limitAgentKeys checks an agent's contact write: external ids only in inboxes the agent can
// access, keeping the contact's ids in other inboxes, and e-mails only on a contact that appears
// in no other inbox.
func limitAgentKeys(ctx context.Context, q *store.Queries, p principal, contactID *uuid.UUID, in *contactInput, setEmails, setExternal bool) error {
	allowed, err := agentInboxes(ctx, q, p)
	if err != nil || allowed == nil {
		return err
	}
	for _, x := range in.externalIDs {
		if !allowed[x.InboxId] {
			return errExternalIDInbox
		}
	}
	if contactID == nil {
		return nil
	}
	if setEmails {
		inboxes, err := q.ContactInboxIDs(ctx, store.ContactInboxIDsParams{WorkspaceID: p.workspaceID, ContactID: *contactID})
		if err != nil {
			return err
		}
		for _, id := range inboxes {
			if !allowed[id] {
				return problem(http.StatusForbidden, "forbidden", "the contact also writes to an inbox you cannot access; ask an admin to change its e-mail addresses")
			}
		}
	}
	if setExternal {
		cur, err := q.ListContactExternalIDs(ctx, store.ListContactExternalIDsParams{WorkspaceID: p.workspaceID, ContactIds: []uuid.UUID{*contactID}})
		if err != nil {
			return err
		}
		for _, x := range cur {
			if !allowed[x.InboxID] {
				in.externalIDs = append(in.externalIDs, oas.ExternalId{InboxId: x.InboxID, ExternalId: x.ExternalID})
			}
		}
	}
	return nil
}

func (s *Server) writeContactKeys(ctx context.Context, q *store.Queries, events *eventBatch, workspaceID, contactID uuid.UUID, in contactInput, setEmails, setExternal, trigger bool) error {
	if setEmails {
		if err := q.DeleteContactEmails(ctx, store.DeleteContactEmailsParams{WorkspaceID: workspaceID, ContactID: contactID}); err != nil {
			return err
		}
		for i, e := range in.emails {
			err := q.AddContactEmail(ctx, store.AddContactEmailParams{WorkspaceID: workspaceID, ContactID: contactID, Email: e, Position: int32(i)})
			if store.IsUniqueViolation(err) {
				return errEmailTaken
			}
			if err != nil {
				return err
			}
		}
	}
	if setExternal {
		old, err := q.ListContactExternalIDs(ctx, store.ListContactExternalIDsParams{WorkspaceID: workspaceID, ContactIds: []uuid.UUID{contactID}})
		if err != nil {
			return err
		}
		if err := q.DeleteContactExternalIDs(ctx, store.DeleteContactExternalIDsParams{WorkspaceID: workspaceID, ContactID: contactID}); err != nil {
			return err
		}
		now := s.now()
		var identified []uuid.UUID
		for _, x := range in.externalIDs {
			at := &now
			known := false
			source := externalIDAPI
			for _, o := range old {
				if o.InboxID == x.InboxId && (!known || o.CreatedAt == nil || (at != nil && o.CreatedAt.Before(*at))) {
					known, at = true, o.CreatedAt
				}
				if o.InboxID == x.InboxId && o.ExternalID == x.ExternalId {
					source = o.Source
				}
			}
			if trigger && !known && !slices.Contains(identified, x.InboxId) {
				identified = append(identified, x.InboxId)
			}
			err := q.AddContactExternalID(ctx, store.AddContactExternalIDParams{WorkspaceID: workspaceID, InboxID: x.InboxId, ExternalID: x.ExternalId, ContactID: contactID, CreatedAt: at, Source: source})
			if store.IsUniqueViolation(err) {
				return errExternalIDTaken
			}
			if store.IsForeignKeyViolation(err) {
				return errExternalIDInbox
			}
			if err != nil {
				return err
			}
		}
		for _, inboxID := range identified {
			if err := s.triggerContact(ctx, q, events, workspaceID, inboxID, contactID, triggerIdentified, now); err != nil {
				return err
			}
		}
	}
	return q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: workspaceID, ID: contactID})
}

const (
	attributeFilterPrefix = "attribute."
	maxAttributeFilters   = 10
	contactCountTimeout   = time.Second
)

type attributeFilterKeyCtx struct{}

// withAttributeFilter hands attribute filters to ListContacts from callers that have no query
// string, such as MCP.
func withAttributeFilter(ctx context.Context, pairs map[string]string) context.Context {
	m := map[string][]string{}
	for k, v := range pairs {
		m[k] = []string{v}
	}
	return context.WithValue(ctx, attributeFilterKeyCtx{}, m)
}

func attributeFilterPairs(ctx context.Context) map[string][]string {
	if m, ok := ctx.Value(attributeFilterKeyCtx{}).(map[string][]string); ok {
		return m
	}
	r := requestFrom(ctx)
	if r == nil {
		return nil
	}
	out := map[string][]string{}
	for k, v := range r.URL.Query() {
		if key, ok := strings.CutPrefix(k, attributeFilterPrefix); ok {
			out[key] = v
		}
	}
	return out
}

// attributeFilter turns attribute.<key>=<value> pairs into a jsonb array of objects the list
// matches with @> ANY, so the GIN index serves it: a contact field's key as its type, any other as
// text and, where the text reads as one, as a number or boolean too.
func attributeFilter(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, pairs map[string][]string) ([]byte, error) {
	if len(pairs) == 0 {
		return nil, nil
	}
	if len(pairs) > maxAttributeFilters {
		return nil, onParam(attributeFilterPrefix, errValidation("at most 10 attribute filters"))
	}
	defs, err := contactFieldDefs(ctx, q, workspaceID)
	if err != nil {
		return nil, err
	}
	byKey := fieldsByKey(defs)
	out := []map[string]any{{}}
	for _, k := range slices.Sorted(maps.Keys(pairs)) {
		param := attributeFilterPrefix + k
		bad := func(detail string) error {
			e := errValidation(detail)
			e.Field = param
			return onParam(param, e)
		}
		if !attributeName.MatchString(k) {
			return nil, bad(param + " is not an attribute key: letters, digits, _, . or -, at most 64")
		}
		if len(pairs[k]) != 1 {
			return nil, bad(param + " may be given once")
		}
		v := pairs[k][0]
		if len([]rune(v)) > 1000 {
			return nil, bad(param + " must be at most 1000 characters")
		}
		if f, ok := byKey[k]; ok {
			typed, ok := fieldFromText(f, v)
			if !ok {
				return nil, bad(fieldValueDetail(f))
			}
			out = withAttributeValues(out, k, typed)
			continue
		}
		out = withAttributeValues(out, k, attributeTextForms(v)...)
	}
	return mustJSON(out), nil
}

func attributeTextForms(v string) []any {
	forms := []any{v}
	if n, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && !math.IsInf(n, 0) && !math.IsNaN(n) {
		forms = append(forms, n)
	}
	if v == "true" || v == "false" {
		forms = append(forms, v == "true")
	}
	return forms
}

func withAttributeValues(objs []map[string]any, key string, values ...any) []map[string]any {
	out := make([]map[string]any, 0, len(objs)*len(values))
	for _, o := range objs {
		for _, v := range values {
			n := maps.Clone(o)
			n[key] = v
			out = append(out, n)
		}
	}
	return out
}

// contactFilter turns the contact list's parameters into its query for p; errors name the
// parameter, so a saved view can report it.
func (s *Server) contactFilter(ctx context.Context, q *store.Queries, p principal, prm oas.ListContactsParams, attrs map[string][]string) (store.ListContactsParams, error) {
	var none store.ListContactsParams
	text, err := searchQuery(prm.Q)
	if err != nil {
		return none, onParam("q", err)
	}
	if prm.Kind != nil && !prm.Kind.Valid() {
		return none, onParam("kind", errValidation("kind must be known or visitor"))
	}
	if prm.Sort != nil && !prm.Sort.Valid() {
		return none, onParam("sort", errValidation("sort must be created or last_seen"))
	}
	if prm.InboxId != nil {
		if _, err := visibleInbox(ctx, q, p, *prm.InboxId); err != nil {
			return none, onParam("inbox_id", err)
		}
	}
	productInboxes, err := productInboxIDs(ctx, q, p, prm.ProductInboxId)
	if err != nil {
		return none, onParam("product_inbox_id", err)
	}
	attributes, err := attributeFilter(ctx, q, p.workspaceID, attrs)
	if err != nil {
		return none, err
	}
	tags, err := contactTagFilter(prm.TagId)
	if err != nil {
		return none, err
	}
	var viewer *uuid.UUID
	if !p.seesAllInboxes() {
		id := p.viewerID()
		viewer = &id
	}
	return store.ListContactsParams{
		WorkspaceID: p.workspaceID, ViewerID: viewer, Q: text, Prefix: prefixQuery(text), Kind: (*string)(prm.Kind), HasOpen: prm.HasOpen,
		InboxID: prm.InboxId, InboxIds: productInboxes, PersonalViewerID: p.viewerID(), CreatorID: p.sightCreator(), Attributes: attributes,
		Blocked: prm.Blocked, Undeliverable: prm.Undeliverable, TagIds: tags,
	}, nil
}

func plainParamError(err error) error {
	var bad *listFilterError
	if errors.As(err, &bad) {
		return bad.err
	}
	return err
}

func (s *Server) ListContacts(ctx context.Context, req oas.ListContactsRequestObject) (oas.ListContactsResponseObject, error) {
	p := principalFrom(ctx)
	prm := req.Params
	lim, err := pageSize(prm.Limit)
	if err != nil {
		return nil, err
	}
	at, id, err := decodeCursor(prm.Cursor)
	if err != nil {
		return nil, err
	}
	arg, err := s.contactFilter(ctx, s.st.Queries, p, prm, attributeFilterPairs(ctx))
	if err != nil {
		return nil, plainParamError(err)
	}
	arg.CursorAt, arg.CursorID, arg.Lim = at, id, lim+1
	var (
		rows []contactRow
		pos  []time.Time
	)
	if prm.Sort != nil && *prm.Sort == oas.ListContactsParamsSortLastSeen {
		found, err := s.st.ListContactsByActivity(ctx, store.ListContactsByActivityParams(arg))
		if err != nil {
			return nil, err
		}
		for _, r := range found {
			rows = append(rows, contactRow{ID: r.ID, WorkspaceID: r.WorkspaceID, Name: r.Name, Attributes: r.Attributes, Blocked: r.Blocked,
				CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, Locale: r.Locale, TypedEmail: r.TypedEmail})
			pos = append(pos, r.ActiveAt)
		}
	} else {
		found, err := s.st.ListContacts(ctx, arg)
		if err != nil {
			return nil, err
		}
		for _, r := range found {
			rows = append(rows, contactRow(r))
			pos = append(pos, r.CreatedAt)
		}
	}
	var next *string
	if len(rows) > int(lim) {
		rows = rows[:lim]
		c := encodeCursor(pos[lim-1], rows[lim-1].ID)
		next = &c
	}
	items, err := s.contactBodies(ctx, s.st.Queries, p.workspaceID, scopeOf(p), rows)
	if err != nil {
		return nil, err
	}
	if err := s.withActivity(ctx, p, items); err != nil {
		return nil, err
	}
	if err := s.withListIDs(ctx, p, items); err != nil {
		return nil, err
	}
	online, err := s.onlineContacts(ctx, p.workspaceID, items)
	if err != nil {
		return nil, err
	}
	out := make([]oas.ContactListItem, len(items))
	for i, c := range items {
		out[i] = listItemOf(c, online[c.Id])
	}
	return oas.ListContacts200JSONResponse{Items: out, NextCursor: next}, nil
}

func (s *Server) onlineContacts(ctx context.Context, ws uuid.UUID, items []oas.Contact) (map[uuid.UUID]bool, error) {
	ids := make([]uuid.UUID, len(items))
	for i, c := range items {
		ids[i] = c.Id
	}
	connected, err := s.st.ListConnectedContacts(ctx, store.ListConnectedContactsParams{WorkspaceID: ws, Ids: ids, FreshAfter: s.now().Add(-presenceFresh)})
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]bool, len(connected))
	for _, id := range connected {
		out[id] = true
	}
	return out, nil
}

func listItemOf(c oas.Contact, online bool) oas.ContactListItem {
	return oas.ContactListItem{
		Activity: c.Activity, Attributes: c.Attributes, Blocked: c.Blocked, ClientInfo: c.ClientInfo, ClientInfoAt: c.ClientInfoAt,
		CreatedAt: c.CreatedAt, Emails: c.Emails, ExternalIds: c.ExternalIds, Id: c.Id, Inboxes: c.Inboxes, ListIds: c.ListIds,
		Locale: c.Locale, Name: c.Name, Online: online, TagIds: c.TagIds, Undeliverable: c.Undeliverable, UpdatedAt: c.UpdatedAt,
	}
}

func contactOfListItem(c oas.ContactListItem) oas.Contact {
	return oas.Contact{
		Activity: c.Activity, Attributes: c.Attributes, Blocked: c.Blocked, ClientInfo: c.ClientInfo, ClientInfoAt: c.ClientInfoAt,
		CreatedAt: c.CreatedAt, Emails: c.Emails, ExternalIds: c.ExternalIds, Id: c.Id, Inboxes: c.Inboxes, ListIds: c.ListIds,
		Locale: c.Locale, Name: c.Name, TagIds: c.TagIds, Undeliverable: c.Undeliverable, UpdatedAt: c.UpdatedAt,
	}
}

func (s *Server) GetContactCounts(ctx context.Context, req oas.GetContactCountsRequestObject) (oas.GetContactCountsResponseObject, error) {
	p := principalFrom(ctx)
	prm := oas.ListContactsParams{Q: req.Params.Q, InboxId: req.Params.InboxId, ProductInboxId: req.Params.ProductInboxId,
		Blocked: req.Params.Blocked, Undeliverable: req.Params.Undeliverable, TagId: req.Params.TagId}
	arg, err := s.contactFilter(ctx, s.st.Queries, p, prm, attributeFilterPairs(ctx))
	if err != nil {
		return nil, plainParamError(err)
	}
	arg.Lim = math.MaxInt32
	known, visitor, open := string(oas.Known), string(oas.Visitor), true
	variants := []store.ListContactsParams{arg, arg, arg, arg}
	variants[1].Kind, variants[2].Kind, variants[3].HasOpen = &known, &visitor, &open
	var out oas.ContactCounts
	targets := []**int64{&out.Total, &out.Known, &out.Visitor, &out.HasOpen}
	errs := make([]error, len(variants))
	var wg sync.WaitGroup
	for i := range variants {
		wg.Go(func() {
			n, timedOut, err := s.st.CountListContactsWithin(ctx, variants[i], contactCountTimeout)
			if err != nil {
				errs[i] = err
				return
			}
			if !timedOut {
				*targets[i] = &n
			}
		})
	}
	wg.Wait()
	if err := errors.Join(errs...); err != nil {
		return nil, err
	}
	if out.Total == nil || out.Known == nil || out.Visitor == nil || out.HasOpen == nil {
		out.CountUnavailable = new(true)
	}
	return oas.GetContactCounts200JSONResponse(out), nil
}

// withListIDs adds the lists each contact is subscribed or pending on, for callers who may read
// lists, among the lists of inboxes they see.
func (s *Server) withListIDs(ctx context.Context, p principal, items []oas.Contact) error {
	if requireScope(p, oas.ListsRead) != nil || len(items) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(items))
	for i, c := range items {
		ids[i] = c.Id
	}
	rows, err := s.st.ListContactListIDs(ctx, store.ListContactListIDsParams{
		WorkspaceID: p.workspaceID, ContactIds: ids, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), ViewerMemberID: p.memberRef(),
	})
	if err != nil {
		return err
	}
	byContact := map[uuid.UUID][]uuid.UUID{}
	for _, r := range rows {
		byContact[r.ContactID] = append(byContact[r.ContactID], r.ListID)
	}
	for i := range items {
		l := byContact[items[i].Id]
		if l == nil {
			l = []uuid.UUID{}
		}
		items[i].ListIds = &l
	}
	return nil
}

// withActivity adds what the caller may know of each contact's conversations and when the contact
// was last active.
func (s *Server) withActivity(ctx context.Context, p principal, items []oas.Contact) error {
	ids := make([]uuid.UUID, len(items))
	for i, c := range items {
		ids[i] = c.Id
	}
	rows, err := s.st.ListContactActivity(ctx, store.ListContactActivityParams{
		WorkspaceID: p.workspaceID, Ids: ids, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(), ViewerMemberID: p.memberRef(),
	})
	if err != nil {
		return err
	}
	byID := make(map[uuid.UUID]store.ListContactActivityRow, len(rows))
	for _, r := range rows {
		byID[r.ID] = r
	}
	for i := range items {
		r := byID[items[i].Id]
		a := &oas.ContactActivity{LastSeenAt: r.LastActiveAt, Conversations: r.Conversations, OpenConversations: r.OpenConversations}
		if r.Conversations > 0 {
			a.LastConversationAt = &r.LastConversationAt
		}
		items[i].Activity = a
	}
	return nil
}

func (s *Server) GetContactSummary(ctx context.Context, req oas.GetContactSummaryRequestObject) (oas.GetContactSummaryResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: p.workspaceID, ID: req.ContactId}); store.IsNotFound(err) {
		return nil, errContactGone
	} else if err != nil {
		return nil, err
	}
	if err := visibleContact(ctx, s.st.Queries, p, req.ContactId); err != nil {
		return nil, err
	}
	firsts, err := s.st.ContactFirstReplies(ctx, store.ContactFirstRepliesParams{
		WorkspaceID: p.workspaceID, ContactID: req.ContactId, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(),
	})
	if err != nil {
		return nil, err
	}
	ratings, err := s.st.ContactRatings(ctx, store.ContactRatingsParams{
		WorkspaceID: p.workspaceID, ContactID: req.ContactId, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(),
	})
	if err != nil {
		return nil, err
	}
	out := oas.GetContactSummary200JSONResponse{FirstReplies: int64(len(firsts))}
	if len(firsts) > 0 {
		rows := make([]store.StatsFirstRepliesRow, len(firsts))
		for i, f := range firsts {
			rows[i] = store.StatsFirstRepliesRow(f)
		}
		out.MedianFirstReplySeconds = new(medianSeconds(rows))
	}
	for _, r := range ratings {
		if r.Rating == string(oas.Good) {
			out.Ratings.Good = r.N
		} else {
			out.Ratings.Bad = r.N
		}
	}
	return out, nil
}

func (s *Server) CreateContact(ctx context.Context, req oas.CreateContactRequestObject) (oas.CreateContactResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	var in contactInput
	var err error
	if b.Name != nil {
		if in.name, err = trimmed(*b.Name, 0, 200, "name"); err != nil {
			return nil, err
		}
	}
	if b.Emails != nil {
		if in.emails, err = contactEmails(*b.Emails); err != nil {
			return nil, err
		}
	}
	if b.ExternalIds != nil {
		if in.externalIDs, err = contactExternalIDs(*b.ExternalIds); err != nil {
			return nil, err
		}
	}
	if in.attributes, err = contactAttributes(b.Attributes); err != nil {
		return nil, err
	}
	if b.Attributes != nil {
		if err := checkContactFields(ctx, s.st.Queries, p.workspaceID, *b.Attributes); err != nil {
			return nil, err
		}
	}
	in.blocked = b.Blocked != nil && *b.Blocked
	tags, err := contactTagIDs(b.TagIds)
	if err != nil {
		return nil, err
	}
	var out oas.Contact
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := limitAgentKeys(ctx, q, p, nil, &in, true, true); err != nil {
			return err
		}
		r, err := q.CreateContact(ctx, store.CreateContactParams{
			ID: newID(), WorkspaceID: p.workspaceID, Name: in.name, Attributes: in.attributes, Blocked: in.blocked, CreatedBy: p.creator(), Now: s.now(),
		})
		if err != nil {
			return err
		}
		if len(tags) > 0 {
			if err := setContactTags(ctx, q, p.workspaceID, r.ID, tags); err != nil {
				return err
			}
		}
		if err := s.writeContactKeys(ctx, q, events, p.workspaceID, r.ID, in, true, true, !boolOr(b.SkipTriggers, false)); err != nil {
			return err
		}
		if !boolOr(b.SkipTriggers, false) {
			if err := s.attributesWritten(ctx, q, events, p.workspaceID, r.ID, nil, nil, r.Attributes); err != nil {
				return err
			}
		}
		out, err = s.contactBody(ctx, q, p.workspaceID, scopeOf(p), contactRow(r))
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateContact201JSONResponse(out), nil
}

func (s *Server) GetContact(ctx context.Context, req oas.GetContactRequestObject) (oas.GetContactResponseObject, error) {
	p := principalFrom(ctx)
	r, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: p.workspaceID, ID: req.ContactId})
	if store.IsNotFound(err) {
		return nil, errContactGone
	}
	if err != nil {
		return nil, err
	}
	if err := visibleContact(ctx, s.st.Queries, p, r.ID); err != nil {
		return nil, err
	}
	out, err := s.contactBody(ctx, s.st.Queries, p.workspaceID, scopeOf(p), r)
	if err != nil {
		return nil, err
	}
	items := []oas.Contact{out}
	if err := s.withActivity(ctx, p, items); err != nil {
		return nil, err
	}
	if err := s.withListIDs(ctx, p, items); err != nil {
		return nil, err
	}
	return oas.GetContact200JSONResponse(items[0]), nil
}

func (s *Server) LookupContact(ctx context.Context, req oas.LookupContactRequestObject) (oas.LookupContactResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := visibleInbox(ctx, s.st.Queries, p, req.Params.InboxId); err != nil {
		return nil, err
	}
	id, err := s.st.GetContactIDByExternalID(ctx, store.GetContactIDByExternalIDParams{
		WorkspaceID: p.workspaceID, InboxID: req.Params.InboxId, ExternalID: req.Params.ExternalId,
	})
	if store.IsNotFound(err) {
		return nil, errContactGone
	}
	if err != nil {
		return nil, err
	}
	r, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: p.workspaceID, ID: id})
	if err != nil {
		return nil, err
	}
	out, err := s.contactBody(ctx, s.st.Queries, p.workspaceID, scopeOf(p), r)
	if err != nil {
		return nil, err
	}
	return oas.LookupContact200JSONResponse(out), nil
}

func (s *Server) UpdateContact(ctx context.Context, req oas.UpdateContactRequestObject) (oas.UpdateContactResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	var out oas.Contact
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: p.workspaceID, ID: req.ContactId})
		if store.IsNotFound(err) {
			return errContactGone
		}
		if err != nil {
			return err
		}
		if err := visibleContact(ctx, q, p, cur.ID); err != nil {
			return err
		}
		in := contactInput{name: cur.Name, attributes: cur.Attributes, blocked: cur.Blocked}
		if b.Name != nil {
			if in.name, err = trimmed(*b.Name, 0, 200, "name"); err != nil {
				return err
			}
		}
		if b.Emails != nil {
			if in.emails, err = contactEmails(*b.Emails); err != nil {
				return err
			}
		}
		if b.ExternalIds != nil {
			if in.externalIDs, err = contactExternalIDs(*b.ExternalIds); err != nil {
				return err
			}
		}
		if b.Attributes != nil {
			if in.attributes, err = contactAttributes(b.Attributes); err != nil {
				return err
			}
			if err := checkContactFields(ctx, q, p.workspaceID, *b.Attributes); err != nil {
				return err
			}
		}
		if b.SetAttributes != nil {
			if b.Attributes != nil {
				return errValidation("send attributes or set_attributes, not both")
			}
			if in.attributes, err = mergeAttributes(cur.Attributes, *b.SetAttributes); err != nil {
				return err
			}
			if err := checkContactFields(ctx, q, p.workspaceID, *b.SetAttributes); err != nil {
				return err
			}
		}
		if b.Blocked != nil {
			in.blocked = *b.Blocked
		}
		if err := limitAgentKeys(ctx, q, p, &cur.ID, &in, b.Emails != nil, b.ExternalIds != nil); err != nil {
			return err
		}
		if b.TagIds != nil {
			tags, err := contactTagIDs(b.TagIds)
			if err != nil {
				return err
			}
			if err := setContactTags(ctx, q, p.workspaceID, cur.ID, tags); err != nil {
				return err
			}
		}
		if b.ClearUndeliverable != nil {
			addrs, err := contactEmails(*b.ClearUndeliverable)
			if err != nil {
				return err
			}
			own, err := q.ListContactEmails(ctx, store.ListContactEmailsParams{WorkspaceID: p.workspaceID, ContactIds: []uuid.UUID{cur.ID}})
			if err != nil {
				return err
			}
			for _, e := range addrs {
				if !slices.ContainsFunc(own, func(o store.ListContactEmailsRow) bool { return o.Email == e }) {
					return errValidation("clear_undeliverable names an address the contact does not have")
				}
				if err := q.ClearSuppression(ctx, store.ClearSuppressionParams{WorkspaceID: p.workspaceID, Email: e}); err != nil {
					return err
				}
			}
		}
		r, err := q.UpdateContact(ctx, store.UpdateContactParams{
			WorkspaceID: p.workspaceID, ID: cur.ID, Name: in.name, Attributes: in.attributes, Blocked: in.blocked, Now: s.now(),
		})
		if err != nil {
			return err
		}
		if err := s.writeContactKeys(ctx, q, events, p.workspaceID, cur.ID, in, b.Emails != nil, b.ExternalIds != nil, !boolOr(b.SkipTriggers, false)); err != nil {
			return err
		}
		if (b.Attributes != nil || b.SetAttributes != nil) && !boolOr(b.SkipTriggers, false) {
			if err := s.attributesWritten(ctx, q, events, p.workspaceID, cur.ID, nil, cur.Attributes, r.Attributes); err != nil {
				return err
			}
		}
		if out, err = s.contactBodyAndEvent(ctx, q, p, events, contactRow(r)); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateContact200JSONResponse(out), nil
}

func (s *Server) DeleteContact(ctx context.Context, req oas.DeleteContactRequestObject) (oas.DeleteContactResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	if err := s.deleteContact(ctx, p, req.ContactId); err != nil {
		return nil, err
	}
	return oas.DeleteContact204Response{}, nil
}

// deleteContact deletes the contact with everything that cascades from it, and keeps their
// external ids for the contact.deleted webhook.
func (s *Server) deleteContact(ctx context.Context, p principal, id uuid.UUID) error {
	var keys []string
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if _, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: p.workspaceID, ID: id}); store.IsNotFound(err) {
			return errContactGone
		} else if err != nil {
			return err
		}
		var err error
		if keys, err = q.ListContactStorageKeys(ctx, store.ListContactStorageKeysParams{WorkspaceID: p.workspaceID, ContactID: id}); err != nil {
			return err
		}
		raw, err := q.ListContactRawKeys(ctx, store.ListContactRawKeysParams{WorkspaceID: p.workspaceID, ContactID: id})
		if err != nil {
			return err
		}
		keys = append(keys, raw...)
		externals, err := q.ListContactExternalIDs(ctx, store.ListContactExternalIDsParams{WorkspaceID: p.workspaceID, ContactIds: []uuid.UUID{id}})
		if err != nil {
			return err
		}
		inboxes, err := q.ContactInboxIDs(ctx, store.ContactInboxIDsParams{WorkspaceID: p.workspaceID, ContactID: id})
		if err != nil {
			return err
		}
		snap := &deletedContact{Contact: oas.WebhookDeletedContact{Id: id, ExternalIds: []oas.ExternalId{}}, Inboxes: inboxes}
		for _, x := range externals {
			snap.Contact.ExternalIds = append(snap.Contact.ExternalIds, oas.ExternalId{InboxId: x.InboxID, ExternalId: x.ExternalID})
		}
		convs, err := q.ListContactConversationIDsAll(ctx, store.ListContactConversationIDsAllParams{WorkspaceID: p.workspaceID, ContactID: id})
		if err != nil {
			return err
		}
		exports, err := forgetConversations(ctx, q, p.workspaceID, convs)
		if err != nil {
			return err
		}
		keys = append(keys, exports...)
		joined, err := q.ListOthersConversationIDsWithMessagesOf(ctx, store.ListOthersConversationIDsWithMessagesOfParams{WorkspaceID: p.workspaceID, ContactID: id})
		if err != nil {
			return err
		}
		if exports, err = dropConversationDataExports(ctx, q, p.workspaceID, joined); err != nil {
			return err
		}
		keys = append(keys, exports...)
		if err := dropContactDataExports(ctx, q, events, p.workspaceID, id); err != nil {
			return err
		}
		if exports, err = dropConversationExports(ctx, q, p.workspaceID); err != nil {
			return err
		}
		keys = append(keys, exports...)
		if err := forgetContact(ctx, q, p.workspaceID, id, false); err != nil {
			return err
		}
		if err := s.rememberContactObjections(ctx, q, p.workspaceID, id); err != nil {
			return err
		}
		if err := deleteContactAnalytics(ctx, q, p.workspaceID, id); err != nil {
			return err
		}
		if err := forgetContactAddresses(ctx, q, p.workspaceID, id); err != nil {
			return err
		}
		if err := s.scrubSlackContact(ctx, q, events, p.workspaceID, id); err != nil {
			return err
		}
		if _, err = q.DeleteContact(ctx, store.DeleteContactParams{WorkspaceID: p.workspaceID, ID: id}); err != nil {
			return err
		}
		if err := s.audit(ctx, q, p, oas.AuditContactDeleted, oas.AuditTargetContact, id, nil); err != nil {
			return err
		}
		events.deleteStored(p.workspaceID, keys)
		events.add(realtime.ContactDeleted, nil, nil, oas.ContactRef{Id: id})
		events.items[len(events.items)-1].deleted = snap
		return nil
	})
	return err
}

func (s *Server) MergeContact(ctx context.Context, req oas.MergeContactRequestObject) (oas.MergeContactResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	to, from := req.ContactId, req.Body.SourceId
	if to == from {
		return nil, errValidation("source_id must be another contact")
	}
	prefer, err := mergePreferences(req.Body.Prefer)
	if err != nil {
		return nil, err
	}
	var out oas.Contact
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := lockSpamSenders(ctx, q, p.workspaceID, to, from); err != nil {
			return err
		}
		locked := map[uuid.UUID]store.LockContactRow{}
		ids := []uuid.UUID{to, from}
		slices.SortFunc(ids, func(a, b uuid.UUID) int { return a.Compare(b) })
		for _, id := range ids {
			r, err := q.HoldContact(ctx, store.HoldContactParams{WorkspaceID: p.workspaceID, ID: id})
			if store.IsNotFound(err) {
				return errContactGone
			}
			if err != nil {
				return err
			}
			locked[id] = store.LockContactRow(r)
		}
		target, source := locked[to], locked[from]
		attrs := map[string]any{}
		_ = json.Unmarshal(source.Attributes, &attrs)
		var own map[string]any
		_ = json.Unmarshal(target.Attributes, &own)
		for k, v := range own {
			if _, theirs := attrs[k]; theirs && prefer.attributes[k] {
				continue
			}
			attrs[k] = v
		}
		merged := mustJSON(attrs)
		if len(merged) > maxAttributesBytes {
			return errValidation("the merged attributes would be larger than 16 KiB")
		}
		externals, err := q.ListContactExternalIDs(ctx, store.ListContactExternalIDsParams{WorkspaceID: p.workspaceID, ContactIds: []uuid.UUID{from}})
		if err != nil {
			return err
		}
		inboxes, err := q.ContactInboxIDs(ctx, store.ContactInboxIDsParams{WorkspaceID: p.workspaceID, ContactID: from})
		if err != nil {
			return err
		}
		now := s.now()
		moved, err := q.MoveContactConversations(ctx, store.MoveContactConversationsParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to, Now: now})
		if err != nil {
			return err
		}
		if err := q.MoveContactMessages(ctx, store.MoveContactMessagesParams{WorkspaceID: p.workspaceID, FromContact: &from, ToContact: &to}); err != nil {
			return err
		}
		if err := q.MoveContactEmails(ctx, store.MoveContactEmailsParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		if err := q.MoveContactPushDevices(ctx, store.MoveContactPushDevicesParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		if err := q.MoveContactExternalIDs(ctx, store.MoveContactExternalIDsParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		name, locale := target.Name, target.Locale
		if name == "" || (prefer.name && source.Name != "") {
			name = source.Name
		}
		if locale == nil || (prefer.locale && source.Locale != nil) {
			locale = source.Locale
		}
		r, err := q.SetContactIdentity(ctx, store.SetContactIdentityParams{WorkspaceID: p.workspaceID, ID: to, Name: name, Locale: locale, Attributes: merged, Now: now})
		if err != nil {
			return err
		}
		if r.TypedEmail == nil && source.TypedEmail != nil {
			typed, err := q.SetContactTypedEmail(ctx, store.SetContactTypedEmailParams{WorkspaceID: p.workspaceID, ID: to, TypedEmail: source.TypedEmail, Now: now})
			if err != nil {
				return err
			}
			r = store.SetContactIdentityRow(typed)
		}
		if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: p.workspaceID, ID: to}); err != nil {
			return err
		}
		for _, row := range moved {
			c := store.Conversation(row)
			body, err := oneConversation(ctx, q, c)
			if err != nil {
				return err
			}
			events.conversation(realtime.ConversationUpdated, c, body)
		}
		if err := moveDiscussions(ctx, q, p.workspaceID, from, to); err != nil {
			return err
		}
		if _, err := q.CopyContactTags(ctx, store.CopyContactTagsParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		if err := q.MoveContactSubscriptions(ctx, store.MoveContactSubscriptionsParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		if err := moveContactAnalytics(ctx, q, p.workspaceID, from, to); err != nil {
			return err
		}
		if err := mergeContactCopies(ctx, q, p.workspaceID, from, to); err != nil {
			return err
		}
		if err := dropContactDataExports(ctx, q, events, p.workspaceID, from); err != nil {
			return err
		}
		if err := q.MoveOutOfOfficeReplies(ctx, store.MoveOutOfOfficeRepliesParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		if err := q.MoveSpamSenders(ctx, store.MoveSpamSendersParams{WorkspaceID: p.workspaceID, FromContact: from, ToContact: to}); err != nil {
			return err
		}
		if _, err := q.DeleteContact(ctx, store.DeleteContactParams{WorkspaceID: p.workspaceID, ID: from}); err != nil {
			return err
		}
		if err := s.audit(ctx, q, p, oas.AuditContactMerged, oas.AuditTargetContact, to, auditDetails{"conversations": len(moved)}); err != nil {
			return err
		}
		if out, err = s.contactBodyAndEvent(ctx, q, p, events, contactRow(r)); err != nil {
			return err
		}
		snap := &deletedContact{Contact: oas.WebhookDeletedContact{Id: from, ExternalIds: []oas.ExternalId{}, MergedIntoId: &to}, Inboxes: inboxes}
		for _, x := range externals {
			snap.Contact.ExternalIds = append(snap.Contact.ExternalIds, oas.ExternalId{InboxId: x.InboxID, ExternalId: x.ExternalID})
		}
		events.add(realtime.ContactDeleted, nil, nil, oas.ContactRef{Id: from, MergedIntoId: &to})
		events.items[len(events.items)-1].deleted = snap
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.MergeContact200JSONResponse(out), nil
}

type mergePreference struct {
	name, locale bool
	attributes   map[string]bool
}

func mergePreferences(in *[]string) (mergePreference, error) {
	out := mergePreference{attributes: map[string]bool{}}
	if in == nil {
		return out, nil
	}
	if len(*in) > 50 {
		return out, errValidation("prefer names at most 50 values")
	}
	for _, v := range *in {
		switch key, isAttr := strings.CutPrefix(v, "attributes."); {
		case v == "name":
			out.name = true
		case v == "locale":
			out.locale = true
		case isAttr && attributeName.MatchString(key):
			out.attributes[key] = true
		default:
			return out, errValidation("prefer holds name, locale or attributes.<key>, not " + v)
		}
	}
	return out, nil
}
