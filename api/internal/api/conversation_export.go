package api

import (
	"archive/zip"
	"bufio"
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	conversationExportTTL       = 7 * 24 * time.Hour
	conversationExportTimeout   = time.Hour
	conversationExportAttempts  = 3
	conversationExportReads     = 10
	conversationExportKeyPrefix = "conversation-exports/"
	conversationExportPage      = 200
	conversationExportCleanup   = 500
	// Three attempts of an hour, each found again up to an hour late when its server was killed, take six.
	exportStuckAfter = 12 * time.Hour
)

var (
	maxConversationExportBytes int64 = 2 << 30

	limitConversationExports = limit{5, 24 * time.Hour}

	errConversationExportBusy = &apiError{Status: http.StatusTooManyRequests, Code: "rate_limited",
		Detail: "this workspace already runs an export; wait for it to finish", RetryAfter: 30}
	errExportPersonalMailbox = errPersonalMailbox("personal mailboxes are not exported")
	errExportOutdated        = errors.New("content was removed while the export was read")
)

var conversationExportColumns = []string{
	"id", "number", "subject", "inbox_id", "inbox", "contact_id", "contact_name", "contact_emails", "kind", "channel", "status", "priority",
	"assignee_id", "assignee", "team_id", "team", "labels", "created_at", "last_message_at", "closed_at", "rating", "rating_comment", "rated_at",
	"feedback", "custom_fields", "page_url", "page_title", "split_from_id",
}

var messageExportColumns = []string{
	"id", "conversation_id", "conversation_number", "kind", "created_at", "direction", "author_type", "author_id", "author_name", "text",
	"email_subject", "email_from", "email_to", "email_cc", "email_bcc", "attachments", "redacted_at",
}

// ConversationExportArgs writes one export's ZIP.
type ConversationExportArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ExportID    uuid.UUID `json:"export_id"`
}

func (ConversationExportArgs) Kind() string { return "conversation_export" }

func (ConversationExportArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.ImportQueue, MaxAttempts: conversationExportAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type conversationExportWorker struct {
	river.WorkerDefaults[ConversationExportArgs]
	s *Server
}

func (w *conversationExportWorker) Timeout(*river.Job[ConversationExportArgs]) time.Duration {
	return conversationExportTimeout
}

func (w *conversationExportWorker) Work(ctx context.Context, job *river.Job[ConversationExportArgs]) error {
	err := w.s.RunConversationExport(ctx, job.Args.WorkspaceID, job.Args.ExportID)
	if err != nil && job.Attempt >= job.MaxAttempts {
		w.s.failConversationExport(context.WithoutCancel(ctx), job.Args.WorkspaceID, job.Args.ExportID, oas.ConversationExportInternal)
	}
	return err
}

func conversationExportKey(ws, id uuid.UUID) string {
	return conversationExportKeyPrefix + ws.String() + "/" + id.String() + ".zip"
}

func conversationExportBody(ex store.ConversationExport) oas.ConversationExport {
	out := oas.ConversationExport{
		Id: ex.ID, State: oas.ConversationExportState(ex.State), Format: oas.ConversationExportFormat(ex.Format), IncludeNotes: ex.IncludeNotes,
		Filters: oas.ConversationExportFilters{InboxId: ex.InboxID, ContactId: ex.ContactID, Since: ex.Since, Until: ex.Until},
		Error:   (*oas.ConversationExportError)(ex.Error), CreatedBy: ex.CreatedBy, CreatedAt: ex.CreatedAt, FinishedAt: ex.FinishedAt, ExpiresAt: ex.ExpiresAt,
	}
	if out.State == oas.ConversationExportDone {
		out.Conversations, out.Messages, out.SizeBytes = &ex.Conversations, &ex.Messages, &ex.SizeBytes
	}
	return out
}

func conversationExportDetails(ex store.ConversationExport) auditDetails {
	out := auditDetails{"format": ex.Format, "include_notes": ex.IncludeNotes}
	if ex.InboxID != nil {
		out["inbox_id"] = *ex.InboxID
	}
	if ex.ContactID != nil {
		out["contact_id"] = *ex.ContactID
	}
	return out
}

func (s *Server) CreateConversationExport(ctx context.Context, req oas.CreateConversationExportRequestObject) (oas.CreateConversationExportResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	b := req.Body
	if !b.Format.Valid() {
		return nil, errValidation("format must be json or csv")
	}
	if b.Since != nil && b.Until != nil && !b.Since.Before(*b.Until) {
		return nil, errValidation("since must be before until")
	}
	var out store.ConversationExport
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		inboxes, err := exportedInboxes(ctx, q, p, b.InboxId)
		if err != nil {
			return err
		}
		if b.ContactId != nil {
			found, err := q.ContactExists(ctx, store.ContactExistsParams{WorkspaceID: p.workspaceID, ID: *b.ContactId})
			if err != nil {
				return err
			}
			if !found {
				return errContactGone
			}
			if err := visibleContact(ctx, q, p, *b.ContactId); err != nil {
				return err
			}
		}
		if err := q.LockConversationExportSlot(ctx, p.workspaceID); err != nil {
			return err
		}
		now := s.now()
		n, err := q.CountUnfinishedConversationExports(ctx, store.CountUnfinishedConversationExportsParams{WorkspaceID: p.workspaceID, Now: now})
		if err != nil {
			return err
		}
		if n > 0 {
			return errConversationExportBusy
		}
		if err := s.rateLimitTx(ctx, q, rateCheck{"conversation-export:" + p.workspaceID.String(), limitConversationExports}); err != nil {
			return err
		}
		id := newID()
		out, err = q.CreateConversationExport(ctx, store.CreateConversationExportParams{
			ID: id, WorkspaceID: p.workspaceID, Format: string(b.Format), InboxID: b.InboxId, InboxIds: inboxes, ContactID: b.ContactId,
			Since: b.Since, Until: b.Until, IncludeNotes: boolOr(b.IncludeNotes, false), StorageKey: conversationExportKey(p.workspaceID, id),
			CreatedBy: p.memberRef(), Now: now, ExpiresAt: now.Add(conversationExportTTL),
		})
		if err != nil {
			return err
		}
		events.job(ConversationExportArgs{WorkspaceID: p.workspaceID, ExportID: id}, nil)
		return s.audit(ctx, q, p, oas.AuditConversationExportCreated, oas.AuditTargetConversationExport, id, conversationExportDetails(out))
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateConversationExport202JSONResponse(conversationExportBody(out)), nil
}

// exportedInboxes are the inboxes an export reads, nil for every shared one.
func exportedInboxes(ctx context.Context, q *store.Queries, p principal, inbox *uuid.UUID) ([]uuid.UUID, error) {
	if inbox != nil {
		in, err := visibleInbox(ctx, q, p, *inbox)
		if err != nil {
			return nil, err
		}
		if in.Personal {
			return nil, errExportPersonalMailbox
		}
		return []uuid.UUID{in.ID}, nil
	}
	if p.seesAllInboxes() {
		return nil, nil
	}
	ids, err := q.ListSharedViewerInboxIDs(ctx, store.ListSharedViewerInboxIDsParams{WorkspaceID: p.workspaceID, ViewerID: p.viewerID()})
	return nonNil(ids), err
}

func (s *Server) visibleConversationExports(ctx context.Context, p principal, id *uuid.UUID) ([]store.ConversationExport, error) {
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	return s.st.ListVisibleConversationExports(ctx, store.ListVisibleConversationExportsParams{
		WorkspaceID: p.workspaceID, Now: s.now(), ID: id, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(),
	})
}

func (s *Server) visibleConversationExport(ctx context.Context, p principal, id uuid.UUID) (store.ConversationExport, error) {
	rows, err := s.visibleConversationExports(ctx, p, &id)
	if err != nil {
		return store.ConversationExport{}, err
	}
	if len(rows) == 0 {
		return store.ConversationExport{}, errExportGone
	}
	return rows[0], nil
}

func (s *Server) ListConversationExports(ctx context.Context, _ oas.ListConversationExportsRequestObject) (oas.ListConversationExportsResponseObject, error) {
	rows, err := s.visibleConversationExports(ctx, principalFrom(ctx), nil)
	if err != nil {
		return nil, err
	}
	out := oas.ListConversationExports200JSONResponse{Items: make([]oas.ConversationExport, len(rows))}
	for i, ex := range rows {
		out.Items[i] = conversationExportBody(ex)
	}
	return out, nil
}

func (s *Server) GetConversationExport(ctx context.Context, req oas.GetConversationExportRequestObject) (oas.GetConversationExportResponseObject, error) {
	ex, err := s.visibleConversationExport(ctx, principalFrom(ctx), req.ExportId)
	if err != nil {
		return nil, err
	}
	return oas.GetConversationExport200JSONResponse(conversationExportBody(ex)), nil
}

func (s *Server) DeleteConversationExport(ctx context.Context, req oas.DeleteConversationExportRequestObject) (oas.DeleteConversationExportResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := s.visibleConversationExport(ctx, p, req.ExportId); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		ex, err := q.DeleteConversationExport(ctx, store.DeleteConversationExportParams{WorkspaceID: p.workspaceID, ID: req.ExportId})
		if store.IsNotFound(err) {
			return errExportGone
		}
		if err != nil {
			return err
		}
		events.deleteStored(p.workspaceID, []string{ex.StorageKey})
		return s.audit(ctx, q, p, oas.AuditConversationExportDeleted, oas.AuditTargetConversationExport, ex.ID, conversationExportDetails(ex))
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteConversationExport204Response{}, nil
}

func (s *Server) DownloadConversationExport(ctx context.Context, req oas.DownloadConversationExportRequestObject) (oas.DownloadConversationExportResponseObject, error) {
	p := principalFrom(ctx)
	ex, err := s.visibleConversationExport(ctx, p, req.ExportId)
	if err != nil {
		return nil, err
	}
	if ex.State != string(oas.ConversationExportDone) {
		return nil, errExportNotReady
	}
	body, err := s.objects.Open(ctx, ex.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, errExportGone
	}
	if err != nil {
		return nil, err
	}
	if err := s.audit(ctx, s.st.Queries, p, oas.AuditConversationExportDownloaded, oas.AuditTargetConversationExport, ex.ID, conversationExportDetails(ex)); err != nil {
		body.Close()
		return nil, err
	}
	disposition := `attachment; filename="conversations-` + ex.CreatedAt.UTC().Format(time.DateOnly) + `.zip"`
	return oas.DownloadConversationExport200ApplicationzipResponse{
		Body: body, ContentLength: ex.SizeBytes,
		Headers: oas.DownloadConversationExport200ResponseHeaders{ContentDisposition: &disposition, CacheControl: new("no-store")},
	}, nil
}

// dropConversationExports deletes the workspace's finished exports, makes one still running read
// again, and returns the files for the caller to delete with its transaction.
func dropConversationExports(ctx context.Context, q *store.Queries, ws uuid.UUID) ([]string, error) {
	if err := q.ShareLockContactDataExportReads(ctx, ws); err != nil {
		return nil, err
	}
	if err := q.RestartConversationExports(ctx, ws); err != nil {
		return nil, err
	}
	return q.DeleteFinishedConversationExports(ctx, ws)
}

// CleanConversationExports fails the exports whose job is gone and deletes those past their expiry, with their files.
func (s *Server) CleanConversationExports(ctx context.Context) error {
	ids, err := s.st.ListWorkspaceIDs(ctx)
	if err != nil {
		return err
	}
	for _, ws := range ids {
		if err := s.CleanWorkspaceConversationExports(ctx, ws); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) CleanWorkspaceConversationExports(ctx context.Context, ws uuid.UUID) error {
	err := s.inTx(ctx, ws, func(q *store.Queries, events *eventBatch) error {
		now := s.now()
		keys, err := q.FailStuckConversationExports(ctx, store.FailStuckConversationExportsParams{WorkspaceID: ws, Now: now, CreatedBefore: now.Add(-exportStuckAfter)})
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
			keys, err = q.DeleteExpiredConversationExports(ctx, store.DeleteExpiredConversationExportsParams{WorkspaceID: ws, Now: s.now(), MaxRows: conversationExportCleanup})
			events.deleteStored(ws, keys)
			return err
		})
		if err != nil || len(keys) < conversationExportCleanup {
			return err
		}
	}
}

func (s *Server) failConversationExport(ctx context.Context, ws, id uuid.UUID, reason oas.ConversationExportError) {
	_, err := s.st.FailConversationExport(ctx, store.FailConversationExportParams{WorkspaceID: ws, ID: id, Error: string(reason), Now: s.now()})
	if err == nil {
		err = s.objects.Delete(ctx, conversationExportKey(ws, id))
	}
	if err != nil {
		s.log.ErrorContext(ctx, "conversation export", slog.String("export_id", id.String()), slog.Any("error", err))
	}
}

// RunConversationExport writes an export's ZIP to storage, reading again when content was removed
// meanwhile.
func (s *Server) RunConversationExport(ctx context.Context, ws, id uuid.UUID) error {
	for range conversationExportReads {
		if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
			return err
		}
		if err := s.readConversationExport(ctx, ws, id); !errors.Is(err, errExportOutdated) {
			return err
		}
	}
	return errExportOutdated
}

func (s *Server) readConversationExport(ctx context.Context, ws, id uuid.UUID) error {
	var ex store.ConversationExport
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		if err := q.LockContactDataExportReads(ctx, ws); err != nil {
			return err
		}
		var err error
		ex, err = q.StartConversationExport(ctx, store.StartConversationExportParams{WorkspaceID: ws, ID: id})
		return err
	})
	if store.IsNotFound(err) {
		found, err := s.st.ConversationExportExists(ctx, store.ConversationExportExistsParams{WorkspaceID: ws, ID: id})
		if err != nil || found {
			return err
		}
		return s.objects.Delete(ctx, conversationExportKey(ws, id))
	}
	if err != nil {
		return err
	}
	a := &conversationArchive{s: s, ex: ex, kinds: []string{string(oas.MessageKindMessage)}}
	if ex.IncludeNotes {
		a.kinds = append(a.kinds, string(oas.MessageKindNote), string(oas.MessageKindForward))
	}
	size, err := s.storeArchive(ctx, ex.StorageKey, maxConversationExportBytes, func(z *zip.Writer) error { return a.write(ctx, z) })
	if errors.Is(err, errExportTooLarge) {
		s.failConversationExport(ctx, ws, id, oas.ConversationExportTooLarge)
		return nil
	}
	if err != nil {
		return err
	}
	now := s.now()
	n, err := s.st.FinishConversationExport(ctx, store.FinishConversationExportParams{
		WorkspaceID: ws, ID: id, Generation: ex.Generation, Conversations: a.conversations, Messages: a.messages, SizeBytes: size,
		Now: now, ExpiresAt: now.Add(conversationExportTTL),
	})
	if err != nil {
		return err
	}
	if n == 0 {
		if err := s.objects.Delete(ctx, ex.StorageKey); err != nil {
			return err
		}
		return errExportOutdated
	}
	return nil
}

// conversationArchive writes conversations page by page, so a large workspace never sits in memory.
type conversationArchive struct {
	s             *Server
	ex            store.ConversationExport
	kinds         []string
	conversations int64
	messages      int64
}

type exportedPerson struct {
	Type   string     `json:"type,omitempty"`
	ID     *uuid.UUID `json:"id,omitempty"`
	Name   string     `json:"name"`
	Emails []string   `json:"emails,omitempty"`
}

type exportedReference struct {
	ID        uuid.UUID `json:"id"`
	Filename  string    `json:"filename"`
	SizeBytes int64     `json:"size_bytes"`
	Path      string    `json:"path"`
}

type exportedThread struct {
	exportedConversation
	InboxID  uuid.UUID       `json:"inbox_id"`
	Contact  exportedPerson  `json:"contact"`
	Priority string          `json:"priority"`
	Assignee *exportedPerson `json:"assignee,omitempty"`
	Team     *exportedPerson `json:"team,omitempty"`
	Labels   []string        `json:"labels"`
}

type exportedThreadMessage struct {
	ID          uuid.UUID           `json:"id"`
	Kind        string              `json:"kind"`
	CreatedAt   time.Time           `json:"created_at"`
	Direction   *string             `json:"direction,omitempty"`
	Author      exportedPerson      `json:"author"`
	Text        string              `json:"text"`
	HTML        *string             `json:"html,omitempty"`
	Email       *exportedEmail      `json:"email,omitempty"`
	Attachments []exportedReference `json:"attachments"`
	RedactedAt  *time.Time          `json:"redacted_at,omitempty"`
}

func (a *conversationArchive) write(ctx context.Context, z *zip.Writer) error {
	if a.ex.Format == string(oas.ConversationExportCSV) {
		return a.csv(ctx, z)
	}
	w, err := a.create(z, "conversations.ndjson")
	if err != nil {
		return err
	}
	return a.each(ctx, func(c store.ListConversationsToExportRow) error {
		head, err := exportJSON(exportedThreadOf(c))
		if err != nil {
			return err
		}
		if _, err := w.Write(append(head[:len(head)-1], `,"messages":[`...)); err != nil {
			return err
		}
		first := true
		err = a.eachMessage(ctx, c.ID, func(m exportedThreadMessage) error {
			b, err := exportJSON(m)
			if err != nil {
				return err
			}
			if !first {
				b = append([]byte{','}, b...)
			}
			first = false
			_, err = w.Write(b)
			return err
		})
		if err != nil {
			return err
		}
		_, err = io.WriteString(w, "]}\n")
		return err
	})
}

// csv writes both files in one pass, so they hold the same conversations: a ZIP takes one file at a
// time, so the messages wait in a ZIP of their own.
func (a *conversationArchive) csv(ctx context.Context, z *zip.Writer) error {
	f, err := os.CreateTemp("", "yuva-archive-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	buf := bufio.NewWriterSize(f, 1<<16)
	aside := &cappedWriter{w: buf, limit: maxConversationExportBytes}
	side := zip.NewWriter(aside)
	conversations, err := a.create(z, "conversations.csv")
	if err != nil {
		return err
	}
	messages, err := a.create(side, "messages.csv")
	if err != nil {
		return err
	}
	if _, err := io.WriteString(conversations, strings.Join(conversationExportColumns, ",")+"\r\n"); err != nil {
		return err
	}
	if _, err := io.WriteString(messages, strings.Join(messageExportColumns, ",")+"\r\n"); err != nil {
		return err
	}
	err = a.each(ctx, func(c store.ListConversationsToExportRow) error {
		if _, err := io.WriteString(conversations, conversationExportRow(c)); err != nil {
			return err
		}
		return a.eachMessage(ctx, c.ID, func(m exportedThreadMessage) error {
			row, err := messageExportRow(c, m)
			if err != nil {
				return err
			}
			_, err = io.WriteString(messages, row)
			return err
		})
	})
	if err != nil {
		return err
	}
	if err := side.Close(); err != nil {
		return err
	}
	if err := buf.Flush(); err != nil {
		return err
	}
	r, err := zip.NewReader(f, aside.n)
	if err != nil {
		return err
	}
	return z.Copy(r.File[0])
}

func (a *conversationArchive) create(z *zip.Writer, name string) (io.Writer, error) {
	return z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: a.ex.CreatedAt.UTC()})
}

func (a *conversationArchive) each(ctx context.Context, add func(c store.ListConversationsToExportRow) error) error {
	arg := store.ListConversationsToExportParams{
		WorkspaceID: a.ex.WorkspaceID, InboxIds: a.ex.InboxIds, ContactID: a.ex.ContactID, Since: a.ex.Since, Until: a.ex.Until,
		Kinds: a.kinds, Lim: conversationExportPage,
	}
	for {
		rows, err := a.s.st.ListConversationsToExport(ctx, arg)
		if err != nil {
			return err
		}
		for _, c := range rows {
			a.conversations++
			if err := add(c); err != nil {
				return err
			}
		}
		current, err := a.s.st.ConversationExportCurrent(ctx, store.ConversationExportCurrentParams{WorkspaceID: a.ex.WorkspaceID, ID: a.ex.ID, Generation: a.ex.Generation})
		if err != nil {
			return err
		}
		if !current {
			return errExportOutdated
		}
		if len(rows) < conversationExportPage {
			return nil
		}
		arg.AfterNumber = rows[len(rows)-1].Number
	}
}

func (a *conversationArchive) eachMessage(ctx context.Context, conversation uuid.UUID, add func(m exportedThreadMessage) error) error {
	arg := store.ListMessagesToExportParams{WorkspaceID: a.ex.WorkspaceID, InboxIds: a.ex.InboxIds, ConversationID: conversation, Kinds: a.kinds, Lim: conversationExportPage}
	for {
		rows, err := a.s.st.ListMessagesToExport(ctx, arg)
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		ids := make([]uuid.UUID, len(rows))
		for i, m := range rows {
			ids[i] = m.ID
		}
		atts, err := a.s.st.ListAttachments(ctx, store.ListAttachmentsParams{WorkspaceID: a.ex.WorkspaceID, MessageIds: ids})
		if err != nil {
			return err
		}
		files := map[uuid.UUID][]exportedReference{}
		for _, t := range atts {
			files[t.MessageID] = append(files[t.MessageID], exportedReference{ID: t.ID, Filename: t.Filename, SizeBytes: t.SizeBytes, Path: "/v1/attachments/" + t.ID.String()})
		}
		for _, m := range rows {
			a.messages++
			item := exportedThreadMessage{
				ID: m.ID, Kind: m.Kind, CreatedAt: m.CreatedAt, Direction: m.Direction, Author: exportedPerson{Type: m.AuthorType, ID: m.AuthorID, Name: m.AuthorName},
				Attachments: []exportedReference{}, RedactedAt: m.RedactedAt,
			}
			if m.RedactedAt == nil {
				item.Text, item.HTML, item.Attachments = m.Body, m.Html, nonNil(files[m.ID])
				if m.EmailSubject != nil {
					item.Email = &exportedEmail{Subject: *m.EmailSubject, From: m.FromAddress, To: m.ToAddresses, Cc: m.CcAddresses, Bcc: m.BccAddresses}
				}
			}
			if err := add(item); err != nil {
				return err
			}
		}
		if len(rows) < conversationExportPage {
			return nil
		}
		last := rows[len(rows)-1]
		arg.AfterAt, arg.AfterID = &last.CreatedAt, &last.ID
	}
}

func exportedThreadOf(c store.ListConversationsToExportRow) exportedThread {
	out := exportedThread{
		exportedConversation: exportedConversation{
			ID: c.ID, Number: c.Number, Subject: c.Subject, Inbox: c.InboxName, Kind: c.Kind, Channel: c.ChannelKind, Status: c.Status,
			CreatedAt: c.CreatedAt, LastMessageAt: c.LastMessageAt, ClosedAt: c.ClosedAt, Rating: c.Rating, RatingComment: c.RatingComment,
			RatedAt: c.RatedAt, Feedback: rawOrNil(c.Feedback), Fields: rawOrNil(c.Fields), PageURL: c.PageUrl, PageTitle: c.PageTitle,
			LatestPageURL: c.LatestPageUrl, LatestPageTitle: c.LatestPageTitle, LatestPageAt: c.LatestPageAt, SplitFromID: c.SplitFromID,
			SplitAt: c.SplitAt, Device: rawOrNil(c.ClientInfo), DeviceAt: c.ClientInfoAt,
		},
		InboxID: c.InboxID, Contact: exportedPerson{ID: &c.ContactID, Name: c.ContactName, Emails: c.ContactEmails}, Priority: c.Priority, Labels: c.Labels,
	}
	if c.AssigneeID != nil {
		out.Assignee = &exportedPerson{ID: c.AssigneeID, Name: c.AssigneeName}
	}
	if c.TeamID != nil {
		out.Team = &exportedPerson{ID: c.TeamID, Name: c.TeamName}
	}
	return out
}

func csvID(v *uuid.UUID) string {
	if v == nil {
		return ""
	}
	return v.String()
}

func conversationExportRow(c store.ListConversationsToExportRow) string {
	return csvLine([]string{
		c.ID.String(), strconv.FormatInt(c.Number, 10), c.Subject, c.InboxID.String(), c.InboxName, c.ContactID.String(), c.ContactName,
		strings.Join(c.ContactEmails, "; "), c.Kind, csvText(c.ChannelKind), c.Status, c.Priority, csvID(c.AssigneeID), c.AssigneeName,
		csvID(c.TeamID), c.TeamName, strings.Join(c.Labels, "; "), csvTime(&c.CreatedAt), csvTime(c.LastMessageAt), csvTime(c.ClosedAt),
		csvText(c.Rating), csvText(c.RatingComment), csvTime(c.RatedAt), string(c.Feedback), string(c.Fields), csvText(c.PageUrl),
		csvText(c.PageTitle), csvID(c.SplitFromID),
	})
}

func messageExportRow(c store.ListConversationsToExportRow, m exportedThreadMessage) (string, error) {
	var e exportedEmail
	if m.Email != nil {
		e = *m.Email
	}
	files := ""
	if len(m.Attachments) > 0 {
		b, err := exportJSON(m.Attachments)
		if err != nil {
			return "", err
		}
		files = string(b)
	}
	return csvLine([]string{
		m.ID.String(), c.ID.String(), strconv.FormatInt(c.Number, 10), m.Kind, csvTime(&m.CreatedAt), csvText(m.Direction), m.Author.Type,
		csvID(m.Author.ID), m.Author.Name, m.Text, e.Subject, e.From, strings.Join(e.To, "; "), strings.Join(e.Cc, "; "), strings.Join(e.Bcc, "; "),
		files, csvTime(m.RedactedAt),
	}), nil
}
