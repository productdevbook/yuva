package api

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxSnoozeMinutes = 525600

var (
	errMacroGone          = problem(http.StatusNotFound, "not_found", "no such macro")
	errMacroInbox         = problem(http.StatusConflict, "macro_inbox", "the macro is not offered in the conversation's inbox")
	errMacroShortcutTaken = problem(http.StatusConflict, "shortcut_taken", "another macro has this shortcut")
	errMacroNeedsMember   = problem(http.StatusForbidden, "member_session_required", "a personal macro belongs to a member; an API key manages shared macros only")
)

func macroBody(m store.Macro, seen map[uuid.UUID]bool, files []oas.SavedFile) oas.Macro {
	out := oas.Macro{
		Id: m.ID, Visibility: oas.MacroVisibilityShared, OwnerMemberId: m.OwnerMemberID, Name: m.Name, Shortcut: m.Shortcut,
		Body: m.Body, InboxIds: scopeBody(m.InboxIds, seen), Actions: macroActions(m), Files: files, Position: m.Position, CreatedAt: m.CreatedAt, UpdatedAt: m.UpdatedAt,
	}
	if m.OwnerMemberID != nil {
		out.Visibility = oas.MacroVisibilityPersonal
	}
	return out
}

func macroActions(m store.Macro) oas.MacroActions {
	var a oas.MacroActions
	_ = json.Unmarshal(m.Actions, &a)
	if a.AddLabels != nil && len(*a.AddLabels) == 0 {
		a.AddLabels = nil
	}
	if a.RemoveLabels != nil && len(*a.RemoveLabels) == 0 {
		a.RemoveLabels = nil
	}
	return a
}

func emptyActions(a oas.MacroActions) bool {
	return a.AddLabels == nil && a.RemoveLabels == nil && !a.AssigneeId.IsSpecified() && a.Status == nil && a.SnoozeMinutes == nil && a.Priority == nil
}

func mayWriteMacro(p principal, personal bool) error {
	if personal {
		if p.isKey() {
			return errMacroNeedsMember
		}
		if p.memberID == uuid.Nil() {
			return errForbidden
		}
		return requireScope(p, oas.ConversationsWrite)
	}
	if err := requireScope(p, oas.CannedRepliesWrite); err != nil {
		return err
	}
	return requireManagerOrKey(p)
}

// lockedLabelSet checks the labels with their rows locked until the macro is written, so that a
// label deleted meanwhile either fails the save or is stripped from it afterwards.
func lockedLabelSet(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, in []uuid.UUID) ([]uuid.UUID, error) {
	if len(in) > maxLabels {
		return nil, errValidation("at most 50 labels")
	}
	out := slices.Clone(in)
	slices.SortFunc(out, func(a, b uuid.UUID) int { return a.Compare(b) })
	out = slices.Compact(out)
	if len(out) == 0 {
		return out, nil
	}
	found, err := q.LockLabels(ctx, store.LockLabelsParams{WorkspaceID: workspaceID, Ids: out})
	if err != nil {
		return nil, err
	}
	if len(found) != len(out) {
		return nil, errValidation("actions names a label that does not exist")
	}
	return out, nil
}

func (s *Server) validMacroActions(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, a *oas.MacroActions) error {
	var add, remove []uuid.UUID
	var err error
	if a.AddLabels != nil {
		if add, err = lockedLabelSet(ctx, q, workspaceID, *a.AddLabels); err != nil {
			return err
		}
		a.AddLabels = nil
		if len(add) > 0 {
			a.AddLabels = &add
		}
	}
	if a.RemoveLabels != nil {
		if remove, err = lockedLabelSet(ctx, q, workspaceID, *a.RemoveLabels); err != nil {
			return err
		}
		a.RemoveLabels = nil
		if len(remove) > 0 {
			a.RemoveLabels = &remove
		}
	}
	if slices.ContainsFunc(add, func(l uuid.UUID) bool { return slices.Contains(remove, l) }) {
		return errValidation("a label cannot be both added and removed")
	}
	if a.AssigneeId.IsSpecified() && !a.AssigneeId.IsNull() {
		found, err := q.LockMemberShared(ctx, store.LockMemberSharedParams{WorkspaceID: workspaceID, ID: a.AssigneeId.MustGet()})
		if err != nil {
			return err
		}
		if len(found) == 0 {
			return errValidation("actions.assignee_id must be a member of the workspace")
		}
	}
	if a.Priority != nil && !validPriority(*a.Priority) {
		return errValidation("actions.priority must be low, normal, high or urgent")
	}
	if a.Status != nil && !a.Status.Valid() {
		return errValidation("actions.status must be open, pending, snoozed or closed")
	}
	if a.SnoozeMinutes != nil {
		if *a.SnoozeMinutes < 1 || *a.SnoozeMinutes > maxSnoozeMinutes {
			return errValidation("actions.snooze_minutes must be 1 to 525600")
		}
		if a.Status != nil && *a.Status != oas.ConversationStatusSnoozed {
			return errValidation("actions.snooze_minutes goes with status snoozed")
		}
		a.Status = new(oas.ConversationStatusSnoozed)
	} else if a.Status != nil && *a.Status == oas.ConversationStatusSnoozed {
		return errValidation("actions.status snoozed needs snooze_minutes")
	}
	return nil
}

func validMacroFields(m *store.Macro) error {
	var err error
	if m.Name, err = trimmed(m.Name, 1, 200, "name"); err != nil {
		return err
	}
	if err := validSlug(m.Shortcut, "shortcut"); err != nil {
		return err
	}
	if m.Body != nil && (strings.TrimSpace(*m.Body) == "" || len([]rune(*m.Body)) > maxMessageBodyRunes) {
		return errValidation("body must be 1 to 65536 characters")
	}
	if m.Position < 0 || m.Position > 10000 {
		return errValidation("position must be 0 to 10000")
	}
	return nil
}

func (s *Server) ListMacros(ctx context.Context, req oas.ListMacrosRequestObject) (oas.ListMacrosResponseObject, error) {
	p := principalFrom(ctx)
	rows, err := s.st.ListMacrosFor(ctx, store.ListMacrosForParams{WorkspaceID: p.workspaceID, MemberID: p.memberRef()})
	if err != nil {
		return nil, err
	}
	seen, err := seenInboxes(ctx, s.st.Queries, p)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	files, err := savedFilesOf(ctx, s.st.Queries, p.workspaceID, ids...)
	if err != nil {
		return nil, err
	}
	out := oas.ListMacros200JSONResponse{Items: []oas.Macro{}}
	for _, r := range rows {
		if scopeVisible(r.InboxIds, seen, req.Params.InboxId) {
			out.Items = append(out.Items, macroBody(r, seen, files[r.ID]))
		}
	}
	return out, nil
}

// macroFor is a shared macro the caller sees, or one of its own personal macros.
func macroFor(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.Macro, map[uuid.UUID]bool, error) {
	m, err := q.GetMacroFor(ctx, store.GetMacroForParams{WorkspaceID: p.workspaceID, ID: id, MemberID: p.memberRef()})
	if store.IsNotFound(err) {
		return m, nil, errMacroGone
	}
	if err != nil {
		return m, nil, err
	}
	seen, err := seenInboxes(ctx, q, p)
	if err != nil {
		return m, nil, err
	}
	if !scopeVisible(m.InboxIds, seen, nil) {
		return m, nil, errMacroGone
	}
	return m, seen, nil
}

func (s *Server) GetMacro(ctx context.Context, req oas.GetMacroRequestObject) (oas.GetMacroResponseObject, error) {
	p := principalFrom(ctx)
	m, seen, err := macroFor(ctx, s.st.Queries, p, req.MacroId)
	if err != nil {
		return nil, err
	}
	files, err := savedFilesOf(ctx, s.st.Queries, p.workspaceID, m.ID)
	if err != nil {
		return nil, err
	}
	return oas.GetMacro200JSONResponse(macroBody(m, seen, files[m.ID])), nil
}

func (s *Server) CreateMacro(ctx context.Context, req oas.CreateMacroRequestObject) (oas.CreateMacroResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if !b.Visibility.Valid() {
		return nil, errValidation("visibility must be personal or shared")
	}
	personal := b.Visibility == oas.MacroVisibilityPersonal
	if err := mayWriteMacro(p, personal); err != nil {
		return nil, err
	}
	m := store.Macro{Name: b.Name, Shortcut: b.Shortcut, Body: b.Body}
	if b.Position != nil {
		m.Position = *b.Position
	}
	if personal {
		m.OwnerMemberID = new(p.memberID)
	}
	if err := validMacroFields(&m); err != nil {
		return nil, err
	}
	if m.Body != nil {
		if err := checkVariables(*m.Body, "body"); err != nil {
			return nil, err
		}
	}
	var actions oas.MacroActions
	if b.Actions != nil {
		actions = *b.Actions
	}
	if m.Body == nil && emptyActions(actions) {
		return nil, errValidation("a macro needs a body, actions or both")
	}
	var out store.Macro
	var seen map[uuid.UUID]bool
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		if err := s.validMacroActions(ctx, q, p.workspaceID, &actions); err != nil {
			return err
		}
		ids := []uuid.UUID{}
		var err error
		if b.InboxIds != nil {
			if ids, err = scopedInboxes(ctx, q, p, *b.InboxIds, nil); err != nil {
				return err
			}
		}
		if seen, err = seenInboxes(ctx, q, p); err != nil {
			return err
		}
		out, err = q.CreateMacro(ctx, store.CreateMacroParams{
			ID: newID(), WorkspaceID: p.workspaceID, OwnerMemberID: m.OwnerMemberID, Name: m.Name, Shortcut: m.Shortcut,
			Body: m.Body, InboxIds: ids, Actions: mustJSON(actions), Position: m.Position, Now: s.now(),
		})
		return err
	})
	if store.IsUniqueViolation(err) {
		return nil, errMacroShortcutTaken
	}
	if err != nil {
		return nil, err
	}
	return oas.CreateMacro201JSONResponse(macroBody(out, seen, []oas.SavedFile{})), nil
}

func (s *Server) UpdateMacro(ctx context.Context, req oas.UpdateMacroRequestObject) (oas.UpdateMacroResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := s.macroFilesOwner(ctx, s.st.Queries, p, req.MacroId); err != nil {
		return nil, err
	}
	b := req.Body
	var out store.Macro
	var seen map[uuid.UUID]bool
	var files map[uuid.UUID][]oas.SavedFile
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		if b.Actions != nil {
			if err := s.validMacroActions(ctx, q, p.workspaceID, b.Actions); err != nil {
				return err
			}
		}
		var ids []uuid.UUID
		if b.InboxIds != nil {
			var err error
			if ids, err = scopedInboxes(ctx, q, p, *b.InboxIds, nil); err != nil {
				return err
			}
		}
		m, sees, err := lockMacroToWrite(ctx, q, p, req.MacroId)
		if err != nil {
			return err
		}
		seen = sees
		if ids != nil {
			if ids, err = keepUnseen(ids, m.InboxIds, seen); err != nil {
				return err
			}
		}
		if b.Name != nil {
			m.Name = *b.Name
		}
		if b.Shortcut != nil {
			m.Shortcut = *b.Shortcut
		}
		if b.Body.IsSpecified() {
			m.Body = nil
			if !b.Body.IsNull() {
				m.Body = new(b.Body.MustGet())
			}
		}
		if b.Position != nil {
			m.Position = *b.Position
		}
		if err := validMacroFields(&m); err != nil {
			return err
		}
		if b.Body.IsSpecified() && m.Body != nil {
			if err := checkVariables(*m.Body, "body"); err != nil {
				return err
			}
		}
		if b.Actions != nil {
			m.Actions = mustJSON(*b.Actions)
		}
		if m.Body == nil && emptyActions(macroActions(m)) {
			return errValidation("a macro needs a body, actions or both")
		}
		if out, err = q.UpdateMacro(ctx, store.UpdateMacroParams{
			WorkspaceID: p.workspaceID, ID: m.ID, Name: m.Name, Shortcut: m.Shortcut, Body: m.Body, InboxIds: ids, Actions: m.Actions,
			Position: m.Position, Now: s.now(),
		}); err != nil {
			return err
		}
		files, err = savedFilesOf(ctx, q, p.workspaceID, out.ID)
		return err
	})
	if store.IsUniqueViolation(err) {
		return nil, errMacroShortcutTaken
	}
	if store.IsNotFound(err) {
		return nil, errMacroGone
	}
	if err != nil {
		return nil, err
	}
	return oas.UpdateMacro200JSONResponse(macroBody(out, seen, files[out.ID])), nil
}

// lockMacroToWrite locks a macro and only then reads what the caller may do with it.
func lockMacroToWrite(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.Macro, map[uuid.UUID]bool, error) {
	_, err := q.LockMacro(ctx, store.LockMacroParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return store.Macro{}, nil, errMacroGone
	}
	if err != nil {
		return store.Macro{}, nil, err
	}
	m, seen, err := macroFor(ctx, q, p, id)
	if err != nil {
		return m, nil, err
	}
	return m, seen, mayWriteMacro(p, m.OwnerMemberID != nil)
}

func (s *Server) DeleteMacro(ctx context.Context, req oas.DeleteMacroRequestObject) (oas.DeleteMacroResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := s.macroFilesOwner(ctx, s.st.Queries, p, req.MacroId); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		m, _, err := lockMacroToWrite(ctx, q, p, req.MacroId)
		if err != nil {
			return err
		}
		keys, err := q.DeleteSavedFilesOf(ctx, store.DeleteSavedFilesOfParams{WorkspaceID: p.workspaceID, OwnerIds: []uuid.UUID{m.ID}})
		if err != nil {
			return err
		}
		events.deleteStored(p.workspaceID, keys)
		_, err = q.DeleteMacro(ctx, store.DeleteMacroParams{WorkspaceID: p.workspaceID, ID: m.ID})
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteMacro204Response{}, nil
}

// macroChange turns a macro's actions and then into one change: the fields of then take the
// place of the macro's.
func macroChange(m *store.Macro, then *oas.ConversationUpdate, now time.Time) (oas.ConversationUpdate, []uuid.UUID, []uuid.UUID) {
	var upd oas.ConversationUpdate
	var add, remove []uuid.UUID
	if m != nil {
		a := macroActions(*m)
		upd.Status, upd.Priority, upd.AssigneeId = a.Status, a.Priority, a.AssigneeId
		if a.SnoozeMinutes != nil {
			upd.Status = new(oas.ConversationStatusSnoozed)
			upd.SnoozeUntil = new(now.Add(time.Duration(*a.SnoozeMinutes) * time.Minute))
		}
		if a.AddLabels != nil {
			add = *a.AddLabels
		}
		if a.RemoveLabels != nil {
			remove = *a.RemoveLabels
		}
	}
	if then == nil {
		return upd, add, remove
	}
	if then.Subject != nil {
		upd.Subject = then.Subject
	}
	if then.Status != nil {
		upd.Status, upd.SnoozeUntil = then.Status, then.SnoozeUntil
	} else if then.SnoozeUntil != nil {
		upd.SnoozeUntil = then.SnoozeUntil
	}
	if then.Priority != nil {
		upd.Priority = then.Priority
	}
	if then.Spam != nil {
		upd.Spam = then.Spam
	}
	if then.AssigneeId.IsSpecified() {
		upd.AssigneeId = then.AssigneeId
	}
	if then.TeamId.IsSpecified() {
		upd.TeamId = then.TeamId
	}
	if then.Labels != nil {
		upd.Labels = then.Labels
	}
	if then.FeedbackProgress.IsSpecified() {
		upd.FeedbackProgress = then.FeedbackProgress
	}
	if then.Fields != nil {
		upd.Fields = then.Fields
	}
	return upd, add, remove
}

func parseThen(v string) (*oas.ConversationUpdate, error) {
	var out oas.ConversationUpdate
	if err := json.Unmarshal([]byte(v), &out); err != nil {
		return nil, errValidation("then must be a ConversationUpdate as JSON")
	}
	return &out, nil
}

func (in *messageInput) takeMacroFields() error {
	if v, ok := in.extra["macro_id"]; ok {
		id, err := uuid.Parse(strings.TrimSpace(v))
		if err != nil {
			return errValidation("macro_id must be a macro id")
		}
		in.macroID = &id
	}
	if v, ok := in.extra["then"]; ok {
		then, err := parseThen(v)
		if err != nil {
			return err
		}
		in.then = then
	}
	return nil
}

func lockThenTeam(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, then *oas.ConversationUpdate) error {
	if then == nil || !then.TeamId.IsSpecified() || then.TeamId.IsNull() {
		return nil
	}
	return shareLockTeam(ctx, q, workspaceID, then.TeamId.MustGet())
}

func macroToApply(ctx context.Context, q *store.Queries, p principal, id *uuid.UUID, c store.Conversation) (*store.Macro, error) {
	if id == nil {
		return nil, nil
	}
	m, _, err := macroFor(ctx, q, p, *id)
	if err != nil {
		return nil, err
	}
	if !appliesIn(m.InboxIds, c.InboxID) {
		return nil, errMacroInbox
	}
	return &m, nil
}

func (s *Server) PreviewMacro(ctx context.Context, req oas.PreviewMacroRequestObject) (oas.PreviewMacroResponseObject, error) {
	p := principalFrom(ctx)
	q := s.st.Queries
	m, _, err := macroFor(ctx, q, p, req.MacroId)
	if err != nil {
		return nil, err
	}
	c, err := visibleConversation(ctx, q, p, req.Body.ConversationId, false)
	if err != nil {
		return nil, err
	}
	if !appliesIn(m.InboxIds, c.InboxID) {
		return nil, errMacroInbox
	}
	out := oas.PreviewMacro200JSONResponse{Skipped: []oas.MacroSkipped{}}
	if m.Body != nil {
		v, err := replyValuesFor(ctx, q, c, p.memberRef())
		if err != nil {
			return nil, err
		}
		out.Body = new(v.expand(*m.Body))
	}
	upd, add, remove := macroChange(&m, nil, s.now())
	if upd.AssigneeId.IsSpecified() && !upd.AssigneeId.IsNull() {
		ok, err := memberHasInbox(ctx, q, p.workspaceID, c.InboxID, upd.AssigneeId.MustGet())
		if err != nil {
			return nil, err
		}
		if !ok {
			upd.AssigneeId = nullable.Nullable[uuid.UUID]{}
			out.Skipped = append(out.Skipped, oas.MacroSkippedAssignee)
		}
	}
	if len(add) > 0 || len(remove) > 0 {
		cur, err := conversationLabels(ctx, q, p.workspaceID, []uuid.UUID{c.ID})
		if err != nil {
			return nil, err
		}
		labels := []uuid.UUID{}
		for _, l := range slices.Concat(cur[c.ID], add) {
			if !slices.Contains(remove, l) && !slices.Contains(labels, l) {
				labels = append(labels, l)
			}
		}
		upd.Labels = &labels
	}
	if !reflect.DeepEqual(upd, oas.ConversationUpdate{}) {
		out.Changes = &upd
	}
	return out, nil
}

// applyAfterMessage applies a macro and then inside the message's transaction, after the message,
// so that either refusing rolls back both.
func (s *Server) applyAfterMessage(ctx context.Context, q *store.Queries, events *eventBatch, p principal, c store.Conversation, macro *store.Macro, then *oas.ConversationUpdate, now time.Time) error {
	if macro == nil && then == nil {
		return nil
	}
	upd, add, remove := macroChange(macro, then, now)
	if macro != nil {
		ev := oas.MessageEvent{Type: oas.MacroApplied, Macro: &oas.MacroRef{Id: macro.ID, Name: macro.Name}}
		if (then == nil || !then.AssigneeId.IsSpecified()) && upd.AssigneeId.IsSpecified() && !upd.AssigneeId.IsNull() {
			ok, err := memberHasInbox(ctx, q, p.workspaceID, c.InboxID, upd.AssigneeId.MustGet())
			if err != nil {
				return err
			}
			if !ok {
				upd.AssigneeId = nullable.Nullable[uuid.UUID]{}
				ev.Skipped = &[]oas.MacroSkipped{oas.MacroSkippedAssignee}
			}
		}
		if err := s.writeEvent(ctx, q, events, p, c, ev, now); err != nil {
			return err
		}
	}
	_, err := s.changeConversation(ctx, q, events, p, c.ID, upd, add, remove)
	return err
}
