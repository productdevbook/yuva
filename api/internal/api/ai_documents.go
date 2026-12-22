package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiDocumentMax      = 100_000
	aiDocumentsDefault = 200
	aiDocumentWaiting  = string(oas.AiDocumentWaiting)
	aiAudienceTeam     = string(oas.AiAudienceTeam)
)

var errAIDocumentGone = problem(http.StatusNotFound, "not_found", "document not found")

// mayTellCustomers guards what the agent may repeat to every customer, as mayPublishHelp does for the public
// side of a help center.
func mayTellCustomers(p principal) error {
	if p.isGrant() {
		return errMemberSessionRequired
	}
	if p.isKey() {
		return requireScope(p, oas.HelpPublish)
	}
	return requireManager(p)
}

// aiDocumentVersion tells apart everything an editor sees of a document. None of its texts holds a zero byte.
func aiDocumentVersion(d store.AiDocument) string {
	sum := sha256.Sum256([]byte(strings.Join([]string{d.Title, d.Locale, d.Audience, d.Body}, "\x00")))
	return hex.EncodeToString(sum[:16])
}

func aiDocumentConflict(cur store.AiDocument) error {
	e := problem(http.StatusConflict, "version_conflict", "the document was changed by someone else since")
	e.Extra = map[string]any{"document": aiDocumentOut(cur)}
	return e
}

func aiDocumentOut(d store.AiDocument) oas.AiDocument {
	return oas.AiDocument{
		Id: d.ID, InboxId: d.InboxID, Title: d.Title, Locale: d.Locale, Kind: oas.AiDocumentKind(d.Kind), Audience: oas.AiAudience(d.Audience),
		State: oas.AiDocumentState(d.State), Body: &d.Body, Version: new(aiDocumentVersion(d)), Characters: int32(utf8.RuneCountInString(d.Body)),
		CreatedByMemberId: d.CreatedByMemberID, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt,
	}
}

func aiDocumentBody(v string) (string, error) {
	if strings.TrimSpace(v) == "" || utf8.RuneCountInString(v) > aiDocumentMax {
		return "", errValidation("body must be 1 to 100000 characters")
	}
	if strings.ContainsRune(v, 0) {
		return "", errValidation("body must be plain text")
	}
	return v, nil
}

func (s *Server) ListAiDocuments(ctx context.Context, req oas.ListAiDocumentsRequestObject) (oas.ListAiDocumentsResponseObject, error) {
	p := principalFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	before, beforeID, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	in, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListAiDocuments(ctx, store.ListAiDocumentsParams{WorkspaceID: p.workspaceID, InboxID: in.ID, Before: before, BeforeID: beforeID, Lim: lim + 1})
	if err != nil {
		return nil, err
	}
	out := oas.AiDocumentPage{Items: []oas.AiDocument{}}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		last := rows[len(rows)-1]
		out.NextCursor = new(encodeCursor(last.CreatedAt, last.ID))
	}
	for _, d := range rows {
		out.Items = append(out.Items, oas.AiDocument{
			Id: d.ID, InboxId: d.InboxID, Title: d.Title, Locale: d.Locale, Kind: oas.AiDocumentKind(d.Kind), Audience: oas.AiAudience(d.Audience),
			State: oas.AiDocumentState(d.State), Characters: d.Characters, CreatedByMemberId: d.CreatedByMemberID, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt,
		})
	}
	return oas.ListAiDocuments200JSONResponse(out), nil
}

func (s *Server) CreateAiDocument(ctx context.Context, req oas.CreateAiDocumentRequestObject) (oas.CreateAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	b := req.Body
	if !b.Audience.Valid() {
		return nil, errValidation("audience must be customers or team")
	}
	if b.Audience == oas.AiAudienceCustomers {
		if err := mayTellCustomers(p); err != nil {
			return nil, err
		}
	}
	title, err := aiPlain(b.Title, 3, 200, "title")
	if err != nil {
		return nil, err
	}
	body, err := aiDocumentBody(b.Body)
	if err != nil {
		return nil, err
	}
	if b.Locale != nil {
		if err := validHelpLocale(*b.Locale, "locale"); err != nil {
			return nil, err
		}
	}
	most := s.ai.MaxDocuments
	if most <= 0 {
		most = aiDocumentsDefault
	}
	var doc store.AiDocument
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		in, err := visibleInbox(ctx, q, p, req.InboxId)
		if err != nil {
			return err
		}
		a, err := s.setUpAI(ctx, q, ev, in)
		if err != nil {
			return err
		}
		n, err := q.CountAiDocuments(ctx, store.CountAiDocumentsParams{WorkspaceID: p.workspaceID, InboxID: a.InboxID})
		if err != nil {
			return err
		}
		if n >= int64(most) {
			return errHostedLimit(oas.LimitAiMaxDocuments, "an inbox can have at most "+strconv.Itoa(most)+" documents")
		}
		arg := store.CreateAiDocumentParams{
			ID: newID(), WorkspaceID: p.workspaceID, InboxID: a.InboxID, Title: title, Locale: in.DefaultLocale, Kind: string(oas.AiDocumentText),
			Audience: string(b.Audience), Body: body, MemberID: p.memberRef(), Now: s.now(),
		}
		if b.Locale != nil {
			arg.Locale = *b.Locale
		}
		if doc, err = q.CreateAiDocument(ctx, arg); err != nil {
			return err
		}
		ev.job(AIIndexDocumentArgs{WorkspaceID: p.workspaceID, DocumentID: doc.ID}, nil)
		return s.audit(ctx, q, p, oas.AuditAiDocumentAdded, oas.AuditTargetInbox, a.InboxID,
			auditDetails{"document_id": doc.ID, "title": doc.Title, "audience": doc.Audience})
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateAiDocument201JSONResponse(aiDocumentOut(doc)), nil
}

func visibleAIDocument(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.AiDocument, error) {
	d, err := q.GetAiDocument(ctx, store.GetAiDocumentParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return d, errAIDocumentGone
	}
	if err != nil {
		return d, err
	}
	ok, err := canSeeInbox(ctx, q, p, d.InboxID)
	if err == nil && !ok {
		err = errAIDocumentGone
	}
	return d, err
}

// lockAIDocument locks a document the caller may change, after its inbox's agent as every writer of
// passages does.
func lockAIDocument(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.AiDocument, error) {
	d, err := visibleAIDocument(ctx, q, p, id)
	if err != nil {
		return d, err
	}
	if _, err := q.LockAiInbox(ctx, store.LockAiInboxParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID}); store.IsNotFound(err) {
		return d, errAIDocumentGone
	} else if err != nil {
		return d, err
	}
	d, err = q.LockAiDocument(ctx, store.LockAiDocumentParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID, ID: d.ID})
	if store.IsNotFound(err) {
		return d, errAIDocumentGone
	}
	if err == nil && d.Audience != aiAudienceTeam {
		err = mayTellCustomers(p)
	}
	return d, err
}

func (s *Server) GetAiDocument(ctx context.Context, req oas.GetAiDocumentRequestObject) (oas.GetAiDocumentResponseObject, error) {
	d, err := visibleAIDocument(ctx, s.st.Queries, principalFrom(ctx), req.DocumentId)
	if err != nil {
		return nil, err
	}
	return oas.GetAiDocument200JSONResponse(aiDocumentOut(d)), nil
}

func (s *Server) UpdateAiDocument(ctx context.Context, req oas.UpdateAiDocumentRequestObject) (oas.UpdateAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	b := req.Body
	var doc store.AiDocument
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		cur, err := lockAIDocument(ctx, q, p, req.DocumentId)
		if err != nil {
			return err
		}
		next := cur
		if b.Title != nil {
			if next.Title, err = aiPlain(*b.Title, 3, 200, "title"); err != nil {
				return err
			}
		}
		if b.Body != nil {
			if next.Body, err = aiDocumentBody(*b.Body); err != nil {
				return err
			}
		}
		if b.Locale != nil {
			if err := validHelpLocale(*b.Locale, "locale"); err != nil {
				return err
			}
			next.Locale = *b.Locale
		}
		if b.Audience != nil {
			if !b.Audience.Valid() {
				return errValidation("audience must be customers or team")
			}
			next.Audience = string(*b.Audience)
		}
		reread, moved := next.Title != cur.Title || next.Body != cur.Body || next.Locale != cur.Locale, next.Audience != cur.Audience
		if !reread && !moved {
			doc = cur
			return nil
		}
		if moved {
			if err := mayTellCustomers(p); err != nil {
				return err
			}
			if next.Audience != aiAudienceTeam && b.BaseVersion == nil {
				return errValidation("base_version is required to open a document to customers")
			}
		}
		if b.BaseVersion != nil && *b.BaseVersion != aiDocumentVersion(cur) {
			return aiDocumentConflict(cur)
		}
		if reread {
			next.State = aiDocumentWaiting
			ev.job(AIIndexDocumentArgs{WorkspaceID: cur.WorkspaceID, DocumentID: cur.ID}, nil)
		}
		if doc, err = q.UpdateAiDocument(ctx, store.UpdateAiDocumentParams{
			WorkspaceID: cur.WorkspaceID, ID: cur.ID, Title: next.Title, Locale: next.Locale, Audience: next.Audience, Body: next.Body, State: next.State, Now: s.now(),
		}); err != nil || !moved {
			return err
		}
		if next.Audience == aiAudienceTeam {
			if err := s.withdrawAISources(ctx, q, ev, cur.WorkspaceID, cur.InboxID, []uuid.UUID{cur.ID}); err != nil {
				return err
			}
		}
		if doc.State == aiDocumentWaiting {
			// The passages still hold an older text, which nobody opened to the new audience.
			_, err = q.DeleteAiSourcePassages(ctx, store.DeleteAiSourcePassagesParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID, DocumentID: &cur.ID})
		} else {
			err = q.SetAiDocumentAudience(ctx, store.SetAiDocumentAudienceParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID, DocumentID: cur.ID, Audience: next.Audience})
		}
		if err != nil {
			return err
		}
		if err := q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID}); err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditAiDocumentAudienceChanged, oas.AuditTargetInbox, cur.InboxID,
			auditDetails{"document_id": cur.ID, "title": next.Title, "from": cur.Audience, "to": next.Audience})
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateAiDocument200JSONResponse(aiDocumentOut(doc)), nil
}

func (s *Server) DeleteAiDocument(ctx context.Context, req oas.DeleteAiDocumentRequestObject) (oas.DeleteAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		d, err := lockAIDocument(ctx, q, p, req.DocumentId)
		if err != nil {
			return err
		}
		if err := s.withdrawAISources(ctx, q, ev, d.WorkspaceID, d.InboxID, []uuid.UUID{d.ID}); err != nil {
			return err
		}
		if err := q.DeleteAiDocument(ctx, store.DeleteAiDocumentParams{WorkspaceID: d.WorkspaceID, ID: d.ID}); err != nil {
			return err
		}
		if err := q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID}); err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditAiDocumentDeleted, oas.AuditTargetInbox, d.InboxID,
			auditDetails{"document_id": d.ID, "title": d.Title, "audience": d.Audience})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteAiDocument204Response{}, nil
}
