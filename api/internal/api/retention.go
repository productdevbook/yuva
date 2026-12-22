package api

import (
	"context"
	"fmt"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const retentionBatch = 200

func (s *Server) UpdateWorkspace(ctx context.Context, req oas.UpdateWorkspaceRequestObject) (oas.UpdateWorkspaceResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if !b.RetentionDays.IsSpecified() && b.BotsMaySend == nil && b.BroadcastsByKeys == nil && b.BroadcastsRequireSignoff == nil && b.Focus == nil &&
		b.Name == nil && b.Timezone == nil && b.WeekStart == nil && b.JoinRole == nil {
		return nil, errValidation("send name, timezone, week_start, join_role, retention_days, bots_may_send, broadcasts_by_keys, broadcasts_require_signoff or focus")
	}
	if b.Focus != nil && !b.Focus.Valid() {
		return nil, errValidation("focus must be support, mail or both")
	}
	var name string
	if b.Name != nil {
		var err error
		if name, err = trimmed(*b.Name, 1, 80, "name"); err != nil {
			return nil, err
		}
		if err := requireManager(p); err != nil {
			return nil, err
		}
	}
	if b.Timezone != nil {
		if _, err := zone(string(*b.Timezone)); err != nil {
			return nil, errValidation("timezone must be an IANA time zone name, such as Europe/Istanbul")
		}
	}
	if b.WeekStart != nil && !b.WeekStart.Valid() {
		return nil, errValidation("week_start must be monday, sunday or saturday")
	}
	if b.Timezone != nil || b.WeekStart != nil {
		if err := requireManagerOrKey(p); err != nil {
			return nil, err
		}
	}
	if b.JoinRole != nil {
		if !b.JoinRole.Valid() {
			return nil, errValidation("join_role must be admin or agent")
		}
		if p.isGrant() {
			return nil, errMemberSessionRequired
		}
		if err := requireOwner(p); err != nil {
			return nil, err
		}
	}
	if b.RetentionDays.IsSpecified() && !p.isKey() {
		if err := requireOwner(p); err != nil {
			return nil, err
		}
	}
	if b.BotsMaySend != nil || b.BroadcastsByKeys != nil || b.BroadcastsRequireSignoff != nil || b.Focus != nil {
		if p.isGrant() {
			return nil, errMemberSessionRequired
		}
		if err := requireManager(p); err != nil {
			return nil, err
		}
	}
	var days *int32
	if b.RetentionDays.IsSpecified() && !b.RetentionDays.IsNull() {
		v := b.RetentionDays.MustGet()
		if v < 1 || v > 36500 {
			return nil, errValidation("retention_days must be 1 to 36500")
		}
		days = &v
	}
	var w store.Workspace
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		if _, err := q.LockWorkspace(ctx, p.workspaceID); err != nil {
			return err
		}
		var err error
		if w, err = q.GetWorkspace(ctx, p.workspaceID); err != nil {
			return err
		}
		if b.Name != nil && name != w.Name {
			from := w.Name
			if w, err = q.RenameWorkspace(ctx, store.RenameWorkspaceParams{ID: p.workspaceID, Name: name}); err != nil {
				return err
			}
			if err := s.audit(ctx, q, p, oas.AuditWorkspaceRenamed, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.Name}); err != nil {
				return err
			}
		}
		if b.Timezone != nil {
			if w, err = q.SetWorkspaceTimezone(ctx, store.SetWorkspaceTimezoneParams{ID: p.workspaceID, Timezone: string(*b.Timezone)}); err != nil {
				return err
			}
		}
		if b.WeekStart != nil {
			if w, err = q.SetWorkspaceWeekStart(ctx, store.SetWorkspaceWeekStartParams{ID: p.workspaceID, WeekStart: string(*b.WeekStart)}); err != nil {
				return err
			}
		}
		if b.JoinRole != nil && string(*b.JoinRole) != w.JoinRole {
			from := w.JoinRole
			if w, err = q.SetWorkspaceJoinRole(ctx, store.SetWorkspaceJoinRoleParams{ID: p.workspaceID, JoinRole: string(*b.JoinRole)}); err != nil {
				return err
			}
			if err := s.audit(ctx, q, p, oas.AuditWorkspaceJoinRoleChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.JoinRole}); err != nil {
				return err
			}
		}
		if b.RetentionDays.IsSpecified() {
			from := w.RetentionDays
			if w, err = q.SetWorkspaceRetention(ctx, store.SetWorkspaceRetentionParams{ID: p.workspaceID, RetentionDays: days}); err != nil {
				return err
			}
			if !equalPtr(from, w.RetentionDays) {
				if err := s.audit(ctx, q, p, oas.AuditWorkspaceRetentionChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.RetentionDays}); err != nil {
					return err
				}
			}
		}
		if b.BotsMaySend != nil {
			from := w.BotsMaySend
			if w, err = q.SetWorkspaceBotsMaySend(ctx, store.SetWorkspaceBotsMaySendParams{ID: p.workspaceID, BotsMaySend: *b.BotsMaySend}); err != nil {
				return err
			}
			if from != w.BotsMaySend {
				if err := s.audit(ctx, q, p, oas.AuditWorkspaceBotsMaySendChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.BotsMaySend}); err != nil {
					return err
				}
			}
		}
		if b.BroadcastsByKeys != nil {
			from := w.BroadcastsByKeys
			if w, err = q.SetWorkspaceBroadcastsByKeys(ctx, store.SetWorkspaceBroadcastsByKeysParams{ID: p.workspaceID, ByKeys: *b.BroadcastsByKeys}); err != nil {
				return err
			}
			if from != w.BroadcastsByKeys {
				if err := s.audit(ctx, q, p, oas.AuditWorkspaceBroadcastsByKeysChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.BroadcastsByKeys}); err != nil {
					return err
				}
			}
		}
		if b.BroadcastsRequireSignoff != nil {
			from := w.BroadcastsRequireSignoff
			if from && !*b.BroadcastsRequireSignoff {
				if err := requireOwner(p); err != nil {
					return err
				}
			}
			if *b.BroadcastsRequireSignoff && !from {
				n, err := q.CountWorkspaceManagers(ctx, p.workspaceID)
				if err != nil {
					return err
				}
				if n < 2 {
					return errSignoffNeedsTwo
				}
			}
			if w, err = q.SetWorkspaceRequireSignoff(ctx, store.SetWorkspaceRequireSignoffParams{ID: p.workspaceID, RequireSignoff: *b.BroadcastsRequireSignoff}); err != nil {
				return err
			}
			if from != w.BroadcastsRequireSignoff {
				if err := s.audit(ctx, q, p, oas.AuditWorkspaceBroadcastsSignoffPolicyChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.BroadcastsRequireSignoff}); err != nil {
					return err
				}
			}
		}
		if b.Focus != nil {
			from := w.Focus
			if w, err = q.SetWorkspaceFocus(ctx, store.SetWorkspaceFocusParams{ID: p.workspaceID, Focus: string(*b.Focus)}); err != nil {
				return err
			}
			if !equalPtr(from, w.Focus) {
				return s.audit(ctx, q, p, oas.AuditWorkspaceFocusChanged, oas.AuditTargetWorkspace, p.workspaceID, auditDetails{"from": from, "to": w.Focus})
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	body, err := s.workspaceBody(ctx, w)
	if err != nil {
		return nil, err
	}
	return oas.UpdateWorkspace200JSONResponse(body), nil
}

type retentionWorker struct {
	river.WorkerDefaults[jobs.RetentionArgs]
	s *Server
}

func (w *retentionWorker) Work(ctx context.Context, _ *river.Job[jobs.RetentionArgs]) error {
	if err := w.s.queueWorkspaceDeletions(ctx); err != nil {
		return err
	}
	now := w.s.now()
	if err := w.s.st.DeleteExpiredReaderTokens(ctx, now); err != nil {
		return err
	}
	if err := w.s.st.DeleteOldReaderNotifications(ctx, now.Add(-readerNotificationsKept)); err != nil {
		return err
	}
	if err := w.s.ExpireSubscriptions(ctx); err != nil {
		return err
	}
	if err := w.s.CleanUnusedImages(ctx); err != nil {
		return err
	}
	if err := w.s.CleanBroadcasts(ctx); err != nil {
		return err
	}
	if err := w.s.CleanHelp(ctx); err != nil {
		return err
	}
	if err := w.s.CleanRoadmap(ctx); err != nil {
		return err
	}
	if err := w.s.CleanChangelog(ctx); err != nil {
		return err
	}
	if err := w.s.CleanStatusNotices(ctx); err != nil {
		return err
	}
	if err := w.s.CleanListImports(ctx); err != nil {
		return err
	}
	if err := w.s.CleanMigrations(ctx); err != nil {
		return err
	}
	if err := w.s.CleanMigrationAudit(ctx); err != nil {
		return err
	}
	if err := w.s.CleanAutomationRuns(ctx); err != nil {
		return err
	}
	if err := w.s.CleanAIRuns(ctx); err != nil {
		return err
	}
	if err := w.s.CleanTrashEmpties(ctx); err != nil {
		return err
	}
	if err := w.s.CleanContactDataExports(ctx); err != nil {
		return err
	}
	if err := w.s.CleanConversationExports(ctx); err != nil {
		return err
	}
	if err := w.s.CorrectAutomatic(ctx); err != nil {
		w.s.log.ErrorContext(ctx, "automatic mail correction", slog.Any("error", err))
	}
	if err := w.s.CleanAudit(ctx); err != nil {
		w.s.log.ErrorContext(ctx, "audit log retention", slog.Any("error", err))
	}
	if err := w.s.PurgeTrash(ctx, purgeBudget); err != nil {
		w.s.log.ErrorContext(ctx, "trash purge", slog.Any("error", err))
	}
	return w.s.ApplyRetention(ctx)
}

// ApplyRetention deletes, in every workspace with a retention period, the closed conversations
// untouched for that long and the raw e-mails older than it.
func (s *Server) ApplyRetention(ctx context.Context) error {
	rows, err := s.st.ListWorkspaceRetention(ctx)
	if err != nil {
		return err
	}
	for _, r := range rows {
		before := s.now().AddDate(0, 0, -int(r.RetentionDays))
		if err := s.expireConversations(ctx, r.ID, before); err != nil {
			return fmt.Errorf("workspace %s: %w", r.ID, err)
		}
		if err := s.expireRawEmails(ctx, r.ID, before); err != nil {
			return fmt.Errorf("workspace %s: %w", r.ID, err)
		}
	}
	return nil
}

func (s *Server) expireConversations(ctx context.Context, workspaceID uuid.UUID, before time.Time) error {
	for {
		n, _, err := s.deleteConversationBatch(ctx, workspaceID, true, func(q *store.Queries, _ *eventBatch) ([]uuid.UUID, error) {
			return q.ListExpiredConversationIDs(ctx, store.ListExpiredConversationIDsParams{
				WorkspaceID: workspaceID, Before: before, MaxRows: retentionBatch,
			})
		})
		if err != nil {
			return err
		}
		if n < retentionBatch {
			return nil
		}
	}
}

func (s *Server) expireRawEmails(ctx context.Context, workspaceID uuid.UUID, before time.Time) error {
	for {
		var keys []string
		err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
			var err error
			if keys, err = q.ListExpiredRawKeys(ctx, store.ListExpiredRawKeysParams{WorkspaceID: workspaceID, Before: before, MaxRows: retentionBatch}); err != nil || len(keys) == 0 {
				return err
			}
			if _, err := q.ClearRawKeys(ctx, store.ClearRawKeysParams{WorkspaceID: workspaceID, Keys: keys}); err != nil {
				return err
			}
			return s.deleteStoredTx(ctx, tx, workspaceID, keys)
		})
		if err != nil || len(keys) == 0 {
			return err
		}
		if len(keys) < retentionBatch {
			return nil
		}
	}
}
