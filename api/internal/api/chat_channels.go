package api

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	chatKeyPrefix     = "yuva_pk_"
	maxAllowedOrigins = 20
)

var (
	errChatRequired   = errValidation("a chat channel needs chat settings with at least one allowed origin")
	errChatNotAllowed = errValidation("chat settings are only for chat channels")
	errAppNotAllowed  = errValidation("app settings are only for app channels")
	errNotChat        = errValidation("only chat and app channels have a public key")
)

var allPlatforms = []string{string(oas.Ios), string(oas.Android)}

func hasPublicKey(kind string) bool {
	return kind == string(oas.ChannelKindChat) || kind == string(oas.ChannelKindApp)
}

func newChatKey() string { return chatKeyPrefix + randomToken(18) }

// normalizeOrigin returns the origin as browsers send it: lowercase scheme and host, no default
// port, no path.
func normalizeOrigin(v string) (string, bool) {
	u, err := url.Parse(strings.TrimSpace(v))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil ||
		(u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.Opaque != "" {
		return "", false
	}
	scheme, host, port := strings.ToLower(u.Scheme), strings.ToLower(u.Hostname()), u.Port()
	if (scheme == "https" && port == "443") || (scheme == "http" && port == "80") {
		port = ""
	}
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	out := scheme + "://" + host
	if port != "" {
		out += ":" + port
	}
	return out, len(out) <= 300
}

func chatChannelBody(c store.ChatChannel) *oas.ChatChannel {
	out := &oas.ChatChannel{
		PublicKey: c.PublicKey, AllowAnonymous: c.AllowAnonymous, AskEmailOffline: c.AskEmailOffline,
		Greeting: c.Greeting, AllowedOrigins: make([]oas.Origin, len(c.AllowedOrigins)),
		Launcher: oas.ChatLauncher{Color: c.LauncherColor}, Discussions: oas.DiscussionMode(c.Discussions), AnnounceUpdates: c.AnnounceUpdates,
		ReplyPreview: c.ReplyPreview, ReplySound: c.ReplySound, Transcript: c.Transcript, PreChat: preChatBody(c),
		GreetingTranslations: languageTexts(c.GreetingTranslations),
	}
	for i, o := range c.AllowedOrigins {
		out.AllowedOrigins[i] = oas.Origin(o)
	}
	if c.LauncherPosition != nil {
		p := oas.ChatLauncherPosition(*c.LauncherPosition)
		out.Launcher.Position = &p
	}
	return out
}

func preChatBody(c store.ChatChannel) oas.ChatPreChat {
	return oas.ChatPreChat{Name: oas.ChatPreChatField(c.PreChatName), Email: oas.ChatPreChatField(c.PreChatEmail), Timing: oas.ChatPreChatTiming(c.PreChatTiming)}
}

func setPreChat(out *store.SaveChatChannelParams, in oas.ChatPreChat) error {
	if !in.Name.Valid() {
		return errValidation("chat.pre_chat.name must be off, optional or required")
	}
	if !in.Email.Valid() {
		return errValidation("chat.pre_chat.email must be off, optional or required")
	}
	if !in.Timing.Valid() {
		return errValidation("chat.pre_chat.timing must be before_first_message or after_first_message")
	}
	out.PreChatName, out.PreChatEmail, out.PreChatTiming = string(in.Name), string(in.Email), string(in.Timing)
	return nil
}

func appChannelBody(c store.ChatChannel) *oas.AppChannel {
	out := &oas.AppChannel{PublicKey: c.PublicKey, AllowAnonymous: c.AllowAnonymous, AskEmailOffline: c.AskEmailOffline, Platforms: make([]oas.AppPlatform, len(c.Platforms))}
	for i, p := range c.Platforms {
		out.Platforms[i] = oas.AppPlatform(p)
	}
	return out
}

func appChannelParams(workspaceID, channelID uuid.UUID, in *oas.AppChannelInput, cur *store.ChatChannel) (store.SaveChatChannelParams, error) {
	out := store.SaveChatChannelParams{
		WorkspaceID: workspaceID, ChannelID: channelID, AskEmailOffline: true, AllowedOrigins: []string{}, Platforms: allPlatforms,
		Discussions: string(oas.DiscussionModeOff), GreetingTranslations: []byte("{}"),
		PreChatName: string(oas.PreChatOff), PreChatEmail: string(oas.PreChatOff), PreChatTiming: string(oas.PreChatBeforeFirstMessage),
	}
	if cur != nil {
		out.PublicKey, out.AllowAnonymous, out.AskEmailOffline = cur.PublicKey, cur.AllowAnonymous, cur.AskEmailOffline
		if len(cur.Platforms) > 0 {
			out.Platforms = cur.Platforms
		}
	} else {
		out.PublicKey = newChatKey()
	}
	if in == nil {
		return out, nil
	}
	if in.AllowAnonymous != nil {
		out.AllowAnonymous = *in.AllowAnonymous
	}
	if in.AskEmailOffline != nil {
		out.AskEmailOffline = *in.AskEmailOffline
	}
	if in.Platforms != nil {
		if len(*in.Platforms) == 0 {
			return out, errValidation("app.platforms must name ios, android or both")
		}
		out.Platforms = nil
		for _, p := range allPlatforms {
			for _, q := range *in.Platforms {
				if !q.Valid() {
					return out, errValidation("app.platforms must name ios, android or both")
				}
				if string(q) == p {
					out.Platforms = append(out.Platforms, p)
					break
				}
			}
		}
	}
	return out, nil
}

func chatChannelParams(workspaceID, channelID uuid.UUID, in *oas.ChatChannelInput, cur *store.ChatChannel) (store.SaveChatChannelParams, error) {
	out := store.SaveChatChannelParams{
		WorkspaceID: workspaceID, ChannelID: channelID, AskEmailOffline: true, Platforms: []string{},
		Discussions: string(oas.DiscussionModeModerated), ReplyPreview: true, Transcript: true,
		PreChatName: string(oas.PreChatOff), PreChatEmail: string(oas.PreChatOff), PreChatTiming: string(oas.PreChatBeforeFirstMessage),
	}
	if cur != nil {
		out.PublicKey = cur.PublicKey
		if cur.Discussions != "" {
			out.Discussions = cur.Discussions
		}
		out.AnnounceUpdates, out.ReplyPreview, out.ReplySound = cur.AnnounceUpdates, cur.ReplyPreview, cur.ReplySound
		out.Transcript = cur.Transcript
		out.PreChatName, out.PreChatEmail, out.PreChatTiming = cur.PreChatName, cur.PreChatEmail, cur.PreChatTiming
	} else {
		out.PublicKey = newChatKey()
	}
	if len(in.AllowedOrigins) == 0 || len(in.AllowedOrigins) > maxAllowedOrigins {
		return out, errValidation("chat.allowed_origins must list 1 to 20 origins")
	}
	seen := map[string]bool{}
	for _, o := range in.AllowedOrigins {
		n, ok := normalizeOrigin(string(o))
		if !ok {
			return out, errValidation("chat.allowed_origins must be origins such as https://www.example.com, without a path")
		}
		if !seen[n] {
			seen[n] = true
			out.AllowedOrigins = append(out.AllowedOrigins, n)
		}
	}
	if in.AllowAnonymous != nil {
		out.AllowAnonymous = *in.AllowAnonymous
	}
	if in.Discussions != nil {
		if !in.Discussions.Valid() {
			return out, errValidation("chat.discussions must be off, moderated or open")
		}
		out.Discussions = string(*in.Discussions)
	}
	if in.AskEmailOffline != nil {
		out.AskEmailOffline = *in.AskEmailOffline
	}
	if in.AnnounceUpdates != nil {
		out.AnnounceUpdates = *in.AnnounceUpdates
	}
	if in.ReplyPreview != nil {
		out.ReplyPreview = *in.ReplyPreview
	}
	if in.ReplySound != nil {
		out.ReplySound = *in.ReplySound
	}
	if in.Transcript != nil {
		out.Transcript = *in.Transcript
	}
	if in.PreChat != nil {
		if err := setPreChat(&out, *in.PreChat); err != nil {
			return out, err
		}
	}
	if in.Greeting != nil {
		g, err := trimmed(*in.Greeting, 0, 500, "chat.greeting")
		if err != nil {
			return out, err
		}
		out.Greeting = g
	}
	var translations map[string]string
	if in.GreetingTranslations != nil {
		translations = *in.GreetingTranslations
	} else if cur != nil {
		translations = languageTexts(cur.GreetingTranslations)
	}
	texts, err := greetingTranslations("chat", out.Greeting, translations)
	if err != nil {
		return out, err
	}
	out.GreetingTranslations = mustJSON(texts)
	if l := in.Launcher; l != nil {
		if l.Position != nil {
			if !l.Position.Valid() {
				return out, errValidation("chat.launcher.position must be right or left")
			}
			p := string(*l.Position)
			out.LauncherPosition = &p
		}
		if l.Color != nil {
			if !colorPattern.MatchString(*l.Color) {
				return out, errValidation("chat.launcher.color must be #rrggbb")
			}
			c := strings.ToLower(*l.Color)
			out.LauncherColor = &c
		}
	}
	return out, nil
}

func chatChannelsByID(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]store.ChatChannel, error) {
	rows, err := q.ListChatChannels(ctx, store.ListChatChannelsParams{WorkspaceID: workspaceID, ChannelIds: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]store.ChatChannel, len(rows))
	for _, r := range rows {
		out[r.ChannelID] = r
	}
	return out, nil
}

func (s *Server) RotateChannelPublicKey(ctx context.Context, req oas.RotateChannelPublicKeyRequestObject) (oas.RotateChannelPublicKeyResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.requireChannelManager(ctx, p, uuid.Nil(), req.ChannelId); err != nil {
		return nil, err
	}
	c, err := s.visibleChannel(ctx, p, req.ChannelId)
	if err != nil {
		return nil, err
	}
	if !hasPublicKey(c.Kind) {
		return nil, errNotChat
	}
	var chat store.ChatChannel
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		var err error
		if chat, err = q.SetChatChannelKey(ctx, store.SetChatChannelKeyParams{WorkspaceID: p.workspaceID, ChannelID: c.ID, PublicKey: newChatKey()}); err != nil {
			return err
		}
		return s.audit(ctx, q, p, oas.AuditChannelKeyRotated, oas.AuditTargetChannel, c.ID, nil)
	})
	if store.IsNotFound(err) {
		return nil, errNotChat
	}
	if err != nil {
		return nil, err
	}
	out := s.channelBody(c, nil, &chat, nil)
	if err := fillApp(ctx, s.st.Queries, p.workspaceID, &out); err != nil {
		return nil, err
	}
	return oas.RotateChannelPublicKey200JSONResponse(out), nil
}

var errOriginRefused = problem(http.StatusForbidden, "origin_not_allowed", "this origin may not use the channel")
