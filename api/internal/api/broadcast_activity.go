package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxBroadcastCommentRunes = 2000

var (
	limitBroadcastComments  = limit{30, time.Hour}
	errBroadcastCommentGone = problem(http.StatusNotFound, "not_found", "no such comment")
	errNotAComment          = problem(http.StatusConflict, "not_a_comment", "only comments can be deleted from a broadcast's activity")
	errCommentAuthor        = problem(http.StatusForbidden, "forbidden", "only the comment's author, an owner or admin, or an API key can delete it")
)

// noteActivity writes one entry of a broadcast's activity in the caller's transaction. A principal
// without a member or key is the system.
func (s *Server) noteActivity(ctx context.Context, q *store.Queries, p principal, b store.Broadcast, kind oas.BroadcastActivityKind, body string, detail oas.BroadcastActivityDetail) (store.ListBroadcastActivityRow, error) {
	raw, err := json.Marshal(detail)
	if err != nil {
		return store.ListBroadcastActivityRow{}, err
	}
	arg := store.InsertBroadcastActivityParams{
		ID: newID(), WorkspaceID: b.WorkspaceID, BroadcastID: b.ID, Kind: string(kind), Actor: string(oas.BroadcastActivityActorKindSystem),
		Body: body, Detail: raw, Now: s.now(),
	}
	switch {
	case p.isKey():
		arg.Actor, arg.ApiKeyID = string(oas.BroadcastActivityActorKindApiKey), new(p.keyID)
	case p.memberID != uuid.Nil() && p.rule == nil && !p.auto:
		arg.Actor, arg.MemberID = string(oas.BroadcastActivityActorKindMember), new(p.memberID)
	}
	if arg.Actor != string(oas.BroadcastActivityActorKindSystem) {
		arg.Via = p.viaClient()
	}
	r, err := q.InsertBroadcastActivity(ctx, arg)
	return store.ListBroadcastActivityRow(r), err
}

func broadcastActivityBody(r store.ListBroadcastActivityRow) oas.BroadcastActivity {
	out := oas.BroadcastActivity{
		Id: r.ID, Kind: oas.BroadcastActivityKind(r.Kind), CreatedAt: r.CreatedAt,
		Actor: oas.BroadcastActivityActor{Kind: oas.BroadcastActivityActorKind(r.Actor), MemberId: r.MemberID, ApiKeyId: r.ApiKeyID, Name: r.ActorName, Via: r.Via},
	}
	if r.Body != "" {
		out.Body = new(r.Body)
	}
	var d oas.BroadcastActivityDetail
	if json.Unmarshal(r.Detail, &d) == nil && d != (oas.BroadcastActivityDetail{}) {
		out.Detail = &d
	}
	return out
}

func (s *Server) createdActivity(ctx context.Context, q *store.Queries, b store.Broadcast) (oas.BroadcastActivity, error) {
	out := oas.BroadcastActivity{
		Id: b.ID, Kind: oas.BroadcastActivityKindCreated, CreatedAt: b.CreatedAt,
		Actor: oas.BroadcastActivityActor{Kind: oas.BroadcastActivityActorKindSystem},
	}
	if b.CreatedBy == nil {
		return out, nil
	}
	name, err := q.GetMemberName(ctx, store.GetMemberNameParams{WorkspaceID: b.WorkspaceID, ID: *b.CreatedBy})
	if err != nil && !store.IsNotFound(err) {
		return out, err
	}
	out.Actor = oas.BroadcastActivityActor{Kind: oas.BroadcastActivityActorKindMember, MemberId: b.CreatedBy, Name: name}
	return out, nil
}

func (s *Server) ListBroadcastActivity(ctx context.Context, req oas.ListBroadcastActivityRequestObject) (oas.ListBroadcastActivityResponseObject, error) {
	p := principalFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	at, id, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	b, err := visibleBroadcast(ctx, s.st.Queries, p, req.BroadcastId, false)
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListBroadcastActivity(ctx, store.ListBroadcastActivityParams{
		WorkspaceID: p.workspaceID, BroadcastID: b.ID, CursorAt: at, CursorID: id, Lim: lim + 1,
	})
	if err != nil {
		return nil, err
	}
	items := make([]oas.BroadcastActivity, 0, len(rows)+1)
	for _, r := range rows {
		items = append(items, broadcastActivityBody(r))
	}
	if len(rows) <= int(lim) {
		created, err := s.createdActivity(ctx, s.st.Queries, b)
		if err != nil {
			return nil, err
		}
		items = append(items, created)
	}
	out := oas.ListBroadcastActivity200JSONResponse{Items: items}
	if len(items) > int(lim) {
		out.Items = items[:lim]
		c := encodeCursor(items[lim-1].CreatedAt, items[lim-1].Id)
		out.NextCursor = &c
	}
	return out, nil
}

func (s *Server) CreateBroadcastComment(ctx context.Context, req oas.CreateBroadcastCommentRequestObject) (oas.CreateBroadcastCommentResponseObject, error) {
	p := principalFrom(ctx)
	body := strings.TrimSpace(req.Body.Body)
	if body == "" || len([]rune(body)) > maxBroadcastCommentRunes {
		return nil, errValidation("body must be 1 to 2000 characters")
	}
	b, err := visibleBroadcast(ctx, s.st.Queries, p, req.BroadcastId, false)
	if err != nil {
		return nil, err
	}
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	who := "member:" + p.memberID.String()
	if p.isKey() {
		who = "key:" + p.keyID.String()
	}
	if err := s.rateLimit(ctx, rateCheck{"broadcast-comment:" + who, limitBroadcastComments}); err != nil {
		return nil, err
	}
	r, err := s.noteActivity(ctx, s.st.Queries, p, b, oas.BroadcastActivityKindComment, body, oas.BroadcastActivityDetail{})
	if err != nil {
		return nil, err
	}
	return oas.CreateBroadcastComment201JSONResponse(broadcastActivityBody(r)), nil
}

func (s *Server) DeleteBroadcastComment(ctx context.Context, req oas.DeleteBroadcastCommentRequestObject) (oas.DeleteBroadcastCommentResponseObject, error) {
	p := principalFrom(ctx)
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		if _, err := visibleBroadcast(ctx, q, p, req.BroadcastId, false); err != nil {
			return err
		}
		a, err := q.LockBroadcastActivity(ctx, store.LockBroadcastActivityParams{WorkspaceID: p.workspaceID, BroadcastID: req.BroadcastId, ID: req.ActivityId})
		if store.IsNotFound(err) {
			return errBroadcastCommentGone
		}
		if err != nil {
			return err
		}
		if a.Kind != string(oas.BroadcastActivityKindComment) {
			return errNotAComment
		}
		own := (p.isKey() && sameID(a.ApiKeyID, new(p.keyID))) || (!p.isKey() && sameID(a.MemberID, new(p.memberID)))
		if !own && requireManagerOrKey(p) != nil {
			return errCommentAuthor
		}
		return q.DeleteBroadcastActivity(ctx, store.DeleteBroadcastActivityParams{WorkspaceID: p.workspaceID, ID: a.ID})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteBroadcastComment204Response{}, nil
}

func pausedDetail(reason oas.BroadcastPauseReason, detail *string) oas.BroadcastActivityDetail {
	return oas.BroadcastActivityDetail{Reason: &reason, Detail: detail}
}
