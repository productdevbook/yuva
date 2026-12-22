package api

import (
	"context"
	"net/http"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxSavedAudiences    = 100
	maxSavedAudienceName = 100
)

var (
	errAudienceGone  = problem(http.StatusNotFound, "not_found", "no such audience")
	errAudienceTaken = problem(http.StatusConflict, "audience_taken", "another saved audience of this inbox has this name")
	errAudienceLimit = problem(http.StatusConflict, "limit_reached", "an inbox has at most 100 saved audiences")
)

func savedAudienceBody(a store.BroadcastAudience) oas.SavedAudience {
	return oas.SavedAudience{
		Id: a.ID, InboxId: a.InboxID, Name: a.Name, Audience: audienceBody(parseAudience(a.Audience)), CreatedAt: a.CreatedAt, UpdatedAt: a.UpdatedAt,
	}
}

func visibleAudience(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.BroadcastAudience, error) {
	a, err := q.GetSavedAudience(ctx, store.GetSavedAudienceParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return a, errAudienceGone
	}
	if err != nil {
		return a, err
	}
	ok, err := inboxObjectsVisible(ctx, q, p, a.InboxID)
	if err != nil {
		return a, err
	}
	if !ok {
		return a, errAudienceGone
	}
	return a, nil
}

func (s *Server) ListBroadcastAudiences(ctx context.Context, req oas.ListBroadcastAudiencesRequestObject) (oas.ListBroadcastAudiencesResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	in, err := ownedInbox(ctx, s.st.Queries, p, req.Params.InboxId)
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListSavedAudiences(ctx, store.ListSavedAudiencesParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
	if err != nil {
		return nil, err
	}
	out := oas.ListBroadcastAudiences200JSONResponse{Items: make([]oas.SavedAudience, len(rows))}
	for i, r := range rows {
		out.Items[i] = savedAudienceBody(r)
	}
	return out, nil
}

func (s *Server) CreateBroadcastAudience(ctx context.Context, req oas.CreateBroadcastAudienceRequestObject) (oas.CreateBroadcastAudienceResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.requireBroadcastWriter(p); err != nil {
		return nil, err
	}
	in, err := ownedInbox(ctx, s.st.Queries, p, req.Body.InboxId)
	if err != nil {
		return nil, err
	}
	name, err := trimmed(req.Body.Name, 1, maxSavedAudienceName, "name")
	if err != nil {
		return nil, err
	}
	var out store.BroadcastAudience
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		if err := q.LockBroadcastAudiences(ctx, in.ID); err != nil {
			return err
		}
		n, err := q.CountSavedAudiences(ctx, store.CountSavedAudiencesParams{WorkspaceID: p.workspaceID, InboxID: in.ID})
		if err != nil {
			return err
		}
		if n >= maxSavedAudiences {
			return errAudienceLimit
		}
		aud, err := checkAudience(ctx, q, p.workspaceID, in.ID, &req.Body.Audience)
		if err != nil {
			return err
		}
		out, err = q.CreateSavedAudience(ctx, store.CreateSavedAudienceParams{
			ID: newID(), WorkspaceID: p.workspaceID, InboxID: in.ID, Name: name, Audience: audienceJSON(aud), Now: s.now(),
		})
		if store.IsUniqueViolation(err) {
			return errAudienceTaken
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateBroadcastAudience201JSONResponse(savedAudienceBody(out)), nil
}

func (s *Server) GetBroadcastAudience(ctx context.Context, req oas.GetBroadcastAudienceRequestObject) (oas.GetBroadcastAudienceResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	a, err := visibleAudience(ctx, s.st.Queries, p, req.AudienceId)
	if err != nil {
		return nil, err
	}
	return oas.GetBroadcastAudience200JSONResponse(savedAudienceBody(a)), nil
}

func (s *Server) UpdateBroadcastAudience(ctx context.Context, req oas.UpdateBroadcastAudienceRequestObject) (oas.UpdateBroadcastAudienceResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.requireBroadcastWriter(p); err != nil {
		return nil, err
	}
	a, err := visibleAudience(ctx, s.st.Queries, p, req.AudienceId)
	if err != nil {
		return nil, err
	}
	arg := store.UpdateSavedAudienceParams{WorkspaceID: p.workspaceID, ID: a.ID, Now: s.now()}
	if req.Body.Name != nil {
		name, err := trimmed(*req.Body.Name, 1, maxSavedAudienceName, "name")
		if err != nil {
			return nil, err
		}
		arg.Name = &name
	}
	if req.Body.Audience != nil {
		aud, err := checkAudience(ctx, s.st.Queries, p.workspaceID, a.InboxID, req.Body.Audience)
		if err != nil {
			return nil, err
		}
		arg.Audience = audienceJSON(aud)
	}
	out, err := s.st.UpdateSavedAudience(ctx, arg)
	if store.IsUniqueViolation(err) {
		return nil, errAudienceTaken
	}
	if store.IsNotFound(err) {
		return nil, errAudienceGone
	}
	if err != nil {
		return nil, err
	}
	return oas.UpdateBroadcastAudience200JSONResponse(savedAudienceBody(out)), nil
}

func (s *Server) DeleteBroadcastAudience(ctx context.Context, req oas.DeleteBroadcastAudienceRequestObject) (oas.DeleteBroadcastAudienceResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.requireBroadcastWriter(p); err != nil {
		return nil, err
	}
	a, err := visibleAudience(ctx, s.st.Queries, p, req.AudienceId)
	if err != nil {
		return nil, err
	}
	n, err := s.st.DeleteSavedAudience(ctx, store.DeleteSavedAudienceParams{WorkspaceID: p.workspaceID, ID: a.ID})
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errAudienceGone
	}
	return oas.DeleteBroadcastAudience204Response{}, nil
}
