package api

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	contactExportPage       = 500
	maxContactExportIDs     = 100
	maxContactExportColumns = 200
)

var contactExportColumns = []string{
	"id", "name", "emails", "external_ids", "inboxes", "locale", "blocked", "created_at", "last_seen_at", "conversations", "open_conversations",
}

func (s *Server) ExportContacts(ctx context.Context, req oas.ExportContactsRequestObject) (oas.ExportContactsResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	rp := req.Params
	attrs := attributeFilterPairs(ctx)
	arg, err := s.contactFilter(ctx, s.st.Queries, p, oas.ListContactsParams{
		Q: rp.Q, Kind: (*oas.ListContactsParamsKind)(rp.Kind), HasOpen: rp.HasOpen, InboxId: rp.InboxId, ProductInboxId: rp.ProductInboxId,
		Blocked: rp.Blocked, Undeliverable: rp.Undeliverable, TagId: rp.TagId,
	}, attrs)
	if err != nil {
		return nil, plainParamError(err)
	}
	if rp.Id != nil {
		if len(*rp.Id) > maxContactExportIDs {
			e := errValidation("at most 100 id")
			e.Field = "id"
			return nil, e
		}
		arg.Ids = *rp.Id
	}
	defs, err := contactFieldDefs(ctx, s.st.Queries, p.workspaceID)
	if err != nil {
		return nil, err
	}
	out := contactStream{s: s, ctx: ctx, p: p, lists: requireScope(p, oas.ListsRead) == nil, fields: []string{}, filters: contactExportFilters(rp, attrs)}
	for _, d := range defs {
		out.fields = append(out.fields, d.Key)
	}
	arg.Lim = math.MaxInt32
	if out.attrs, err = s.st.ContactAttributeKeys(ctx, arg, out.fields, maxContactExportColumns); err != nil {
		return nil, err
	}
	arg.Lim = contactExportPage
	out.arg = arg
	if out.first, err = out.page(arg); err != nil {
		return nil, err
	}
	return out, nil
}

func contactExportFilters(rp oas.ExportContactsParams, attrs map[string][]string) []string {
	out := []string{}
	for name, used := range map[string]bool{
		"q": rp.Q != nil, "kind": rp.Kind != nil, "has_open": rp.HasOpen != nil, "inbox_id": rp.InboxId != nil,
		"product_inbox_id": rp.ProductInboxId != nil, "blocked": rp.Blocked != nil, "undeliverable": rp.Undeliverable != nil, "id": rp.Id != nil,
		contactTagParam: rp.TagId != nil,
	} {
		if used {
			out = append(out, name)
		}
	}
	for k := range attrs {
		out = append(out, attributeFilterPrefix+k)
	}
	slices.Sort(out)
	return out
}

// contactStream writes the matching contacts page by page, so a large workspace never sits in
// memory, and records the export once the last row is written.
type contactStream struct {
	s       *Server
	ctx     context.Context
	p       principal
	arg     store.ListContactsParams
	lists   bool
	fields  []string
	attrs   []string
	filters []string
	first   contactExportRows
}

type contactExportRows struct {
	contacts  []oas.Contact
	stored    [][]byte
	listNames map[uuid.UUID][]string
	tagNames  map[uuid.UUID][]string
}

func (c contactStream) page(arg store.ListContactsParams) (contactExportRows, error) {
	var out contactExportRows
	found, err := c.s.st.ListContacts(c.ctx, arg)
	if err != nil || len(found) == 0 {
		return out, err
	}
	rows := make([]contactRow, len(found))
	ids := make([]uuid.UUID, len(found))
	for i, r := range found {
		rows[i], ids[i] = contactRow(r), r.ID
		out.stored = append(out.stored, r.Attributes)
	}
	if out.contacts, err = c.s.contactBodies(c.ctx, c.s.st.Queries, c.p.workspaceID, scopeOf(c.p), rows); err != nil {
		return out, err
	}
	tags, err := c.s.st.ListTagsOfContacts(c.ctx, store.ListTagsOfContactsParams{WorkspaceID: c.p.workspaceID, ContactIds: ids})
	if err != nil {
		return out, err
	}
	out.tagNames = map[uuid.UUID][]string{}
	for _, t := range tags {
		out.tagNames[t.ContactID] = append(out.tagNames[t.ContactID], t.Name)
	}
	if err := c.s.withActivity(c.ctx, c.p, out.contacts); err != nil || !c.lists {
		return out, err
	}
	names, err := c.s.st.ListContactListIDs(c.ctx, store.ListContactListIDsParams{
		WorkspaceID: c.p.workspaceID, ContactIds: ids, AllInboxes: c.p.seesAllInboxes(), ViewerID: c.p.viewerID(), ViewerMemberID: c.p.memberRef(),
	})
	out.listNames = map[uuid.UUID][]string{}
	for _, n := range names {
		out.listNames[n.ContactID] = append(out.listNames[n.ContactID], n.Name)
	}
	return out, err
}

func (c contactStream) header() string {
	cols := slices.Clone(contactExportColumns)
	if c.lists {
		cols = append(cols, "lists")
	}
	cols = append(cols, "tags")
	for _, k := range c.fields {
		cols = append(cols, "field_"+k)
	}
	for _, k := range c.attrs {
		cols = append(cols, "attr_"+k)
	}
	return csvLine(append(cols, "other_attributes"))
}

func csvLine(cells []string) string {
	out := make([]string, len(cells))
	for i, c := range cells {
		out[i] = csvCell(c)
	}
	return strings.Join(out, ",") + "\r\n"
}

func attributeCell(v json.RawMessage) string {
	if len(v) == 0 || bytes.Equal(v, []byte("null")) {
		return ""
	}
	var text string
	if json.Unmarshal(v, &text) == nil {
		return text
	}
	return string(v)
}

func (c contactStream) row(page contactExportRows, i int) (string, error) {
	ct := page.contacts[i]
	emails := make([]string, len(ct.Emails))
	for i, e := range ct.Emails {
		emails[i] = string(e)
	}
	inboxes := make([]string, len(ct.Inboxes))
	seen := make(map[uuid.UUID]string, len(ct.Inboxes))
	for i, x := range ct.Inboxes {
		inboxes[i], seen[x.Id] = x.Name, x.Name
	}
	var externals []string
	for _, x := range ct.ExternalIds {
		if name, ok := seen[x.InboxId]; ok {
			externals = append(externals, name+":"+x.ExternalId)
		}
	}
	locale := ""
	if ct.Locale != nil {
		locale = string(*ct.Locale)
	}
	cells := []string{
		ct.Id.String(), ct.Name, strings.Join(emails, " "), strings.Join(externals, "; "), strings.Join(inboxes, "; "), locale,
		strconv.FormatBool(ct.Blocked), csvTime(&ct.CreatedAt), csvTime(ct.Activity.LastSeenAt),
		strconv.FormatInt(ct.Activity.Conversations, 10), strconv.FormatInt(ct.Activity.OpenConversations, 10),
	}
	if c.lists {
		names := page.listNames[ct.Id]
		slices.Sort(names)
		cells = append(cells, strings.Join(names, "; "))
	}
	cells = append(cells, strings.Join(page.tagNames[ct.Id], "; "))
	rest := map[string]json.RawMessage{}
	if err := json.Unmarshal(page.stored[i], &rest); err != nil {
		return "", err
	}
	for _, k := range slices.Concat(c.fields, c.attrs) {
		cells = append(cells, attributeCell(rest[k]))
		delete(rest, k)
	}
	other := ""
	if len(rest) > 0 {
		other = string(mustJSON(rest))
	}
	return csvLine(append(cells, other)), nil
}

func (c contactStream) VisitExportContactsResponse(w http.ResponseWriter) error {
	h := w.Header()
	h.Set("Content-Type", "text/csv; charset=utf-8")
	h.Set("Content-Disposition", `attachment; filename="contacts-`+c.s.now().UTC().Format(time.DateOnly)+`.csv"`)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	abort := func(err error) {
		c.s.log.ErrorContext(c.ctx, "contact export", slog.Any("error", err))
		panic(http.ErrAbortHandler)
	}
	if _, err := w.Write([]byte(c.header())); err != nil {
		abort(err)
	}
	arg, page, count := c.arg, c.first, 0
	for {
		for i := range page.contacts {
			line, err := c.row(page, i)
			if err != nil {
				abort(err)
			}
			if _, err := w.Write([]byte(line)); err != nil {
				abort(err)
			}
		}
		n := len(page.contacts)
		count += n
		if n < contactExportPage {
			break
		}
		last := page.contacts[n-1]
		arg.CursorAt, arg.CursorID = &last.CreatedAt, &last.Id
		var err error
		if page, err = c.page(arg); err != nil {
			abort(err)
		}
	}
	ctx := context.WithoutCancel(c.ctx)
	if err := writeAudit(ctx, c.s.st.Queries, c.p, c.s.now(), oas.AuditContactsExported, oas.AuditTargetContacts, c.p.workspaceID,
		auditDetails{"count": count, "filters": c.filters}); err != nil {
		c.s.log.ErrorContext(ctx, "contact export record", slog.Any("error", err))
	}
	return nil
}
