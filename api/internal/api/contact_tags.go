package api

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxContactTags       = 200
	maxTagsPerContact    = 20
	maxContactTagName    = 64
	maxTagFilters        = 10
	contactTagParam      = "tag_id"
	contactTagsSeparator = ","
)

var (
	errContactTagGone   = problem(http.StatusNotFound, "not_found", "no such tag")
	errContactTagTaken  = problem(http.StatusConflict, "tag_taken", "another tag has this name")
	errContactTagLimit  = problem(http.StatusConflict, "limit_reached", "a workspace has at most 200 tags")
	errTooManyOnContact = problem(http.StatusConflict, "limit_reached", "a contact has at most 20 tags")
)

func contactTagBody(t store.ContactTag) oas.ContactTag {
	return oas.ContactTag{Id: t.ID, Name: t.Name, Color: t.Color, CreatedAt: t.CreatedAt}
}

func (s *Server) ListContactTags(ctx context.Context, _ oas.ListContactTagsRequestObject) (oas.ListContactTagsResponseObject, error) {
	rows, err := s.st.ListContactTags(ctx, principalFrom(ctx).workspaceID)
	if err != nil {
		return nil, err
	}
	out := oas.ListContactTags200JSONResponse{Items: make([]oas.ContactTag, len(rows))}
	for i, r := range rows {
		out.Items[i] = contactTagBody(r)
	}
	return out, nil
}

func (s *Server) CreateContactTag(ctx context.Context, req oas.CreateContactTagRequestObject) (oas.CreateContactTagResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	name, err := trimmed(req.Body.Name, 1, maxContactTagName, "name")
	if err != nil {
		return nil, err
	}
	color := defaultLabelColor
	if req.Body.Color != nil {
		if color, err = labelColor(*req.Body.Color); err != nil {
			return nil, err
		}
	}
	var out store.ContactTag
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		if err := q.LockContactTagDefinitions(ctx, p.workspaceID); err != nil {
			return err
		}
		n, err := q.CountContactTags(ctx, p.workspaceID)
		if err != nil {
			return err
		}
		if n >= maxContactTags {
			return errContactTagLimit
		}
		out, err = q.CreateContactTag(ctx, store.CreateContactTagParams{ID: newID(), WorkspaceID: p.workspaceID, Name: name, Color: color, Now: s.now()})
		if store.IsUniqueViolation(err) {
			return errContactTagTaken
		}
		if err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditContactTagCreated, oas.AuditTargetContactTag, out.ID, auditDetails{"name": out.Name})
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateContactTag201JSONResponse(contactTagBody(out)), nil
}

func (s *Server) UpdateContactTag(ctx context.Context, req oas.UpdateContactTagRequestObject) (oas.UpdateContactTagResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	arg := store.UpdateContactTagParams{WorkspaceID: p.workspaceID, ID: req.TagId}
	if req.Body.Name != nil {
		name, err := trimmed(*req.Body.Name, 1, maxContactTagName, "name")
		if err != nil {
			return nil, err
		}
		arg.Name = &name
	}
	if req.Body.Color != nil {
		color, err := labelColor(*req.Body.Color)
		if err != nil {
			return nil, err
		}
		arg.Color = &color
	}
	t, err := s.st.UpdateContactTag(ctx, arg)
	if store.IsUniqueViolation(err) {
		return nil, errContactTagTaken
	}
	if store.IsNotFound(err) {
		return nil, errContactTagGone
	}
	if err != nil {
		return nil, err
	}
	return oas.UpdateContactTag200JSONResponse(contactTagBody(t)), nil
}

func (s *Server) DeleteContactTag(ctx context.Context, req oas.DeleteContactTagRequestObject) (oas.DeleteContactTagResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		name, err := q.DeleteContactTag(ctx, store.DeleteContactTagParams{WorkspaceID: p.workspaceID, ID: req.TagId})
		if store.IsNotFound(err) {
			return errContactTagGone
		}
		if err != nil {
			return err
		}
		if err := q.StripTagFromContactViews(ctx, store.StripTagFromContactViewsParams{WorkspaceID: p.workspaceID, TagID: req.TagId.String()}); err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditContactTagDeleted, oas.AuditTargetContactTag, req.TagId, auditDetails{"name": name})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteContactTag204Response{}, nil
}

// lockContactTags holds the tags until the transaction ends, so that a deletion takes them off
// either before or after; field names them in the error for one that does not exist.
func lockContactTags(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, ids []uuid.UUID, field string) error {
	if len(ids) == 0 {
		return nil
	}
	found, err := q.LockContactTags(ctx, store.LockContactTagsParams{WorkspaceID: workspaceID, Ids: ids})
	if err != nil {
		return err
	}
	if len(found) != len(ids) {
		e := errValidation(field + " names a tag that does not exist")
		e.Field = field
		return e
	}
	return nil
}

func contactTagIDs(in *[]uuid.UUID) ([]uuid.UUID, error) {
	if in == nil {
		return nil, nil
	}
	if len(*in) > maxTagsPerContact {
		e := errValidation("a contact has at most 20 tags")
		e.Field = "tag_ids"
		return nil, e
	}
	return uniqueIDs(*in), nil
}

func setContactTags(ctx context.Context, q *store.Queries, workspaceID, contactID uuid.UUID, ids []uuid.UUID) error {
	if err := lockContactTags(ctx, q, workspaceID, ids, "tag_ids"); err != nil {
		return err
	}
	if err := q.ClearContactTags(ctx, store.ClearContactTagsParams{WorkspaceID: workspaceID, ContactID: contactID}); err != nil {
		return err
	}
	return q.AddTagsToContact(ctx, store.AddTagsToContactParams{WorkspaceID: workspaceID, ContactID: contactID, TagIds: ids})
}

func contactTagFilter(in *[]uuid.UUID) ([]uuid.UUID, error) {
	if in == nil || len(*in) == 0 {
		return nil, nil
	}
	if len(*in) > maxTagFilters {
		e := errValidation("at most 10 tag_id")
		e.Field = contactTagParam
		return nil, onParam(contactTagParam, e)
	}
	return uniqueIDs(*in), nil
}

// canonicalTagFilter writes a view's comma-separated tag ids in their canonical form, which
// deleting a tag relies on to find them.
func canonicalTagFilter(v string) string {
	parts := strings.Split(v, contactTagsSeparator)
	ids := make([]uuid.UUID, len(parts))
	for i, part := range parts {
		id, err := uuid.Parse(strings.TrimSpace(part))
		if err != nil {
			return v
		}
		ids[i] = id
	}
	out := []string{}
	for _, id := range uniqueIDs(ids) {
		out = append(out, id.String())
	}
	return strings.Join(out, contactTagsSeparator)
}

func (s *Server) TagContacts(ctx context.Context, req oas.TagContactsRequestObject) (oas.TagContactsResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if len(b.ContactIds) == 0 || len(b.ContactIds) > maxBulkConversations {
		return nil, errValidation("contact_ids must name 1 to 100 contacts")
	}
	var add, remove []uuid.UUID
	if b.Add != nil {
		add = *b.Add
	}
	if b.Remove != nil {
		remove = *b.Remove
	}
	switch {
	case len(add) == 0 && len(remove) == 0:
		return nil, errValidation("add or remove must name a tag")
	case len(add) > maxTagsPerContact:
		return nil, errValidation("add names at most 20 tags")
	case len(remove) > maxContactTags:
		return nil, errValidation("remove names at most 200 tags")
	}
	add, remove = uniqueIDs(add), uniqueIDs(remove)
	if slices.ContainsFunc(add, func(id uuid.UUID) bool { return slices.Contains(remove, id) }) {
		return nil, errValidation("add and remove name the same tag")
	}
	if err := lockContactTags(ctx, s.st.Queries, p.workspaceID, add, "add"); err != nil {
		return nil, err
	}
	if err := lockContactTags(ctx, s.st.Queries, p.workspaceID, remove, "remove"); err != nil {
		return nil, err
	}
	out := oas.ContactTaggingResult{Failed: []oas.ContactTaggingFailure{}}
	for _, id := range uniqueIDs(b.ContactIds) {
		changed, err := s.tagContact(ctx, p, id, add, remove)
		var ae *apiError
		switch {
		case err == nil && changed:
			out.Changed++
		case err == nil:
		case errors.As(err, &ae) && ae.Status < http.StatusInternalServerError:
			out.Failed = append(out.Failed, oas.ContactTaggingFailure{ContactId: id, Code: ae.Code, Detail: ae.Detail})
		default:
			return nil, err
		}
	}
	return oas.TagContacts200JSONResponse(out), nil
}

func (s *Server) tagContact(ctx context.Context, p principal, id uuid.UUID, add, remove []uuid.UUID) (changed bool, err error) {
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: p.workspaceID, ID: id})
		if store.IsNotFound(err) {
			return errContactGone
		}
		if err != nil {
			return err
		}
		if err := visibleContact(ctx, q, p, id); err != nil {
			return err
		}
		if err := lockContactTags(ctx, q, p.workspaceID, add, "add"); err != nil {
			return err
		}
		if err := lockContactTags(ctx, q, p.workspaceID, remove, "remove"); err != nil {
			return err
		}
		added, removed, err := s.changeContactTags(ctx, q, events, p, cur, add, remove)
		changed = added || removed
		return err
	})
	return changed && err == nil, err
}

// changeContactTags adds and removes tags of a contact the transaction has locked, and tells which
// of the two changed anything; the caller holds the tags.
func (s *Server) changeContactTags(ctx context.Context, q *store.Queries, events *eventBatch, p principal, cur store.LockContactRow, add, remove []uuid.UUID) (added, removed bool, err error) {
	has, err := q.ListTagsOfContacts(ctx, store.ListTagsOfContactsParams{WorkspaceID: p.workspaceID, ContactIds: []uuid.UUID{cur.ID}})
	if err != nil {
		return false, false, err
	}
	missing, gone := contactTagChanges(has, add, remove)
	if len(missing) == 0 && len(gone) == 0 {
		return false, false, nil
	}
	if len(missing) > 0 && len(has)+len(missing)-len(gone) > maxTagsPerContact {
		return false, false, errTooManyOnContact
	}
	if err := q.RemoveTagsFromContact(ctx, store.RemoveTagsFromContactParams{WorkspaceID: p.workspaceID, ContactID: cur.ID, TagIds: gone}); err != nil {
		return false, false, err
	}
	if err := q.AddTagsToContact(ctx, store.AddTagsToContactParams{WorkspaceID: p.workspaceID, ContactID: cur.ID, TagIds: missing}); err != nil {
		return false, false, err
	}
	r, err := q.UpdateContact(ctx, store.UpdateContactParams{
		WorkspaceID: p.workspaceID, ID: cur.ID, Name: cur.Name, Attributes: cur.Attributes, Blocked: cur.Blocked, Now: s.now(),
	})
	if err != nil {
		return false, false, err
	}
	if _, err := s.contactBodyAndEvent(ctx, q, p, events, contactRow(r)); err != nil {
		return false, false, err
	}
	return len(missing) > 0, len(gone) > 0, nil
}

// contactTagChanges returns the tags of add the contact lacks and the tags of remove it has.
func contactTagChanges(has []store.ListTagsOfContactsRow, add, remove []uuid.UUID) (missing, gone []uuid.UUID) {
	carries := func(id uuid.UUID) bool {
		return slices.ContainsFunc(has, func(r store.ListTagsOfContactsRow) bool { return r.TagID == id })
	}
	missing = slices.DeleteFunc(slices.Clone(add), carries)
	gone = slices.DeleteFunc(slices.Clone(remove), func(id uuid.UUID) bool { return !carries(id) })
	return missing, gone
}
