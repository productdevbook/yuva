package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	migrationNotifyCopied    = "copied"
	migrationNotifyAttention = "attention"
)

var errNotifyAddressIsSource = problem(http.StatusUnprocessableEntity, "notify_address_is_source",
	"your sign-in address is the mailbox being copied; the mail would land there")

// MigrationNotifyArgs mails the members who chose it that a migration's copy ended or that it
// needs attention.
type MigrationNotifyArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	MigrationID uuid.UUID `json:"migration_id"`
	Event       string    `json:"event"`
	At          time.Time `json:"at"`
}

func (MigrationNotifyArgs) Kind() string { return "migration_notify" }

type migrationNotifyWorker struct {
	river.WorkerDefaults[MigrationNotifyArgs]
	s *Server
}

func (w *migrationNotifyWorker) Work(ctx context.Context, job *river.Job[MigrationNotifyArgs]) error {
	return w.s.NotifyMigration(ctx, job.Args)
}

// queueMigrationNotify queues the mail for a state change, in the transaction that makes it.
func queueMigrationNotify(events *eventBatch, m store.Migration, previous string) {
	event := ""
	switch {
	case previous == migrationCopying && (m.State == migrationSyncing || m.State == migrationCompleted):
		event = migrationNotifyCopied
	case m.State == migrationNeedsAttention && previous != migrationNeedsAttention:
		event = migrationNotifyAttention
	default:
		return
	}
	events.jobOnce(MigrationNotifyArgs{WorkspaceID: m.WorkspaceID, MigrationID: m.ID, Event: event, At: m.UpdatedAt},
		&river.InsertOpts{MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByArgs: true}})
}

// defaultMigrationNotify turns the mail on for the member behind p unless they chose already;
// keys and tokens add nobody, and neither does a member whose address is the mailbox itself.
func defaultMigrationNotify(ctx context.Context, q *store.Queries, p principal, m store.Migration, now time.Time) error {
	if p.scoped() || p.memberID == uuid.Nil() {
		return nil
	}
	person, err := q.GetPerson(ctx, p.personID)
	if err != nil {
		return err
	}
	if strings.EqualFold(person.Email, m.SourceAddress) {
		return nil
	}
	return q.DefaultMigrationNotify(ctx, store.DefaultMigrationNotifyParams{WorkspaceID: m.WorkspaceID, MigrationID: m.ID, MemberID: p.memberID, Now: now})
}

func (s *Server) SetMigrationNotify(ctx context.Context, req oas.SetMigrationNotifyRequestObject) (oas.SetMigrationNotifyResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	if p.scoped() {
		return nil, errMemberSessionRequired
	}
	if req.Body == nil {
		return nil, errValidation("notify is required")
	}
	var out oas.Migration
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := visibleMigration(ctx, q, p, req.MigrationId, true)
		if err != nil {
			return err
		}
		switch cur.State {
		case migrationCompleted, migrationCancelled, migrationRemoving, migrationRemoved:
			return errMigrationState("the mail can be chosen until the migration is completed or cancelled")
		}
		if req.Body.Notify {
			person, err := q.GetPerson(ctx, p.personID)
			if err != nil {
				return err
			}
			if strings.EqualFold(person.Email, cur.SourceAddress) {
				return errNotifyAddressIsSource
			}
		}
		if err := q.SetMigrationNotify(ctx, store.SetMigrationNotifyParams{
			WorkspaceID: cur.WorkspaceID, MigrationID: cur.ID, MemberID: p.memberID, Notify: req.Body.Notify, Now: s.now(),
		}); err != nil {
			return err
		}
		out, err = s.oneMigration(ctx, q, cur)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.SetMigrationNotify200JSONResponse(out), nil
}

// NotifyMigration mails the owners and admins who chose it, unless the migration moved on from the
// state the mail is about; a member already told about this stop with the same reason is skipped.
// It never names a subject or an address from the imported mail.
func (s *Server) NotifyMigration(ctx context.Context, a MigrationNotifyArgs) error {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil || !live {
		return err
	}
	m, err := s.st.GetMigration(ctx, store.GetMigrationParams{WorkspaceID: a.WorkspaceID, ID: a.MigrationID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	name := "migration_copied"
	switch {
	case a.Event == migrationNotifyCopied && (m.State == migrationSyncing || m.State == migrationCompleted):
	case a.Event == migrationNotifyAttention && m.State == migrationNeedsAttention:
		name = "migration_attention"
	default:
		return nil
	}
	recipients, err := s.st.ListMigrationNotifyRecipients(ctx, store.ListMigrationNotifyRecipientsParams{WorkspaceID: m.WorkspaceID, MigrationID: m.ID})
	if err != nil || len(recipients) == 0 {
		return err
	}
	inbox, channel := "Yuva", ""
	if m.InboxID != nil {
		in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: m.WorkspaceID, ID: *m.InboxID})
		if err != nil && !store.IsNotFound(err) {
			return err
		}
		if in.Name != "" {
			inbox = in.Name
		}
	}
	if m.ChannelID != nil {
		ec, err := s.st.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: m.WorkspaceID, ChannelID: *m.ChannelID})
		if err != nil && !store.IsNotFound(err) {
			return err
		}
		channel = ec.Address
	}
	reason := ""
	if a.Event == migrationNotifyAttention {
		if reason = attentionMailReasons[m.StateReason]; reason == "" {
			reason = "other"
		}
	}
	at := a.At.Truncate(time.Microsecond)
	counts := migrationCounts(m.Counts)
	url := s.auth.PublicURL + "/migrations/" + m.ID.String() + "?workspace=" + m.WorkspaceID.String()
	now := s.now()
	var failed []error
	for _, r := range recipients {
		if a.Event == migrationNotifyAttention && r.MailedAt != nil && r.MailedReason == reason && !r.MailedAt.Before(at) {
			continue
		}
		if a.Event == migrationNotifyCopied && r.CopiedMailedAt != nil && !r.CopiedMailedAt.Before(at) {
			continue
		}
		if strings.EqualFold(r.Email, m.SourceAddress) || (channel != "" && strings.EqualFold(r.Email, channel)) {
			continue
		}
		msg, err := mail.Render(name, r.Locale, map[string]any{
			"Mailbox": m.SourceAddress, "Inbox": inbox, "Imported": reportNumber(float64(counts.Imported), r.Locale),
			"Duplicate": reportNumber(float64(counts.Duplicate), r.Locale), "Skipped": reportNumber(float64(counts.Skipped), r.Locale),
			"Failed": reportNumber(float64(counts.Failed), r.Locale), "Reason": reason, "Syncing": m.State != migrationCompleted,
			"URL": url, "SettingsURL": url,
		})
		if err != nil {
			return err
		}
		msg.To = r.Email
		if err := s.mailer.Send(ctx, msg); err != nil {
			s.log.WarnContext(ctx, "migration notify mail", slog.String("workspace_id", m.WorkspaceID.String()), slog.Any("error", err))
			failed = append(failed, err)
			continue
		}
		if a.Event == migrationNotifyAttention {
			err = s.st.SetMigrationNotifyMailed(ctx, store.SetMigrationNotifyMailedParams{
				WorkspaceID: m.WorkspaceID, MigrationID: m.ID, MemberID: r.MemberID, Now: &now, Reason: reason,
			})
		} else {
			err = s.st.SetMigrationNotifyCopiedMailed(ctx, store.SetMigrationNotifyCopiedMailedParams{WorkspaceID: m.WorkspaceID, MigrationID: m.ID, MemberID: r.MemberID, At: &a.At})
		}
		if err != nil {
			return err
		}
	}
	return errors.Join(failed...)
}
