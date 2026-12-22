package api

import (
	"context"
	"slices"
	"uuid"

	yuvamail "github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

// maxDeviceGrants is how many devices a member may have signed in to one workspace.
const maxDeviceGrants = 20

// createDeviceGrant signs a member app in on one more device, and the least recently used one out when
// the member has too many. session is the approving one: revokeMemberApps may have ended it while this
// waited for the lock.
func (s *Server) createDeviceGrant(ctx context.Context, q *store.Queries, session, by principal, r store.GetOAuthRequestRow, scopes []string) (store.OauthGrant, error) {
	if err := q.LockDeviceGrants(ctx, by.memberID); err != nil {
		return store.OauthGrant{}, err
	}
	live, err := q.SessionExists(ctx, store.SessionExistsParams{ID: session.sessionID, PersonID: session.personID})
	if err != nil {
		return store.OauthGrant{}, err
	}
	if !live {
		return store.OauthGrant{}, errUnauthenticated
	}
	device := r.ClientName
	if r.DeviceName != nil {
		device = *r.DeviceName
	}
	g, err := q.CreateDeviceGrant(ctx, store.CreateDeviceGrantParams{
		WorkspaceID: by.workspaceID, ID: newID(), MemberID: by.memberID, ClientID: r.ClientRef, Scopes: scopes,
		Resource: r.Resource, CreatedAt: s.now(), SsoSettingsID: session.ssoSettings, DeviceName: device,
	})
	if err != nil {
		return g, err
	}
	past, err := q.ListDeviceGrantsPast(ctx, store.ListDeviceGrantsPastParams{WorkspaceID: g.WorkspaceID, MemberID: g.MemberID, Keep: g.ID, First: maxDeviceGrants - 1})
	if err != nil {
		return g, err
	}
	for _, old := range past {
		if err := s.revokeGrantAudited(ctx, q, by, old.ID, grantDetails(old.ClientName, old.DeviceName)); err != nil {
			return g, err
		}
	}
	return g, nil
}

func grantDetails(client string, device *string) auditDetails {
	d := auditDetails{"client": client}
	if device != nil {
		d["device"] = *device
	}
	return d
}

// revokeGrantAudited revokes a grant of by's workspace, and records it unless it was revoked already.
func (s *Server) revokeGrantAudited(ctx context.Context, q *store.Queries, by principal, id uuid.UUID, details auditDetails) error {
	if revoked, err := revokeGrant(ctx, q, by.workspaceID, id, s.now()); err != nil || !revoked {
		return err
	}
	return s.audit(ctx, q, by, oas.AuditOAuthGrantRevoked, oas.AuditTargetOAuthGrant, id, details)
}

func (s *Server) mailMemberAppConnected(ctx context.Context, personID, workspaceID uuid.UUID, r store.GetOAuthRequestRow) {
	warn := func(err error) { s.log.WarnContext(ctx, "member app mail", "workspace", workspaceID, "error", err) }
	person, err := s.st.GetPerson(ctx, personID)
	if err != nil {
		warn(err)
		return
	}
	w, err := s.st.GetWorkspace(ctx, workspaceID)
	if err != nil {
		warn(err)
		return
	}
	msg, err := yuvamail.Render("member_app_connected", person.Locale, map[string]any{
		"App": r.ClientName, "Device": deref(r.DeviceName), "Workspace": w.Name, "Email": person.Email,
		"URL": s.auth.PublicURL + "/settings/profile?workspace=" + workspaceID.String(),
	})
	if err != nil {
		warn(err)
		return
	}
	msg.To = person.Email
	s.sendMail(ctx, msg)
}

// memberAppGrants are the person's live member app grants, most recently used first, in every workspace
// or in the one a single sign-on caller is held to.
func (s *Server) memberAppGrants(ctx context.Context, q *store.Queries, p principal) ([]store.ListPersonGrantsRow, error) {
	rows, err := q.ListPersonGrants(ctx, store.ListPersonGrantsParams{PersonID: p.personID, WorkspaceID: p.ssoWorkspace})
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(rows, func(g store.ListPersonGrantsRow) bool { return !g.PerDevice && !s.firstParty(g.ClientKey) }), nil
}

func (s *Server) ListMyApps(ctx context.Context, _ oas.ListMyAppsRequestObject) (oas.ListMyAppsResponseObject, error) {
	p := principalFrom(ctx)
	grants, err := s.memberAppGrants(ctx, s.st.Queries, p)
	if err != nil {
		return nil, err
	}
	out := oas.ListMyApps200JSONResponse{Items: make([]oas.MemberApp, 0, len(grants))}
	for _, g := range grants {
		item := oas.MemberApp{
			Id: g.ID, ClientName: g.ClientName, DeviceName: g.ClientName, WorkspaceId: g.WorkspaceID, WorkspaceName: g.WorkspaceName,
			CreatedAt: g.CreatedAt, LastUsedAt: g.LastUsedAt, Current: g.ID == p.grantID,
		}
		if g.DeviceName != nil {
			item.DeviceName = *g.DeviceName
		}
		out.Items = append(out.Items, item)
	}
	return out, nil
}

func (s *Server) RevokeMyApp(ctx context.Context, req oas.RevokeMyAppRequestObject) (oas.RevokeMyAppResponseObject, error) {
	p := principalFrom(ctx)
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		grants, err := s.memberAppGrants(ctx, q, p)
		if err != nil {
			return err
		}
		i := slices.IndexFunc(grants, func(g store.ListPersonGrantsRow) bool { return g.ID == req.GrantId })
		if i < 0 {
			return errOAuthGrantGone
		}
		g := grants[i]
		if p.isGrant() && !p.builtin && g.ID != p.grantID {
			return errMemberAppOwnGrant
		}
		by := principal{workspaceID: g.WorkspaceID, memberID: g.MemberID}
		if p.isGrant() && p.workspaceID == g.WorkspaceID {
			by = p
		}
		return s.revokeGrantAudited(ctx, q, by, g.ID, grantDetails(g.ClientName, g.DeviceName))
	})
	if err != nil {
		return nil, err
	}
	return oas.RevokeMyApp204Response{}, nil
}

// revokeMemberApps signs the person's member apps out in every workspace, with one audit entry in each.
// Callers end the person's sessions first; the locks come before the list, so it holds every approval
// that went ahead of them.
func (s *Server) revokeMemberApps(ctx context.Context, q *store.Queries, p principal) (int, error) {
	members, err := q.ListPersonMembers(ctx, p.personID)
	if err != nil {
		return 0, err
	}
	for _, m := range members {
		if err := q.LockDeviceGrants(ctx, m.ID); err != nil {
			return 0, err
		}
	}
	grants, err := s.memberAppGrants(ctx, q, p)
	if err != nil {
		return 0, err
	}
	slices.SortStableFunc(grants, func(a, b store.ListPersonGrantsRow) int { return a.WorkspaceID.Compare(b.WorkspaceID) })
	total := 0
	for len(grants) > 0 {
		ws := grants[0].WorkspaceID
		n := slices.IndexFunc(grants, func(g store.ListPersonGrantsRow) bool { return g.WorkspaceID != ws })
		if n < 0 {
			n = len(grants)
		}
		var revoked []store.ListPersonGrantsRow
		for _, g := range grants[:n] {
			ok, err := revokeGrant(ctx, q, ws, g.ID, s.now())
			if err != nil {
				return 0, err
			}
			if ok {
				revoked = append(revoked, g)
			}
		}
		grants = grants[n:]
		if len(revoked) == 0 {
			continue
		}
		total += len(revoked)
		last := revoked[0]
		details := grantDetails(last.ClientName, last.DeviceName)
		if len(revoked) > 1 {
			devices := make([]string, len(revoked))
			for i, g := range revoked {
				devices[i] = g.ClientName
				if g.DeviceName != nil {
					devices[i] = *g.DeviceName
				}
			}
			details["grants_revoked"], details["devices"] = len(revoked), devices
		}
		by := principal{workspaceID: ws, memberID: last.MemberID}
		if err := s.audit(ctx, q, by, oas.AuditOAuthGrantRevoked, oas.AuditTargetOAuthGrant, last.ID, details); err != nil {
			return 0, err
		}
	}
	return total, nil
}
