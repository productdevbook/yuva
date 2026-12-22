package api

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	contactSessionTTL    = 7 * 24 * time.Hour
	contactTokenPrefix   = "yuva_cs_"
	clientPrefix         = "/client/v1/"
	wsProtocol           = "yuva"
	wsTokenProtocolStart = "yuva.token."
)

var (
	errContactUnauthenticated = problem(http.StatusUnauthorized, "unauthenticated", "start a contact session and send its token")
	errContactBlocked         = problem(http.StatusForbidden, "contact_blocked", "this contact may not chat")
)

type contactPrincipal struct {
	workspaceID uuid.UUID
	inboxID     uuid.UUID
	channelID   uuid.UUID
	contactID   uuid.UUID
	sessionID   uuid.UUID
	firstEvent  int64
	identified  bool
	expiresAt   time.Time
	kind        string
	chat        store.ChatChannel
	attach      attachLimits
	clientInfo  []byte
	ownInfo     bool
	// aiFlooded: too many messages came from the visitor's network for the AI agent to answer this one.
	aiFlooded bool
}

const (
	contactKey ctxKey = iota + 100
	originKey
)

func contactFrom(ctx context.Context) contactPrincipal {
	c, _ := ctx.Value(contactKey).(contactPrincipal)
	return c
}

func originFrom(ctx context.Context) string {
	o, _ := ctx.Value(originKey).(string)
	return o
}

// clientCORS answers preflights for /client/v1 and refuses browsers from origins that no chat
// channel allows. Whether the origin is allowed for the channel in question is checked once the
// channel is known (from the public key or the session); requests without an Origin, which native
// apps send, pass here and are refused later unless the channel is an app channel or the browser
// says the request is same-origin, which counts as the server's own origin. Refusals carry
// Access-Control-Allow-Origin so the widget can read them and hide itself.
func (s *Server) clientCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, clientPrefix) {
			next.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, analyticsPrefix) {
			s.analyticsCORS(w, r, next)
			return
		}
		if strings.HasPrefix(r.URL.Path, clientStatusPrefix) {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			if r.Method == http.MethodOptions {
				w.Header().Set("Access-Control-Allow-Methods", "GET")
				w.Header().Set("Access-Control-Max-Age", "600")
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
			return
		}
		raw := r.Header.Get("Origin")
		if raw == "" {
			if r.Header.Get("Sec-Fetch-Site") == "same-origin" {
				r = r.WithContext(context.WithValue(r.Context(), originKey, s.ownOrigin()))
			}
			next.ServeHTTP(w, r)
			return
		}
		origin, ok := normalizeOrigin(raw)
		known := ok && s.ownsOrigin(origin)
		if ok && !known {
			var err error
			if known, err = s.st.AnyChatChannelAllowsOrigin(r.Context(), origin); err == nil && !known {
				known = s.ownDomainOrigin(r.Context(), uuid.Nil(), origin)
			}
			if err != nil {
				s.log.ErrorContext(r.Context(), "origin check", "error", err)
				writeProblem(w, errInternal)
				return
			}
		}
		w.Header().Add("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Origin", raw)
		w.Header().Set("Access-Control-Expose-Headers", "Retry-After")
		if !known {
			s.sawRefusedKey(r.URL.Path, raw)
			writeProblem(w, errOriginRefused)
			return
		}
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), originKey, origin)))
	})
}

// ownOrigin is YUVA_PUBLIC_URL's origin, which every chat channel allows so the panel can show a
// live widget.
func (s *Server) ownOrigin() string {
	u, err := url.Parse(s.auth.PublicURL)
	if err != nil {
		return ""
	}
	o, _ := normalizeOrigin(u.Scheme + "://" + u.Host)
	return o
}

// ownsOrigin tells the server's own origin, and the help origin when help pages are served from
// another host, whose embedded chat every chat channel allows.
func (s *Server) ownsOrigin(origin string) bool {
	if origin == "" {
		return false
	}
	if origin == s.ownOrigin() {
		return true
	}
	return !s.help.Off && s.help.URL != "" && origin == originOf(s.help.URL)
}

// originAllowedFor checks a chat channel's origins; app channels serve native apps, which send no
// Origin, so their keys are not tied to origins.
func (s *Server) originAllowedFor(ctx context.Context, ws uuid.UUID, origin, kind string, allowed []string) bool {
	if kind == string(oas.ChannelKindApp) {
		return true
	}
	return origin != "" && (s.ownsOrigin(origin) || slices.Contains(allowed, origin) || s.ownDomainOrigin(ctx, ws, origin))
}

func sessionChat(ch store.GetSessionChannelRow) store.ChatChannel {
	return store.ChatChannel{
		WorkspaceID: ch.WorkspaceID, ChannelID: ch.ChannelID, PublicKey: ch.PublicKey, AllowedOrigins: ch.AllowedOrigins,
		AllowAnonymous: ch.AllowAnonymous, AskEmailOffline: ch.AskEmailOffline, Greeting: ch.Greeting,
		LauncherPosition: ch.LauncherPosition, LauncherColor: ch.LauncherColor, Platforms: ch.Platforms, Discussions: ch.Discussions, AnnounceUpdates: ch.AnnounceUpdates,
		ReplyPreview: ch.ReplyPreview, ReplySound: ch.ReplySound, Transcript: ch.Transcript,
		PreChatName: ch.PreChatName, PreChatEmail: ch.PreChatEmail, PreChatTiming: ch.PreChatTiming,
		GreetingTranslations: ch.GreetingTranslations,
	}
}

func (s *Server) resolveContact(ctx context.Context, token string) (contactPrincipal, error) {
	if token == "" {
		return contactPrincipal{}, errContactUnauthenticated
	}
	now := s.now()
	sess, err := s.st.GetContactSessionByTokenHash(ctx, store.GetContactSessionByTokenHashParams{TokenHash: hashSecret(token), ExpiresAt: now})
	if store.IsNotFound(err) {
		return contactPrincipal{}, errContactUnauthenticated
	}
	if err != nil {
		return contactPrincipal{}, err
	}
	ch, err := s.st.GetSessionChannel(ctx, store.GetSessionChannelParams{WorkspaceID: sess.WorkspaceID, ChannelID: sess.ChannelID})
	if store.IsNotFound(err) {
		return contactPrincipal{}, errContactUnauthenticated
	}
	if err != nil {
		return contactPrincipal{}, err
	}
	chat := sessionChat(ch)
	if !s.originAllowedFor(ctx, ch.WorkspaceID, originFrom(ctx), ch.Kind, chat.AllowedOrigins) {
		return contactPrincipal{}, errOriginRefused
	}
	if sess.ContactBlocked {
		return contactPrincipal{}, errContactBlocked
	}
	expires := sess.ExpiresAt
	if sess.LastSeenAt.Before(now.Add(-touchEvery)) {
		expires = now.Add(contactSessionTTL)
		if err := s.st.TouchContactSession(ctx, store.TouchContactSessionParams{
			Now: now, ExpiresAt: expires, WorkspaceID: sess.WorkspaceID, ID: sess.ID, StaleBefore: now.Add(-touchEvery),
		}); err != nil {
			return contactPrincipal{}, err
		}
	}
	return contactPrincipal{
		workspaceID: sess.WorkspaceID, inboxID: sess.InboxID, channelID: sess.ChannelID, contactID: sess.ContactID,
		sessionID: sess.ID, firstEvent: sess.FirstEventID, identified: sess.Identified, expiresAt: expires, kind: ch.Kind, chat: chat,
		attach: s.effectiveLimits(ch.AttachmentMaxBytes, ch.AttachmentTypes), clientInfo: sess.ClientInfo,
	}, nil
}

// websocketToken reads the session token from a `yuva.token.<token>` subprotocol, since browsers cannot set headers on a WebSocket.
func websocketToken(r *http.Request) string {
	for _, h := range r.Header.Values("Sec-WebSocket-Protocol") {
		for _, p := range strings.Split(h, ",") {
			if t, ok := strings.CutPrefix(strings.TrimSpace(p), wsTokenProtocolStart); ok {
				return t
			}
		}
	}
	return ""
}
