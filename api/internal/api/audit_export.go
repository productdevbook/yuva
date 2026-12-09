package api

import (
	"context"
	"log/slog"
	"net/http"
	"strings"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const auditExportPage = 1000

var auditColumns = []string{
	"id", "created_at", "actor_kind", "actor_id", "actor_name", "actor_member_id", "via", "action", "target_type", "target_id", "details",
}

func (s *Server) ExportAuditLog(ctx context.Context, req oas.ExportAuditLogRequestObject) (oas.ExportAuditLogResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.auditReader(ctx, p); err != nil {
		return nil, err
	}
	rp := req.Params
	arg, err := auditFilter(p, rp.ActorId, rp.ActorKind, rp.Action, rp.Since, rp.Until)
	if err != nil {
		return nil, err
	}
	now := s.now()
	if arg.Until == nil || arg.Until.After(now) {
		arg.Until = &now
	}
	if arg.Since != nil && !arg.Since.Before(*arg.Until) {
		return nil, errValidation("since must be in the past")
	}
	arg.Lim = auditExportPage
	first, err := s.st.ListAuditEntries(ctx, arg)
	if err != nil {
		return nil, err
	}
	return auditStream{s: s, ctx: ctx, p: p, arg: arg, first: first}, nil
}

// auditStream writes the matching entries page by page, so a long log never sits in memory, and
// records the export once the last row is written.
type auditStream struct {
	s     *Server
	ctx   context.Context
	p     principal
	arg   store.ListAuditEntriesParams
	first []store.AuditLog
}

func auditRow(r store.AuditLog) string {
	cells := []string{r.ID.String(), csvTime(&r.CreatedAt), r.ActorKind, "", r.ActorName, "", csvText(r.Via), r.Action, r.TargetType, r.TargetID.String(), string(r.Details)}
	if r.ActorID != nil {
		cells[3] = r.ActorID.String()
	}
	if r.ActorMemberID != nil {
		cells[5] = r.ActorMemberID.String()
	}
	for i, c := range cells {
		cells[i] = csvCell(c)
	}
	return strings.Join(cells, ",") + "\r\n"
}

func (a auditStream) VisitExportAuditLogResponse(w http.ResponseWriter) error {
	h := w.Header()
	h.Set("Content-Type", "text/csv; charset=utf-8")
	h.Set("Content-Disposition", `attachment; filename="audit-log.csv"`)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(strings.Join(auditColumns, ",") + "\r\n"))
	arg, rows, count := a.arg, a.first, 0
	for {
		for _, r := range rows {
			_, _ = w.Write([]byte(auditRow(r)))
		}
		count += len(rows)
		if len(rows) < auditExportPage {
			break
		}
		last := rows[len(rows)-1]
		arg.CursorAt, arg.CursorID = &last.CreatedAt, &last.ID
		var err error
		if rows, err = a.s.st.ListAuditEntries(a.ctx, arg); err != nil {
			a.s.log.ErrorContext(a.ctx, "audit export", slog.Any("error", err))
			panic(http.ErrAbortHandler)
		}
	}
	ctx := context.WithoutCancel(a.ctx)
	if err := writeAudit(ctx, a.s.st.Queries, a.p, a.s.now(), oas.AuditAuditLogExported, oas.AuditTargetAuditLog, a.p.workspaceID, auditDetails{"count": count}); err != nil {
		a.s.log.ErrorContext(ctx, "audit export record", slog.Any("error", err))
	}
	return nil
}
