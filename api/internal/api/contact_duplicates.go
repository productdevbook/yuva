package api

import (
	"context"
	"encoding/base64"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	duplicatePageSize    = 25
	duplicateMaxPageSize = 50
	duplicateTimeout     = 2 * time.Second
)

var errDuplicateCursor = errValidation("cursor is not one this list returned")

var freeMailDomains = []string{
	"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
	"ymail.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "gmx.com",
	"gmx.de", "gmx.net", "web.de", "yandex.com", "yandex.ru", "mail.ru", "zoho.com", "qq.com", "163.com",
}

func encodePairCursor(a, b uuid.UUID) string {
	return base64.RawURLEncoding.EncodeToString([]byte(a.String() + "." + b.String()))
}

func decodePairCursor(s *string) (*uuid.UUID, *uuid.UUID, error) {
	if s == nil || *s == "" {
		return nil, nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(*s)
	if err != nil {
		return nil, nil, errDuplicateCursor
	}
	x, y, ok := strings.Cut(string(raw), ".")
	if !ok {
		return nil, nil, errDuplicateCursor
	}
	a, err := uuid.Parse(x)
	if err != nil {
		return nil, nil, errDuplicateCursor
	}
	b, err := uuid.Parse(y)
	if err != nil {
		return nil, nil, errDuplicateCursor
	}
	return &a, &b, nil
}

func (s *Server) ListContactDuplicates(ctx context.Context, req oas.ListContactDuplicatesRequestObject) (oas.ListContactDuplicatesResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	lim := int32(duplicatePageSize)
	if l := req.Params.Limit; l != nil {
		if *l < 1 || *l > duplicateMaxPageSize {
			return nil, errValidation("limit must be 1 to 50")
		}
		lim = *l
	}
	afterA, afterB, err := decodePairCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	var rows []store.ListContactDuplicatesRow
	timedOut, err := s.st.ReadWithin(ctx, duplicateTimeout, func(q *store.Queries) error {
		var err error
		rows, err = q.ListContactDuplicates(ctx, store.ListContactDuplicatesParams{
			WorkspaceID: p.workspaceID, ViewerID: p.viewerID(), AfterA: afterA, AfterB: afterB, Lim: lim + 1,
			FreeMailDomains: freeMailDomains,
		})
		return err
	})
	if err != nil {
		return nil, err
	}
	out := oas.ListContactDuplicates200JSONResponse{Items: []oas.ContactDuplicate{}}
	if timedOut {
		out.Incomplete = new(true)
		return out, nil
	}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		out.NextCursor = new(encodePairCursor(rows[lim-1].ContactA, rows[lim-1].ContactB))
	}
	ids := make([]uuid.UUID, 0, 2*len(rows))
	for _, r := range rows {
		ids = append(ids, r.ContactA, r.ContactB)
	}
	summaries, err := s.st.ListContactSummaries(ctx, store.ListContactSummariesParams{WorkspaceID: p.workspaceID, Ids: ids})
	if err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]oas.ContactDuplicateContact, len(summaries))
	for _, c := range summaries {
		d := oas.ContactDuplicateContact{Id: c.ID, Name: c.Name}
		if c.Email != "" {
			d.Email = new(oas.Email(c.Email))
		}
		byID[c.ID] = d
	}
	for _, r := range rows {
		a, okA := byID[r.ContactA]
		b, okB := byID[r.ContactB]
		if !okA || !okB {
			continue
		}
		out.Items = append(out.Items, oas.ContactDuplicate{A: a, B: b, Reason: oas.ContactDuplicateReason(r.Reason)})
	}
	return out, nil
}

func orderedPair(a, b uuid.UUID) (uuid.UUID, uuid.UUID, error) {
	switch a.Compare(b) {
	case 0:
		return a, b, errValidation("a and b must be two contacts")
	case 1:
		return b, a, nil
	}
	return a, b, nil
}

func (s *Server) DismissContactDuplicate(ctx context.Context, req oas.DismissContactDuplicateRequestObject) (oas.DismissContactDuplicateResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	a, b, err := orderedPair(req.Body.A, req.Body.B)
	if err != nil {
		return nil, err
	}
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		for _, id := range []uuid.UUID{a, b} {
			if _, err := q.LockContact(ctx, store.LockContactParams{WorkspaceID: p.workspaceID, ID: id}); store.IsNotFound(err) {
				return errContactGone
			} else if err != nil {
				return err
			}
			if err := visibleContact(ctx, q, p, id); err != nil {
				return err
			}
		}
		return q.DismissContactDuplicate(ctx, store.DismissContactDuplicateParams{
			WorkspaceID: p.workspaceID, ContactA: a, ContactB: b, MemberID: p.memberRef(), Now: s.now(),
		})
	})
	if err != nil {
		return nil, err
	}
	return oas.DismissContactDuplicate204Response{}, nil
}

func (s *Server) RestoreContactDuplicate(ctx context.Context, req oas.RestoreContactDuplicateRequestObject) (oas.RestoreContactDuplicateResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	a, b, err := orderedPair(req.Params.A, req.Params.B)
	if err != nil {
		return nil, err
	}
	if err := s.st.RestoreContactDuplicate(ctx, store.RestoreContactDuplicateParams{WorkspaceID: p.workspaceID, ContactA: a, ContactB: b}); err != nil {
		return nil, err
	}
	return oas.RestoreContactDuplicate204Response{}, nil
}
