package api

import (
	"bytes"
	"context"
	"net/http"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

// visibleContactImport is a contact import (one without a list) for owners, admins and keys.
func visibleContactImport(ctx context.Context, q *store.Queries, p principal, id uuid.UUID, lock bool) (store.ListImport, error) {
	if err := requireManagerOrKey(p); err != nil {
		return store.ListImport{}, err
	}
	var (
		imp store.ListImport
		err error
	)
	if lock {
		imp, err = q.LockListImport(ctx, store.LockListImportParams{WorkspaceID: p.workspaceID, ID: id})
	} else {
		imp, err = q.GetListImport(ctx, store.GetListImportParams{WorkspaceID: p.workspaceID, ID: id})
	}
	if store.IsNotFound(err) || (err == nil && imp.ListID != nil) {
		return imp, errListImportGone
	}
	return imp, err
}

func (s *Server) ListContactImports(ctx context.Context, req oas.ListContactImportsRequestObject) (oas.ListContactImportsResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	at, id, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListContactImports(ctx, store.ListContactImportsParams{WorkspaceID: p.workspaceID, CursorAt: at, CursorID: id, Lim: lim + 1})
	if err != nil {
		return nil, err
	}
	out := oas.ListContactImports200JSONResponse{Items: make([]oas.ListImport, 0, len(rows)), Limits: s.importLimits()}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		out.NextCursor = new(encodeCursor(rows[lim-1].CreatedAt, rows[lim-1].ID))
	}
	for _, r := range rows {
		out.Items = append(out.Items, listImportBody(r))
	}
	return out, nil
}

func (s *Server) GetContactImport(ctx context.Context, req oas.GetContactImportRequestObject) (oas.GetContactImportResponseObject, error) {
	imp, err := visibleContactImport(ctx, s.st.Queries, principalFrom(ctx), req.ImportId, false)
	if err != nil {
		return nil, err
	}
	return oas.GetContactImport200JSONResponse(listImportBody(imp)), nil
}

func (s *Server) CreateContactImport(ctx context.Context, req oas.CreateContactImportRequestObject) (oas.CreateContactImportResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	up, err := readImportUpload(req.Body, false)
	if err != nil {
		return nil, err
	}
	columns, constants, err := up.columns()
	if err != nil {
		return nil, err
	}
	if err := checkConstantFields(ctx, s.st.Queries, p.workspaceID, constants); err != nil {
		return nil, err
	}
	id := newID()
	key := "list-imports/" + p.workspaceID.String() + "/" + id.String()
	if err := s.objects.Put(ctx, key, bytes.NewReader(up.data), int64(len(up.data)), "text/csv"); err != nil {
		return nil, err
	}
	var imp store.ListImport
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		var keyID *uuid.UUID
		if p.isKey() {
			keyID = &p.keyID
		}
		var err error
		imp, err = q.CreateListImport(ctx, store.CreateListImportParams{
			ID: id, WorkspaceID: p.workspaceID, MemberID: p.memberRef(), ApiKeyID: keyID,
			Filename: truncateRunes(cleanFilename(up.filename), 255), StorageKey: &key, Columns: mustJSON(columns), Constants: mustJSON(constants),
			SizeBytes: new(int64(len(up.data))), Now: s.now(),
		})
		if store.IsUniqueViolation(err) {
			return errImportRunning
		}
		if err != nil {
			return err
		}
		events.job(ListImportArgs{WorkspaceID: p.workspaceID, ImportID: id}, listImportOpts())
		return nil
	})
	if err != nil {
		s.deleteObjects(ctx, []string{key})
		return nil, err
	}
	return oas.CreateContactImport202JSONResponse(listImportBody(imp)), nil
}

func (s *Server) UpdateContactImport(ctx context.Context, req oas.UpdateContactImportRequestObject) (oas.UpdateContactImportResponseObject, error) {
	p := principalFrom(ctx)
	var imp store.ListImport
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := visibleContactImport(ctx, q, p, req.ImportId, true)
		if err != nil {
			return err
		}
		if cur.State != importReady {
			return errImportNotReady
		}
		imp, err = s.remapImport(ctx, q, events, p, cur, *req.Body)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateContactImport200JSONResponse(listImportBody(imp)), nil
}

func (s *Server) StartContactImport(ctx context.Context, req oas.StartContactImportRequestObject) (oas.StartContactImportResponseObject, error) {
	p := principalFrom(ctx)
	var imp store.ListImport
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := visibleContactImport(ctx, q, p, req.ImportId, true)
		if err != nil {
			return err
		}
		if cur.State != importReady {
			return errImportNotReady
		}
		if importColumn(importColumns(cur.Columns), oas.ListImportFieldEmail) < 0 {
			return errEmailColumnRequired
		}
		checked := importCounts(cur.Counts)
		counts := oas.ListImportCounts{Valid: checked.Valid, UnknownTags: checked.UnknownTags}
		imp, err = q.StartListImport(ctx, store.StartListImportParams{WorkspaceID: p.workspaceID, ID: cur.ID, Counts: mustJSON(counts), Now: new(s.now())})
		if store.IsUniqueViolation(err) {
			return errImportRunning
		}
		if err != nil {
			return err
		}
		events.job(ListImportArgs{WorkspaceID: p.workspaceID, ImportID: cur.ID, StartedBy: importStarterOf(p)}, listImportOpts())
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.StartContactImport202JSONResponse(listImportBody(imp)), nil
}

func (s *Server) CancelContactImport(ctx context.Context, req oas.CancelContactImportRequestObject) (oas.CancelContactImportResponseObject, error) {
	p := principalFrom(ctx)
	var key *string
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		cur, err := visibleContactImport(ctx, q, p, req.ImportId, true)
		if err != nil {
			return err
		}
		if cur.State != importValidating && cur.State != importReady && cur.State != importImporting {
			return nil
		}
		key = cur.StorageKey
		_, err = q.FinishListImport(ctx, store.FinishListImportParams{WorkspaceID: p.workspaceID, ID: cur.ID, State: importCancelled, Now: new(s.now())})
		return err
	})
	if err != nil {
		return nil, err
	}
	if key != nil {
		s.deleteObjects(ctx, []string{*key})
	}
	return oas.CancelContactImport204Response{}, nil
}

func (s *Server) GetContactImportErrors(ctx context.Context, req oas.GetContactImportErrorsRequestObject) (oas.GetContactImportErrorsResponseObject, error) {
	p := principalFrom(ctx)
	imp, err := visibleContactImport(ctx, s.st.Queries, p, req.ImportId, false)
	if err != nil {
		return nil, err
	}
	if imp.FinishedAt != nil && s.now().After(imp.FinishedAt.Add(importErrorsKept)) {
		return nil, errImportErrorsGone
	}
	return importErrorsStream{s: s, ctx: ctx, ws: p.workspaceID, id: imp.ID}, nil
}

func (e importErrorsStream) VisitGetContactImportErrorsResponse(w http.ResponseWriter) error {
	return e.VisitGetListImportErrorsResponse(w)
}

// classifyContactRows marks the rows whose address already belongs to a contact; a contact import
// sends nothing, so suppressions and opt-outs refuse no row.
func (s *Server) classifyContactRows(ctx context.Context, q *store.Queries, ws uuid.UUID, rows []*importRow) error {
	var emails []string
	for _, r := range rows {
		if r.reason == "" {
			emails = append(emails, r.email)
		}
	}
	if len(emails) == 0 {
		return nil
	}
	found, err := q.ContactEmailsIn(ctx, store.ContactEmailsInParams{WorkspaceID: ws, Emails: emails})
	if err != nil {
		return err
	}
	known := make(map[string]bool, len(found))
	for _, e := range found {
		known[e] = true
	}
	for _, r := range rows {
		if r.reason == "" && known[r.email] {
			r.existing = true
		}
	}
	return nil
}

// importContactRows writes a contact import's rows 1,000 per transaction from rows_done on, until
// deadline.
func (s *Server) importContactRows(ctx context.Context, imp store.ListImport, by principal, rows []importRow, named []string, deadline time.Time) (bool, error) {
	ws := imp.WorkspaceID
	for {
		var (
			finished bool
			key      *string
		)
		err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
			events.quiet, events.noTriggers = true, true
			cur, err := q.LockListImport(ctx, store.LockListImportParams{WorkspaceID: ws, ID: imp.ID})
			if err != nil {
				return err
			}
			if cur.State != importImporting {
				finished = true
				return nil
			}
			start := int(cur.RowsDone)
			if start >= len(rows) {
				finished, key = true, cur.StorageKey
				_, err = q.FinishListImport(ctx, store.FinishListImportParams{WorkspaceID: ws, ID: imp.ID, State: importDone, Now: new(s.now())})
				return err
			}
			end := min(start+importBatch, len(rows))
			counts := importCounts(cur.Counts)
			if err := s.contactImportBatch(ctx, q, cur, by, rows[start:end], &counts); err != nil {
				return err
			}
			if end == len(rows) {
				if counts.UnknownTags, err = unknownImportTags(ctx, q, ws, named); err != nil {
					return err
				}
			}
			_, err = q.SaveListImportProgress(ctx, store.SaveListImportProgressParams{WorkspaceID: ws, ID: imp.ID, RowsDone: int32(end), Counts: mustJSON(counts), Now: s.now()})
			return err
		})
		if store.IsNotFound(err) {
			return true, nil
		}
		if err != nil {
			return false, err
		}
		if finished {
			if key != nil {
				s.deleteObjects(ctx, []string{*key})
			}
			return true, nil
		}
		if time.Now().After(deadline) {
			return false, nil
		}
	}
}

func (s *Server) contactImportBatch(ctx context.Context, q *store.Queries, imp store.ListImport, by principal, rows []importRow, counts *oas.ListImportCounts) error {
	ws := imp.WorkspaceID
	fieldDefs, err := contactFieldDefs(ctx, q, ws)
	if err != nil {
		return err
	}
	if err := lockImportedContacts(ctx, q, ws, nil, rows); err != nil {
		return err
	}
	tags, err := lockImportTags(ctx, q, ws, rows)
	if err != nil {
		return err
	}
	p := principal{workspaceID: ws}
	if imp.ApiKeyID != nil {
		p.keyID = *imp.ApiKeyID
	} else if imp.MemberID != nil {
		p.memberID = *imp.MemberID
	}
	var refused struct {
		rows    []int32
		emails  []string
		reasons []string
	}
	for i := range rows {
		r := rows[i]
		if r.reason != "" {
			countRefusal(counts, r.reason)
			refused.rows = append(refused.rows, int32(r.line))
			refused.emails = append(refused.emails, r.raw)
			refused.reasons = append(refused.reasons, r.reason)
			continue
		}
		if r.attrs != nil {
			r.attrs, _ = keepValidContactFields(fieldDefs, r.attrs, true)
		}
		var locale *string
		if r.locale != "" {
			locale = &r.locale
		}
		id, err := q.GetContactIDByEmail(ctx, store.GetContactIDByEmailParams{WorkspaceID: ws, Email: r.email})
		if err == nil {
			if err := s.fillImportedContact(ctx, q, ws, id, r.name, locale, r.attrs); err != nil {
				return err
			}
			tagged, err := s.addImportedTags(ctx, q, by, id, false, tags, r.tags)
			if err != nil {
				return err
			}
			if !tagged {
				counts.NotTagged++
				refused.rows = append(refused.rows, int32(r.line))
				refused.emails = append(refused.emails, r.raw)
				refused.reasons = append(refused.reasons, reasonNotTagged)
			}
			counts.Existing++
			continue
		}
		if !store.IsNotFound(err) {
			return err
		}
		attrs := []byte("{}")
		if len(r.attrs) > 0 {
			attrs = mustJSON(r.attrs)
		}
		c, err := q.CreateContact(ctx, store.CreateContactParams{ID: newID(), WorkspaceID: ws, Name: r.name, Attributes: attrs, CreatedBy: p.creator(), Now: s.now()})
		if err != nil {
			return err
		}
		if locale != nil {
			if _, err := q.SetContactIdentity(ctx, store.SetContactIdentityParams{WorkspaceID: ws, ID: c.ID, Name: c.Name, Locale: locale, Attributes: c.Attributes, Now: s.now()}); err != nil {
				return err
			}
		}
		if err := q.AddContactEmail(ctx, store.AddContactEmailParams{WorkspaceID: ws, ContactID: c.ID, Email: r.email, Position: 0}); err != nil {
			return err
		}
		if _, err := s.addImportedTags(ctx, q, by, c.ID, true, tags, r.tags); err != nil {
			return err
		}
		if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: ws, ID: c.ID}); err != nil {
			return err
		}
		counts.Added++
		counts.CreatedContacts++
	}
	if len(refused.rows) == 0 {
		return nil
	}
	return q.AddListImportErrors(ctx, store.AddListImportErrorsParams{WorkspaceID: ws, ImportID: imp.ID, Rows: refused.rows, Emails: refused.emails, Reasons: refused.reasons})
}

// fillImportedContact sets what the contact lacks: a name, a locale, attribute keys it does not
// have; an import never overwrites what identity tokens or members set.
func (s *Server) fillImportedContact(ctx context.Context, q *store.Queries, ws, id uuid.UUID, name string, locale *string, attrs map[string]any) error {
	c, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return err
	}
	if (name == "" || c.Name != "") && (locale == nil || c.Locale != nil) {
		if attrs == nil {
			return nil
		}
		return s.fillContactAttributes(ctx, q, ws, id, attrs)
	}
	n, loc := c.Name, c.Locale
	if n == "" {
		n = name
	}
	if loc == nil {
		loc = locale
	}
	if _, err := q.SetContactIdentity(ctx, store.SetContactIdentityParams{WorkspaceID: ws, ID: c.ID, Name: n, Locale: loc, Attributes: c.Attributes, Now: s.now()}); err != nil {
		return err
	}
	if err := q.RefreshContactSearch(ctx, store.RefreshContactSearchParams{WorkspaceID: ws, ID: c.ID}); err != nil {
		return err
	}
	if attrs == nil {
		return nil
	}
	return s.fillContactAttributes(ctx, q, ws, id, attrs)
}
