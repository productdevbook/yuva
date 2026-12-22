package api

import (
	"context"
	"slices"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (s *Server) GetOAuthRequest(ctx context.Context, req oas.GetOAuthRequestRequestObject) (oas.GetOAuthRequestResponseObject, error) {
	p := principalFrom(ctx)
	r, err := s.st.GetOAuthRequest(ctx, store.GetOAuthRequestParams{ID: req.OauthRequestId, Now: s.now()})
	if store.IsNotFound(err) {
		return nil, errOAuthRequestGone
	}
	if err != nil {
		return nil, err
	}
	memberships, err := s.st.ListMemberships(ctx, p.personID)
	if err != nil {
		return nil, err
	}
	firstParty := s.firstParty(r.ClientKey)
	out := oas.OAuthRequest{
		Id: r.ID, Client: oas.OAuthClient{ClientId: r.ClientKey, Name: r.ClientName, ClientUri: r.ClientUri}, FirstParty: firstParty,
		RedirectUri: r.RedirectUri, RedirectHost: redirectHost(r.RedirectUri), Resource: s.resourceKind(r.Resource),
		Workspaces: make([]oas.OAuthWorkspaceChoice, 0, len(memberships)), ExpiresAt: r.ExpiresAt,
	}
	out.DeviceName = r.ClientName
	if r.DeviceName != nil {
		out.DeviceName = *r.DeviceName
	}
	if r.Scopes != nil {
		out.RequestedScopes = &r.Scopes
	}
	for _, m := range memberships {
		if p.ssoScope(&m.WorkspaceID) != nil {
			continue
		}
		if r.WorkspaceHint != nil && *r.WorkspaceHint == m.WorkspaceID {
			out.WorkspaceId = r.WorkspaceHint
		}
		inboxes, err := s.st.ListGrantableInboxes(ctx, store.ListGrantableInboxesParams{WorkspaceID: m.WorkspaceID, MemberID: m.MemberID})
		if err != nil {
			return nil, err
		}
		choice := oas.OAuthWorkspaceChoice{
			WorkspaceId: m.WorkspaceID, Name: m.WorkspaceName, Role: oas.Role(m.Role), Scopes: offeredScopes(r.Scopes, m.Role),
			MaySend: (firstParty && r.Resource == s.apiResource()) || m.WorkspaceBotsMaySend, Inboxes: make([]oas.OAuthInboxChoice, 0, len(inboxes)),
		}
		for _, in := range inboxes {
			choice.Inboxes = append(choice.Inboxes, oas.OAuthInboxChoice{Id: in.ID, Name: in.Name, Personal: in.Personal})
		}
		out.Workspaces = append(out.Workspaces, choice)
	}
	return oas.GetOAuthRequest200JSONResponse(out), nil
}

func (s *Server) ApproveOAuthRequest(ctx context.Context, req oas.ApproveOAuthRequestRequestObject) (oas.ApproveOAuthRequestResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if err := p.ssoScope(&b.WorkspaceId); err != nil {
		return nil, err
	}
	if len(b.Scopes) == 0 {
		return nil, errValidation("choose at least one scope")
	}
	var scopes []string
	for _, sc := range b.Scopes {
		if !slices.Contains(scopes, string(sc)) {
			scopes = append(scopes, string(sc))
		}
	}
	var inboxIDs []uuid.UUID
	if b.InboxIds != nil && len(*b.InboxIds) == 0 {
		return nil, errValidation("inbox_ids must name at least one inbox; leave it out for a grant that sees what you see")
	}
	if b.InboxIds != nil {
		inboxIDs = slices.Clone(*b.InboxIds)
		slices.SortFunc(inboxIDs, func(a, b uuid.UUID) int { return a.Compare(b) })
		inboxIDs = slices.Compact(inboxIDs)
	}
	if len(inboxIDs) > 100 {
		return nil, errValidation("a grant can be limited to at most 100 inboxes")
	}
	if len(inboxIDs) > 0 {
		for _, sc := range unlimitedOnlyScopes {
			if slices.Contains(scopes, string(sc)) {
				return nil, errValidation("a grant limited to inboxes cannot hold " + string(sc))
			}
		}
	}
	now := s.now()
	var redirect string
	var device *store.GetOAuthRequestRow
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		device = nil
		r, err := q.GetOAuthRequest(ctx, store.GetOAuthRequestParams{ID: req.OauthRequestId, Now: now})
		if store.IsNotFound(err) {
			return errOAuthRequestGone
		}
		if err != nil {
			return err
		}
		draftsOnly := b.DraftsOnly != nil && *b.DraftsOnly
		if s.memberAppRefused(r.ClientKey) {
			return errMemberAppsDisabled
		}
		if s.firstParty(r.ClientKey) && (draftsOnly || len(inboxIDs) > 0) {
			return errMemberAppNarrowed
		}
		if builtinClient(r.ClientKey) {
			for _, sc := range memberAppScopeNames() {
				if !slices.Contains(scopes, sc) {
					return errValidation("the Yuva app cannot work without " + sc + "; allow everything it asks for, or deny the request")
				}
			}
		}
		m, err := q.GetMemberByPerson(ctx, store.GetMemberByPersonParams{WorkspaceID: b.WorkspaceId, PersonID: p.personID})
		if store.IsNotFound(err) {
			return errNotAMember
		}
		if err != nil {
			return err
		}
		if err := s.ssoGate(ctx, m.WorkspaceID, p.personID, m.Role, p.ssoSettings); err != nil {
			return err
		}
		offered := offeredScopes(r.Scopes, m.Role)
		for _, sc := range scopes {
			if !slices.Contains(offered, oas.ApiKeyScope(sc)) {
				return errValidation("the scope " + sc + " cannot be granted in this workspace")
			}
		}
		if len(inboxIDs) > 0 {
			grantable, err := q.ListGrantableInboxes(ctx, store.ListGrantableInboxesParams{WorkspaceID: m.WorkspaceID, MemberID: m.ID})
			if err != nil {
				return err
			}
			for _, id := range inboxIDs {
				if !slices.ContainsFunc(grantable, func(in store.ListGrantableInboxesRow) bool { return in.ID == id }) {
					return errValidation("inbox_ids names an inbox that is not offered in this workspace")
				}
			}
		}
		if n, err := q.DeleteOAuthRequest(ctx, r.ID); err != nil || n == 0 {
			if err == nil {
				err = errOAuthRequestGone
			}
			return err
		}
		by := principal{workspaceID: m.WorkspaceID, memberID: m.ID}
		var g store.OauthGrant
		if s.firstParty(r.ClientKey) {
			g, err = s.createDeviceGrant(ctx, q, p, by, r, scopes)
			device = &r
		} else {
			g, err = q.UpsertOAuthGrant(ctx, store.UpsertOAuthGrantParams{
				WorkspaceID: m.WorkspaceID, ID: newID(), MemberID: m.ID, ClientID: r.ClientRef, Scopes: scopes,
				Resource: r.Resource, CreatedAt: now, SsoSettingsID: p.ssoSettings, DraftsOnly: draftsOnly,
				InboxLimited: len(inboxIDs) > 0,
			})
		}
		if err != nil {
			return err
		}
		if err := q.ClearOAuthGrantInboxes(ctx, store.ClearOAuthGrantInboxesParams{WorkspaceID: g.WorkspaceID, GrantID: g.ID}); err != nil {
			return err
		}
		if len(inboxIDs) > 0 {
			if err := q.AddOAuthGrantInboxes(ctx, store.AddOAuthGrantInboxesParams{WorkspaceID: g.WorkspaceID, GrantID: g.ID, InboxIds: inboxIDs}); err != nil {
				return err
			}
		}
		details := grantDetails(r.ClientName, g.DeviceName)
		details["scopes"], details["drafts_only"] = g.Scopes, g.DraftsOnly
		if g.InboxLimited {
			details["inbox_count"] = len(inboxIDs)
		}
		if err := s.audit(ctx, q, by, oas.AuditOAuthGrantCreated, oas.AuditTargetOAuthGrant, g.ID, details); err != nil {
			return err
		}
		code := randomToken(32)
		if err := q.CreateOAuthCode(ctx, store.CreateOAuthCodeParams{
			WorkspaceID: g.WorkspaceID, ID: newID(), GrantID: g.ID, CodeHash: hashSecret(code), RedirectUri: r.RedirectUri, RedirectUriSent: r.RedirectUriSent,
			CodeChallenge: r.CodeChallenge, CreatedAt: now, ExpiresAt: now.Add(oauthCodeTTL),
		}); err != nil {
			return err
		}
		redirect = withQuery(r.RedirectUri, map[string]string{"code": code, "state": deref(r.State), "iss": s.auth.PublicURL})
		return nil
	})
	if err != nil {
		return nil, err
	}
	if device != nil {
		s.mailMemberAppConnected(ctx, p.personID, b.WorkspaceId, *device)
	}
	return oas.ApproveOAuthRequest200JSONResponse{RedirectUrl: redirect}, nil
}

func (s *Server) DenyOAuthRequest(ctx context.Context, req oas.DenyOAuthRequestRequestObject) (oas.DenyOAuthRequestResponseObject, error) {
	var redirect string
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		r, err := q.GetOAuthRequest(ctx, store.GetOAuthRequestParams{ID: req.OauthRequestId, Now: s.now()})
		if store.IsNotFound(err) {
			return errOAuthRequestGone
		}
		if err != nil {
			return err
		}
		if _, err := q.DeleteOAuthRequest(ctx, r.ID); err != nil {
			return err
		}
		redirect = withQuery(r.RedirectUri, map[string]string{
			"error": "access_denied", "error_description": "the person denied the request", "state": deref(r.State), "iss": s.auth.PublicURL,
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	return oas.DenyOAuthRequest200JSONResponse{RedirectUrl: redirect}, nil
}

func (s *Server) ListOAuthGrants(ctx context.Context, _ oas.ListOAuthGrantsRequestObject) (oas.ListOAuthGrantsResponseObject, error) {
	p := principalFrom(ctx)
	arg := store.ListOAuthGrantsParams{WorkspaceID: p.workspaceID}
	if p.role == roleAgent {
		arg.MemberID = &p.memberID
	}
	rows, err := s.st.ListOAuthGrants(ctx, arg)
	if err != nil {
		return nil, err
	}
	var limited []uuid.UUID
	for _, g := range rows {
		if g.InboxLimited {
			limited = append(limited, g.ID)
		}
	}
	limits := map[uuid.UUID][]uuid.UUID{}
	if len(limited) > 0 {
		pairs, err := s.st.ListOAuthGrantInboxes(ctx, store.ListOAuthGrantInboxesParams{WorkspaceID: p.workspaceID, GrantIds: limited})
		if err != nil {
			return nil, err
		}
		for _, pr := range pairs {
			limits[pr.GrantID] = append(limits[pr.GrantID], pr.InboxID)
		}
	}
	month := monthOf(s.now())
	out := oas.ListOAuthGrants200JSONResponse{Items: make([]oas.OAuthGrant, 0, len(rows))}
	for _, g := range rows {
		item := oas.OAuthGrant{
			Id: g.ID, Client: oas.OAuthClient{ClientId: g.ClientKey, Name: g.ClientName, ClientUri: g.ClientUri},
			MemberId: g.MemberID, Scopes: make([]oas.ApiKeyScope, len(g.Scopes)), Resource: s.resourceKind(g.Resource),
			DraftsOnly: g.DraftsOnly, CreatedAt: g.CreatedAt, LastUsedAt: g.LastUsedAt, DeviceName: g.DeviceName,
		}
		for i, sc := range g.Scopes {
			item.Scopes[i] = oas.ApiKeyScope(sc)
		}
		if g.InboxLimited {
			ids := limits[g.ID]
			if ids == nil {
				ids = []uuid.UUID{}
			}
			item.InboxIds = &ids
		}
		if g.RequestMonth != nil && g.RequestMonth.Equal(month) {
			item.RequestsThisMonth = g.RequestCount
		}
		out.Items = append(out.Items, item)
	}
	return out, nil
}

func (s *Server) RevokeOAuthGrant(ctx context.Context, req oas.RevokeOAuthGrantRequestObject) (oas.RevokeOAuthGrantResponseObject, error) {
	p := principalFrom(ctx)
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		g, err := q.GetOAuthGrant(ctx, store.GetOAuthGrantParams{WorkspaceID: p.workspaceID, ID: req.OauthGrantId})
		if store.IsNotFound(err) {
			return errOAuthGrantGone
		}
		if err != nil {
			return err
		}
		if p.role == roleAgent && g.MemberID != p.memberID {
			return errOAuthGrantGone
		}
		client, err := q.GetOAuthGrantClientName(ctx, store.GetOAuthGrantClientNameParams{WorkspaceID: p.workspaceID, ID: g.ID})
		if err != nil {
			return err
		}
		return s.revokeGrantAudited(ctx, q, p, g.ID, grantDetails(client, g.DeviceName))
	})
	if err != nil {
		return nil, err
	}
	return oas.RevokeOAuthGrant204Response{}, nil
}

func deref(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}
