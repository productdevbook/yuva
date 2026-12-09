package api

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strconv"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/mail/images"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

func logoURL(ws uuid.UUID, key *string, version int32) *string {
	if key == nil {
		return nil
	}
	u := "/v1/workspaces/" + ws.String() + "/logo?v=" + strconv.Itoa(int(version))
	return &u
}

func logoKey(ws, id uuid.UUID) string {
	return "logos/" + ws.String() + "/" + id.String() + ".png"
}

func (s *Server) SetWorkspaceLogo(ctx context.Context, req oas.SetWorkspaceLogoRequestObject) (oas.SetWorkspaceLogoResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	if err := s.rateLimit(ctx, rateCheck{"logo-upload:" + p.workspaceID.String(), limitAvatarUpload}); err != nil {
		return nil, err
	}
	data, err := readAvatarUpload(req.Body)
	if err != nil {
		return nil, err
	}
	pic, err := images.Logo(data)
	if errors.Is(err, images.ErrType) || errors.Is(err, images.ErrTooLarge) {
		return nil, errAvatarImage
	}
	if err != nil {
		return nil, err
	}
	key := logoKey(p.workspaceID, newID())
	if err := s.objects.Put(ctx, key, bytes.NewReader(pic), int64(len(pic)), "image/png"); err != nil {
		return nil, err
	}
	var w store.Workspace
	err = s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		if _, err := q.LockWorkspace(ctx, p.workspaceID); err != nil {
			return err
		}
		cur, err := q.GetWorkspace(ctx, p.workspaceID)
		if err != nil {
			return err
		}
		if w, err = q.SetWorkspaceLogo(ctx, store.SetWorkspaceLogoParams{ID: p.workspaceID, LogoKey: &key}); err != nil {
			return err
		}
		if cur.LogoKey == nil {
			return nil
		}
		return s.deleteStoredTx(ctx, tx, p.workspaceID, []string{*cur.LogoKey})
	})
	if err != nil {
		s.deleteObjects(context.WithoutCancel(ctx), []string{key})
		return nil, err
	}
	body, err := s.workspaceBody(ctx, w)
	if err != nil {
		return nil, err
	}
	return oas.SetWorkspaceLogo200JSONResponse(body), nil
}

func (s *Server) DeleteWorkspaceLogo(ctx context.Context, _ oas.DeleteWorkspaceLogoRequestObject) (oas.DeleteWorkspaceLogoResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManager(p); err != nil {
		return nil, err
	}
	err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		if _, err := q.LockWorkspace(ctx, p.workspaceID); err != nil {
			return err
		}
		cur, err := q.GetWorkspace(ctx, p.workspaceID)
		if err != nil || cur.LogoKey == nil {
			return err
		}
		if _, err := q.SetWorkspaceLogo(ctx, store.SetWorkspaceLogoParams{ID: p.workspaceID}); err != nil {
			return err
		}
		return s.deleteStoredTx(ctx, tx, p.workspaceID, []string{*cur.LogoKey})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteWorkspaceLogo204Response{}, nil
}

func (s *Server) GetWorkspaceLogo(ctx context.Context, req oas.GetWorkspaceLogoRequestObject) (oas.GetWorkspaceLogoResponseObject, error) {
	p := principalFrom(ctx)
	if p.ssoWorkspace != nil && *p.ssoWorkspace != req.WorkspaceId {
		return nil, errNotFound
	}
	row, err := s.st.GetMemberWorkspaceLogo(ctx, store.GetMemberWorkspaceLogoParams{WorkspaceID: req.WorkspaceId, PersonID: p.personID})
	if store.IsNotFound(err) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	f, err := s.objects.Open(ctx, row.LogoKey)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	body, err := io.ReadAll(io.LimitReader(f, images.AvatarMaxBytes))
	if err != nil {
		return nil, err
	}
	cache := avatarCacheStale
	if v := req.Params.V; v != nil && *v == row.LogoVersion {
		cache = avatarCache
	}
	nosniff := "nosniff"
	return oas.GetWorkspaceLogo200ImagepngResponse{
		Body: bytes.NewReader(body), ContentLength: int64(len(body)),
		Headers: oas.GetWorkspaceLogo200ResponseHeaders{CacheControl: &cache, XContentTypeOptions: &nosniff},
	}, nil
}
