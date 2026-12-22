package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
	"github.com/productdevbook/yuva/api/internal/telemetry"
)

const (
	sessionCookie    = "yuva_session"
	workspaceHeader  = "Yuva-Workspace"
	sessionTTL       = 30 * 24 * time.Hour
	touchEvery       = time.Minute
	activeEvery      = 10 * time.Minute
	maxUserAgent     = 500
	roleOwner        = string(oas.Owner)
	roleAdmin        = string(oas.Admin)
	roleAgent        = string(oas.Agent)
	methodCode       = "code"
	methodPasskey    = "passkey"
	apiKeyPrefixHead = "yuva_"
)

type access int

const (
	accessMemberOrKey access = iota
	accessPublic
	accessPerson
	accessMember
	accessContact
	accessDiscussant
)

var operationAccess = map[string]access{
	"GetHealthz":          accessPublic,
	"GetReadyz":           accessPublic,
	"CheckStatusDomain":   accessPublic,
	"GetVersion":          accessPublic,
	"RequestSignInCode":   accessPublic,
	"VerifySignInCode":    accessPublic,
	"BeginPasskeySignIn":  accessPublic,
	"FinishPasskeySignIn": accessPublic,
	"StartSsoSignIn":      accessPublic,

	"SignOut":                   accessPerson,
	"GetMe":                     accessPerson,
	"UpdateMe":                  accessPerson,
	"SetMyAvatar":               accessPerson,
	"DeleteMyAvatar":            accessPerson,
	"GetPersonAvatar":           accessPerson,
	"GetWorkspaceLogo":          accessPerson,
	"ListPasskeys":              accessPerson,
	"BeginPasskeyRegistration":  accessPerson,
	"FinishPasskeyRegistration": accessPerson,
	"DeletePasskey":             accessPerson,
	"ListSessions":              accessPerson,
	"DeleteOtherSessions":       accessPerson,
	"ListMyApps":                accessPerson,
	"RevokeMyApp":               accessPerson,
	"DeleteMe":                  accessPerson,
	"DeleteSession":             accessPerson,
	"ListMyInvites":             accessPerson,
	"AcceptMyInvite":            accessPerson,
	"DeclineMyInvite":           accessPerson,
	"LeaveWorkspace":            accessPerson,
	"CreateWorkspace":           accessPerson,

	"MarkConversationRead":   accessMember,
	"UnscheduleMessage":      accessMember,
	"MarkConversationUnread": accessMember,
	"FollowConversation":     accessMemberOrKey,
	"UnfollowConversation":   accessMemberOrKey,
	"PinConversation":        accessMember,
	"UnpinConversation":      accessMember,
	"StarConversation":       accessMember,
	"UnstarConversation":     accessMember,
	"SetMemberTyping":        accessMember,
	"ListMentions":           accessMember,
	"MarkMentionSeen":        accessMember,
	"MarkMentionsSeen":       accessMember,
	"ListFeed":               accessMember,
	"MarkFeedRead":           accessMember,
	"SnoozeFeed":             accessMember,
	"MarkFeedDone":           accessMember,
	"GetFeedCounts":          accessMember,

	"UpdateSlack":        accessMember,
	"DisconnectSlack":    accessMember,
	"ConnectSlack":       accessMember,
	"GetMySlack":         accessMember,
	"UnlinkMySlack":      accessMember,
	"StartMySlackLink":   accessMember,
	"ConfirmMySlackLink": accessMember,

	"GetVapidPublicKey":          accessPerson,
	"ListPushSubscriptions":      accessPerson,
	"CreatePushSubscription":     accessPerson,
	"DeletePushSubscription":     accessPerson,
	"TestPushSubscription":       accessPerson,
	"ListMyDevices":              accessMember,
	"CreateMyDevice":             accessMember,
	"DeleteMyDevice":             accessMember,
	"TestMyDevice":               accessMember,
	"GetNotificationSettings":    accessMember,
	"UpdateNotificationSettings": accessMember,
	"SetInboxNotifications":      accessMember,
	"DeleteInboxNotifications":   accessMember,
	"GetReportSubscription":      accessMember,
	"SetReportSubscription":      accessMember,
	"SendReportSummary":          accessMember,
	"ListMySignatures":           accessMember,
	"SetMySignature":             accessMember,
	"DeleteMySignature":          accessMember,
	"ListMyAddresses":            accessMember,
	"ListMemberAddresses":        accessMember,
	"ApproveMemberAddress":       accessMember,
	"AddMyAddress":               accessMember,
	"VerifyMyAddress":            accessMember,
	"DeleteMyAddress":            accessMember,

	"CreateClientSession":      accessPublic,
	"GetClientChannel":         accessPublic,
	"CreatePageRating":         accessPublic,
	"ListClientDiscussions":    accessPublic,
	"GetClientDiscussion":      accessPublic,
	"ListClientMailingLists":   accessPublic,
	"CreateClientSubscription": accessPublic,

	"GetSharedAnalytics":         accessPublic,
	"UnlockSharedAnalytics":      accessPublic,
	"QuerySharedAnalytics":       accessPublic,
	"GetSharedAnalyticsRealtime": accessPublic,
	"GetClientStatusPage":        accessPublic,

	"GetClientHelp":               accessPublic,
	"SearchClientHelp":            accessPublic,
	"GetClientHelpCollection":     accessPublic,
	"GetClientHelpArticle":        accessPublic,
	"CreateClientHelpReaction":    accessPublic,
	"CreateClientHelpSearchClick": accessPublic,

	"GetClientRoadmap": accessPublic,

	"GetClientWhatsNew":      accessPublic,
	"GetClientWhatsNewEntry": accessPublic,

	"CreateClientDiscussion":       accessDiscussant,
	"CreateClientDiscussionPost":   accessDiscussant,
	"AcceptClientDiscussionAnswer": accessDiscussant,
	"ClearClientDiscussionAnswer":  accessDiscussant,
	"FollowClientDiscussion":       accessDiscussant,
	"UnfollowClientDiscussion":     accessDiscussant,
	"UpdateClientDiscussionPost":   accessDiscussant,
	"DeleteClientDiscussionPost":   accessDiscussant,
	"VoteClientDiscussionPost":     accessDiscussant,
	"UnvoteClientDiscussionPost":   accessDiscussant,
	"DeleteReaderToken":            accessDiscussant,

	"GetReaderAccount":            accessPerson,
	"UpdateReaderAccount":         accessPerson,
	"CreateReaderToken":           accessPerson,
	"ListReaderDiscussions":       accessPerson,
	"ListReaderFollowing":         accessPerson,
	"UnfollowReaderDiscussion":    accessPerson,
	"ListReaderNotifications":     accessPerson,
	"MarkReaderNotificationsRead": accessPerson,
	"GetClientSession":            accessContact,
	"DeleteClientSession":         accessContact,
	"ListClientConversations":     accessContact,
	"GetClientUnread":             accessContact,
	"CreateClientConversation":    accessContact,
	"GetClientConversation":       accessContact,
	"ListClientMessages":          accessContact,
	"CreateClientMessage":         accessContact,
	"MarkClientConversationRead":  accessContact,
	"SetClientTyping":             accessContact,
	"RateClientConversation":      accessContact,
	"SendClientTranscript":        accessContact,
	"UpdateClientContact":         accessContact,
	"SetClientContactEmail":       accessContact,
	"RegisterClientPushDevice":    accessContact,
	"DeleteClientPushDevice":      accessContact,
	"CreateClientFeedback":        accessContact,
	"DownloadClientAttachment":    accessContact,
	"ListClientSubscriptions":     accessContact,
	"SubscribeClient":             accessContact,
	"UnsubscribeClient":           accessContact,

	"UpdateMember": accessMember,
	"RemoveMember": accessMember,
	"CreateInvite": accessMember,
	"DeleteInvite": accessMember,
	"ListApiKeys":  accessMember,
	"CreateApiKey": accessMember,
	"UpdateApiKey": accessMember,
	"RevokeApiKey": accessMember,

	"DeleteWorkspace": accessMember,

	"UpdateAi":           accessMember,
	"SetAiConnection":    accessMember,
	"SetChannelAi":       accessMember,
	"RequestAiDraft":     accessMember,
	"SetAiRunVerdict":    accessMember,
	"DeleteAiConnection": accessMember,
	"TestAiConnection":   accessMember,
	"CreateAiQuestion":   accessMember,
	"UpdateAiQuestion":   accessMember,
	"DeleteAiQuestion":   accessMember,
	"GetAiQuestionRun":   accessMember,
	"RunAiQuestions":     accessMember,

	"GetSsoSettings":        accessMember,
	"UpdateSsoSettings":     accessMember,
	"SetSsoOidcProvider":    accessMember,
	"DeleteSsoOidcProvider": accessMember,
	"AddSsoDomain":          accessMember,
	"VerifySsoDomain":       accessMember,
	"DeleteSsoDomain":       accessMember,
	"UpdateSsoDomain":       accessMember,

	"GetOAuthRequest":     accessPerson,
	"ApproveOAuthRequest": accessPerson,
	"DenyOAuthRequest":    accessPerson,
	"ListOAuthGrants":     accessMember,
	"RevokeOAuthGrant":    accessMember,
}

type principal struct {
	personID         uuid.UUID
	sessionID        uuid.UUID
	keyID            uuid.UUID
	workspaceID      uuid.UUID
	memberID         uuid.UUID
	role             string
	scopes           []string
	limited          bool
	botsMaySend      bool
	broadcastsByKeys bool
	grantID          uuid.UUID
	// client is the OAuth client's name of any grant; via repeats it on what an assistant writes and
	// is empty for a member app, which writes as the member.
	client     string
	via        string
	mcpOnly    bool
	firstParty bool
	builtin    bool
	// draftsOnly is set for a grant approved to write drafts only: it never delivers.
	draftsOnly  bool
	ssoSettings *uuid.UUID
	// ssoWorkspace is set for a session made through a workspace's single sign-on: it acts only there.
	ssoWorkspace *uuid.UUID
	// rule is set when an automation rule acts: it sees every inbox and writes as the system.
	rule *oas.AutomationRuleRef
	// auto is set when automatic assignment acts: it sees every inbox and writes as the system.
	auto bool
	// ai is set when an inbox's AI agent acts: it sees every inbox and writes as a bot without a key.
	ai bool
	// mailbox is the personal mailbox whose own filter acts: the rule reads that mailbox.
	mailbox uuid.UUID
	// activeAt is the member's last_active_at as loaded with the principal.
	activeAt *time.Time
}

func (p principal) isKey() bool { return p.keyID != uuid.Nil() }

// isGrant reports an OAuth access token: the member, narrowed by the grant's scopes.
func (p principal) isGrant() bool { return p.grantID != uuid.Nil() }

func (p principal) scoped() bool { return p.isKey() || p.isGrant() }

// deliversAsBot reports callers whose outgoing messages follow the workspace's bots_may_send: keys,
// and tokens of every OAuth client but the operator's member apps, whatever resource they name.
func (p principal) deliversAsBot() bool {
	return p.isKey() || p.mcpOnly || (p.isGrant() && !p.firstParty)
}

// memberApp reports a member app's token for the whole API: it acts as its member, like a session. A
// grant narrowed before member apps refused that stays an assistant.
func (p principal) memberApp() bool {
	return p.isGrant() && p.firstParty && !p.mcpOnly && !p.draftsOnly && !p.limited
}

// present reports callers whose live connection counts the member as online for assignment: member
// sessions and the member apps, never keys or assistants.
func (p principal) present() bool { return !p.isKey() && (!p.isGrant() || p.firstParty) }

func (p principal) viaClient() *string {
	if p.via == "" {
		return nil
	}
	v := p.via
	return &v
}

// viewerID names the caller in inbox_viewers: the member, a key, or a grant limited to inboxes.
// Every inbox access check takes it; draft privacy and personal-mailbox rights stay with memberID.
func (p principal) viewerID() uuid.UUID {
	if p.isKey() {
		return p.keyID
	}
	if p.isGrant() && p.limited {
		return p.grantID
	}
	return p.memberID
}

// actorID is the member or key behind the call, for per-actor rate limits.
func (p principal) actorID() uuid.UUID {
	if p.isKey() {
		return p.keyID
	}
	return p.memberID
}

// creator names the caller on rows it creates, nil when nobody is behind the call: a grant's rows
// are its member's.
func (p principal) creator() *uuid.UUID {
	id := p.actorID()
	if id == uuid.Nil() {
		return nil
	}
	return &id
}

// sightCreator names whose created rows the caller sees outside its inboxes: a grant limited to
// inboxes sees only what those inboxes reach, though its rows carry its member.
func (p principal) sightCreator() *uuid.UUID {
	if p.isGrant() && p.limited {
		return nil
	}
	return p.creator()
}

type ctxKey int

const (
	principalKey ctxKey = iota
	requestKey
)

var (
	errUnauthenticated       = problem(http.StatusUnauthorized, "unauthenticated", "sign in or send a valid API key")
	errMemberSessionRequired = problem(http.StatusForbidden, "member_session_required", "this endpoint needs a member session, not an API key or OAuth token")
	errNotAMember            = problem(http.StatusForbidden, "not_a_member", "you are not a member of this workspace")
	errWorkspaceRequired     = problem(http.StatusBadRequest, "workspace_required", "you belong to several workspaces; name one in the Yuva-Workspace header")
	errWorkspaceMismatch     = problem(http.StatusForbidden, "workspace_mismatch", "the API key belongs to another workspace")
	errAPIKeyExpired         = problem(http.StatusUnauthorized, "api_key_expired", "the API key has expired")
	errForbidden             = problem(http.StatusForbidden, "forbidden", "your role does not allow this")
)

var workspaceQueryOperations = map[string]bool{"DownloadAttachment": true, "DownloadAnalyticsExport": true, "DownloadContactDataExport": true, "DownloadConversationExport": true, "DownloadCannedReplyFile": true, "DownloadMacroFile": true}

// workspaceFromQuery lets clients that cannot set headers (WebSocket, links) name the workspace
// with ?workspace_id=.
func workspaceFromQuery(r *http.Request) error {
	v := r.URL.Query().Get("workspace_id")
	if v == "" {
		return nil
	}
	if h := r.Header.Get(workspaceHeader); h != "" && h != v {
		return errValidation("workspace_id and Yuva-Workspace name different workspaces")
	}
	r.Header.Set(workspaceHeader, v)
	return nil
}

// unstoredOperations keep no answer for an Idempotency-Key: a try promises to store nothing, and a copy of a saved
// question would outlive the redaction of the message it came from.
var unstoredOperations = map[string]bool{"TryAi": true, "CreateAiQuestion": true, "UpdateAiQuestion": true}

func (s *Server) authenticate(next oas.StrictHandlerFunc, operationID string) oas.StrictHandlerFunc {
	return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
		ctx = context.WithValue(ctx, requestKey, r)
		if s.ai.Off && aiOperations[operationID] {
			return nil, errNotFound
		}
		kind := operationAccess[operationID]
		if kind == accessPublic {
			return next(ctx, w, r, request)
		}
		if kind == accessContact {
			token, _ := bearerToken(r)
			c, err := s.resolveContact(ctx, token)
			if err != nil {
				return nil, err
			}
			if replayed, err := s.claimIdempotency(ctx, w, r, c.workspaceID, callerContact, c.contactID); err != nil || replayed {
				return nil, err
			}
			telemetry.Workspace(ctx, c.workspaceID.String())
			return next(context.WithValue(ctx, contactKey, c), w, r, request)
		}
		if kind == accessDiscussant {
			token, _ := bearerToken(r)
			if token == "" {
				return nil, errContactUnauthenticated
			}
			d, err := s.resolveDiscussant(ctx, token)
			if err != nil {
				return nil, err
			}
			if operationID != "DeleteReaderToken" {
				if d.readerTokenID == nil && !d.identified {
					return nil, errSignInRequired
				}
				callerType, callerID := callerContact, d.contactID
				switch {
				case d.memberID != nil:
					callerType, callerID = callerMember, d.memberID
				case d.personID != nil:
					callerID = d.personID
				}
				if replayed, err := s.claimIdempotency(ctx, w, r, d.workspaceID, callerType, *callerID); err != nil || replayed {
					return nil, err
				}
			}
			return next(context.WithValue(ctx, discussantKey, d), w, r, request)
		}
		if workspaceQueryOperations[operationID] {
			if err := workspaceFromQuery(r); err != nil {
				return nil, err
			}
		}
		p, err := s.resolvePrincipal(ctx, r, kind)
		if err != nil {
			return nil, err
		}
		if p.isGrant() {
			if err := s.meterBearer(ctx, p); err != nil {
				return nil, err
			}
		}
		if p.scoped() {
			if err := keyMayCall(p, operationID); err != nil {
				return nil, err
			}
		}
		if kind != accessPerson {
			s.touchMember(ctx, p)
			callerType, callerID := callerMember, p.memberID
			switch {
			case p.isKey():
				callerType, callerID = callerAPIKey, p.keyID
			case p.isGrant() && !p.memberApp():
				callerType, callerID = callerOAuthGrant, p.grantID
			}
			if !unstoredOperations[operationID] {
				if replayed, err := s.claimIdempotency(ctx, w, r, p.workspaceID, callerType, callerID); err != nil || replayed {
					return nil, err
				}
			}
		}
		if p.workspaceID != (uuid.UUID{}) {
			telemetry.Workspace(ctx, p.workspaceID.String())
		}
		return next(context.WithValue(ctx, principalKey, p), w, r, request)
	}
}

func (s *Server) resolvePrincipal(ctx context.Context, r *http.Request, kind access) (principal, error) {
	now := s.now()
	var selected *uuid.UUID
	if h := strings.TrimSpace(r.Header.Get(workspaceHeader)); h != "" {
		id, err := uuid.Parse(h)
		if err != nil {
			return principal{}, errValidation("Yuva-Workspace must be a workspace id")
		}
		selected = &id
	}
	if token, ok := bearerToken(r); ok {
		return s.resolveBearer(ctx, token, kind, selected, false)
	}
	c, err := r.Cookie(sessionCookie)
	if err != nil || c.Value == "" {
		return principal{}, errUnauthenticated
	}
	sess, err := s.st.GetSessionByTokenHash(ctx, store.GetSessionByTokenHashParams{TokenHash: hashSecret(c.Value), ExpiresAt: now})
	if store.IsNotFound(err) {
		return principal{}, errUnauthenticated
	}
	if err != nil {
		return principal{}, err
	}
	if err := s.st.TouchSession(ctx, store.TouchSessionParams{Now: now, ID: sess.ID, StaleBefore: now.Add(-touchEvery)}); err != nil {
		return principal{}, err
	}
	p := principal{personID: sess.PersonID, sessionID: sess.ID, ssoSettings: sess.SsoSettingsID, ssoWorkspace: sess.SsoWorkspaceID}
	if kind == accessPerson {
		return p, nil
	}
	if selected == nil {
		selected = sess.SsoWorkspaceID
	}
	if err := p.ssoScope(selected); err != nil {
		return principal{}, err
	}
	if selected == nil {
		memberships, err := s.st.ListMemberships(ctx, sess.PersonID)
		if err != nil {
			return principal{}, err
		}
		switch len(memberships) {
		case 0:
			return principal{}, errNotAMember
		case 1:
			selected = &memberships[0].WorkspaceID
		default:
			return principal{}, errWorkspaceRequired
		}
	}
	m, err := s.st.GetMemberByPerson(ctx, store.GetMemberByPersonParams{WorkspaceID: *selected, PersonID: sess.PersonID})
	if store.IsNotFound(err) {
		return principal{}, errNotAMember
	}
	if err != nil {
		return principal{}, err
	}
	if err := s.ssoGate(ctx, m.WorkspaceID, sess.PersonID, m.Role, sess.SsoSettingsID); err != nil {
		return principal{}, err
	}
	p.workspaceID, p.memberID, p.role, p.activeAt = m.WorkspaceID, m.ID, m.Role, m.LastActiveAt
	return p, nil
}

// touchMember keeps when a member was last active, from member sessions and the member apps,
// writing only when the time loaded with the principal is older than activeEvery. A failure is
// logged: it never fails the request.
func (s *Server) touchMember(ctx context.Context, p principal) {
	if !p.present() || p.memberID == uuid.Nil() {
		return
	}
	now := s.now()
	if p.activeAt != nil && p.activeAt.After(now.Add(-activeEvery)) {
		return
	}
	if err := s.st.TouchMemberActivity(ctx, store.TouchMemberActivityParams{
		WorkspaceID: p.workspaceID, ID: p.memberID, Now: now, StaleBefore: now.Add(-activeEvery),
	}); err != nil {
		s.log.WarnContext(ctx, "member activity", slog.Any("error", err))
	}
}

// resolveBearer turns an API key or an OAuth access token into a principal. forMCP accepts
// tokens issued for the /mcp resource only.
func (s *Server) resolveBearer(ctx context.Context, token string, kind access, selected *uuid.UUID, forMCP bool) (principal, error) {
	now := s.now()
	if strings.HasPrefix(token, oauthAccessPrefix) {
		return s.resolveOAuthAccess(ctx, token, kind, selected, forMCP)
	}
	key, err := s.st.GetActiveAPIKeyByHash(ctx, hashSecret(token))
	if store.IsNotFound(err) {
		return principal{}, errUnauthenticated
	}
	if err != nil {
		return principal{}, err
	}
	if key.ExpiresAt != nil && !now.Before(*key.ExpiresAt) {
		return principal{}, errAPIKeyExpired
	}
	if kind != accessMemberOrKey {
		return principal{}, errMemberSessionRequired
	}
	if selected != nil && *selected != key.WorkspaceID {
		return principal{}, errWorkspaceMismatch
	}
	if err := s.st.TouchAPIKey(ctx, store.TouchAPIKeyParams{
		Now: now, WorkspaceID: key.WorkspaceID, ID: key.ID, StaleBefore: now.Add(-touchEvery),
	}); err != nil {
		return principal{}, err
	}
	return principal{
		keyID: key.ID, workspaceID: key.WorkspaceID, scopes: key.Scopes, limited: key.InboxLimited, botsMaySend: key.BotsMaySend,
		broadcastsByKeys: key.BroadcastsByKeys,
	}, nil
}

func principalFrom(ctx context.Context) principal {
	p, _ := ctx.Value(principalKey).(principal)
	return p
}

func requestFrom(ctx context.Context) *http.Request {
	r, _ := ctx.Value(requestKey).(*http.Request)
	return r
}

func requireManagerOrFullKey(p principal) error {
	if p.limited {
		return errForbidden
	}
	return requireManagerOrKey(p)
}

func requireManager(p principal) error {
	if p.isKey() {
		return errMemberSessionRequired
	}
	if p.role != roleOwner && p.role != roleAdmin {
		return errForbidden
	}
	return nil
}

func requireOwner(p principal) error {
	if p.isKey() {
		return errMemberSessionRequired
	}
	if p.role != roleOwner {
		return errForbidden
	}
	return nil
}

func bearerToken(r *http.Request) (string, bool) {
	h := r.Header.Get("Authorization")
	scheme, token, ok := strings.Cut(h, " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") {
		return "", false
	}
	token = strings.TrimSpace(token)
	return token, token != ""
}

var (
	errCrossSite       = problem(http.StatusForbidden, "origin_not_allowed", "requests with the session cookie must come from the panel's origin")
	errUnsupportedType = problem(http.StatusUnsupportedMediaType, "unsupported_media_type", "send the body as application/json or multipart/form-data")
)

// guardCookieWrites refuses state-changing /v1 requests that carry the session cookie unless the
// browser says they come from the panel's origin and the body has a type a plain form cannot send.
func (s *Server) guardCookieWrites(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/") || r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions {
			next.ServeHTTP(w, r)
			return
		}
		if _, bearer := bearerToken(r); bearer {
			next.ServeHTTP(w, r)
			return
		}
		if c, err := r.Cookie(sessionCookie); err != nil || c.Value == "" {
			next.ServeHTTP(w, r)
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" {
			if !s.originAllowed(origin) {
				writeProblem(w, errCrossSite)
				return
			}
		} else if r.Header.Get("Sec-Fetch-Site") != "same-origin" {
			writeProblem(w, errCrossSite)
			return
		}
		if r.ContentLength != 0 {
			mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if mt != "application/json" && mt != "multipart/form-data" {
				writeProblem(w, errUnsupportedType)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) trusted(v string) bool {
	a, err := netip.ParseAddr(v)
	if err != nil {
		return false
	}
	a = a.Unmap()
	for _, p := range s.auth.TrustedProxies {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

func peerAddr(r *http.Request) string {
	peer, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return peer
}

// clientIP is the TCP peer, or with a client IP header the rightmost address in it that is not
// one of the trusted proxies: proxies append to X-Forwarded-For, so everything left of the hop
// our own proxy added is whatever the client sent. With trusted proxies configured, the header
// counts only when the peer is one of them.
func (s *Server) clientIP(r *http.Request) string {
	peer := peerAddr(r)
	if s.auth.ClientIPHeader == "" || (len(s.auth.TrustedProxies) > 0 && !s.trusted(peer)) {
		return peer
	}
	var hops []string
	for _, v := range r.Header.Values(s.auth.ClientIPHeader) {
		for h := range strings.SplitSeq(v, ",") {
			if h = strings.TrimSpace(h); h != "" {
				hops = append(hops, h)
			}
		}
	}
	if len(hops) == 0 {
		return peer
	}
	for i := len(hops) - 1; i > 0; i-- {
		if !s.trusted(hops[i]) {
			return hops[i]
		}
	}
	return hops[0]
}

func randomToken(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func hashSecret(secret string) []byte {
	sum := sha256.Sum256([]byte(secret))
	return sum[:]
}

func (s *Server) sessionCookie(value string, maxAge int) string {
	c := http.Cookie{
		Name:     sessionCookie,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   s.auth.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	}
	return c.String()
}

func (s *Server) startSession(ctx context.Context, q *store.Queries, personID uuid.UUID, method string, sso *store.SsoSetting) (string, error) {
	now := s.now()
	token := randomToken(32)
	arg := store.CreateSessionParams{
		ID:        newID(),
		PersonID:  personID,
		TokenHash: hashSecret(token),
		Method:    method,
		CreatedAt: now,
		ExpiresAt: now.Add(sessionTTL),
	}
	if sso != nil {
		arg.SsoWorkspaceID, arg.SsoSettingsID = &sso.WorkspaceID, &sso.ID
	}
	if r := requestFrom(ctx); r != nil {
		arg.UserAgent = optional(truncateRunes(strings.TrimSpace(strings.ToValidUTF8(r.UserAgent(), "\uFFFD")), maxUserAgent))
	}
	if err := q.CreateSession(ctx, arg); err != nil {
		return "", err
	}
	return s.sessionCookie(token, int(sessionTTL/time.Second)), nil
}
