package api

import (
	"context"
	"encoding/base64"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const suppressionDetailRunes = 300

var enhancedStatus = regexp.MustCompile(`(?:^|[^0-9.])([245])\.([0-9]{1,3})\.([0-9]{1,3})(?:[^0-9.]|\.?$)`)

// suppressionKind reads what the receiving server answered from the first permanent (5.x.x)
// enhanced status code (RFC 3463) in a suppression's detail.
func suppressionKind(reason, detail string) oas.SuppressionKind {
	if reason == suppressComplaint {
		return oas.SpamReport
	}
	var m []string
	for _, c := range enhancedStatus.FindAllStringSubmatch(detail, -1) {
		if c[1] == "5" {
			m = c
			break
		}
	}
	if m == nil {
		return oas.Other
	}
	switch m[2] + "." + m[3] {
	case "1.1", "1.10":
		return oas.MailboxMissing
	case "1.2":
		return oas.DomainNoMail
	case "2.2":
		return oas.MailboxFull
	}
	return oas.Rejected
}

func encodeSuppressionCursor(t time.Time, email string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(t.UnixMicro(), 10) + "." + email))
}

func decodeSuppressionCursor(s *string) (*time.Time, *string, error) {
	if s == nil || *s == "" {
		return nil, nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(*s)
	if err != nil {
		return nil, nil, errInvalidCursor
	}
	ts, email, ok := strings.Cut(string(raw), ".")
	if !ok || email == "" {
		return nil, nil, errInvalidCursor
	}
	micros, err := strconv.ParseInt(ts, 10, 64)
	if err != nil {
		return nil, nil, errInvalidCursor
	}
	return new(time.UnixMicro(micros).UTC()), &email, nil
}

func (s *Server) ListSuppressions(ctx context.Context, req oas.ListSuppressionsRequestObject) (oas.ListSuppressionsResponseObject, error) {
	p := principalFrom(ctx)
	prm := req.Params
	lim, err := pageSize(prm.Limit)
	if err != nil {
		return nil, err
	}
	at, after, err := decodeSuppressionCursor(prm.Cursor)
	if err != nil {
		return nil, err
	}
	var reason, q *string
	if prm.Reason != nil {
		if !prm.Reason.Valid() {
			return nil, errValidation("reason must be bounce or complaint")
		}
		reason = new(string(*prm.Reason))
	}
	if prm.Q != nil {
		v := strings.ToLower(strings.TrimSpace(*prm.Q))
		if len([]rune(v)) < 3 || len(v) > 320 {
			return nil, errValidation("q must be 3 to 320 characters")
		}
		q = &v
	}
	if prm.ListId != nil {
		if _, err := visibleList(ctx, s.st.Queries, p, *prm.ListId, false); err != nil {
			return nil, err
		}
	} else if err := requireManagerOrFullKey(p); err != nil {
		return nil, err
	}
	if prm.BroadcastId != nil {
		if _, err := visibleBroadcast(ctx, s.st.Queries, p, *prm.BroadcastId, false); err != nil {
			return nil, err
		}
	}
	rows, err := s.st.ListSuppressions(ctx, store.ListSuppressionsParams{
		WorkspaceID: p.workspaceID, Reason: reason, BroadcastID: prm.BroadcastId, ListID: prm.ListId, Q: q,
		CursorAt: at, CursorEmail: after, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	counts, err := s.st.CountSuppressions(ctx, store.CountSuppressionsParams{WorkspaceID: p.workspaceID, BroadcastID: prm.BroadcastId, ListID: prm.ListId, Q: q})
	if err != nil {
		return nil, err
	}
	var next *string
	if len(rows) > int(lim) {
		rows = rows[:lim]
		c := encodeSuppressionCursor(rows[lim-1].CreatedAt, rows[lim-1].Email)
		next = &c
	}
	out := oas.ListSuppressions200JSONResponse{
		Items: make([]oas.Suppression, 0, len(rows)), NextCursor: next,
		Counts: oas.SuppressionCounts{All: counts.Total, Bounce: counts.Bounce, Complaint: counts.Complaint},
	}
	for _, r := range rows {
		it := oas.Suppression{
			Email: r.Email, Reason: oas.SuppressionReason(r.Reason), Scope: oas.SuppressionScope(r.Scope), Kind: suppressionKind(r.Reason, r.Detail),
			Detail: truncateRunes(r.Detail, suppressionDetailRunes), CreatedAt: r.CreatedAt,
		}
		if r.BroadcastID != nil {
			it.Broadcast = &oas.BroadcastRef{Id: *r.BroadcastID, Name: deref(r.BroadcastName)}
		}
		if r.ContactID != nil {
			it.Contact = &oas.SubscriptionContact{Id: *r.ContactID, Name: deref(r.ContactName)}
		}
		out.Items = append(out.Items, it)
	}
	return out, nil
}
