package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiDocumentMax      = 100_000
	aiDocumentsDefault = 200
	aiDocumentWaiting  = string(oas.AiDocumentWaiting)
	aiDocumentReading  = string(oas.AiDocumentReading)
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

// aiDocumentUnchecked says that a model read the text for customers and nobody has compared it with the file yet.
func aiDocumentUnchecked(d store.AiDocument) bool {
	return d.Kind == string(oas.AiDocumentPdf) && d.Audience != aiAudienceTeam && d.ReviewedAt == nil
}

// aiDocumentAudience is who the passages of d are for.
func aiDocumentAudience(d store.AiDocument) string {
	if aiDocumentUnchecked(d) {
		return aiAudienceTeam
	}
	return d.Audience
}

// aiDocumentRead is the state of d once its passages are stored.
func aiDocumentRead(d store.AiDocument) string {
	if aiDocumentUnchecked(d) {
		return string(oas.AiDocumentToReview)
	}
	return string(oas.AiDocumentReady)
}

func aiDocumentHasText(d store.AiDocument) bool {
	return d.State != aiDocumentReading && d.State != string(oas.AiDocumentFailed)
}

func aiDocumentConflict(p principal, cur store.AiDocument) error {
	e := problem(http.StatusConflict, "version_conflict", "the document was changed by someone else since")
	e.Extra = map[string]any{"document": aiDocumentOut(p, cur)}
	return e
}

func aiDocumentOut(p principal, d store.AiDocument) oas.AiDocument {
	out := oas.AiDocument{
		Id: d.ID, InboxId: d.InboxID, Title: d.Title, Locale: d.Locale, Kind: oas.AiDocumentKind(d.Kind), Audience: oas.AiAudience(d.Audience),
		State: oas.AiDocumentState(d.State), Body: &d.Body, Version: new(aiDocumentVersion(d)), Characters: int32(utf8.RuneCountInString(d.Body)),
		Filename: d.Filename, SizeBytes: d.SizeBytes, Pages: d.Pages, Error: (*oas.AiDocumentError)(d.Error),
		ReviewedAt: d.ReviewedAt, ReviewedByMemberId: d.ReviewedByMemberID,
		CreatedByMemberId: d.CreatedByMemberID, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt,
	}
	if d.Kind == string(oas.AiDocumentPdf) && memberSession(p) && requireManager(p) == nil {
		out.CostUsd, out.CostLimitUsd = new(float64(d.CostMicros)/aiMicros), new(float64(d.CostLimitMicros)/aiMicros)
	}
	return out
}

func aiDocumentBody(kind, v string) (string, error) {
	most := aiFileTextMax
	if kind == string(oas.AiDocumentText) {
		most = aiDocumentMax
	}
	if strings.TrimSpace(v) == "" || utf8.RuneCountInString(v) > most {
		return "", errValidation("body must be 1 to " + strconv.Itoa(most) + " characters")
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
		item := aiDocumentOut(p, store.AiDocument{
			ID: d.ID, InboxID: d.InboxID, Title: d.Title, Locale: d.Locale, Kind: d.Kind, Audience: d.Audience, State: d.State,
			Filename: d.Filename, SizeBytes: d.SizeBytes, Pages: d.Pages, Error: d.Error, CostMicros: d.CostMicros, CostLimitMicros: d.CostLimitMicros,
			ReviewedAt: d.ReviewedAt, ReviewedByMemberID: d.ReviewedByMemberID, CreatedByMemberID: d.CreatedByMemberID, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt,
		})
		item.Body, item.Version, item.Characters = nil, nil, d.Characters
		out.Items = append(out.Items, item)
	}
	return oas.ListAiDocuments200JSONResponse(out), nil
}

func (s *Server) CreateAiDocument(ctx context.Context, req oas.CreateAiDocumentRequestObject) (oas.CreateAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	switch {
	case req.JSONBody != nil:
		return s.addAIDocument(ctx, p, req.InboxId, *req.JSONBody, nil)
	case req.MultipartBody != nil:
		if _, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
			return nil, err
		}
		up, err := readAIUpload(req.MultipartBody, "title", "locale", "audience", "confirm_cost_usd")
		if err != nil {
			return nil, err
		}
		in := oas.AiDocumentCreate{Title: up.fields["title"], Audience: oas.AiAudience(up.fields["audience"])}
		if v, ok := up.fields["locale"]; ok {
			in.Locale = &v
		}
		return s.addAIDocument(ctx, p, req.InboxId, in, up)
	}
	return nil, errValidation("send application/json or multipart/form-data")
}

// addAIDocument stores a typed text or, with up, a file.
func (s *Server) addAIDocument(ctx context.Context, p principal, inboxID uuid.UUID, b oas.AiDocumentCreate, up *aiUpload) (oas.CreateAiDocumentResponseObject, error) {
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
	if b.Locale != nil {
		if err := validHelpLocale(*b.Locale, "locale"); err != nil {
			return nil, err
		}
	}
	arg := store.CreateAiDocumentParams{
		ID: newID(), WorkspaceID: p.workspaceID, Title: title, Kind: string(oas.AiDocumentText), Audience: string(b.Audience), State: aiDocumentWaiting,
		MemberID: p.memberRef(), Now: s.now(),
	}
	if up == nil {
		if arg.Body, err = aiDocumentBody(arg.Kind, b.Body); err != nil {
			return nil, err
		}
	} else {
		if err := s.takeAIFile(ctx, p.workspaceID, up); err != nil {
			return nil, err
		}
		arg.Kind, arg.Body, arg.StorageKey, arg.Filename, arg.SizeBytes = string(up.kind), up.text, &up.key, &up.filename, new(int64(len(up.data)))
		if up.isPDF() {
			arg.State, arg.Pages, arg.ReadID, arg.CostLimitMicros = aiDocumentReading, new(int32(up.pages)), new(newID()), up.costLimit
		}
	}
	most := s.ai.MaxDocuments
	if most <= 0 {
		most = aiDocumentsDefault
	}
	var doc store.AiDocument
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		in, err := visibleInbox(ctx, q, p, inboxID)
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
		arg.InboxID, arg.Locale = a.InboxID, in.DefaultLocale
		if b.Locale != nil {
			arg.Locale = *b.Locale
		}
		if doc, err = q.CreateAiDocument(ctx, arg); err != nil {
			return err
		}
		if err := startAIDocument(ctx, q, ev, doc); err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditAiDocumentAdded, oas.AuditTargetInbox, a.InboxID,
			auditDetails{"document_id": doc.ID, "title": doc.Title, "audience": doc.Audience})
	})
	if err != nil {
		if up != nil {
			s.deleteObjects(ctx, []string{up.key})
		}
		return nil, err
	}
	return oas.CreateAiDocument201JSONResponse(aiDocumentOut(p, doc)), nil
}

// startAIDocument queues what makes the passages of a new text or file.
func startAIDocument(ctx context.Context, q *store.Queries, ev *eventBatch, d store.AiDocument) error {
	if d.State != aiDocumentReading {
		ev.job(AIIndexDocumentArgs{WorkspaceID: d.WorkspaceID, DocumentID: d.ID}, nil)
		return nil
	}
	first, pages := pdfParts(int(*d.Pages))
	if err := q.AddAiDocumentParts(ctx, store.AddAiDocumentPartsParams{
		WorkspaceID: d.WorkspaceID, InboxID: d.InboxID, DocumentID: d.ID, FirstPages: first, Pages: pages,
	}); err != nil {
		return err
	}
	ev.job(AIReadDocumentArgs{WorkspaceID: d.WorkspaceID, DocumentID: d.ID, ReadID: *d.ReadID}, nil)
	return nil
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

// lockAIDocument locks a document the caller may change, after its inbox and that inbox's agent as every writer of
// passages does. Deleting the inbox waits for the share lock and then finds the files stored meanwhile.
func lockAIDocument(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.AiDocument, error) {
	d, err := visibleAIDocument(ctx, q, p, id)
	if err != nil {
		return d, err
	}
	if _, err := q.ShareInboxPurpose(ctx, store.ShareInboxPurposeParams{WorkspaceID: d.WorkspaceID, ID: d.InboxID}); store.IsNotFound(err) {
		return d, errAIDocumentGone
	} else if err != nil {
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
	p := principalFrom(ctx)
	d, err := visibleAIDocument(ctx, s.st.Queries, p, req.DocumentId)
	if err != nil {
		return nil, err
	}
	return oas.GetAiDocument200JSONResponse(aiDocumentOut(p, d)), nil
}

func (s *Server) UpdateAiDocument(ctx context.Context, req oas.UpdateAiDocumentRequestObject) (oas.UpdateAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	doc, err := s.changeAIDocument(ctx, p, req.DocumentId, req.Body, nil)
	if err != nil {
		return nil, err
	}
	return oas.UpdateAiDocument200JSONResponse(aiDocumentOut(p, doc)), nil
}

// changeAIDocument applies b to a document. allow, when given, judges the locked document first.
func (s *Server) changeAIDocument(ctx context.Context, p principal, id uuid.UUID, b *oas.AiDocumentUpdate, allow func(store.AiDocument) error) (store.AiDocument, error) {
	var doc store.AiDocument
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		cur, err := lockAIDocument(ctx, q, p, id)
		if err != nil {
			return err
		}
		if allow != nil {
			if err := allow(cur); err != nil {
				return err
			}
		}
		next := cur
		if b.Title != nil {
			if next.Title, err = aiPlain(*b.Title, 3, 200, "title"); err != nil {
				return err
			}
		}
		if b.Body != nil {
			if !aiDocumentHasText(cur) {
				return errAIDocumentNotRead
			}
			if next.Body, err = aiDocumentBody(cur.Kind, *b.Body); err != nil {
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
			return aiDocumentConflict(p, cur)
		}
		switch {
		case !aiDocumentHasText(cur):
		case reread:
			next.State = aiDocumentWaiting
			ev.job(AIIndexDocumentArgs{WorkspaceID: cur.WorkspaceID, DocumentID: cur.ID}, nil)
		case cur.State != aiDocumentWaiting:
			next.State = aiDocumentRead(next)
		}
		if doc, err = q.UpdateAiDocument(ctx, store.UpdateAiDocumentParams{
			WorkspaceID: cur.WorkspaceID, ID: cur.ID, Title: next.Title, Locale: next.Locale, Audience: next.Audience, Body: next.Body, State: next.State, Now: s.now(),
		}); err != nil || !moved {
			return err
		}
		if aiDocumentAudience(next) != aiDocumentAudience(cur) {
			if err := s.readdressDocument(ctx, q, ev, doc); err != nil {
				return err
			}
		}
		return s.audit(ctx, q, p, oas.AuditAiDocumentAudienceChanged, oas.AuditTargetInbox, cur.InboxID,
			auditDetails{"document_id": cur.ID, "title": next.Title, "from": cur.Audience, "to": next.Audience})
	})
	return doc, err
}

// readdressDocument makes the passages of a document, whose agent the caller holds, be for its audience as it is now.
func (s *Server) readdressDocument(ctx context.Context, q *store.Queries, ev *eventBatch, d store.AiDocument) error {
	audience := aiDocumentAudience(d)
	if audience == aiAudienceTeam {
		if err := s.withdrawAISources(ctx, q, ev, d.WorkspaceID, d.InboxID, []uuid.UUID{d.ID}); err != nil {
			return err
		}
	}
	var err error
	if d.State == aiDocumentWaiting {
		// The passages still hold an older text, which nobody opened to the new audience.
		_, err = q.DeleteAiSourcePassages(ctx, store.DeleteAiSourcePassagesParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID, DocumentID: &d.ID})
	} else {
		err = q.SetAiDocumentAudience(ctx, store.SetAiDocumentAudienceParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID, DocumentID: d.ID, Audience: audience})
	}
	if err != nil {
		return err
	}
	return q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: d.WorkspaceID, InboxID: d.InboxID})
}

func (s *Server) DownloadAiDocumentFile(ctx context.Context, req oas.DownloadAiDocumentFileRequestObject) (oas.DownloadAiDocumentFileResponseObject, error) {
	d, err := visibleAIDocument(ctx, s.st.Queries, principalFrom(ctx), req.DocumentId)
	if err != nil {
		return nil, err
	}
	if d.Kind == string(oas.AiDocumentText) {
		return nil, errAIDocumentNoFile
	}
	body, err := s.objects.Open(ctx, *d.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, errAIDocumentNoFile
	}
	if err != nil {
		return nil, err
	}
	return oas.DownloadAiDocumentFile200AsteriskResponse{
		Body: body, ContentType: aiFileType(oas.AiDocumentKind(d.Kind)), ContentLength: *d.SizeBytes,
		Headers: oas.DownloadAiDocumentFile200ResponseHeaders{ContentDisposition: attachmentDisposition(*d.Filename), XContentTypeOptions: new("nosniff")},
	}, nil
}

func (s *Server) ReplaceAiDocumentFile(ctx context.Context, req oas.ReplaceAiDocumentFileRequestObject) (oas.ReplaceAiDocumentFileResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	cur, err := visibleAIDocument(ctx, s.st.Queries, p, req.DocumentId)
	if err != nil {
		return nil, err
	}
	if cur.Kind == string(oas.AiDocumentText) {
		return nil, errAIDocumentNoFile
	}
	if cur.Audience != aiAudienceTeam {
		if err := mayTellCustomers(p); err != nil {
			return nil, err
		}
	}
	up, err := readAIUpload(req.Body, "base_version", "confirm_cost_usd")
	if err != nil {
		return nil, err
	}
	base := up.fields["base_version"]
	if base == "" {
		return nil, errValidation("base_version is required")
	}
	if err := s.takeAIFile(ctx, p.workspaceID, up); err != nil {
		return nil, err
	}
	var doc store.AiDocument
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		cur, err := lockAIDocument(ctx, q, p, req.DocumentId)
		if err != nil {
			return err
		}
		if base != aiDocumentVersion(cur) {
			return aiDocumentConflict(p, cur)
		}
		if err := s.withdrawAISources(ctx, q, ev, cur.WorkspaceID, cur.InboxID, []uuid.UUID{cur.ID}); err != nil {
			return err
		}
		if _, err := q.DeleteAiSourcePassages(ctx, store.DeleteAiSourcePassagesParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID, DocumentID: &cur.ID}); err != nil {
			return err
		}
		if err := q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID}); err != nil {
			return err
		}
		if err := q.DeleteAiDocumentParts(ctx, store.DeleteAiDocumentPartsParams{WorkspaceID: cur.WorkspaceID, DocumentID: cur.ID}); err != nil {
			return err
		}
		arg := store.ReplaceAiDocumentFileParams{
			WorkspaceID: cur.WorkspaceID, ID: cur.ID, Kind: string(up.kind), Body: up.text, State: aiDocumentWaiting,
			StorageKey: &up.key, Filename: &up.filename, SizeBytes: new(int64(len(up.data))), Now: s.now(),
		}
		if up.isPDF() {
			arg.State, arg.Pages, arg.ReadID, arg.CostLimitMicros = aiDocumentReading, new(int32(up.pages)), new(newID()), up.costLimit
		}
		if doc, err = q.ReplaceAiDocumentFile(ctx, arg); err != nil {
			return err
		}
		ev.deleteStored(cur.WorkspaceID, []string{*cur.StorageKey})
		return startAIDocument(ctx, q, ev, doc)
	})
	if err != nil {
		s.deleteObjects(ctx, []string{up.key})
		return nil, err
	}
	return oas.ReplaceAiDocumentFile200JSONResponse(aiDocumentOut(p, doc)), nil
}

func (s *Server) RetryAiDocument(ctx context.Context, req oas.RetryAiDocumentRequestObject) (oas.RetryAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	var doc store.AiDocument
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		cur, err := lockAIDocument(ctx, q, p, req.DocumentId)
		if err != nil {
			return err
		}
		if cur.State != string(oas.AiDocumentFailed) {
			return errAIDocumentNoRetry
		}
		if deref(cur.Error) == string(oas.AiDocumentErrorTooLong) {
			return errAIFileLong
		}
		conn, err := s.aiMayRead(ctx, q, cur.WorkspaceID)
		if err != nil {
			return err
		}
		parts, err := q.ResetAiDocumentParts(ctx, store.ResetAiDocumentPartsParams{
			WorkspaceID: cur.WorkspaceID, DocumentID: cur.ID, Again: deref(cur.Error) == string(oas.AiDocumentErrorNoText),
		})
		if err != nil {
			return err
		}
		limit := cur.CostLimitMicros
		var confirmed *float64
		if req.Body != nil {
			confirmed = req.Body.ConfirmCostUsd
		}
		if confirmed == nil {
			confirmed = new(max(float64(limit-cur.CostMicros)/aiMicros, 0))
		}
		left, err := aiReadLimit(conn.Provider, parts, confirmed)
		if err != nil {
			return err
		}
		limit = cur.CostMicros + left
		read := newID()
		if doc, err = q.RetryAiDocument(ctx, store.RetryAiDocumentParams{WorkspaceID: cur.WorkspaceID, ID: cur.ID, ReadID: read, CostLimitMicros: limit, Now: s.now()}); err != nil {
			return err
		}
		ev.job(AIReadDocumentArgs{WorkspaceID: cur.WorkspaceID, DocumentID: cur.ID, ReadID: read}, nil)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.RetryAiDocument200JSONResponse(aiDocumentOut(p, doc)), nil
}

func (s *Server) ConfirmAiDocument(ctx context.Context, req oas.ConfirmAiDocumentRequestObject) (oas.ConfirmAiDocumentResponseObject, error) {
	p := principalFrom(ctx)
	if !memberSession(p) {
		return nil, errMemberSessionRequired
	}
	if err := requireManager(p); err != nil {
		return nil, err
	}
	var doc store.AiDocument
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		cur, err := lockAIDocument(ctx, q, p, req.DocumentId)
		if err != nil {
			return err
		}
		if !aiDocumentUnchecked(cur) || !aiDocumentHasText(cur) {
			return errAIDocumentNoReview
		}
		if req.Body.BaseVersion != aiDocumentVersion(cur) {
			return aiDocumentConflict(p, cur)
		}
		state := cur.State
		if state != aiDocumentWaiting {
			state = string(oas.AiDocumentReady)
		}
		if doc, err = q.ReviewAiDocument(ctx, store.ReviewAiDocumentParams{
			WorkspaceID: cur.WorkspaceID, ID: cur.ID, State: state, MemberID: p.memberID, Now: s.now(),
		}); err != nil {
			return err
		}
		return s.readdressDocument(ctx, q, ev, doc)
	})
	if err != nil {
		return nil, err
	}
	return oas.ConfirmAiDocument200JSONResponse(aiDocumentOut(p, doc)), nil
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
		if d.StorageKey != nil {
			ev.deleteStored(d.WorkspaceID, []string{*d.StorageKey})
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
