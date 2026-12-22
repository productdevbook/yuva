package api

import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/analytics"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	contactDataExportTTL       = 7 * 24 * time.Hour
	contactDataExportTimeout   = time.Hour
	contactDataExportAttempts  = 3
	contactDataExportKeyPrefix = "contact-exports/"
	contactDataExportSweep     = contactDataExportTimeout + 10*time.Minute
	contactDataExportFormat    = 1
	contactDataExportPage      = 200
	contactDataExportCleanup   = 500
	maxExportedFileName        = 120
	maxExportedFileBytes       = 255
)

var maxContactDataExportBytes int64 = 2 << 30

// ContactDataExportArgs writes one export's ZIP.
type ContactDataExportArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ExportID    uuid.UUID `json:"export_id"`
}

func (ContactDataExportArgs) Kind() string { return "contact_data_export" }

func (ContactDataExportArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.ImportQueue, MaxAttempts: contactDataExportAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type contactDataExportWorker struct {
	river.WorkerDefaults[ContactDataExportArgs]
	s *Server
}

func (w *contactDataExportWorker) Timeout(*river.Job[ContactDataExportArgs]) time.Duration {
	return contactDataExportTimeout
}

func (w *contactDataExportWorker) Work(ctx context.Context, job *river.Job[ContactDataExportArgs]) error {
	err := w.s.RunContactDataExport(ctx, job.Args.WorkspaceID, job.Args.ExportID)
	if err != nil && job.Attempt >= job.MaxAttempts {
		return errors.Join(err, w.s.failContactDataExport(context.WithoutCancel(ctx), job.Args.WorkspaceID, job.Args.ExportID, oas.ContactDataExportInternal))
	}
	return err
}

// ContactDataExportSweepArgs deletes an export's file when its row is gone. Each run of an export queues one
// for after its time is up, so a file stored by a run that then stopped or failed goes too.
type ContactDataExportSweepArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ExportID    uuid.UUID `json:"export_id"`
}

func (ContactDataExportSweepArgs) Kind() string { return "contact_data_export_sweep" }

type contactDataExportSweepWorker struct {
	river.WorkerDefaults[ContactDataExportSweepArgs]
	s *Server
}

func (w *contactDataExportSweepWorker) Work(ctx context.Context, job *river.Job[ContactDataExportSweepArgs]) error {
	return w.s.SweepContactDataExport(ctx, job.Args.WorkspaceID, job.Args.ExportID)
}

// SweepContactDataExport deletes an export's file unless its row exists; whatever deletes the row later
// deletes the file with it.
func (s *Server) SweepContactDataExport(ctx context.Context, ws, id uuid.UUID) error {
	found, err := s.st.ContactDataExportExists(ctx, store.ContactDataExportExistsParams{WorkspaceID: ws, ID: id})
	if err != nil || found {
		return err
	}
	return s.objects.Delete(ctx, contactDataExportKey(ws, id))
}

func contactDataExportKey(ws, id uuid.UUID) string {
	return contactDataExportKeyPrefix + ws.String() + "/" + id.String() + ".zip"
}

func contactDataExportBody(contactID uuid.UUID, ex store.ContactDataExport) oas.ContactDataExport {
	out := oas.ContactDataExport{
		Id: ex.ID, ContactId: contactID, Status: oas.ContactDataExportStatus(ex.Status), IncludeInternalNotes: ex.IncludeInternalNotes,
		IncludeAttachments: ex.IncludeAttachments, Error: (*oas.ContactDataExportError)(ex.Error), CreatedBy: ex.CreatedBy,
		CreatedAt: ex.CreatedAt, FinishedAt: ex.FinishedAt, ExpiresAt: ex.ExpiresAt,
	}
	if out.Status == oas.ContactDataExportDone {
		out.SizeBytes = new(ex.SizeBytes)
		out.DownloadUrl = new("/v1/contacts/" + contactID.String() + "/data-exports/" + ex.ID.String() + "/download?workspace_id=" + ex.WorkspaceID.String())
	}
	return out
}

// exportableContact is the check every data export operation starts with: who may, and that the
// contact is one the caller sees.
func exportableContact(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) error {
	if err := requireManagerOrFullKey(p); err != nil {
		return err
	}
	found, err := q.ContactExists(ctx, store.ContactExistsParams{WorkspaceID: p.workspaceID, ID: id})
	if err != nil {
		return err
	}
	if !found {
		return errContactGone
	}
	return visibleContact(ctx, q, p, id)
}

func (s *Server) CreateContactDataExport(ctx context.Context, req oas.CreateContactDataExportRequestObject) (oas.CreateContactDataExportResponseObject, error) {
	p := principalFrom(ctx)
	var b oas.ContactDataExportCreate
	if req.Body != nil {
		b = *req.Body
	}
	var out store.ContactDataExport
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		if err := exportableContact(ctx, q, p, req.ContactId); err != nil {
			return err
		}
		if err := q.LockContactDataExportSlots(ctx, p.workspaceID); err != nil {
			return err
		}
		now := s.now()
		n, err := q.CountUnfinishedContactDataExports(ctx, store.CountUnfinishedContactDataExportsParams{WorkspaceID: p.workspaceID, Now: now})
		if err != nil {
			return err
		}
		if n >= maxExportsPerWorkspace {
			return errExportsBusy
		}
		id := newID()
		out, err = q.CreateContactDataExport(ctx, store.CreateContactDataExportParams{
			ID: id, WorkspaceID: p.workspaceID, ContactID: &req.ContactId, IncludeInternalNotes: boolOr(b.IncludeInternalNotes, false),
			IncludeAttachments: boolOr(b.IncludeAttachments, true), StorageKey: contactDataExportKey(p.workspaceID, id),
			CreatedBy: p.memberRef(), Now: now, ExpiresAt: now.Add(contactDataExportTTL),
		})
		if store.IsForeignKeyViolation(err) {
			return errContactGone
		}
		if err != nil {
			return err
		}
		events.job(ContactDataExportArgs{WorkspaceID: p.workspaceID, ExportID: id}, nil)
		return s.audit(ctx, q, p, oas.AuditContactDataExportCreated, oas.AuditTargetContact, req.ContactId,
			auditDetails{"include_internal_notes": out.IncludeInternalNotes})
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateContactDataExport202JSONResponse(contactDataExportBody(req.ContactId, out)), nil
}

func (s *Server) ListContactDataExports(ctx context.Context, req oas.ListContactDataExportsRequestObject) (oas.ListContactDataExportsResponseObject, error) {
	p := principalFrom(ctx)
	if err := exportableContact(ctx, s.st.Queries, p, req.ContactId); err != nil {
		return nil, err
	}
	rows, err := s.st.ListContactDataExports(ctx, store.ListContactDataExportsParams{WorkspaceID: p.workspaceID, ContactID: &req.ContactId, Now: s.now()})
	if err != nil {
		return nil, err
	}
	out := oas.ListContactDataExports200JSONResponse{Items: make([]oas.ContactDataExport, len(rows))}
	for i, ex := range rows {
		out.Items[i] = contactDataExportBody(req.ContactId, ex)
	}
	return out, nil
}

func (s *Server) visibleContactDataExport(ctx context.Context, p principal, contactID, id uuid.UUID) (store.ContactDataExport, error) {
	if err := exportableContact(ctx, s.st.Queries, p, contactID); err != nil {
		return store.ContactDataExport{}, err
	}
	ex, err := s.st.GetContactDataExport(ctx, store.GetContactDataExportParams{WorkspaceID: p.workspaceID, ContactID: &contactID, ID: id, Now: s.now()})
	if store.IsNotFound(err) {
		return ex, errExportGone
	}
	return ex, err
}

func (s *Server) GetContactDataExport(ctx context.Context, req oas.GetContactDataExportRequestObject) (oas.GetContactDataExportResponseObject, error) {
	ex, err := s.visibleContactDataExport(ctx, principalFrom(ctx), req.ContactId, req.ExportId)
	if err != nil {
		return nil, err
	}
	return oas.GetContactDataExport200JSONResponse(contactDataExportBody(req.ContactId, ex)), nil
}

func (s *Server) DeleteContactDataExport(ctx context.Context, req oas.DeleteContactDataExportRequestObject) (oas.DeleteContactDataExportResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := s.visibleContactDataExport(ctx, p, req.ContactId, req.ExportId); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		key, err := q.DeleteContactDataExport(ctx, store.DeleteContactDataExportParams{WorkspaceID: p.workspaceID, ContactID: &req.ContactId, ID: req.ExportId})
		if store.IsNotFound(err) {
			return errExportGone
		}
		events.deleteStored(p.workspaceID, []string{key})
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteContactDataExport204Response{}, nil
}

func (s *Server) DownloadContactDataExport(ctx context.Context, req oas.DownloadContactDataExportRequestObject) (oas.DownloadContactDataExportResponseObject, error) {
	p := principalFrom(ctx)
	ex, err := s.visibleContactDataExport(ctx, p, req.ContactId, req.ExportId)
	if err != nil {
		return nil, err
	}
	if ex.Status != string(oas.ContactDataExportDone) {
		return nil, errExportNotReady
	}
	body, err := s.objects.Open(ctx, ex.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, errExportGone
	}
	if err != nil {
		return nil, err
	}
	if err := s.audit(ctx, s.st.Queries, p, oas.AuditContactDataDownloaded, oas.AuditTargetContact, req.ContactId, nil); err != nil {
		body.Close()
		return nil, err
	}
	disposition := `attachment; filename="contact-` + req.ContactId.String() + "-" + ex.CreatedAt.UTC().Format(time.DateOnly) + `.zip"`
	return oas.DownloadContactDataExport200ApplicationzipResponse{
		Body: body, ContentLength: ex.SizeBytes,
		Headers: oas.DownloadContactDataExport200ResponseHeaders{ContentDisposition: &disposition, CacheControl: new("no-store")},
	}, nil
}

// dropContactDataExports deletes a contact's exports with their files, before the contact goes.
func dropContactDataExports(ctx context.Context, q *store.Queries, events *eventBatch, ws, contactID uuid.UUID) error {
	if err := q.ShareLockContactDataExportReads(ctx, ws); err != nil {
		return err
	}
	keys, err := q.DeleteContactDataExports(ctx, store.DeleteContactDataExportsParams{WorkspaceID: ws, ContactID: &contactID})
	if err != nil {
		return err
	}
	events.deleteStored(ws, keys)
	return nil
}

// dropConversationDataExports deletes the exports that may hold what these conversations lose and
// returns their files, for the caller to delete with its transaction.
func dropConversationDataExports(ctx context.Context, q *store.Queries, ws uuid.UUID, ids []uuid.UUID) ([]string, error) {
	if err := q.ShareLockContactDataExportReads(ctx, ws); err != nil {
		return nil, err
	}
	keys, err := q.DeleteConversationDataExports(ctx, store.DeleteConversationDataExportsParams{WorkspaceID: ws, ConversationIds: ids})
	if err != nil {
		return nil, err
	}
	exportable, err := q.AnyExportableConversation(ctx, store.AnyExportableConversationParams{WorkspaceID: ws, Ids: ids})
	if err != nil || !exportable {
		return keys, err
	}
	bulk, err := dropConversationExports(ctx, q, ws)
	return append(keys, bulk...), err
}

// CleanContactDataExports fails the exports whose job is gone and deletes those past their expiry or
// whose contact is gone, with their files.
func (s *Server) CleanContactDataExports(ctx context.Context) error {
	ids, err := s.st.ListWorkspaceIDs(ctx)
	if err != nil {
		return err
	}
	for _, ws := range ids {
		if err := s.CleanWorkspaceContactDataExports(ctx, ws); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) CleanWorkspaceContactDataExports(ctx context.Context, ws uuid.UUID) error {
	err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		now := s.now()
		keys, err := q.FailStuckContactDataExports(ctx, store.FailStuckContactDataExportsParams{WorkspaceID: ws, Now: now, CreatedBefore: now.Add(-exportStuckAfter)})
		events.deleteStored(ws, keys)
		return err
	})
	if err != nil {
		return err
	}
	for {
		var keys []string
		err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
			var err error
			keys, err = q.DeleteStaleContactDataExports(ctx, store.DeleteStaleContactDataExportsParams{WorkspaceID: ws, Now: s.now(), MaxRows: contactDataExportCleanup})
			events.deleteStored(ws, keys)
			return err
		})
		if err != nil || len(keys) < contactDataExportCleanup {
			return err
		}
	}
}

func (s *Server) failContactDataExport(ctx context.Context, ws, id uuid.UUID, reason oas.ContactDataExportError) error {
	_, err := s.st.FailContactDataExport(ctx, store.FailContactDataExportParams{WorkspaceID: ws, ID: id, Error: string(reason), Now: s.now()})
	return err
}

// RunContactDataExport writes an export's ZIP to storage. The row is the export's right to exist:
// whatever takes content away deletes it, so a file finished after that is deleted again.
func (s *Server) RunContactDataExport(ctx context.Context, ws, id uuid.UUID) error {
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return err
	}
	var ex store.ContactDataExport
	err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		if err := q.LockContactDataExportReads(ctx, ws); err != nil {
			return err
		}
		var err error
		ex, err = q.StartContactDataExport(ctx, store.StartContactDataExportParams{WorkspaceID: ws, ID: id})
		events.job(ContactDataExportSweepArgs{WorkspaceID: ws, ExportID: id}, &river.InsertOpts{ScheduledAt: s.now().Add(contactDataExportSweep)})
		return err
	})
	if store.IsNotFound(err) {
		return s.SweepContactDataExport(ctx, ws, id)
	}
	if err != nil {
		return err
	}
	size, err := s.storeArchive(ctx, ex.StorageKey, maxContactDataExportBytes, func(z *zip.Writer) error {
		a := &contactArchive{s: s, z: z, ws: ws, contactID: *ex.ContactID, ex: ex, now: s.now(), counts: map[string]int64{}}
		return a.write(ctx)
	})
	switch {
	case errors.Is(err, errExportTooLarge):
		return s.failContactDataExport(ctx, ws, id, oas.ContactDataExportTooLarge)
	case store.IsNotFound(err):
		return nil
	case err != nil:
		return err
	}
	now := s.now()
	n, err := s.st.FinishContactDataExport(ctx, store.FinishContactDataExportParams{WorkspaceID: ws, ID: id, SizeBytes: size, Now: now, ExpiresAt: now.Add(contactDataExportTTL)})
	if err != nil || n == 0 {
		return errors.Join(err, s.SweepContactDataExport(context.WithoutCancel(ctx), ws, id))
	}
	return nil
}

// storeArchive stores the ZIP write fills and returns its size; nothing is stored when write fails or
// the ZIP grows past limit (errExportTooLarge).
func (s *Server) storeArchive(ctx context.Context, key string, limit int64, write func(z *zip.Writer) error) (int64, error) {
	f, err := os.CreateTemp("", "yuva-archive-*")
	if err != nil {
		return 0, err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	buf := bufio.NewWriterSize(f, 1<<16)
	w := &cappedWriter{w: buf, limit: limit}
	z := zip.NewWriter(w)
	if err := write(z); err != nil {
		return 0, err
	}
	if err := z.Close(); err != nil {
		return 0, err
	}
	if err := buf.Flush(); err != nil {
		return 0, err
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return 0, err
	}
	return w.n, s.objects.Put(ctx, key, f, w.n, "application/zip")
}

// contactArchive writes one contact's data as a ZIP, page by page, so a long history never sits in
// memory.
type contactArchive struct {
	s         *Server
	z         *zip.Writer
	ws        uuid.UUID
	contactID uuid.UUID
	ex        store.ContactDataExport
	now       time.Time
	emails    []string
	counts    map[string]int64
	missing   []string
}

type exportedOmission struct {
	What   string `json:"what"`
	Reason string `json:"reason"`
	Count  *int64 `json:"count,omitempty"`
}

type exportedFile struct {
	Name        string `json:"name"`
	ContentType string `json:"content_type"`
	SizeBytes   int64  `json:"size_bytes"`
	File        string `json:"file,omitempty"`

	key string
}

type exportedEmail struct {
	Subject string   `json:"subject"`
	From    string   `json:"from,omitempty"`
	To      []string `json:"to,omitempty"`
	Cc      []string `json:"cc,omitempty"`
	Bcc     []string `json:"bcc,omitempty"`
}

type exportedMessage struct {
	ID             uuid.UUID      `json:"id"`
	ConversationID *uuid.UUID     `json:"conversation_id,omitempty"`
	CreatedAt      time.Time      `json:"created_at"`
	Direction      *string        `json:"direction,omitempty"`
	Author         string         `json:"author"`
	Text           string         `json:"text"`
	HTML           *string        `json:"html,omitempty"`
	Email          *exportedEmail `json:"email,omitempty"`
	Attachments    []exportedFile `json:"attachments"`
	RedactedAt     *time.Time     `json:"redacted_at,omitempty"`
}

type exportedConversation struct {
	ID              uuid.UUID       `json:"id"`
	Number          int64           `json:"number"`
	Subject         string          `json:"subject"`
	Inbox           string          `json:"inbox"`
	Kind            string          `json:"kind"`
	Channel         *string         `json:"channel,omitempty"`
	Status          string          `json:"status"`
	Spam            bool            `json:"spam"`
	TrashedAt       *time.Time      `json:"trashed_at,omitempty"`
	CreatedAt       time.Time       `json:"created_at"`
	LastMessageAt   *time.Time      `json:"last_message_at,omitempty"`
	ClosedAt        *time.Time      `json:"closed_at,omitempty"`
	Rating          *string         `json:"rating,omitempty"`
	RatingComment   *string         `json:"rating_comment,omitempty"`
	RatedAt         *time.Time      `json:"rated_at,omitempty"`
	Feedback        json.RawMessage `json:"feedback,omitempty"`
	Fields          json.RawMessage `json:"custom_fields,omitempty"`
	PageURL         *string         `json:"page_url,omitempty"`
	PageTitle       *string         `json:"page_title,omitempty"`
	LatestPageURL   *string         `json:"latest_page_url,omitempty"`
	LatestPageTitle *string         `json:"latest_page_title,omitempty"`
	LatestPageAt    *time.Time      `json:"latest_page_at,omitempty"`
	SplitFromID     *uuid.UUID      `json:"split_from_id,omitempty"`
	SplitAt         *time.Time      `json:"split_at,omitempty"`
	Device          json.RawMessage `json:"device_info,omitempty"`
	DeviceAt        *time.Time      `json:"device_info_at,omitempty"`
}

func (a *contactArchive) create(name string) (io.Writer, error) {
	return a.z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: a.now.UTC()})
}

func exportJSON(v any) ([]byte, error) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	err := enc.Encode(v)
	return bytes.TrimSuffix(b.Bytes(), []byte("\n")), err
}

func (a *contactArchive) object(name string, v any) error {
	w, err := a.create(name)
	if err != nil {
		return err
	}
	b, err := exportJSON(v)
	if err != nil {
		return err
	}
	_, err = w.Write(append(b, '\n'))
	return err
}

// list writes head, a JSON object, with one more member: the array each fills.
func (a *contactArchive) list(name string, head any, member string, each func(add func(v any) error) error) error {
	w, err := a.create(name)
	if err != nil {
		return err
	}
	b, err := exportJSON(head)
	if err != nil {
		return err
	}
	b = bytes.TrimSuffix(b, []byte("}"))
	if len(b) > 1 {
		b = append(b, ',')
	}
	if _, err := w.Write(append(b, strconv.Quote(member)+":["...)); err != nil {
		return err
	}
	first := true
	err = each(func(v any) error {
		b, err := exportJSON(v)
		if err != nil {
			return err
		}
		if !first {
			b = append([]byte(",\n"), b...)
		}
		first = false
		_, err = w.Write(b)
		return err
	})
	if err != nil {
		return err
	}
	_, err = w.Write([]byte("]}\n"))
	return err
}

func (a *contactArchive) items(name, count string, each func(add func(v any) error) error) error {
	a.counts[count] = 0
	return a.list(name, struct{}{}, "items", func(add func(v any) error) error {
		return each(func(v any) error {
			a.counts[count]++
			return add(v)
		})
	})
}

func (a *contactArchive) write(ctx context.Context) error {
	steps := []func(context.Context) error{
		a.contact, a.conversations, a.participations, a.subscriptions, a.consent, a.suppressions, a.mailings, a.discussions, a.visits, a.devices,
	}
	if a.ex.IncludeInternalNotes {
		steps = append(steps, a.notes)
	}
	for _, step := range append(steps, a.manifest) {
		if err := step(ctx); err != nil {
			return err
		}
	}
	return nil
}

func (a *contactArchive) manifest(ctx context.Context) error {
	omitted, err := a.s.st.CountExportOmissions(ctx, store.CountExportOmissionsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	left := []exportedOmission{
		{What: "personal_mailbox_conversations", Reason: "conversations in a member's personal mailbox belong to that member", Count: &omitted.PersonalMailboxConversations},
		{What: "forwards", Reason: "messages forwarded to other people", Count: &omitted.Forwards},
		{What: "other_addresses", Reason: "e-mail addresses of other people and of members"},
		{What: "raw_emails", Reason: "raw e-mail sources carry other people's addresses"},
		{What: "drafts", Reason: "drafts were never sent"},
		{What: "secrets", Reason: "push tokens and session tokens"},
	}
	if !a.ex.IncludeInternalNotes {
		left = append(left, exportedOmission{What: "internal_notes", Reason: "not asked for"})
	}
	if !a.ex.IncludeAttachments {
		left = append(left, exportedOmission{What: "attachments", Reason: "not asked for"})
	}
	if len(a.missing) > 0 {
		left = append(left, exportedOmission{What: "missing_files", Reason: "not in the server's storage any more: " + strings.Join(a.missing, ", "), Count: new(int64(len(a.missing)))})
	}
	return a.object("manifest.json", map[string]any{
		"format_version": contactDataExportFormat, "created_at": a.now.UTC(), "contact_id": a.contactID,
		"include_internal_notes": a.ex.IncludeInternalNotes, "include_attachments": a.ex.IncludeAttachments,
		"counts": a.counts, "left_out": left,
	})
}

func (a *contactArchive) contact(ctx context.Context) error {
	c, err := a.s.st.GetExportedContact(ctx, store.GetExportedContactParams{WorkspaceID: a.ws, ID: a.contactID})
	if err != nil {
		return err
	}
	emails, err := a.s.st.ListContactEmails(ctx, store.ListContactEmailsParams{WorkspaceID: a.ws, ContactIds: []uuid.UUID{a.contactID}})
	if err != nil {
		return err
	}
	a.emails = []string{}
	for _, e := range emails {
		a.emails = append(a.emails, e.Email)
	}
	externals, err := a.s.st.ListExportedExternalIDs(ctx, store.ListExportedExternalIDsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	ids := []map[string]any{}
	for _, x := range externals {
		ids = append(ids, map[string]any{"inbox": x.InboxName, "external_id": x.ExternalID, "verified": x.Source == externalIDToken, "created_at": x.CreatedAt})
	}
	rows, err := a.s.st.ListTagsOfContacts(ctx, store.ListTagsOfContactsParams{WorkspaceID: a.ws, ContactIds: []uuid.UUID{a.contactID}})
	if err != nil {
		return err
	}
	tags := []string{}
	for _, t := range rows {
		tags = append(tags, t.Name)
	}
	return a.object("contact.json", map[string]any{
		"id": c.ID, "name": c.Name, "emails": a.emails, "typed_email": c.TypedEmail, "typed_name": c.TypedName, "external_ids": ids, "attributes": json.RawMessage(c.Attributes),
		"tags": tags, "language": c.Locale, "blocked": c.Blocked, "created_at": c.CreatedAt, "updated_at": c.UpdatedAt, "last_active_at": c.LastActiveAt,
		"device_info": rawOrNil(c.ClientInfo), "device_info_at": c.ClientInfoAt,
	})
}

func rawOrNil(b []byte) json.RawMessage {
	if len(b) == 0 {
		return nil
	}
	return b
}

func (a *contactArchive) conversations(ctx context.Context) error {
	a.counts["conversations"], a.counts["messages"], a.counts["attachments"] = 0, 0, 0
	arg := store.ListExportedConversationsParams{WorkspaceID: a.ws, ContactID: a.contactID, Lim: contactDataExportPage}
	for {
		rows, err := a.s.st.ListExportedConversations(ctx, arg)
		if err != nil {
			return err
		}
		for _, c := range rows {
			if err := a.conversation(ctx, c); err != nil {
				return err
			}
		}
		if len(rows) < contactDataExportPage {
			return nil
		}
		last := rows[len(rows)-1]
		arg.AfterAt, arg.AfterID = &last.CreatedAt, &last.ID
	}
}

func (a *contactArchive) conversation(ctx context.Context, c store.ListExportedConversationsRow) error {
	a.counts["conversations"]++
	head := exportedConversation{
		ID: c.ID, Number: c.Number, Subject: c.Subject, Inbox: c.InboxName, Kind: c.Kind, Channel: c.ChannelKind, Status: c.Status, Spam: c.Spam,
		TrashedAt: c.TrashedAt, CreatedAt: c.CreatedAt, LastMessageAt: c.LastMessageAt, ClosedAt: c.ClosedAt, Rating: c.Rating,
		RatingComment: c.RatingComment, RatedAt: c.RatedAt, Feedback: rawOrNil(c.Feedback), Fields: rawOrNil(c.Fields),
		PageURL: c.PageUrl, PageTitle: c.PageTitle, LatestPageURL: c.LatestPageUrl, LatestPageTitle: c.LatestPageTitle, LatestPageAt: c.LatestPageAt,
		SplitFromID: c.SplitFromID, SplitAt: c.SplitAt,
		Device: rawOrNil(c.ClientInfo), DeviceAt: c.ClientInfoAt,
	}
	var files []exportedFile
	err := a.list("conversations/"+c.ID.String()+".json", head, "messages", func(add func(v any) error) error {
		arg := store.ListExportedMessagesParams{WorkspaceID: a.ws, ConversationID: c.ID, Lim: contactDataExportPage}
		for {
			rows, err := a.s.st.ListExportedMessages(ctx, arg)
			if err != nil {
				return err
			}
			found, err := a.messages(ctx, rows, "messages", false, add)
			if err != nil {
				return err
			}
			files = append(files, found...)
			if len(rows) < contactDataExportPage {
				return nil
			}
			last := rows[len(rows)-1]
			arg.AfterAt, arg.AfterID = &last.CreatedAt, &last.ID
		}
	})
	if err != nil {
		return err
	}
	return a.store(ctx, files)
}

// messages adds each message and returns the files to store once their JSON file is complete: a ZIP
// takes one file at a time.
func (a *contactArchive) messages(ctx context.Context, rows []store.ListExportedMessagesRow, count string, elsewhere bool, add func(v any) error) ([]exportedFile, error) {
	ids := make([]uuid.UUID, len(rows))
	for i, m := range rows {
		ids[i] = m.ID
	}
	files, err := a.files(ctx, ids)
	if err != nil {
		return nil, err
	}
	var out []exportedFile
	for _, m := range rows {
		a.counts[count]++
		item := exportedMessage{
			ID: m.ID, CreatedAt: m.CreatedAt, Direction: m.Direction, Author: a.author(m), Text: m.Body, HTML: m.Html,
			Email: a.email(m), Attachments: nonNil(files[m.ID]), RedactedAt: m.RedactedAt,
		}
		if elsewhere {
			item.ConversationID = &m.ConversationID
		}
		if err := add(item); err != nil {
			return nil, err
		}
		out = append(out, files[m.ID]...)
	}
	return out, nil
}

func (a *contactArchive) author(m store.ListExportedMessagesRow) string {
	if m.AuthorType == "contact" && m.AuthorContactID != nil && *m.AuthorContactID != a.contactID {
		return "other_person"
	}
	return m.AuthorType
}

func (a *contactArchive) own(in []string) []string {
	var out []string
	for _, e := range in {
		if slices.ContainsFunc(a.emails, func(mine string) bool { return strings.EqualFold(mine, e) }) {
			out = append(out, e)
		}
	}
	return out
}

func (a *contactArchive) email(m store.ListExportedMessagesRow) *exportedEmail {
	if m.EmailSubject == nil {
		return nil
	}
	out := exportedEmail{Subject: *m.EmailSubject, To: a.own(m.ToAddresses), Cc: a.own(m.CcAddresses), Bcc: a.own(m.BccAddresses)}
	if from := a.own([]string{m.FromAddress}); len(from) == 1 {
		out.From = from[0]
	}
	return &out
}

func (a *contactArchive) files(ctx context.Context, messageIDs []uuid.UUID) (map[uuid.UUID][]exportedFile, error) {
	out := map[uuid.UUID][]exportedFile{}
	if len(messageIDs) == 0 {
		return out, nil
	}
	atts, err := a.s.st.ListAttachments(ctx, store.ListAttachmentsParams{WorkspaceID: a.ws, MessageIds: messageIDs})
	if err != nil {
		return nil, err
	}
	used := map[string]bool{}
	for _, t := range atts {
		f := exportedFile{Name: t.Filename, ContentType: t.ContentType, SizeBytes: t.SizeBytes, key: t.StorageKey}
		if a.ex.IncludeAttachments {
			f.File = exportedFilePath(used, t.MessageID, t.Filename)
		}
		out[t.MessageID] = append(out[t.MessageID], f)
	}
	return out, nil
}

// exportedFilePath keeps a sender's file name from leaving its directory or clashing with another
// file of the message once unpacked, also where names ignore case.
func exportedFilePath(used map[string]bool, messageID uuid.UUID, name string) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) || strings.ContainsRune(`/\:*?"<>|`, r) {
			return '_'
		}
		return r
	}, strings.ToValidUTF8(name, "_"))
	name = strings.Trim(name, ". ")
	ext := path.Ext(name)
	if len([]rune(ext)) > 20 {
		ext = ""
	}
	base := truncateRunes(strings.TrimSuffix(name, ext), maxExportedFileName)
	if base == "" {
		base = "file"
	}
	dir := "attachments/" + messageID.String() + "/"
	out := dir + truncateBytes(base, maxExportedFileBytes-len(ext)) + ext
	for n := 2; used[strings.ToLower(out)]; n++ {
		end := "-" + strconv.Itoa(n) + ext
		out = dir + truncateBytes(base, maxExportedFileBytes-len(end)) + end
	}
	used[strings.ToLower(out)] = true
	return out
}

func truncateBytes(v string, n int) string {
	for len(v) > n {
		_, size := utf8.DecodeLastRuneInString(v)
		v = v[:len(v)-size]
	}
	return v
}

func (a *contactArchive) store(ctx context.Context, files []exportedFile) error {
	for _, f := range files {
		if f.File == "" {
			continue
		}
		if err := a.storeFile(ctx, f); err != nil {
			return err
		}
	}
	return nil
}

func (a *contactArchive) storeFile(ctx context.Context, f exportedFile) error {
	r, err := a.s.objects.Open(ctx, f.key)
	if errors.Is(err, storage.ErrNotFound) {
		a.missing = append(a.missing, f.File)
		return nil
	}
	if err != nil {
		return err
	}
	defer r.Close()
	w, err := a.create(f.File)
	if err != nil {
		return err
	}
	a.counts["attachments"]++
	_, err = io.Copy(w, r)
	return err
}

func (a *contactArchive) participations(ctx context.Context) error {
	ids, err := a.s.st.ListExportedParticipationIDs(ctx, store.ListExportedParticipationIDsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	a.counts["participations"] = 0
	var files []exportedFile
	err = a.list("participations.json", struct{}{}, "items", func(add func(v any) error) error {
		for chunk := range slices.Chunk(ids, contactDataExportPage) {
			found, err := a.s.st.ListExportedMessagesByID(ctx, store.ListExportedMessagesByIDParams{WorkspaceID: a.ws, Ids: chunk})
			if err != nil {
				return err
			}
			rows := make([]store.ListExportedMessagesRow, len(found))
			for i, r := range found {
				rows[i] = store.ListExportedMessagesRow(r)
			}
			more, err := a.messages(ctx, rows, "participations", true, add)
			if err != nil {
				return err
			}
			files = append(files, more...)
		}
		return nil
	})
	if err != nil {
		return err
	}
	return a.store(ctx, files)
}

func (a *contactArchive) subscriptions(ctx context.Context) error {
	rows, err := a.s.st.ListExportedSubscriptions(ctx, store.ListExportedSubscriptionsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	return a.items("subscriptions.json", "subscriptions", func(add func(v any) error) error {
		for _, r := range rows {
			if err := add(map[string]any{
				"list": r.ListName, "kind": r.ListKind, "commercial": r.Commercial, "email": r.Email, "state": r.State, "source": r.Source,
				"consent_at": r.ConsentAt, "confirmed_at": r.ConfirmedAt, "unsubscribed_at": r.UnsubscribedAt,
				"unsubscribe_reason": r.UnsubscribeReason, "created_at": r.CreatedAt,
			}); err != nil {
				return err
			}
		}
		return nil
	})
}

func (a *contactArchive) consent(ctx context.Context) error {
	return a.items("consent.json", "consent_events", func(add func(v any) error) error {
		arg := store.ListConsentRecordsParams{WorkspaceID: a.ws, ContactID: &a.contactID, AllInboxes: true, Lim: consentExportPage}
		for {
			rows, err := a.s.st.ListConsentRecords(ctx, arg)
			if err != nil {
				return err
			}
			for _, r := range rows {
				rec := consentRecord(r)
				rec.MemberId, rec.ApiKeyId = nil, nil
				if err := add(rec); err != nil {
					return err
				}
			}
			if len(rows) < consentExportPage {
				return nil
			}
			last := rows[len(rows)-1]
			arg.AfterAt, arg.AfterID = &last.EventAt, &last.EventID
		}
	})
}

func (a *contactArchive) suppressions(ctx context.Context) error {
	rows, err := a.s.st.ListExportedSuppressions(ctx, store.ListExportedSuppressionsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	stopped, err := a.s.st.ListExportedMailOptOuts(ctx, store.ListExportedMailOptOutsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	addresses, inboxes := []map[string]any{}, []map[string]any{}
	for _, r := range rows {
		addresses = append(addresses, map[string]any{"email": r.Email, "reason": r.Reason, "detail": r.Detail, "scope": r.Scope, "created_at": r.CreatedAt})
	}
	for _, r := range stopped {
		inboxes = append(inboxes, map[string]any{"inbox": r.InboxName, "source": r.Source, "created_at": r.CreatedAt})
	}
	a.counts["suppressions"] = int64(len(rows) + len(stopped))
	return a.object("suppressions.json", map[string]any{"addresses": addresses, "stopped_inboxes": inboxes})
}

func (a *contactArchive) mailings(ctx context.Context) error {
	enrollments, err := a.s.st.ListExportedEnrollments(ctx, store.ListExportedEnrollmentsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	triggered := []map[string]any{}
	for _, e := range enrollments {
		triggered = append(triggered, map[string]any{"broadcast": e.BroadcastName, "triggered_at": e.TriggeredAt, "state": e.State, "skip_reason": e.SkipReason})
	}
	a.counts["mailings"], a.counts["triggered"] = 0, int64(len(triggered))
	return a.list("mailings.json", map[string]any{"triggered": triggered}, "items", func(add func(v any) error) error {
		arg := store.ListExportedMailingsParams{WorkspaceID: a.ws, ContactID: a.contactID, Lim: contactDataExportPage}
		for {
			rows, err := a.s.st.ListExportedMailings(ctx, arg)
			if err != nil {
				return err
			}
			for _, r := range rows {
				a.counts["mailings"]++
				if err := add(map[string]any{
					"broadcast": r.BroadcastName, "email": r.Email, "state": r.State, "skip_reason": r.SkipReason, "language": r.Locale,
					"created_at": r.CreatedAt, "sent_at": r.SentAt, "clicked_at": r.ClickedAt, "replied_at": r.RepliedAt,
					"unsubscribed_at": r.UnsubscribedAt, "bounced_at": r.BouncedAt, "complained_at": r.ComplainedAt,
				}); err != nil {
					return err
				}
			}
			if len(rows) < contactDataExportPage {
				return nil
			}
			last := rows[len(rows)-1]
			arg.AfterAt, arg.AfterID = &last.CreatedAt, &last.ID
		}
	})
}

func (a *contactArchive) discussions(ctx context.Context) error {
	votes, err := a.s.st.ListExportedDiscussionVotes(ctx, store.ListExportedDiscussionVotesParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	voted := []map[string]any{}
	for _, v := range votes {
		voted = append(voted, map[string]any{"discussion_id": v.DiscussionID, "kind": v.DiscussionKind, "title": v.Title, "page": v.Page, "post_id": v.PostID, "created_at": v.CreatedAt})
	}
	a.counts["discussion_posts"], a.counts["discussion_votes"] = 0, int64(len(voted))
	return a.list("discussions.json", map[string]any{"votes": voted}, "posts", func(add func(v any) error) error {
		arg := store.ListExportedDiscussionPostsParams{WorkspaceID: a.ws, ContactID: a.contactID, Lim: contactDataExportPage}
		for {
			rows, err := a.s.st.ListExportedDiscussionPosts(ctx, arg)
			if err != nil {
				return err
			}
			for _, r := range rows {
				a.counts["discussion_posts"]++
				if err := add(map[string]any{
					"id": r.ID, "discussion_id": r.DiscussionID, "kind": r.DiscussionKind, "title": r.Title, "page": r.Page, "opening": r.Opening,
					"text": r.Body, "state": r.State, "created_at": r.CreatedAt, "edited_at": r.EditedAt,
				}); err != nil {
					return err
				}
			}
			if len(rows) < contactDataExportPage {
				return nil
			}
			last := rows[len(rows)-1]
			arg.AfterAt, arg.AfterID = &last.CreatedAt, &last.ID
		}
	})
}

func (a *contactArchive) visits(ctx context.Context) error {
	return a.items("visits.json", "visits", func(add func(v any) error) error {
		if a.s.analytics == nil {
			return nil
		}
		var after *analytics.VisitCursor
		for {
			rows, err := a.s.analytics.store.ContactVisits(ctx, a.ws, a.contactID, nil, after, contactDataExportPage)
			if err != nil {
				return err
			}
			for _, v := range rows {
				if err := add(contactVisitBody(v)); err != nil {
					return err
				}
			}
			if len(rows) < contactDataExportPage {
				return nil
			}
			last := rows[len(rows)-1]
			after = &analytics.VisitCursor{Started: last.Started, Visit: last.Visit}
		}
	})
}

func (a *contactArchive) devices(ctx context.Context) error {
	push, err := a.s.st.ListExportedPushDevices(ctx, store.ListExportedPushDevicesParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	sessions, err := a.s.st.ListExportedSessions(ctx, store.ListExportedSessionsParams{WorkspaceID: a.ws, ContactID: a.contactID})
	if err != nil {
		return err
	}
	devices, seen := []map[string]any{}, []map[string]any{}
	for _, d := range push {
		devices = append(devices, map[string]any{"platform": d.Platform, "app_id": d.AppID, "created_at": d.CreatedAt, "updated_at": d.UpdatedAt})
	}
	for _, x := range sessions {
		seen = append(seen, map[string]any{"identified": x.Identified, "created_at": x.CreatedAt, "last_seen_at": x.LastSeenAt, "expires_at": x.ExpiresAt, "device_info": rawOrNil(x.ClientInfo)})
	}
	a.counts["push_devices"], a.counts["sessions"] = int64(len(devices)), int64(len(seen))
	return a.object("devices.json", map[string]any{"push_devices": devices, "sessions": seen})
}

func (a *contactArchive) notes(ctx context.Context) error {
	onContact := []map[string]any{}
	arg := store.ListContactNotesParams{WorkspaceID: a.ws, ContactID: a.contactID, Lim: contactDataExportPage}
	for {
		rows, err := a.s.st.ListContactNotes(ctx, arg)
		if err != nil {
			return err
		}
		for _, n := range rows {
			author := "member"
			if n.AuthorApiKeyID != nil {
				author = "bot"
			}
			onContact = append(onContact, map[string]any{"id": n.ID, "created_at": n.CreatedAt, "author": author, "text": n.Body})
		}
		if len(rows) < contactDataExportPage {
			break
		}
		last := rows[len(rows)-1]
		arg.CursorAt, arg.CursorID = &last.CreatedAt, &last.ID
	}
	a.counts["contact_notes"], a.counts["conversation_notes"] = int64(len(onContact)), 0
	var files []exportedFile
	err := a.list("notes.json", map[string]any{"contact_notes": onContact}, "conversation_notes", func(add func(v any) error) error {
		arg := store.ListExportedNotesParams{WorkspaceID: a.ws, ContactID: a.contactID, Lim: contactDataExportPage}
		for {
			rows, err := a.s.st.ListExportedNotes(ctx, arg)
			if err != nil {
				return err
			}
			ids := make([]uuid.UUID, len(rows))
			for i, n := range rows {
				ids[i] = n.ID
			}
			attached, err := a.files(ctx, ids)
			if err != nil {
				return err
			}
			for _, n := range rows {
				a.counts["conversation_notes"]++
				if err := add(exportedMessage{
					ID: n.ID, ConversationID: &n.ConversationID, CreatedAt: n.CreatedAt, Author: n.AuthorType, Text: n.Body, HTML: n.Html,
					Attachments: nonNil(attached[n.ID]), RedactedAt: n.RedactedAt,
				}); err != nil {
					return err
				}
				files = append(files, attached[n.ID]...)
			}
			if len(rows) < contactDataExportPage {
				return nil
			}
			last := rows[len(rows)-1]
			arg.AfterAt, arg.AfterID = &last.CreatedAt, &last.ID
		}
	})
	if err != nil {
		return err
	}
	return a.store(ctx, files)
}
