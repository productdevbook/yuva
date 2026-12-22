package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"reflect"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	defaultWorkspaceAuditDays = 365
	// auditDetailsMax keeps details well inside the table's limit of 4000 characters, which jsonb's
	// text form (with a space after every comma and colon) reaches before the encoded JSON does.
	auditDetailsMax   = 1500
	auditSweepBatch   = 5000
)

type auditDetails map[string]any

var errAuditKeyOwnerGone = problem(http.StatusForbidden, "forbidden", "the owner who gave this key audit:read is no longer an owner")

// writeAudit records an action in the workspace's audit log, in the caller's transaction. A
// principal with neither member nor key nor grant is the operator's command line.
func writeAudit(ctx context.Context, q *store.Queries, p principal, now time.Time, action oas.AuditAction, target oas.AuditTargetType, targetID uuid.UUID, details auditDetails) error {
	arg := store.AddAuditEntryParams{
		ID: newID(), WorkspaceID: p.workspaceID, Action: string(action), TargetType: string(target), TargetID: targetID, Now: now,
	}
	switch {
	case p.ai:
		arg.ActorKind = string(oas.AuditActorSystem)
	case p.isOperator():
		arg.ActorKind = string(oas.AuditActorOperator)
	case p.isKey():
		arg.ActorKind, arg.ActorID = string(oas.AuditActorApiKey), new(p.keyID)
	case p.isGrant():
		arg.ActorKind, arg.ActorID, arg.ActorMemberID, arg.Via = string(oas.AuditActorOAuthGrant), new(p.grantID), new(p.memberID), nonEmpty(p.client)
	default:
		arg.ActorKind, arg.ActorID, arg.ActorMemberID = string(oas.AuditActorMember), new(p.memberID), new(p.memberID)
	}
	arg.Details = boundedDetails(details)
	return q.AddAuditEntry(ctx, arg)
}

// writeSystemAudit records an action Yuva took by itself, such as a scheduled deletion.
func writeSystemAudit(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, now time.Time, action oas.AuditAction, target oas.AuditTargetType, targetID uuid.UUID, details auditDetails) error {
	return q.AddAuditEntry(ctx, store.AddAuditEntryParams{
		ID: newID(), WorkspaceID: workspaceID, ActorKind: string(oas.AuditActorSystem), Action: string(action), TargetType: string(target),
		TargetID: targetID, Details: boundedDetails(details), Now: now,
	})
}

func (p principal) isOperator() bool {
	return !p.isKey() && !p.isGrant() && p.memberID == uuid.Nil() && p.rule == nil && !p.ai
}

// boundedDetails never lets an entry's size fail the action it records: lists become their
// counts, and what is still too long is dropped, with truncated set.
func boundedDetails(details auditDetails) []byte {
	if details == nil {
		return []byte("{}")
	}
	if b := mustJSON(details); len(b) <= auditDetailsMax {
		return b
	}
	out := auditDetails{"truncated": true}
	for k, v := range details {
		if rv := reflect.ValueOf(v); rv.Kind() == reflect.Slice {
			out[k+"_count"] = rv.Len()
		} else {
			out[k] = v
		}
	}
	if b := mustJSON(out); len(b) <= auditDetailsMax {
		return b
	}
	return []byte(`{"truncated": true}`)
}

func (s *Server) audit(ctx context.Context, q *store.Queries, p principal, action oas.AuditAction, target oas.AuditTargetType, targetID uuid.UUID, details auditDetails) error {
	return writeAudit(ctx, q, p, s.now(), action, target, targetID, details)
}

func equalPtr[T comparable](a, b *T) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}

// withoutURL is err's text without the address an HTTP client puts in front of it.
func withoutURL(err error) string {
	if u, ok := errors.AsType[*url.Error](err); ok {
		return u.Err.Error()
	}
	return err.Error()
}

func urlHost(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return u.Hostname()
}

// auditReader refuses everyone but owners and the API keys an owner gave audit:read.
func (s *Server) auditReader(ctx context.Context, p principal) error {
	if !p.isKey() {
		return requireOwner(p)
	}
	if p.limited {
		return errForbidden
	}
	ok, err := s.st.APIKeyMayReadAudit(ctx, store.APIKeyMayReadAuditParams{WorkspaceID: p.workspaceID, ID: p.keyID})
	if err != nil {
		return err
	}
	if !ok {
		return errAuditKeyOwnerGone
	}
	return nil
}

func auditFilter(p principal, actorID *uuid.UUID, actorKind *oas.AuditActorKind, action *[]oas.AuditAction, since, until *time.Time) (store.ListAuditEntriesParams, error) {
	actions, err := enumList(action, "action must name audit actions")
	if err != nil {
		return store.ListAuditEntriesParams{}, err
	}
	if len(actions) > 50 {
		return store.ListAuditEntriesParams{}, errValidation("action names at most 50 actions")
	}
	arg := store.ListAuditEntriesParams{WorkspaceID: p.workspaceID, ActorID: actorID, Actions: actions, Since: since, Until: until}
	if arg.Actions == nil {
		arg.Actions = []string{}
	}
	if actorKind != nil {
		if !actorKind.Valid() {
			return arg, errValidation("actor_kind must be member, api_key, oauth_grant, operator or system")
		}
		arg.ActorKind = new(string(*actorKind))
	}
	if arg.Since != nil && arg.Until != nil && !arg.Since.Before(*arg.Until) {
		return arg, errValidation("since must be before until")
	}
	return arg, nil
}

func (s *Server) ListAuditLog(ctx context.Context, req oas.ListAuditLogRequestObject) (oas.ListAuditLogResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.auditReader(ctx, p); err != nil {
		return nil, err
	}
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	at, id, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	rp := req.Params
	arg, err := auditFilter(p, rp.ActorId, rp.ActorKind, rp.Action, rp.Since, rp.Until)
	if err != nil {
		return nil, err
	}
	arg.CursorAt, arg.CursorID, arg.Lim = at, id, lim+1
	rows, err := s.st.ListAuditEntries(ctx, arg)
	if err != nil {
		return nil, err
	}
	out := oas.ListAuditLog200JSONResponse{Items: make([]oas.AuditEntry, 0, len(rows)), RetentionDays: int32(s.auditDays)}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		out.NextCursor = new(encodeCursor(rows[lim-1].CreatedAt, rows[lim-1].ID))
	}
	for _, r := range rows {
		e, err := auditEntryBody(r)
		if err != nil {
			return nil, err
		}
		out.Items = append(out.Items, e)
	}
	return out, nil
}

func auditEntryBody(r store.AuditLog) (oas.AuditEntry, error) {
	out := oas.AuditEntry{
		Id: r.ID, Action: oas.AuditAction(r.Action), CreatedAt: r.CreatedAt,
		Actor:  oas.AuditActor{Kind: oas.AuditActorKind(r.ActorKind), Id: r.ActorID, MemberId: r.ActorMemberID, Via: r.Via},
		Target: oas.AuditTarget{Type: oas.AuditTargetType(r.TargetType), Id: r.TargetID},
	}
	if r.ActorKind != string(oas.AuditActorOperator) && r.ActorKind != string(oas.AuditActorSystem) {
		out.Actor.Name = new(r.ActorName)
	}
	if err := json.Unmarshal(r.Details, &out.Details); err != nil {
		return out, err
	}
	return out, nil
}

// CleanAudit deletes audit entries older than the audit period, in batches across workspaces.
func (s *Server) CleanAudit(ctx context.Context) error {
	before := s.now().AddDate(0, 0, -s.auditDays)
	for {
		n, err := s.st.DeleteOldAuditEntries(ctx, store.DeleteOldAuditEntriesParams{Before: before, Lim: auditSweepBatch})
		if err != nil || n < auditSweepBatch {
			return err
		}
	}
}
