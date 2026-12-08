package api

import (
	"bytes"
	"context"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/mail/images"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	avatarCache      = "private, max-age=31536000, immutable"
	avatarCacheStale = "private, no-cache"
)

var (
	errAvatarImage    = problem(http.StatusBadRequest, "invalid_image", "upload a PNG, JPEG or WebP image of at most 4,096 pixels on a side")
	errAvatarTooLarge = problem(http.StatusRequestEntityTooLarge, "file_too_large", "an avatar is at most 2 MiB")
	limitAvatarUpload = limit{10, time.Hour}
)

func avatarURL(person uuid.UUID, key *string, version int32) *string {
	if key == nil {
		return nil
	}
	u := "/v1/people/" + person.String() + "/avatar?v=" + strconv.Itoa(int(version))
	return &u
}

func avatarKey(person uuid.UUID, version int32) string {
	return "avatars/" + person.String() + "/" + strconv.Itoa(int(version)) + ".png"
}

func readAvatarUpload(body *multipart.Reader) ([]byte, error) {
	var data []byte
	for {
		part, err := body.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, uploadError(err)
		}
		if part.FormName() != "file" {
			return nil, errValidation("unknown form field " + part.FormName())
		}
		if data != nil {
			return nil, errValidation("send one file")
		}
		data, err = io.ReadAll(io.LimitReader(part, images.AvatarMaxBytes+1))
		if err != nil {
			return nil, uploadError(err)
		}
		if len(data) > images.AvatarMaxBytes {
			return nil, errAvatarTooLarge
		}
	}
	if len(data) == 0 {
		return nil, errValidation("file is required")
	}
	return data, nil
}

func (s *Server) SetMyAvatar(ctx context.Context, req oas.SetMyAvatarRequestObject) (oas.SetMyAvatarResponseObject, error) {
	p := principalFrom(ctx)
	if err := p.ssoScope(nil); err != nil {
		return nil, err
	}
	if err := s.rateLimit(ctx, rateCheck{"avatar-upload:" + p.personID.String(), limitAvatarUpload}); err != nil {
		return nil, err
	}
	data, err := readAvatarUpload(req.Body)
	if err != nil {
		return nil, err
	}
	pic, err := images.Avatar(data)
	if errors.Is(err, images.ErrType) || errors.Is(err, images.ErrTooLarge) {
		return nil, errAvatarImage
	}
	if err != nil {
		return nil, err
	}
	var key string
	err = s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		person, err := q.LockPerson(ctx, p.personID)
		if err != nil {
			return err
		}
		key = avatarKey(p.personID, person.AvatarVersion+1)
		if err := s.objects.Put(ctx, key, bytes.NewReader(pic), int64(len(pic)), "image/png"); err != nil {
			return err
		}
		if _, err := q.SetPersonAvatar(ctx, store.SetPersonAvatarParams{ID: p.personID, AvatarKey: &key}); err != nil {
			return err
		}
		if person.AvatarKey == nil {
			return nil
		}
		return s.deleteStoredTx(ctx, tx, uuid.UUID{}, []string{*person.AvatarKey})
	})
	if err != nil {
		if key != "" {
			s.deleteObjects(ctx, []string{key})
		}
		return nil, err
	}
	me, err := s.buildMe(ctx, s.st.Queries, p.personID)
	if err != nil {
		return nil, err
	}
	return oas.SetMyAvatar200JSONResponse(me), nil
}

func (s *Server) DeleteMyAvatar(ctx context.Context, _ oas.DeleteMyAvatarRequestObject) (oas.DeleteMyAvatarResponseObject, error) {
	p := principalFrom(ctx)
	if err := p.ssoScope(nil); err != nil {
		return nil, err
	}
	err := s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		person, err := q.LockPerson(ctx, p.personID)
		if err != nil || person.AvatarKey == nil {
			return err
		}
		if _, err := q.SetPersonAvatar(ctx, store.SetPersonAvatarParams{ID: p.personID}); err != nil {
			return err
		}
		return s.deleteStoredTx(ctx, tx, uuid.UUID{}, []string{*person.AvatarKey})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteMyAvatar204Response{}, nil
}

func (s *Server) GetPersonAvatar(ctx context.Context, req oas.GetPersonAvatarRequestObject) (oas.GetPersonAvatarResponseObject, error) {
	p := principalFrom(ctx)
	row, err := s.st.GetSharedAvatar(ctx, store.GetSharedAvatarParams{PersonID: req.PersonId, ViewerID: p.personID, WorkspaceID: p.ssoWorkspace})
	if store.IsNotFound(err) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	f, err := s.objects.Open(ctx, row.AvatarKey)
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
	if v := req.Params.V; v != nil && *v == row.AvatarVersion {
		cache = avatarCache
	}
	nosniff := "nosniff"
	return oas.GetPersonAvatar200ImagepngResponse{
		Body: bytes.NewReader(body), ContentLength: int64(len(body)),
		Headers: oas.GetPersonAvatar200ResponseHeaders{CacheControl: &cache, XContentTypeOptions: &nosniff},
	}, nil
}
