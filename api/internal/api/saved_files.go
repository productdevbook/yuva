package api

import (
	"context"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"slices"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxSavedFiles = 10

var (
	errSavedFileMissing    = problem(http.StatusNotFound, "not_found", "no such saved file")
	errTooManySavedFiles   = errValidation("a saved reply holds at most 10 files")
	errDraftsOnlySavedFile = problem(http.StatusForbidden, "bot_sending_disabled", "this connection was approved to write drafts only; it cannot change the files of saved replies")
)

const codeSavedFileGone = "saved_file_gone"

func savedFileGone(id uuid.UUID) error {
	return &apiError{
		Status: http.StatusUnprocessableEntity, Code: codeSavedFileGone, Detail: "a saved file no longer exists; remove it and add it again", Field: id.String(),
	}
}

func isSavedFileGone(err error) bool {
	var ae *apiError
	return errors.As(err, &ae) && ae.Code == codeSavedFileGone
}

func savedFileBody(f store.SavedFile) oas.SavedFile {
	return oas.SavedFile{Id: f.ID, Filename: f.Filename, ContentType: f.ContentType, SizeBytes: f.SizeBytes}
}

// savedFilesOf are the files of canned replies and macros, by the reply's or macro's id.
func savedFilesOf(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, owners ...uuid.UUID) (map[uuid.UUID][]oas.SavedFile, error) {
	out := make(map[uuid.UUID][]oas.SavedFile, len(owners))
	for _, id := range owners {
		out[id] = []oas.SavedFile{}
	}
	rows, err := q.ListSavedFiles(ctx, store.ListSavedFilesParams{WorkspaceID: workspaceID, OwnerIds: owners})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		owner := r.CannedReplyID
		if owner == nil {
			owner = r.MacroID
		}
		out[*owner] = append(out[*owner], savedFileBody(r))
	}
	return out, nil
}

func (s *Server) readSavedFile(r *multipart.Reader, workspaceID uuid.UUID) (*upload, error) {
	var u *upload
	fail := func(err error) (*upload, error) {
		(&messageInput{files: []*upload{u}}).close()
		return nil, uploadError(err)
	}
	for {
		part, err := r.NextPart()
		if errors.Is(err, io.EOF) {
			if u == nil {
				return nil, errValidation("file is required")
			}
			return u, nil
		}
		if err != nil {
			return fail(err)
		}
		if part.FormName() != "file" {
			return fail(errValidation("unknown form field " + part.FormName()))
		}
		if u != nil {
			return fail(errValidation("send one file"))
		}
		if u, err = s.spool(workspaceID, part, s.serverLimits()); err != nil {
			return fail(err)
		}
		u.key = workspaceID.String() + "/saved-files/" + u.id.String()
	}
}

// savedFileOwner is the canned reply or macro whose files change; exactly one is set.
type savedFileOwner struct {
	canned, macro *uuid.UUID
}

func (o savedFileOwner) id() uuid.UUID {
	if o.canned != nil {
		return *o.canned
	}
	return *o.macro
}

// lockSavedFileOwner checks again what the caller may edit: the upload took its time.
func (s *Server) lockSavedFileOwner(ctx context.Context, q *store.Queries, p principal, o savedFileOwner) error {
	if _, err := q.LockWorkspaceKey(ctx, p.workspaceID); err != nil {
		return err
	}
	if o.canned != nil {
		_, err := q.LockCannedReply(ctx, store.LockCannedReplyParams{WorkspaceID: p.workspaceID, ID: *o.canned})
		if store.IsNotFound(err) {
			return errCannedReplyGone
		}
		if err != nil {
			return err
		}
		_, err = s.cannedFilesOwner(ctx, q, p, *o.canned)
		return err
	}
	_, err := q.LockMacro(ctx, store.LockMacroParams{WorkspaceID: p.workspaceID, ID: *o.macro})
	if store.IsNotFound(err) {
		return errMacroGone
	}
	if err != nil {
		return err
	}
	_, err = s.macroFilesOwner(ctx, q, p, *o.macro)
	return err
}

func (s *Server) touchSavedFileOwner(ctx context.Context, q *store.Queries, p principal, o savedFileOwner) error {
	if o.canned == nil {
		return q.TouchMacro(ctx, store.TouchMacroParams{WorkspaceID: p.workspaceID, ID: *o.macro, Now: s.now()})
	}
	kind, member, key := savedBy(p)
	return q.SaveCannedReplyFiles(ctx, store.SaveCannedReplyFilesParams{
		WorkspaceID: p.workspaceID, ID: *o.canned, SavedByKind: &kind, SavedByMemberID: member, SavedByApiKeyID: key, Now: s.now(),
	})
}

func (s *Server) addSavedFile(ctx context.Context, p principal, o savedFileOwner, body *multipart.Reader) (oas.SavedFile, error) {
	u, err := s.readSavedFile(body, p.workspaceID)
	if err != nil {
		return oas.SavedFile{}, err
	}
	in := &messageInput{files: []*upload{u}}
	defer in.close()
	stored, err := s.putUploads(ctx, in)
	if err != nil {
		return oas.SavedFile{}, err
	}
	var f store.SavedFile
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		if err := s.lockSavedFileOwner(ctx, q, p, o); err != nil {
			return err
		}
		held, err := q.ListSavedFiles(ctx, store.ListSavedFilesParams{WorkspaceID: p.workspaceID, OwnerIds: []uuid.UUID{o.id()}})
		if err != nil {
			return err
		}
		if len(held) >= maxSavedFiles {
			return errTooManySavedFiles
		}
		if f, err = q.CreateSavedFile(ctx, store.CreateSavedFileParams{
			ID: u.id, WorkspaceID: p.workspaceID, CannedReplyID: o.canned, MacroID: o.macro, StorageKey: u.key,
			Filename: u.filename, ContentType: u.contentType, SizeBytes: u.size, CreatedAt: s.now(),
		}); err != nil {
			return err
		}
		return s.touchSavedFileOwner(ctx, q, p, o)
	})
	if err != nil {
		s.deleteObjects(ctx, stored)
		return oas.SavedFile{}, err
	}
	return savedFileBody(f), nil
}

func (s *Server) removeSavedFile(ctx context.Context, p principal, o savedFileOwner, id uuid.UUID) error {
	return s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := s.lockSavedFileOwner(ctx, q, p, o); err != nil {
			return err
		}
		key, err := q.DeleteSavedFile(ctx, store.DeleteSavedFileParams{WorkspaceID: p.workspaceID, ID: id, OwnerID: o.id()})
		if store.IsNotFound(err) {
			return errSavedFileMissing
		}
		if err != nil {
			return err
		}
		events.deleteStored(p.workspaceID, []string{key})
		return s.touchSavedFileOwner(ctx, q, p, o)
	})
}

func (s *Server) openSavedFile(ctx context.Context, p principal, owner, id uuid.UUID) (store.SavedFile, io.ReadCloser, error) {
	f, err := s.st.GetSavedFile(ctx, store.GetSavedFileParams{WorkspaceID: p.workspaceID, ID: id, OwnerID: owner})
	if store.IsNotFound(err) {
		return f, nil, errSavedFileMissing
	}
	if err != nil {
		return f, nil, err
	}
	body, err := s.objects.Open(ctx, f.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return f, nil, errSavedFileMissing
	}
	return f, body, err
}

func attachmentDisposition(filename string) *string {
	d := mime.FormatMediaType("attachment", map[string]string{"filename": filename})
	if d == "" {
		d = "attachment"
	}
	return &d
}

// cannedFilesOwner is a canned reply the caller may edit.
func (s *Server) cannedFilesOwner(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (savedFileOwner, error) {
	if err := requireManagerOrKey(p); err != nil {
		return savedFileOwner{}, err
	}
	_, _, err := s.cannedFor(ctx, q, p, id)
	return savedFileOwner{canned: &id}, err
}

// macroFilesOwner is a macro the caller may edit.
func (s *Server) macroFilesOwner(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (savedFileOwner, error) {
	m, _, err := macroFor(ctx, q, p, id)
	if err != nil {
		return savedFileOwner{}, err
	}
	return savedFileOwner{macro: &id}, mayWriteMacro(p, m.OwnerMemberID != nil)
}

func mayChangeSavedFiles(p principal) error {
	if p.draftsOnly {
		return errDraftsOnlySavedFile
	}
	return nil
}

func (s *Server) CreateCannedReplyFile(ctx context.Context, req oas.CreateCannedReplyFileRequestObject) (oas.CreateCannedReplyFileResponseObject, error) {
	p := principalFrom(ctx)
	o, err := s.cannedFilesOwner(ctx, s.st.Queries, p, req.CannedReplyId)
	if err != nil {
		return nil, err
	}
	if err := mayChangeSavedFiles(p); err != nil {
		return nil, err
	}
	f, err := s.addSavedFile(ctx, p, o, req.Body)
	if err != nil {
		return nil, err
	}
	return oas.CreateCannedReplyFile201JSONResponse(f), nil
}

func (s *Server) DownloadCannedReplyFile(ctx context.Context, req oas.DownloadCannedReplyFileRequestObject) (oas.DownloadCannedReplyFileResponseObject, error) {
	p := principalFrom(ctx)
	o, err := s.cannedFilesOwner(ctx, s.st.Queries, p, req.CannedReplyId)
	if err != nil {
		return nil, err
	}
	f, body, err := s.openSavedFile(ctx, p, o.id(), req.SavedFileId)
	if err != nil {
		return nil, err
	}
	return oas.DownloadCannedReplyFile200AsteriskResponse{
		Body: body, ContentType: f.ContentType, ContentLength: f.SizeBytes,
		Headers: oas.DownloadCannedReplyFile200ResponseHeaders{ContentDisposition: attachmentDisposition(f.Filename), XContentTypeOptions: new("nosniff")},
	}, nil
}

func (s *Server) DeleteCannedReplyFile(ctx context.Context, req oas.DeleteCannedReplyFileRequestObject) (oas.DeleteCannedReplyFileResponseObject, error) {
	p := principalFrom(ctx)
	o, err := s.cannedFilesOwner(ctx, s.st.Queries, p, req.CannedReplyId)
	if err != nil {
		return nil, err
	}
	if err := mayChangeSavedFiles(p); err != nil {
		return nil, err
	}
	if err := s.removeSavedFile(ctx, p, o, req.SavedFileId); err != nil {
		return nil, err
	}
	return oas.DeleteCannedReplyFile204Response{}, nil
}

func (s *Server) CreateMacroFile(ctx context.Context, req oas.CreateMacroFileRequestObject) (oas.CreateMacroFileResponseObject, error) {
	p := principalFrom(ctx)
	o, err := s.macroFilesOwner(ctx, s.st.Queries, p, req.MacroId)
	if err != nil {
		return nil, err
	}
	if err := mayChangeSavedFiles(p); err != nil {
		return nil, err
	}
	f, err := s.addSavedFile(ctx, p, o, req.Body)
	if err != nil {
		return nil, err
	}
	return oas.CreateMacroFile201JSONResponse(f), nil
}

func (s *Server) DownloadMacroFile(ctx context.Context, req oas.DownloadMacroFileRequestObject) (oas.DownloadMacroFileResponseObject, error) {
	p := principalFrom(ctx)
	o, err := s.macroFilesOwner(ctx, s.st.Queries, p, req.MacroId)
	if err != nil {
		return nil, err
	}
	f, body, err := s.openSavedFile(ctx, p, o.id(), req.SavedFileId)
	if err != nil {
		return nil, err
	}
	return oas.DownloadMacroFile200AsteriskResponse{
		Body: body, ContentType: f.ContentType, ContentLength: f.SizeBytes,
		Headers: oas.DownloadMacroFile200ResponseHeaders{ContentDisposition: attachmentDisposition(f.Filename), XContentTypeOptions: new("nosniff")},
	}, nil
}

func (s *Server) DeleteMacroFile(ctx context.Context, req oas.DeleteMacroFileRequestObject) (oas.DeleteMacroFileResponseObject, error) {
	p := principalFrom(ctx)
	o, err := s.macroFilesOwner(ctx, s.st.Queries, p, req.MacroId)
	if err != nil {
		return nil, err
	}
	if err := mayChangeSavedFiles(p); err != nil {
		return nil, err
	}
	if err := s.removeSavedFile(ctx, p, o, req.SavedFileId); err != nil {
		return nil, err
	}
	return oas.DeleteMacroFile204Response{}, nil
}

// savedCopies are uploads that copy saved files under keys of their own.
func savedCopies(workspaceID uuid.UUID, files []store.SavedFile) []*upload {
	out := make([]*upload, len(files))
	for i, f := range files {
		id := newID()
		out[i] = &upload{
			id: id, key: workspaceID.String() + "/attachments/" + id.String(), filename: f.Filename, contentType: f.ContentType, size: f.SizeBytes,
			saved: &savedSource{id: f.ID, key: f.StorageKey},
		}
	}
	return out
}

// savedFilesFit holds saved files to the limits of the conversation's channel, which may be
// narrower than the server's they were saved under.
func (s *Server) savedFilesFit(ctx context.Context, q *store.Queries, c store.Conversation, files []store.SavedFile) error {
	if len(files) == 0 {
		return nil
	}
	limits, err := s.channelLimits(ctx, q, c.WorkspaceID, c.ChannelID)
	if err != nil {
		return err
	}
	for _, f := range files {
		if f.SizeBytes > limits.maxBytes {
			return limits.tooLarge()
		}
		if !limits.allows(f.ContentType) {
			return limits.typeRefused()
		}
	}
	return nil
}

// addSavedFiles adds copies of the files saved_file_ids names to the message's files.
func (s *Server) addSavedFiles(ctx context.Context, p principal, c store.Conversation, in *messageInput) error {
	if len(in.saved) == 0 {
		return nil
	}
	q := s.st.Queries
	rows, err := q.ListUsableSavedFiles(ctx, store.ListUsableSavedFilesParams{WorkspaceID: p.workspaceID, Ids: in.saved, MemberID: p.memberRef()})
	if err != nil {
		return err
	}
	seen, err := seenInboxes(ctx, q, p)
	if err != nil {
		return err
	}
	files := make([]store.SavedFile, len(in.saved))
	for i, id := range in.saved {
		at := slices.IndexFunc(rows, func(r store.ListUsableSavedFilesRow) bool { return r.SavedFile.ID == id })
		if at < 0 || !scopeVisible(rows[at].InboxIds, seen, nil) {
			return savedFileGone(id)
		}
		files[i] = rows[at].SavedFile
	}
	if err := s.savedFilesFit(ctx, q, c, files); err != nil {
		return err
	}
	in.files = append(in.files, savedCopies(p.workspaceID, files)...)
	return nil
}

// dropMemberMacroFiles deletes the files of a member's personal macros before the macros go with
// the member; it returns their stored keys. The member's row keeps new macros out until then.
func dropMemberMacroFiles(ctx context.Context, q *store.Queries, workspaceID, memberID uuid.UUID) ([]string, error) {
	if _, err := q.LockMemberRow(ctx, store.LockMemberRowParams{WorkspaceID: workspaceID, ID: memberID}); err != nil {
		return nil, err
	}
	ids, err := q.LockMemberMacros(ctx, store.LockMemberMacrosParams{WorkspaceID: workspaceID, MemberID: memberID})
	if err != nil || len(ids) == 0 {
		return nil, err
	}
	return q.DeleteSavedFilesOf(ctx, store.DeleteSavedFilesOfParams{WorkspaceID: workspaceID, OwnerIds: ids})
}
