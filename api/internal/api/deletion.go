package api

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	purgeConversationBatch = 200
	purgeContactBatch      = 1000
	purgeBudget            = 30 * time.Second
)

var (
	errWorkspaceConfirmation = problem(http.StatusBadRequest, "confirmation_mismatch", "type the workspace's name exactly to delete it")
	errAccountConfirmation   = problem(http.StatusBadRequest, "confirmation_mismatch", "type your e-mail address to delete your account")
)

type WorkspaceDeleteArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
}

func (WorkspaceDeleteArgs) Kind() string { return "workspace_delete" }

func (WorkspaceDeleteArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type workspaceDeleteWorker struct {
	river.WorkerDefaults[WorkspaceDeleteArgs]
	s *Server
}

func (w *workspaceDeleteWorker) Timeout(*river.Job[WorkspaceDeleteArgs]) time.Duration {
	return purgeBudget + 90*time.Second
}

func (w *workspaceDeleteWorker) Work(ctx context.Context, job *river.Job[WorkspaceDeleteArgs]) error {
	p, err := w.s.PurgeWorkspace(ctx, job.Args.WorkspaceID, purgeBudget)
	if err != nil {
		return err
	}
	_ = river.RecordOutput(ctx, p)
	w.s.log.InfoContext(ctx, "workspace deletion", slog.String("workspace_id", job.Args.WorkspaceID.String()),
		slog.Int64("conversations_deleted", p.Conversations), slog.Int64("conversations_left", p.ConversationsLeft),
		slog.Int64("contacts_deleted", p.Contacts), slog.Int("files_deleted", p.Files), slog.Bool("done", p.Done))
	if !p.Done {
		return river.JobSnooze(0)
	}
	return nil
}

func (s *Server) DeleteWorkspace(ctx context.Context, req oas.DeleteWorkspaceRequestObject) (oas.DeleteWorkspaceResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireOwner(p); err != nil {
		return nil, err
	}
	w, err := s.st.GetWorkspace(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	if req.Body.Name != w.Name {
		return nil, errWorkspaceConfirmation
	}
	if err := s.closeWorkspace(ctx, p); err != nil {
		return nil, err
	}
	return oas.DeleteWorkspace202Response{}, nil
}

// OperatorDeleteWorkspace closes a workspace for the command line and queues the deletion of its data.
func (s *Server) OperatorDeleteWorkspace(ctx context.Context, workspaceID uuid.UUID) error {
	return s.closeWorkspace(ctx, principal{workspaceID: workspaceID})
}

// closeWorkspace marks the workspace deleted, which every authentication path checks, removes
// what would still reach outside (webhook endpoints, push subscriptions of members left without a
// workspace) and queues the job that deletes the rest.
func (s *Server) closeWorkspace(ctx context.Context, p principal) error {
	workspaceID := p.workspaceID
	now := s.now()
	if s.analytics != nil {
		defer s.analytics.props.forgetWorkspace(workspaceID)
	}
	return s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		if _, err := q.LockWorkspace(ctx, workspaceID); err != nil {
			return err
		}
		if _, err := q.MarkWorkspaceDeleted(ctx, store.MarkWorkspaceDeletedParams{ID: workspaceID, Now: &now}); err != nil {
			return err
		}
		if err := s.noteWorkspaceDeleted(ctx, q, p); err != nil {
			return err
		}
		if _, err := q.DeleteWorkspaceWebhookEndpoints(ctx, workspaceID); err != nil {
			return err
		}
		if _, err := q.DeleteWorkspaceSsoDomains(ctx, workspaceID); err != nil {
			return err
		}
		if _, err := q.DeleteLonelyMembersPushSubscriptions(ctx, workspaceID); err != nil {
			return err
		}
		if err := notifyAnalyticsChanged(ctx, q, workspaceID, nil); err != nil {
			return err
		}
		tenants, err := q.ListSESTenantsOfWorkspace(ctx, workspaceID)
		if err != nil {
			return err
		}
		for _, t := range tenants {
			if _, err := s.jobs.InsertTx(ctx, tx, SESTenantDeleteArgs{Name: t.Name, Region: t.Region}, nil); err != nil {
				return err
			}
		}
		hostnames, err := q.ListOwnCloudflareHostnames(ctx, workspaceID)
		if err != nil {
			return err
		}
		for _, h := range hostnames {
			if _, err := s.jobs.InsertTx(ctx, tx, StatusDomainReleaseArgs{WorkspaceID: workspaceID, HostnameID: h.HostnameID, Domain: h.Domain}, nil); err != nil {
				return err
			}
		}
		_, err = s.jobs.InsertTx(ctx, tx, WorkspaceDeleteArgs{WorkspaceID: workspaceID}, nil)
		return err
	})
}

// noteWorkspaceDeleted tells the operator's digest who deleted a workspace: its audit log goes
// with it.
func (s *Server) noteWorkspaceDeleted(ctx context.Context, q *store.Queries, p principal) error {
	if len(s.operator) == 0 {
		return nil
	}
	w, err := q.GetWorkspace(ctx, p.workspaceID)
	if err != nil {
		return err
	}
	by, detail := "", "on the command line"
	if !p.isOperator() {
		m, err := q.GetMember(ctx, store.GetMemberParams{WorkspaceID: p.workspaceID, ID: p.memberID})
		if err != nil {
			return err
		}
		by, detail = m.Email, "by an owner"
	}
	return s.noteBroadcastOperator(ctx, q, noticeWorkspaceDeleted, by, w.Name, detail)
}

// queueWorkspaceDeletions queues the deletion again for workspaces whose job was lost.
func (s *Server) queueWorkspaceDeletions(ctx context.Context) error {
	ids, err := s.st.ListDeletedWorkspaceIDs(ctx)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := s.jobs.Insert(ctx, WorkspaceDeleteArgs{WorkspaceID: id}, nil); err != nil {
			return err
		}
	}
	return nil
}

// WorkspacePurge is the progress of one run of a workspace's deletion.
type WorkspacePurge struct {
	Conversations     int64 `json:"conversations_deleted"`
	ConversationsLeft int64 `json:"conversations_left"`
	Contacts          int64 `json:"contacts_deleted"`
	Files             int   `json:"files_deleted"`
	Done              bool  `json:"done"`
}

// PurgeWorkspace deletes a workspace marked deleted, in batches, for at most about budget: the
// conversations with their stored files, then the contacts, then the workspace row, which takes
// everything else with it. Done reports that nothing is left. A workspace not marked deleted is
// never touched. Each batch locks the workspace row first, the order deletePerson keeps too.
func (s *Server) PurgeWorkspace(ctx context.Context, workspaceID uuid.UUID, budget time.Duration) (WorkspacePurge, error) {
	var out WorkspacePurge
	if _, err := s.st.GetDeletedWorkspace(ctx, workspaceID); store.IsNotFound(err) {
		out.Done = true
		return out, nil
	} else if err != nil {
		return out, err
	}
	deadline := time.Now().Add(budget)
	if err := s.scrubWorkspaceSlack(ctx, workspaceID); err != nil {
		return out, err
	}
	for {
		n, files, err := s.deleteConversationBatch(ctx, workspaceID, false, func(q *store.Queries, _ *eventBatch) ([]uuid.UUID, error) {
			return q.ListWorkspaceConversationIDs(ctx, store.ListWorkspaceConversationIDsParams{WorkspaceID: workspaceID, MaxRows: purgeConversationBatch})
		})
		if err != nil {
			return out, err
		}
		out.Conversations += int64(n)
		out.Files += files
		if n < purgeConversationBatch {
			break
		}
		if time.Now().After(deadline) {
			left, err := s.st.CountWorkspaceConversations(ctx, workspaceID)
			out.ConversationsLeft = left
			return out, err
		}
	}
	for {
		var n int64
		live := false
		err := s.st.InTx(ctx, func(q *store.Queries) error {
			var err error
			if live, err = lockWorkspaceRows(ctx, q, workspaceID); err != nil || !live {
				return err
			}
			n, err = q.DeleteWorkspaceContacts(ctx, store.DeleteWorkspaceContactsParams{WorkspaceID: workspaceID, MaxRows: purgeContactBatch})
			return err
		})
		if err != nil {
			return out, err
		}
		if !live {
			out.Done = true
			return out, nil
		}
		out.Contacts += n
		if n < purgeContactBatch {
			break
		}
		if time.Now().After(deadline) {
			return out, nil
		}
	}
	for {
		var keys []string
		live := false
		err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
			var err error
			if live, err = lockWorkspaceRows(ctx, q, workspaceID); err != nil || !live {
				return err
			}
			if keys, err = q.DeleteWorkspaceEmailImages(ctx, store.DeleteWorkspaceEmailImagesParams{WorkspaceID: workspaceID, Lim: purgeContactBatch}); err != nil {
				return err
			}
			return s.deleteStoredTx(ctx, tx, workspaceID, keys)
		})
		if err != nil {
			return out, err
		}
		if !live {
			out.Done = true
			return out, nil
		}
		out.Files += len(keys)
		if len(keys) < purgeContactBatch {
			break
		}
		if time.Now().After(deadline) {
			return out, nil
		}
	}
	if done, err := s.purgeWorkspaceAnalytics(ctx, workspaceID, deadline); err != nil || !done {
		return out, err
	}
	err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		if live, err := lockWorkspaceRows(ctx, q, workspaceID); err != nil || !live {
			return err
		}
		uploads, err := q.ListImportStorageKeys(ctx, store.ListImportStorageKeysParams{WorkspaceID: workspaceID})
		if err != nil {
			return err
		}
		parts, err := q.ListWorkspaceMigrationUploadKeys(ctx, workspaceID)
		if err != nil {
			return err
		}
		exports, err := q.ListWorkspaceContactDataExportKeys(ctx, workspaceID)
		if err != nil {
			return err
		}
		bulk, err := q.ListWorkspaceConversationExportKeys(ctx, workspaceID)
		if err != nil {
			return err
		}
		saved, err := q.ListWorkspaceSavedFileKeys(ctx, workspaceID)
		if err != nil {
			return err
		}
		documents, err := q.ListAiDocumentKeys(ctx, store.ListAiDocumentKeysParams{WorkspaceID: workspaceID})
		if err != nil {
			return err
		}
		keys := slices.Concat(uploads, parts, exports, bulk, saved, documents)
		w, err := q.GetWorkspace(ctx, workspaceID)
		if err != nil {
			return err
		}
		if w.LogoKey != nil {
			keys = append(keys, *w.LogoKey)
		}
		if err := s.deleteStoredTx(ctx, tx, workspaceID, keys); err != nil {
			return err
		}
		out.Files += len(keys)
		_, err = q.PurgeWorkspace(ctx, workspaceID)
		return err
	})
	if err != nil {
		return out, err
	}
	out.Done = true
	return out, nil
}

// lockWorkspaceRows locks the workspace row before a batch deletes rows that deletePerson's
// cascades also reach, the order deletePerson keeps. False means the workspace row is gone.
func lockWorkspaceRows(ctx context.Context, q *store.Queries, workspaceID uuid.UUID) (bool, error) {
	_, err := q.LockWorkspaceRows(ctx, workspaceID)
	if store.IsNotFound(err) {
		return false, nil
	}
	return err == nil, err
}

// deleteConversationBatch deletes the conversations list returns, with their messages and
// attachments, and then their stored files; forget also deletes their events and webhook
// deliveries first, which a workspace's purge leaves to the deletion of the workspace row. It returns how many conversations and files went;
// none once the workspace row is gone.
func (s *Server) deleteConversationBatch(ctx context.Context, workspaceID uuid.UUID, forget bool, list func(q *store.Queries, events *eventBatch) ([]uuid.UUID, error)) (int, int, error) {
	var keys []string
	var n int
	err := s.inTx(ctx, workspaceID, func(q *store.Queries, events *eventBatch) error {
		if live, err := lockWorkspaceRows(ctx, q, workspaceID); err != nil || !live {
			return err
		}
		ids, err := list(q, events)
		if err != nil || len(ids) == 0 {
			return err
		}
		n = len(ids)
		var exports []string
		if forget {
			if exports, err = forgetConversations(ctx, q, workspaceID, ids); err != nil {
				return err
			}
		}
		if err := s.scrubSlackConversations(ctx, q, events, workspaceID, slackScrubDeleted, ids); err != nil {
			return err
		}
		if keys, err = q.ListConversationsStorageKeys(ctx, store.ListConversationsStorageKeysParams{WorkspaceID: workspaceID, Ids: ids}); err != nil {
			return err
		}
		raw, err := q.ListConversationsRawKeys(ctx, store.ListConversationsRawKeysParams{WorkspaceID: workspaceID, Ids: ids})
		if err != nil {
			return err
		}
		keys = append(append(keys, raw...), exports...)
		if _, err = q.DeleteConversations(ctx, store.DeleteConversationsParams{WorkspaceID: workspaceID, Ids: ids}); err != nil {
			return err
		}
		events.deleteStored(workspaceID, keys)
		return nil
	})
	if err != nil {
		return 0, 0, err
	}
	return n, len(keys), nil
}

func (s *Server) deleteMemberDrafts(ctx context.Context, tx pgx.Tx, q *store.Queries, workspaceID, memberID uuid.UUID) error {
	ids, err := q.ListDraftConversationIDs(ctx, store.ListDraftConversationIDsParams{WorkspaceID: workspaceID, MemberID: &memberID})
	if err != nil || len(ids) == 0 {
		return err
	}
	exports, err := forgetConversations(ctx, q, workspaceID, ids)
	if err != nil {
		return err
	}
	keys, err := q.ListConversationsStorageKeys(ctx, store.ListConversationsStorageKeysParams{WorkspaceID: workspaceID, Ids: ids})
	if err != nil {
		return err
	}
	raw, err := q.ListConversationsRawKeys(ctx, store.ListConversationsRawKeysParams{WorkspaceID: workspaceID, Ids: ids})
	if err != nil {
		return err
	}
	if _, err := q.DeleteConversations(ctx, store.DeleteConversationsParams{WorkspaceID: workspaceID, Ids: ids}); err != nil {
		return err
	}
	return s.deleteStoredTx(ctx, tx, workspaceID, append(append(keys, raw...), exports...))
}

// forgetConversations deletes, before the conversations themselves, their stored events and
// webhook deliveries, so neither the event feed, a realtime replay nor a redelivery shows them
// again. The conversations are locked first, in id order and after the contact or inbox that owns
// them: a write that adds to one holds it, so its events are committed before they are deleted
// here, or it fails on the deleted conversation. Fan-out reads its event under a shared lock, so
// the deliveries it writes are committed before the deliveries are deleted, or never written. The
// exports that hold them and the AI questions that may repeat them go too; the exports' files are
// returned for the caller to delete.
func forgetConversations(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, ids []uuid.UUID) ([]string, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	if _, err := q.LockConversationIDs(ctx, store.LockConversationIDsParams{WorkspaceID: workspaceID, Ids: ids}); err != nil {
		return nil, err
	}
	if err := q.DeleteConversationEvents(ctx, store.DeleteConversationEventsParams{WorkspaceID: workspaceID, ConversationIds: ids}); err != nil {
		return nil, err
	}
	if err := q.DeleteConversationDeliveries(ctx, store.DeleteConversationDeliveriesParams{WorkspaceID: workspaceID, ConversationIds: ids}); err != nil {
		return nil, err
	}
	if err := q.DeleteAiQuestionsOfConversations(ctx, store.DeleteAiQuestionsOfConversationsParams{WorkspaceID: workspaceID, ConversationIds: ids}); err != nil {
		return nil, err
	}
	return dropConversationDataExports(ctx, q, workspaceID, ids)
}

// forgetContact deletes the stored events and webhook deliveries about a contact: all of them
// when the contact is deleted, only those outside conversations when it is merged into another,
// whose conversations keep theirs.
func forgetContact(ctx context.Context, q *store.Queries, workspaceID, contactID uuid.UUID, contactLevelOnly bool) error {
	if err := q.DeleteContactEvents(ctx, store.DeleteContactEventsParams{WorkspaceID: workspaceID, ContactID: &contactID, ContactLevelOnly: contactLevelOnly}); err != nil {
		return err
	}
	return q.DeleteContactDeliveries(ctx, store.DeleteContactDeliveriesParams{WorkspaceID: workspaceID, ContactID: &contactID, ContactLevelOnly: contactLevelOnly})
}

// mergeContactCopies forgets the events and webhook deliveries about a contact merged into
// another, and hands the target those of the messages that move with its conversations.
func mergeContactCopies(ctx context.Context, q *store.Queries, workspaceID, from, to uuid.UUID, now time.Time) error {
	if err := q.MergeContactClientInfo(ctx, store.MergeContactClientInfoParams{WorkspaceID: workspaceID, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := forgetContact(ctx, q, workspaceID, from, true); err != nil {
		return err
	}
	if err := q.MoveContactEvents(ctx, store.MoveContactEventsParams{WorkspaceID: workspaceID, FromContact: &from, ToContact: &to}); err != nil {
		return err
	}
	if err := q.MoveContactEnrollments(ctx, store.MoveContactEnrollmentsParams{WorkspaceID: workspaceID, FromContact: from, ToContact: to, Now: now}); err != nil {
		return err
	}
	if err := q.LockContactBroadcastDeliveries(ctx, store.LockContactBroadcastDeliveriesParams{WorkspaceID: workspaceID, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.DropQueuedMergeTwins(ctx, store.DropQueuedMergeTwinsParams{WorkspaceID: workspaceID, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	if err := q.MoveContactBroadcastDeliveries(ctx, store.MoveContactBroadcastDeliveriesParams{WorkspaceID: workspaceID, FromContact: from, ToContact: to}); err != nil {
		return err
	}
	return q.MoveContactDeliveries(ctx, store.MoveContactDeliveriesParams{WorkspaceID: workspaceID, FromContact: &from, ToContact: &to})
}

func (s *Server) DeleteMe(ctx context.Context, req oas.DeleteMeRequestObject) (oas.DeleteMeResponseObject, error) {
	p := principalFrom(ctx)
	if err := p.ssoScope(nil); err != nil {
		return nil, err
	}
	person, err := s.st.GetPerson(ctx, p.personID)
	if err != nil {
		return nil, err
	}
	if !strings.EqualFold(strings.TrimSpace(req.Body.Email), person.Email) {
		return nil, errAccountConfirmation
	}
	if err := s.deletePerson(ctx, person, false); err != nil {
		return nil, err
	}
	cookie := s.sessionCookie("", -1)
	return oas.DeleteMe204Response{Headers: oas.DeleteMe204ResponseHeaders{SetCookie: &cookie}}, nil
}

// OperatorDeletePerson deletes a person's account for the command line, with the same rules as
// DELETE /v1/me.
func (s *Server) OperatorDeletePerson(ctx context.Context, email string) (store.Person, error) {
	addr, err := normalizeEmail(oas.Email(email))
	if err != nil {
		return store.Person{}, err
	}
	person, err := s.st.GetPersonByEmail(ctx, addr)
	if store.IsNotFound(err) {
		return store.Person{}, fmt.Errorf("no person with the address %s", addr)
	}
	if err != nil {
		return store.Person{}, err
	}
	return person, s.deletePerson(ctx, person, true)
}

// deletePerson removes a person who is not the last owner of a workspace. Their memberships,
// sessions, passkeys and push subscriptions go with the row; messages they wrote lose their
// author. Each workspace's audit log records the member's removal, by the person or the operator.
func (s *Server) deletePerson(ctx context.Context, person store.Person, byOperator bool) error {
	var err error
	for range 3 {
		if err = s.tryDeletePerson(ctx, person, byOperator); !errors.Is(err, errJoinedMeanwhile) {
			return err
		}
	}
	return err
}

var errJoinedMeanwhile = errors.New("the person joined a workspace while their account was being deleted")

// tryDeletePerson ends in errJoinedMeanwhile, with nothing changed, when the person joined a workspace
// it did not lock and clean.
func (s *Server) tryDeletePerson(ctx context.Context, person store.Person, byOperator bool) error {
	var workspaces []uuid.UUID
	err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		if err := lockReaderContacts(ctx, q, person.ID); err != nil {
			return err
		}
		joined, err := q.ListPersonWorkspaceIDs(ctx, person.ID)
		if err != nil {
			return err
		}
		slices.SortFunc(joined, func(a, b uuid.UUID) int { return a.Compare(b) })
		for _, ws := range joined {
			if err := q.LockInboxAccess(ctx, ws); err != nil {
				return err
			}
			if err := q.LockSLAPolicies(ctx, ws); err != nil {
				return err
			}
		}
		if _, err := q.LockPersonWorkspaces(ctx, person.ID); err != nil {
			return err
		}
		owned, err := q.ListOwnedWorkspaces(ctx, person.ID)
		if err != nil {
			return err
		}
		var sole []string
		for _, w := range owned {
			n, err := q.CountOwners(ctx, w.ID)
			if err != nil {
				return err
			}
			if n <= 1 {
				sole = append(sole, w.Name)
			}
		}
		if len(sole) > 0 {
			return problem(http.StatusConflict, "last_owner", fmt.Sprintf(
				"you are the only owner of %s; make someone else an owner or delete the workspace first", strings.Join(sole, ", ")))
		}
		if workspaces, err = q.ListPersonWorkspaceIDs(ctx, person.ID); err != nil {
			return err
		}
		if err := q.DeleteLoginCodesByEmail(ctx, person.Email); err != nil {
			return err
		}
		if err := s.forgetReader(ctx, q, person.ID); err != nil {
			return err
		}
		memberships, err := q.ListMemberships(ctx, person.ID)
		if err != nil {
			return err
		}
		orphaned, orphanedIDs := map[uuid.UUID]*eventBatch{}, map[uuid.UUID][]uuid.UUID{}
		for _, m := range memberships {
			by := principal{workspaceID: m.WorkspaceID}
			if !byOperator {
				by.memberID = m.MemberID
			}
			mailboxes, err := q.ListMemberPersonalInboxIDs(ctx, store.ListMemberPersonalInboxIDsParams{WorkspaceID: m.WorkspaceID, MemberID: &m.MemberID})
			if err != nil {
				return err
			}
			if len(mailboxes) > 0 {
				ev := &eventBatch{}
				if err := s.orphanMailboxes(ctx, q, ev, by, m.MemberID, mailboxes); err != nil {
					return err
				}
				orphaned[m.WorkspaceID], orphanedIDs[m.WorkspaceID] = ev, mailboxes
			}
			if err := s.audit(ctx, q, by, oas.AuditMemberRemoved, oas.AuditTargetMember, m.MemberID, auditDetails{"role": m.Role, "reason": "account_deleted"}); err != nil {
				return err
			}
			if err := q.ClearMacroAssignee(ctx, store.ClearMacroAssigneeParams{WorkspaceID: m.WorkspaceID, MemberID: m.MemberID.String()}); err != nil {
				return err
			}
			if err := q.StripMemberFromSLAPolicies(ctx, store.StripMemberFromSLAPoliciesParams{WorkspaceID: m.WorkspaceID, MemberID: m.MemberID, Now: s.now()}); err != nil {
				return err
			}
			if err := s.deleteMemberDrafts(ctx, tx, q, m.WorkspaceID, m.MemberID); err != nil {
				return err
			}
		}
		locked, err := q.LockPerson(ctx, person.ID)
		if err != nil {
			return err
		}
		now, err := q.ListPersonWorkspaceIDs(ctx, person.ID)
		if err != nil {
			return err
		}
		if slices.ContainsFunc(now, func(ws uuid.UUID) bool { return !containsID(joined, ws) }) {
			return errJoinedMeanwhile
		}
		if locked.AvatarKey != nil {
			if err := s.deleteStoredTx(ctx, tx, uuid.UUID{}, []string{*locked.AvatarKey}); err != nil {
				return err
			}
		}
		for _, m := range memberships {
			files, err := dropMemberMacroFiles(ctx, q, m.WorkspaceID, m.MemberID)
			if err != nil {
				return err
			}
			if err := s.deleteStoredTx(ctx, tx, m.WorkspaceID, files); err != nil {
				return err
			}
		}
		if _, err := q.DeletePerson(ctx, person.ID); err != nil {
			return err
		}
		for _, m := range memberships {
			ev := orphaned[m.WorkspaceID]
			if ev == nil {
				continue
			}
			for _, id := range orphanedIDs[m.WorkspaceID] {
				in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: m.WorkspaceID, ID: id})
				if err != nil {
					return err
				}
				body, err := memberInbox(ctx, q, in)
				if err != nil {
					return err
				}
				ev.add(realtime.InboxUpdated, &in.ID, nil, body)
			}
			if _, err := writeEvents(ctx, q, m.WorkspaceID, ev.items); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	for _, ws := range workspaces {
		s.presenceHint(ctx, ws)
	}
	return nil
}

// workspaceLive tells jobs queued before a workspace was deleted to do nothing.
func (s *Server) workspaceLive(ctx context.Context, workspaceID uuid.UUID) (bool, error) {
	return s.st.IsWorkspaceLive(ctx, workspaceID)
}
