package api

import (
	"context"
	"encoding/base64"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxDeviceToken = 1024
	maxDeviceAppID = 155
	deviceKeyBytes = 32
)

var (
	errMemberAppRequired  = problem(http.StatusForbidden, "member_app_required", "only a member app registers a device")
	errDevicePushDisabled = problem(http.StatusNotFound, "push_disabled", "this server does not send push to member apps")
	errDeviceGone         = problem(http.StatusNotFound, "not_found", "no such device")
)

func deviceKeyContext(ws, id uuid.UUID) []byte {
	return []byte("member-device:" + ws.String() + ":" + id.String())
}

func memberDeviceBody(d store.MemberDevice, p principal) oas.MemberDevice {
	return oas.MemberDevice{
		Id: d.ID, Platform: oas.AppPlatform(d.Platform), AppId: d.AppID, Name: d.Name, Current: p.isGrant() && d.GrantID == p.grantID,
		CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt, LastSuccessAt: d.LastSuccessAt, LastFailureAt: d.LastFailureAt, LastError: d.LastError,
	}
}

func (s *Server) ListMyDevices(ctx context.Context, _ oas.ListMyDevicesRequestObject) (oas.ListMyDevicesResponseObject, error) {
	p := principalFrom(ctx)
	rows, err := s.st.ListMemberDevices(ctx, store.ListMemberDevicesParams{WorkspaceID: p.workspaceID, MemberID: p.memberID})
	if err != nil {
		return nil, err
	}
	out := oas.ListMyDevices200JSONResponse{Items: make([]oas.MemberDevice, len(rows))}
	for i, d := range rows {
		out.Items[i] = memberDeviceBody(d, p)
	}
	return out, nil
}

func (s *Server) CreateMyDevice(ctx context.Context, req oas.CreateMyDeviceRequestObject) (oas.CreateMyDeviceResponseObject, error) {
	p := principalFrom(ctx)
	if !p.memberApp() {
		return nil, errMemberAppRequired
	}
	if s.relay == nil {
		return nil, errDevicePushDisabled
	}
	b := req.Body
	if b.Platform != oas.Ios && b.Platform != oas.Android {
		return nil, errValidation("platform must be ios or android")
	}
	if b.Environment != oas.Production && b.Environment != oas.Sandbox {
		return nil, errValidation("environment must be production or sandbox")
	}
	token := strings.TrimSpace(b.Token)
	if token == "" || len(token) > maxDeviceToken || strings.ContainsRune(token, 0) {
		return nil, errValidation("token must be 1 to 1024 characters")
	}
	app, err := trimmed(b.AppId, 1, maxDeviceAppID, "app_id")
	if err != nil || strings.ContainsRune(app, 0) {
		return nil, errValidation("app_id must be 1 to 155 characters")
	}
	key, err := base64.StdEncoding.DecodeString(b.Key)
	if err != nil || len(key) != deviceKeyBytes {
		return nil, errValidation("key must be 32 bytes, base64")
	}
	name := ""
	if b.Name != nil {
		if name, err = trimmed(*b.Name, 1, maxDeviceName, "name"); err != nil {
			return nil, err
		}
		if strings.ContainsRune(name, 0) {
			return nil, errValidation("name must not contain NUL")
		}
	}
	var out store.MemberDevice
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		// Before any grant, as signing every app out does: that revokes both the caller's grant and the one
		// this token may move from.
		if err := q.LockDeviceGrants(ctx, p.memberID); err != nil {
			return err
		}
		if err := q.LockMemberDevices(ctx, p.workspaceID); err != nil {
			return err
		}
		device, err := q.LockLiveGrant(ctx, store.LockLiveGrantParams{WorkspaceID: p.workspaceID, ID: p.grantID})
		if store.IsNotFound(err) {
			return errUnauthenticated
		}
		if err != nil {
			return err
		}
		if name == "" {
			name = device
		}
		if err := q.DeleteOtherDevicesWithToken(ctx, store.DeleteOtherDevicesWithTokenParams{WorkspaceID: p.workspaceID, Token: token, GrantID: p.grantID}); err != nil {
			return err
		}
		id, err := q.GetGrantDeviceID(ctx, store.GetGrantDeviceIDParams{WorkspaceID: p.workspaceID, GrantID: p.grantID})
		if store.IsNotFound(err) {
			id, err = newID(), nil
		}
		if err != nil {
			return err
		}
		out, err = q.SaveMemberDevice(ctx, store.SaveMemberDeviceParams{
			ID: id, WorkspaceID: p.workspaceID, MemberID: p.memberID, GrantID: p.grantID, Platform: string(b.Platform), Environment: string(b.Environment),
			Token: token, AppID: app, Key: s.secrets.Seal(key, deviceKeyContext(p.workspaceID, id)), Name: name, Now: s.now(),
		})
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.CreateMyDevice201JSONResponse(memberDeviceBody(out, p)), nil
}

func (s *Server) DeleteMyDevice(ctx context.Context, req oas.DeleteMyDeviceRequestObject) (oas.DeleteMyDeviceResponseObject, error) {
	p := principalFrom(ctx)
	n, err := s.st.DeleteMemberDevice(ctx, store.DeleteMemberDeviceParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, ID: req.DeviceId})
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errDeviceGone
	}
	return oas.DeleteMyDevice204Response{}, nil
}

func (s *Server) TestMyDevice(ctx context.Context, req oas.TestMyDeviceRequestObject) (oas.TestMyDeviceResponseObject, error) {
	p := principalFrom(ctx)
	client, err := s.st.GetMemberDeviceClient(ctx, store.GetMemberDeviceClientParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, ID: req.DeviceId})
	if store.IsNotFound(err) {
		return nil, errDeviceGone
	}
	if err != nil {
		return nil, err
	}
	if !s.pushesToApp(client.ClientKey, client.Scopes) {
		return nil, errDevicePushDisabled
	}
	person, err := s.st.GetPerson(ctx, p.personID)
	if err != nil {
		return nil, err
	}
	msg, err := mail.Render("push_test", person.Locale, nil)
	if err != nil {
		return nil, err
	}
	payload := oas.PushNotification{Event: oas.Test, Title: msg.Subject, Body: strings.TrimSpace(msg.Text), Url: "/", Tag: "test"}
	args := DevicePushArgs{WorkspaceID: p.workspaceID, DeviceID: req.DeviceId, Payload: mustJSON(payload), TTL: int(testPushTTL / time.Second), Urgency: "normal", CollapseID: "test"}
	if _, err := s.jobs.Insert(ctx, args, pushOpts()); err != nil {
		return nil, err
	}
	return oas.TestMyDevice202JSONResponse(payload), nil
}
