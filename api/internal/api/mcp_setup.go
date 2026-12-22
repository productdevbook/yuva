package api

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"uuid"

	"golang.org/x/text/unicode/norm"

	"github.com/productdevbook/yuva/api/internal/oas"
)

const docsBaseURL = "https://github.com/productdevbook/yuva/blob/main/docs"

var (
	errNotManager    = problem(http.StatusForbidden, "forbidden", "only owners and admins set up inboxes and channels")
	errNotChatTool   = errValidation("this tool changes chat channels only; list_channels shows each channel's kind")
	releasePattern   = regexp.MustCompile(`^\d+\.\d+\.\d+$`)
	snippetFramework = []any{"html", "react", "nextjs", "nuxt", "vue", "astro", "shadcn", "docs-html", "docs-nuxt", "docs-react",
		"subscribe-html", "subscribe-react", "subscribe-nuxt", "subscribe-shadcn"}
)

func mayManage(p principal) bool { return requireManagerOrKey(p) == nil }

// slugify makes an inbox slug from a name the way the panel does.
func slugify(s string) string {
	s = strings.ReplaceAll(strings.ToLowerSpecial(unicode.TurkishCase, s), "ı", "i")
	var b strings.Builder
	dash := false
	for _, r := range norm.NFKD.String(s) {
		switch {
		case r >= 'a' && r <= 'z' || r >= '0' && r <= '9':
			if dash && b.Len() > 0 {
				b.WriteByte('-')
			}
			dash = false
			b.WriteRune(r)
		case unicode.Is(unicode.Mn, r):
		default:
			dash = true
		}
	}
	out := b.String()
	if len(out) > 60 {
		out = strings.TrimRight(out[:60], "-")
	}
	return out
}

type mcpChannel struct {
	ID                uuid.UUID         `json:"id"`
	InboxID           uuid.UUID         `json:"inbox_id"`
	Kind              string            `json:"kind" jsonschema:"email, chat (web widget and documentation pages), app (mobile SDKs) or api"`
	Name              string            `json:"name"`
	PublicKey         string            `json:"public_key,omitempty" jsonschema:"the chat or app channel's key for the widget and the SDKs; not a secret"`
	AllowedOrigins    []string          `json:"allowed_origins,omitempty" jsonschema:"the only origins whose pages may use a chat channel"`
	AllowAnonymous    *bool             `json:"allow_anonymous,omitempty" jsonschema:"visitors without an identity token may chat"`
	AskEmailOffline   *bool             `json:"ask_email_offline,omitempty" jsonschema:"an app channel asks signed-out users for an e-mail address when nobody is available"`
	Discussions       string            `json:"discussions,omitempty" jsonschema:"off, moderated or open: discussions on documentation pages"`
	Greeting          string            `json:"greeting,omitempty" jsonschema:"shown before the first message; the inbox's greeting when empty"`
	Greetings         map[string]string `json:"greeting_translations,omitempty" jsonschema:"the channel's greeting by language tag; other languages see greeting"`
	ReplyPreview      *bool             `json:"reply_preview,omitempty" jsonschema:"the closed chat widget may preview a new reply"`
	ReplySound        *bool             `json:"reply_sound,omitempty" jsonschema:"the chat widget may play a sound for a new reply"`
	Transcript        *bool             `json:"transcript,omitempty" jsonschema:"visitors may have a copy of their conversation e-mailed to their verified address"`
	PreChat           *mcpPreChat       `json:"pre_chat,omitempty" jsonschema:"what the chat widget asks anonymous visitors for, and when"`
	Platforms         []string          `json:"platforms,omitempty" jsonschema:"ios and android, for an app channel"`
	Updates           *oas.AppUpdates   `json:"updates,omitempty" jsonschema:"an app channel's update prompt, the versions in the stores and the minimum versions"`
	EmailAddress      string            `json:"email_address,omitempty" jsonschema:"the address an e-mail channel receives mail at"`
	FromAddress       string            `json:"from_address,omitempty" jsonschema:"the address replies are sent from, when it differs"`
	ForwardingAddress string            `json:"forwarding_address,omitempty" jsonschema:"an e-mail channel's second address: the mailbox forwards its mail here, keeping a copy, so it reaches Yuva"`
	CreatedAt         time.Time         `json:"created_at"`
}

type mcpPreChat struct {
	Name   string `json:"name" jsonschema:"ask for a name: off, optional or required"`
	Email  string `json:"email" jsonschema:"ask for an e-mail address: off, optional or required"`
	Timing string `json:"timing" jsonschema:"ask before the first message or under it"`
}

func (in *mcpPreChat) input() *oas.ChatPreChat {
	if in == nil {
		return nil
	}
	return &oas.ChatPreChat{Name: oas.ChatPreChatField(in.Name), Email: oas.ChatPreChatField(in.Email), Timing: oas.ChatPreChatTiming(in.Timing)}
}

func greetingsInput(in map[string]string) *oas.GreetingTranslations {
	if in == nil {
		return nil
	}
	return new(oas.GreetingTranslations(in))
}

func channelOut(ch oas.Channel) mcpChannel {
	out := mcpChannel{ID: ch.Id, InboxID: ch.InboxId, Kind: string(ch.Kind), Name: ch.Name, CreatedAt: ch.CreatedAt}
	if c := ch.Chat; c != nil {
		out.PublicKey, out.Discussions, out.Greeting = c.PublicKey, string(c.Discussions), c.Greeting
		out.AllowAnonymous, out.ReplyPreview, out.ReplySound = &c.AllowAnonymous, &c.ReplyPreview, &c.ReplySound
		out.Transcript = &c.Transcript
		out.Greetings = c.GreetingTranslations
		out.PreChat = &mcpPreChat{Name: string(c.PreChat.Name), Email: string(c.PreChat.Email), Timing: string(c.PreChat.Timing)}
		out.AllowedOrigins = make([]string, len(c.AllowedOrigins))
		for i, o := range c.AllowedOrigins {
			out.AllowedOrigins[i] = string(o)
		}
	}
	if a := ch.App; a != nil {
		out.PublicKey = a.PublicKey
		out.AllowAnonymous, out.AskEmailOffline = &a.AllowAnonymous, &a.AskEmailOffline
		for _, p := range a.Platforms {
			out.Platforms = append(out.Platforms, string(p))
		}
		out.Updates = &a.Updates
	}
	if e := ch.Email; e != nil {
		out.EmailAddress = string(e.Address)
		if e.FromAddress != nil {
			out.FromAddress = string(*e.FromAddress)
		}
		out.ForwardingAddress = deref(ch.ForwardingAddress)
	}
	return out
}

type inboxIDIn struct {
	InboxID uuid.UUID `json:"inbox_id"`
}

type createInboxIn struct {
	Name                 string `json:"name" jsonschema:"the product or site the inbox serves, shown to members and contacts"`
	Slug                 string `json:"slug,omitempty" jsonschema:"lowercase letters, digits and single dashes; made from the name when empty"`
	Locale               string `json:"locale" jsonschema:"the inbox's language, used for the widget and e-mails"`
	Timezone             string `json:"timezone,omitempty" jsonschema:"an IANA time zone such as Europe/Istanbul; UTC when empty"`
	Mode                 string `json:"mode" jsonschema:"live shows who is available, typing and read receipts; async shows the expected reply time"`
	ExpectedReplyMinutes int32  `json:"expected_reply_minutes,omitempty" jsonschema:"shown to contacts in async mode, 1 to 43200"`
	Purpose              string `json:"purpose,omitempty" jsonschema:"support (the default) or mail; a mail inbox takes only e-mail channels and stays out of support reports, ratings, SLA and auto-assignment"`
}

type createChatChannelIn struct {
	InboxID        uuid.UUID         `json:"inbox_id"`
	Name           string            `json:"name" jsonschema:"shown to members, such as the site's host"`
	Origins        []string          `json:"origins" jsonschema:"1 to 20 origins of the site, such as https://www.example.com, without a path; add the dev server too, such as http://localhost:3000"`
	AllowAnonymous *bool             `json:"allow_anonymous,omitempty" jsonschema:"visitors without an identity token may chat; true when absent"`
	Discussions    string            `json:"discussions,omitempty" jsonschema:"discussions on documentation pages; off when absent, moderated for a docs site"`
	Greeting       string            `json:"greeting,omitempty" jsonschema:"shown before the first message; the inbox's greeting when empty"`
	Greetings      map[string]string `json:"greeting_translations,omitempty" jsonschema:"the greeting by language tag such as tr or pt-BR, at most 50 of up to 500 characters each; needs greeting, which every other language sees"`
	ReplyPreview   *bool             `json:"reply_preview,omitempty" jsonschema:"the closed widget may preview a new reply; true when absent"`
	ReplySound     *bool             `json:"reply_sound,omitempty" jsonschema:"the widget may play a sound for a new reply; false when absent"`
	Transcript     *bool             `json:"transcript,omitempty" jsonschema:"visitors may have a copy of their conversation e-mailed to their verified address; true when absent"`
	PreChat        *mcpPreChat       `json:"pre_chat,omitempty" jsonschema:"ask anonymous visitors for a name and an e-mail address; nothing is asked when absent"`
}

type updateChatChannelIn struct {
	ChannelID      uuid.UUID         `json:"channel_id"`
	AddOrigins     []string          `json:"add_origins,omitempty" jsonschema:"origins to allow, such as https://www.example.com, without a path"`
	RemoveOrigins  []string          `json:"remove_origins,omitempty" jsonschema:"origins to stop allowing; at least one origin must stay"`
	AllowAnonymous *bool             `json:"allow_anonymous,omitempty" jsonschema:"visitors without an identity token may chat"`
	Discussions    string            `json:"discussions,omitempty" jsonschema:"discussions on documentation pages"`
	Greeting       *string           `json:"greeting,omitempty" jsonschema:"the new greeting; an empty string uses the inbox's greeting"`
	Greetings      map[string]string `json:"greeting_translations,omitempty" jsonschema:"the greeting by language tag such as tr or pt-BR, at most 50 of up to 500 characters each; replaces all languages, and {} removes them, which an empty greeting needs"`
	ReplyPreview   *bool             `json:"reply_preview,omitempty" jsonschema:"the closed widget may preview a new reply"`
	ReplySound     *bool             `json:"reply_sound,omitempty" jsonschema:"the widget may play a sound for a new reply"`
	Transcript     *bool             `json:"transcript,omitempty" jsonschema:"visitors may have a copy of their conversation e-mailed to their verified address"`
	PreChat        *mcpPreChat       `json:"pre_chat,omitempty" jsonschema:"ask anonymous visitors for a name and an e-mail address; both off asks nothing"`
}

type mcpProactiveMessage struct {
	ID                uuid.UUID         `json:"id"`
	Name              string            `json:"name" jsonschema:"for the team only"`
	Text              string            `json:"text" jsonschema:"what visitors see"`
	Translations      map[string]string `json:"translations,omitempty" jsonschema:"the text by language tag; other languages see text"`
	URLPatterns       []string          `json:"url_patterns" jsonschema:"the paths it is for; * matches any characters"`
	DelaySeconds      int32             `json:"delay_seconds" jsonschema:"how long a visitor sees a matching page before it shows"`
	BusinessHoursOnly bool              `json:"business_hours_only"`
	Enabled           bool              `json:"enabled"`
	Position          int32             `json:"position" jsonschema:"the lowest comes first when several match a page"`
	Revision          int32             `json:"revision" jsonschema:"rises when the text, translations or patterns change"`
	Conversations     int64             `json:"conversations" jsonschema:"conversations it started, without those in the trash"`
	CreatedAt         time.Time         `json:"created_at"`
	UpdatedAt         time.Time         `json:"updated_at"`
}

func proactiveOut(m oas.ProactiveMessage) mcpProactiveMessage {
	return mcpProactiveMessage{
		ID: m.Id, Name: m.Name, Text: m.Text, Translations: m.Translations, URLPatterns: m.UrlPatterns, DelaySeconds: m.DelaySeconds,
		BusinessHoursOnly: m.BusinessHoursOnly, Enabled: m.Enabled, Position: m.Position, Revision: m.Revision,
		Conversations: m.Conversations, CreatedAt: m.CreatedAt, UpdatedAt: m.UpdatedAt,
	}
}

type chatChannelIDIn struct {
	ChannelID uuid.UUID `json:"channel_id" jsonschema:"a chat channel from list_channels"`
}

type createProactiveMessageIn struct {
	ChannelID         uuid.UUID         `json:"channel_id" jsonschema:"a chat channel from list_channels"`
	Name              string            `json:"name" jsonschema:"for the team only, 1 to 80 characters"`
	Text              string            `json:"text" jsonschema:"what visitors see, 1 to 500 characters of plain text"`
	Translations      map[string]string `json:"translations,omitempty" jsonschema:"the text by language tag such as tr or pt-BR, at most 50 of up to 500 characters each; every other language sees text"`
	URLPatterns       []string          `json:"url_patterns" jsonschema:"1 to 10 paths such as /pricing or /billing/*; * matches any characters, and query and fragment are not compared"`
	DelaySeconds      *int32            `json:"delay_seconds,omitempty" jsonschema:"how long a visitor sees a matching page before it shows, 0 to 3600; 0 when absent"`
	BusinessHoursOnly *bool             `json:"business_hours_only,omitempty" jsonschema:"offer it only during the inbox's business hours; false when absent"`
	Enabled           *bool             `json:"enabled,omitempty" jsonschema:"true when absent"`
}

type updateProactiveMessageIn struct {
	ChannelID          uuid.UUID         `json:"channel_id"`
	ProactiveMessageID uuid.UUID         `json:"proactive_message_id" jsonschema:"from list_proactive_messages"`
	Name               *string           `json:"name,omitempty" jsonschema:"for the team only, 1 to 80 characters"`
	Text               *string           `json:"text,omitempty" jsonschema:"what visitors see, 1 to 500 characters of plain text"`
	Translations       map[string]string `json:"translations,omitempty" jsonschema:"the text by language tag; replaces all languages, and {} removes them"`
	URLPatterns        []string          `json:"url_patterns,omitempty" jsonschema:"1 to 10 paths such as /pricing or /billing/*; replaces all of them"`
	DelaySeconds       *int32            `json:"delay_seconds,omitempty" jsonschema:"0 to 3600"`
	BusinessHoursOnly  *bool             `json:"business_hours_only,omitempty" jsonschema:"offer it only during the inbox's business hours"`
	Enabled            *bool             `json:"enabled,omitempty"`
}

type proactiveMessageIDIn struct {
	ChannelID          uuid.UUID `json:"channel_id"`
	ProactiveMessageID uuid.UUID `json:"proactive_message_id" jsonschema:"from list_proactive_messages"`
}

type deleteProactiveMessageOut struct {
	ProactiveMessageID uuid.UUID `json:"proactive_message_id"`
	Deleted            bool      `json:"deleted"`
}

func proactiveTranslations(in map[string]string) *oas.ProactiveMessageTranslations {
	if in == nil {
		return nil
	}
	return new(oas.ProactiveMessageTranslations(in))
}

type createAppChannelIn struct {
	InboxID         uuid.UUID     `json:"inbox_id"`
	Name            string        `json:"name" jsonschema:"shown to members, such as the app's name"`
	Platforms       *[]string     `json:"platforms,omitempty" jsonschema:"ios and/or android; both when absent"`
	AllowAnonymous  *bool         `json:"allow_anonymous,omitempty" jsonschema:"users without an identity token may write; false when absent"`
	AskEmailOffline *bool         `json:"ask_email_offline,omitempty" jsonschema:"ask signed-out users for an e-mail address when nobody is available; true when absent"`
	Updates         *appUpdatesIn `json:"updates,omitempty" jsonschema:"the update prompt and the minimum versions"`
}

type updateAppChannelIn struct {
	ChannelID       uuid.UUID     `json:"channel_id" jsonschema:"an app channel from list_channels or create_app_channel"`
	Name            *string       `json:"name,omitempty" jsonschema:"the new name"`
	Platforms       *[]string     `json:"platforms,omitempty" jsonschema:"ios and/or android; replaces the current platforms"`
	AllowAnonymous  *bool         `json:"allow_anonymous,omitempty" jsonschema:"users without an identity token may write"`
	AskEmailOffline *bool         `json:"ask_email_offline,omitempty" jsonschema:"ask signed-out users for an e-mail address when nobody is available"`
	Updates         *appUpdatesIn `json:"updates,omitempty" jsonschema:"the update prompt and the minimum versions; what is not given stays as it is"`
}

type appUpdatesIn struct {
	Prompt  *bool                `json:"prompt,omitempty" jsonschema:"tell users of an older version that a newer one is in the store; on by default"`
	Message map[string]string    `json:"message,omitempty" jsonschema:"the prompt's text by language tag, at most 300 characters each; replaces all languages, and {} goes back to the SDK's own text"`
	IOS     *appUpdatesIOSIn     `json:"ios,omitempty"`
	Android *appUpdatesAndroidIn `json:"android,omitempty"`
}

type appUpdatesIOSIn struct {
	AppStoreURL    *string `json:"app_store_url,omitempty" jsonschema:"the app's link, https://apps.apple.com/.../id<digits>; its current version is read from the App Store; empty removes it"`
	MinimumVersion *string `json:"minimum_version,omitempty" jsonschema:"versions below are blocked until the user updates, so set it only when the person asks; not above the store's version; empty removes it"`
}

type appUpdatesAndroidIn struct {
	LatestVersion  *string `json:"latest_version,omitempty" jsonschema:"the version now on Google Play, such as 2.4.0; empty removes it"`
	MinimumVersion *string `json:"minimum_version,omitempty" jsonschema:"versions below are blocked until the user updates, so set it only when the person asks; not above latest_version; empty removes it"`
}

func (in *appUpdatesIn) input() *oas.AppUpdatesInput {
	if in == nil {
		return nil
	}
	out := &oas.AppUpdatesInput{Prompt: in.Prompt}
	if in.Message != nil {
		out.Message = new(oas.AppUpdateMessage(in.Message))
	}
	if in.IOS != nil {
		out.Ios = &oas.AppUpdatesIosInput{AppStoreUrl: in.IOS.AppStoreURL, MinimumVersion: in.IOS.MinimumVersion}
	}
	if in.Android != nil {
		out.Android = &oas.AppUpdatesAndroidInput{LatestVersion: in.Android.LatestVersion, MinimumVersion: in.Android.MinimumVersion}
	}
	return out
}

func channelPlatforms(in *[]string) *[]oas.AppPlatform {
	if in == nil {
		return nil
	}
	out := make([]oas.AppPlatform, len(*in))
	for i, p := range *in {
		out[i] = oas.AppPlatform(p)
	}
	return &out
}

type installSnippetIn struct {
	ChannelID uuid.UUID   `json:"channel_id" jsonschema:"a chat channel from list_channels or create_chat_channel"`
	Framework string      `json:"framework" jsonschema:"the site's framework; html for plain HTML or anything else; the docs- values are for documentation sites, the subscribe- values for a mailing list's subscribe form"`
	Purpose   string      `json:"purpose,omitempty" jsonschema:"chat for the live chat bubble (default), docs for page feedback and discussions under documentation pages, subscribe for a mailing list's subscribe form"`
	ListIDs   []uuid.UUID `json:"list_ids,omitempty" jsonschema:"for subscribe: the public lists of the channel's inbox the form offers, from list_mailing_lists; every public list when empty"`
}

type installSnippetOut struct {
	ChannelID      uuid.UUID   `json:"channel_id"`
	Framework      string      `json:"framework"`
	Purpose        string      `json:"purpose" jsonschema:"chat, docs or subscribe"`
	ListIDs        []uuid.UUID `json:"list_ids,omitempty" jsonschema:"the lists a subscribe form offers"`
	Language       string      `json:"language" jsonschema:"the code's language: html, tsx, ts, vue or astro"`
	Code           string      `json:"code" jsonschema:"ready to paste, with this server's URL and the channel's public key; lines starting with // or <!-- name the file"`
	Install        string      `json:"install,omitempty" jsonschema:"run this in the site's project first"`
	Placement      string      `json:"placement" jsonschema:"where the code goes"`
	GuideURL       string      `json:"guide_url" jsonschema:"the full guide"`
	ServerURL      string      `json:"server_url"`
	PublicKey      string      `json:"public_key"`
	AllowedOrigins []string    `json:"allowed_origins" jsonschema:"the code works only on pages of these origins; add others with update_chat_channel"`
}

type snippet struct {
	language, code, install, placement, guide string
}

func joinLines(lines ...string) string { return strings.Join(lines, "\n") }

func npmInstall(version string) string {
	if releasePattern.MatchString(version) {
		return `npm install "useyuva@>=` + version + `"`
	}
	return "npm install useyuva"
}

// installSnippet holds the canonical install code; the panel's setup shows the same lines.
func installSnippet(framework, purpose, server, key, version string) snippet {
	widget, docs := docsBaseURL+"/widget.md", docsBaseURL+"/documentation-pages.md"
	npm := npmInstall(version)
	if purpose == "docs" {
		switch framework {
		case "docs-nuxt", "nuxt":
			return snippet{language: "ts", install: npm, guide: docs + "#nuxt-content",
				placement: "Add the module to nuxt.config.ts and put the two components in the page component that renders every docs page, after the content.",
				code: joinLines(
					`// nuxt.config.ts`,
					`export default defineNuxtConfig({`,
					`  modules: ["useyuva/nuxt"],`,
					`  yuva: {`,
					`    server: "`+server+`",`,
					`    channel: "`+key+`",`,
					`  },`,
					`})`,
					``,
					`<!-- your docs page, after the content -->`,
					`<YuvaDiscussions :page-title="page.title" />`,
					`<YuvaPageFeedback :page-title="page.title" />`,
				)}
		case "docs-react", "react", "nextjs":
			return snippet{language: "tsx", install: npm, guide: docs + "#fumadocs",
				placement: "Save it as components/page-help.tsx and render <PageHelp title={…} /> after the article of every docs page.",
				code: joinLines(
					`"use client"`,
					`import { YuvaDiscussions, YuvaPageFeedback } from "useyuva/react"`,
					``,
					`const server = "`+server+`"`,
					`const channel = "`+key+`"`,
					``,
					`export function PageHelp({ title }: { title: string }) {`,
					`  return (`,
					`    <>`,
					`      <YuvaDiscussions channel={channel} server={server} pageTitle={title} />`,
					`      <YuvaPageFeedback channel={channel} server={server} pageTitle={title} />`,
					`    </>`,
					`  )`,
					`}`,
				)}
		case "shadcn":
			return snippet{language: "tsx", guide: docs + "#shadcnui",
				install:   "npx shadcn@latest add https://useyuva.com/r/yuva-discussions.json https://useyuva.com/r/yuva-page-feedback.json",
				placement: "The install copies the components into your project; wrap the app in the provider in app/layout.tsx and put the two components under the article of every docs page.",
				code: joinLines(
					`// app/layout.tsx`,
					`import { YuvaDiscussionsProvider } from "@/hooks/use-yuva-discussions"`,
					``,
					`<YuvaDiscussionsProvider`,
					`  server="`+server+`"`,
					`  channel="`+key+`"`,
					`>`,
					`  {children}`,
					`</YuvaDiscussionsProvider>`,
					``,
					`// under the article`,
					`<YuvaPageFeedback />`,
					`<YuvaDiscussions />`,
				)}
		}
		placement := "Put it in the template every docs page shares, after the article."
		if framework == "vue" {
			placement += " In Vue, make yuva- tags custom elements (compilerOptions.isCustomElement)."
		}
		return snippet{language: "html", guide: docs + "#plain-html", placement: placement,
			code: joinLines(
				`<script src="`+server+`/yuva-docs.js" defer></script>`,
				``,
				`<yuva-discussions`,
				`  channel="`+key+`"`,
				`  server="`+server+`"`,
				`></yuva-discussions>`,
				`<yuva-page-feedback`,
				`  channel="`+key+`"`,
				`  server="`+server+`"`,
				`></yuva-page-feedback>`,
			)}
	}
	effect := []string{
		`export function YuvaChat() {`,
		`  useEffect(() => {`,
		`    const chat = document.createElement("yuva-chat")`,
		`    chat.setAttribute("channel", "` + key + `")`,
		`    chat.setAttribute("server", "` + server + `")`,
		`    document.body.append(chat)`,
		`    import("useyuva/chat")`,
		`    return () => chat.remove()`,
		`  }, [])`,
		`  return null`,
		`}`,
	}
	switch framework {
	case "nextjs", "shadcn":
		return snippet{language: "tsx", install: npm, guide: widget,
			placement: "Save it as components/yuva-chat.tsx and render <YuvaChat /> once inside <body> in app/layout.tsx.",
			code:      joinLines(append([]string{`"use client"`, `import { useEffect } from "react"`, ``}, effect...)...)}
	case "react":
		return snippet{language: "tsx", install: npm, guide: widget,
			placement: "Save it as src/YuvaChat.tsx and render <YuvaChat /> once in your root component.",
			code:      joinLines(append([]string{`import { useEffect } from "react"`, ``}, effect...)...)}
	case "nuxt":
		return snippet{language: "ts", install: npm, guide: widget + "#2-embed-it",
			placement: "Add the module to nuxt.config.ts and put <YuvaChat /> once in app.vue or your default layout.",
			code: joinLines(
				`// nuxt.config.ts`,
				`export default defineNuxtConfig({`,
				`  modules: ["useyuva/nuxt"],`,
				`  yuva: {`,
				`    server: "`+server+`",`,
				`    channel: "`+key+`",`,
				`  },`,
				`})`,
				``,
				`<!-- app.vue or your default layout -->`,
				`<YuvaChat />`,
			)}
	case "vue":
		return snippet{language: "vue", install: npm, guide: widget + "#2-embed-it",
			placement: "Import the element once in src/main.ts, mark yuva- tags as custom elements in vite.config.ts and put the tag once in App.vue.",
			code: joinLines(
				`// src/main.ts`,
				`import "useyuva/chat"`,
				``,
				`// vite.config.ts`,
				`vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith("yuva-") } } })`,
				``,
				`<!-- App.vue -->`,
				`<yuva-chat`,
				`  channel="`+key+`"`,
				`  server="`+server+`"`,
				`></yuva-chat>`,
			)}
	case "astro":
		return snippet{language: "astro", install: npm, guide: widget + "#2-embed-it",
			placement: "Save it as src/components/YuvaChat.astro and put <YuvaChat /> once in the layout every page uses.",
			code: joinLines(
				`<yuva-chat`,
				`  channel="`+key+`"`,
				`  server="`+server+`"`,
				`></yuva-chat>`,
				``,
				`<script>`,
				`  import "useyuva/chat"`,
				`</script>`,
			)}
	}
	return snippet{language: "html", guide: widget,
		placement: "Paste it before the closing </body> tag of every page, or in the layout every page shares.",
		code: joinLines(
			`<script defer`,
			`  src="`+server+`/yuva.js"></script>`,
			`<yuva-chat`,
			`  channel="`+key+`"`,
			`  server="`+server+`"`,
			`></yuva-chat>`,
		)}
}

// subscribeSnippet holds the subscribe form code; the panel's Form tab shows the same lines.
func subscribeSnippet(framework, server, key, version string, listIDs []uuid.UUID, nameRequired bool) snippet {
	guide := docsBaseURL + "/lists.md#3-add-the-form-to-your-site"
	ids := make([]string, len(listIDs))
	for i, id := range listIDs {
		ids[i] = id.String()
	}
	quoted := func(q string) string {
		parts := make([]string, len(ids))
		for i, id := range ids {
			parts[i] = q + id + q
		}
		return strings.Join(parts, ", ")
	}
	var lists, name []string
	switch strings.TrimPrefix(framework, "subscribe-") {
	case "react", "nextjs":
		if len(ids) > 0 {
			lists = []string{`      lists={[` + quoted(`"`) + `]}`}
		}
		if nameRequired {
			name = []string{`      name="required"`}
		}
		code := []string{`"use client"`, `import { YuvaSubscribe } from "useyuva/react"`, ``, `export function Newsletter() {`, `  return (`,
			`    <YuvaSubscribe`, `      channel="` + key + `"`, `      server="` + server + `"`}
		code = append(append(append(code, lists...), name...), `    />`, `  )`, `}`)
		return snippet{language: "tsx", install: npmInstall(version), guide: guide,
			placement: "Save it as components/newsletter.tsx and render <Newsletter /> where the form should appear.",
			code:      joinLines(code...)}
	case "nuxt":
		attrs := ""
		if len(ids) > 0 {
			attrs += ` :lists="[` + quoted(`'`) + `]"`
		}
		if nameRequired {
			attrs += ` name="required"`
		}
		return snippet{language: "ts", install: npmInstall(version), guide: guide,
			placement: "Add the module to nuxt.config.ts (once; it is the same as for the chat) and put <YuvaSubscribe /> where the form should appear.",
			code: joinLines(
				`// nuxt.config.ts`,
				`export default defineNuxtConfig({`,
				`  modules: ["useyuva/nuxt"],`,
				`  yuva: {`,
				`    server: "`+server+`",`,
				`    channel: "`+key+`",`,
				`  },`,
				`})`,
				``,
				`<!-- any page or component -->`,
				`<YuvaSubscribe`+attrs+` />`,
			)}
	case "shadcn":
		if len(ids) > 0 {
			lists = []string{`  lists={[` + quoted(`"`) + `]}`}
		}
		if nameRequired {
			name = []string{`  name="required"`}
		}
		code := []string{`import { YuvaSubscribe } from "@/components/yuva-subscribe"`, ``, `<YuvaSubscribe`, `  server="` + server + `"`, `  channel="` + key + `"`}
		code = append(append(append(code, lists...), name...), `/>`)
		return snippet{language: "tsx", guide: guide,
			install:   "npx shadcn@latest add https://useyuva.com/r/yuva-subscribe.json",
			placement: "The install copies the component into your project; render it where the form should appear.",
			code:      joinLines(code...)}
	}
	if len(ids) > 0 {
		lists = []string{`  lists="` + strings.Join(ids, ",") + `"`}
	}
	if nameRequired {
		name = []string{`  name="required"`}
	}
	code := []string{`<script src="` + server + `/yuva-subscribe.js" defer></script>`, ``, `<yuva-subscribe`, `  channel="` + key + `"`, `  server="` + server + `"`}
	code = append(append(append(code, lists...), name...), `></yuva-subscribe>`)
	return snippet{language: "html", guide: guide,
		placement: "Paste it where the form should appear; the script tag is needed once per page.",
		code:      joinLines(code...)}
}

// subscribeFormChecks refuses lists a form on the channel cannot offer and reports whether the
// form asks for a name, as it does for an inbox in Turkish.
func (c *mcpCall) subscribeFormChecks(ctx context.Context, ch oas.Channel, listIDs []uuid.UUID) (bool, error) {
	if len(listIDs) > 0 {
		if err := keyMayCall(c.p, "GetMailingList"); err != nil {
			return false, mcpScopeError(err)
		}
	}
	for _, id := range listIDs {
		res, err := c.s.GetMailingList(ctx, oas.GetMailingListRequestObject{ListId: id})
		if err != nil {
			return false, err
		}
		l := res.(oas.GetMailingList200JSONResponse)
		if l.InboxId != ch.InboxId {
			return false, errValidation("the list " + id.String() + " belongs to another inbox than the chat channel; use a chat channel of the list's inbox")
		}
		if !l.Public {
			return false, errValidation("the list " + id.String() + " is private and forms do not offer it; make it public first")
		}
	}
	res, err := c.s.GetInbox(ctx, oas.GetInboxRequestObject{InboxId: ch.InboxId})
	if err != nil {
		return false, err
	}
	return res.(oas.GetInbox200JSONResponse).DefaultLocale == "tr", nil
}

func (c *mcpCall) getChannel(ctx context.Context, id uuid.UUID) (oas.Channel, error) {
	res, err := c.s.GetChannel(ctx, oas.GetChannelRequestObject{ChannelId: id})
	if err != nil {
		return oas.Channel{}, err
	}
	return oas.Channel(res.(oas.GetChannel200JSONResponse)), nil
}

func (c *mcpCall) createInbox(ctx context.Context, in createInboxIn) (mcpInbox, error) {
	locale, mode := in.Locale, oas.InboxMode(in.Mode)
	body := oas.InboxCreate{Name: in.Name, Slug: in.Slug, DefaultLocale: &locale, Mode: &mode, ExpectedReplyMinutes: optLimit(in.ExpectedReplyMinutes)}
	if in.Timezone != "" {
		body.Timezone = &in.Timezone
	}
	if in.Purpose != "" {
		body.Purpose = new(oas.InboxPurpose(in.Purpose))
	}
	base := slugify(in.Name)
	if base == "" {
		base = "inbox"
	}
	for n := 1; ; n++ {
		if in.Slug == "" {
			body.Slug = base
			if n > 1 {
				body.Slug = base + "-" + strconv.Itoa(n)
			}
		}
		res, err := c.s.CreateInbox(ctx, oas.CreateInboxRequestObject{Body: &body})
		var e *apiError
		if in.Slug == "" && n < 20 && errors.As(err, &e) && e.Code == "slug_taken" {
			continue
		}
		if err != nil {
			return mcpInbox{}, err
		}
		return inboxOut(res.(oas.CreateInbox201JSONResponse).Inbox), nil
	}
}

func (c *mcpCall) updateChatChannel(ctx context.Context, in updateChatChannelIn) (mcpChannel, error) {
	cur, err := c.getChannel(ctx, in.ChannelID)
	if err != nil {
		return mcpChannel{}, err
	}
	if cur.Chat == nil {
		return mcpChannel{}, errNotChatTool
	}
	removed := map[string]bool{}
	for _, o := range in.RemoveOrigins {
		if n, ok := normalizeOrigin(o); ok {
			removed[n] = true
		}
		removed[strings.TrimSpace(o)] = true
	}
	origins := []oas.Origin{}
	for _, o := range cur.Chat.AllowedOrigins {
		if !removed[string(o)] {
			origins = append(origins, o)
		}
	}
	for _, o := range in.AddOrigins {
		origins = append(origins, oas.Origin(o))
	}
	chat := oas.ChatChannelInput{
		AllowedOrigins: origins, AllowAnonymous: &cur.Chat.AllowAnonymous, AskEmailOffline: &cur.Chat.AskEmailOffline,
		Discussions: &cur.Chat.Discussions, Greeting: &cur.Chat.Greeting, Launcher: &cur.Chat.Launcher, AnnounceUpdates: &cur.Chat.AnnounceUpdates,
		ReplyPreview: in.ReplyPreview, ReplySound: in.ReplySound, Transcript: in.Transcript, PreChat: in.PreChat.input(), GreetingTranslations: greetingsInput(in.Greetings),
	}
	if in.AllowAnonymous != nil {
		chat.AllowAnonymous = in.AllowAnonymous
	}
	if in.Discussions != "" {
		chat.Discussions = optString[oas.DiscussionMode](in.Discussions)
	}
	if in.Greeting != nil {
		chat.Greeting = in.Greeting
	}
	res, err := c.s.UpdateChannel(ctx, oas.UpdateChannelRequestObject{ChannelId: in.ChannelID, Body: &oas.ChannelUpdate{Chat: &chat}})
	if err != nil {
		return mcpChannel{}, err
	}
	return channelOut(oas.Channel(res.(oas.UpdateChannel200JSONResponse))), nil
}

func (c *mcpCall) updateAppChannel(ctx context.Context, in updateAppChannelIn) (mcpChannel, error) {
	cur, err := c.getChannel(ctx, in.ChannelID)
	if err != nil {
		return mcpChannel{}, err
	}
	if cur.App == nil {
		return mcpChannel{}, errValidation("this tool changes app channels only; list_channels shows each channel's kind")
	}
	app := oas.AppChannelInput{AllowAnonymous: in.AllowAnonymous, AskEmailOffline: in.AskEmailOffline, Platforms: channelPlatforms(in.Platforms), Updates: in.Updates.input()}
	res, err := c.s.UpdateChannel(ctx, oas.UpdateChannelRequestObject{ChannelId: in.ChannelID, Body: &oas.ChannelUpdate{Name: in.Name, App: &app}})
	if err != nil {
		return mcpChannel{}, err
	}
	return channelOut(oas.Channel(res.(oas.UpdateChannel200JSONResponse))), nil
}

var (
	discussionModes = []any{"off", "moderated", "open"}
	preChatFields   = []any{"off", "optional", "required"}
	preChatTimings  = []any{"before_first_message", "after_first_message"}
	chatEnums       = map[string][]any{
		"discussions": discussionModes, "pre_chat.name": preChatFields, "pre_chat.email": preChatFields, "pre_chat.timing": preChatTimings,
	}
)

var mcpSetupTools = []mcpTool{
	defineTool("list_channels", "List an inbox's channels",
		"Lists the channels of an inbox: e-mail addresses, chat channels with their public key, allowed origins and discussions mode, and app channels. Secrets are never returned. Maps to GET /v1/inboxes/{id}/channels.",
		readOnly, nil, mcpTool{ops: []string{"ListChannels"}},
		func(ctx context.Context, c *mcpCall, in inboxIDIn) (mcpPage[mcpChannel], error) {
			res, err := c.s.ListChannels(ctx, oas.ListChannelsRequestObject{InboxId: in.InboxID})
			if err != nil {
				return mcpPage[mcpChannel]{}, err
			}
			out := mcpPage[mcpChannel]{Items: []mcpChannel{}}
			for _, ch := range res.(oas.ListChannels200JSONResponse).Items {
				out.Items = append(out.Items, channelOut(ch))
			}
			return out, nil
		}),
	defineTool("create_inbox", "Create an inbox",
		"Creates an inbox for a product or site; add a chat channel to it next with create_chat_channel. The inbox's identity secret is not returned: an owner or admin rotates it in Yuva when the site signs users in. Owners and admins only. Maps to POST /v1/inboxes.",
		additive, map[string][]any{"locale": {"en", "tr"}, "mode": {"live", "async"}},
		mcpTool{ops: []string{"CreateInbox"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in createInboxIn) (mcpInbox, error) {
			return c.createInbox(ctx, in)
		}),
	defineTool("create_chat_channel", "Create a chat channel",
		"Creates a chat channel for a website: the live chat widget, and page feedback and discussions on documentation pages. Returns its public key; get the code for the site with get_install_snippet. Owners and admins only. Maps to POST /v1/inboxes/{id}/channels with kind chat.",
		additive, chatEnums,
		mcpTool{ops: []string{"CreateChannel"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in createChatChannelIn) (mcpChannel, error) {
			origins := make([]oas.Origin, len(in.Origins))
			for i, o := range in.Origins {
				origins[i] = oas.Origin(o)
			}
			chat := oas.ChatChannelInput{AllowedOrigins: origins, AllowAnonymous: boolPtr(true), Discussions: new(oas.DiscussionModeOff),
				ReplyPreview: in.ReplyPreview, ReplySound: in.ReplySound, Transcript: in.Transcript, PreChat: in.PreChat.input(), GreetingTranslations: greetingsInput(in.Greetings)}
			if in.AllowAnonymous != nil {
				chat.AllowAnonymous = in.AllowAnonymous
			}
			if in.Discussions != "" {
				chat.Discussions = optString[oas.DiscussionMode](in.Discussions)
			}
			if in.Greeting != "" {
				chat.Greeting = &in.Greeting
			}
			res, err := c.s.CreateChannel(ctx, oas.CreateChannelRequestObject{InboxId: in.InboxID, Body: &oas.ChannelCreate{
				Kind: oas.ChannelKindChat, Name: in.Name, Chat: &chat,
			}})
			if err != nil {
				return mcpChannel{}, err
			}
			return channelOut(oas.Channel(res.(oas.CreateChannel201JSONResponse))), nil
		}),
	defineTool("update_chat_channel", "Change a chat channel",
		"Adds or removes allowed origins, turns anonymous visitors on or off, and sets the discussions mode, the greeting and its translations, the reply preview, the reply sound, transcripts by e-mail or the name and e-mail form (pre_chat) of a chat channel; what is not given stays as it is. Owners and admins only. Maps to PATCH /v1/channels/{id}.",
		idempotent, chatEnums,
		mcpTool{ops: []string{"GetChannel", "UpdateChannel"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in updateChatChannelIn) (mcpChannel, error) {
			return c.updateChatChannel(ctx, in)
		}),
	defineTool("list_proactive_messages", "List a chat channel's proactive messages",
		"Lists the messages a chat channel's widget offers visitors on matching pages, in order, with the number of conversations each one started. Maps to GET /v1/channels/{id}/proactive-messages.",
		readOnly, nil, mcpTool{ops: []string{"ListProactiveMessages"}},
		func(ctx context.Context, c *mcpCall, in chatChannelIDIn) (mcpPage[mcpProactiveMessage], error) {
			res, err := c.s.ListProactiveMessages(ctx, oas.ListProactiveMessagesRequestObject{ChannelId: in.ChannelID})
			if err != nil {
				return mcpPage[mcpProactiveMessage]{}, err
			}
			out := mcpPage[mcpProactiveMessage]{Items: []mcpProactiveMessage{}}
			for _, m := range res.(oas.ListProactiveMessages200JSONResponse).Items {
				out.Items = append(out.Items, proactiveOut(m))
			}
			return out, nil
		}),
	defineTool("create_proactive_message", "Create a proactive message",
		"Adds a message that a chat channel's widget offers visitors who stay on a matching page; it goes last in the order and is on unless enabled is false. A channel has at most 20. Owners and admins only. Maps to POST /v1/channels/{id}/proactive-messages.",
		additive, nil, mcpTool{ops: []string{"CreateProactiveMessage"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in createProactiveMessageIn) (mcpProactiveMessage, error) {
			res, err := c.s.CreateProactiveMessage(ctx, oas.CreateProactiveMessageRequestObject{ChannelId: in.ChannelID, Body: &oas.ProactiveMessageCreate{
				Name: in.Name, Text: in.Text, Translations: proactiveTranslations(in.Translations), UrlPatterns: in.URLPatterns,
				DelaySeconds: in.DelaySeconds, BusinessHoursOnly: in.BusinessHoursOnly, Enabled: in.Enabled,
			}})
			if err != nil {
				return mcpProactiveMessage{}, err
			}
			return proactiveOut(oas.ProactiveMessage(res.(oas.CreateProactiveMessage201JSONResponse))), nil
		}),
	defineTool("update_proactive_message", "Change a proactive message",
		"Changes a proactive message or turns it on or off; what is not given stays as it is. A new text, translation or pattern shows it again to visitors who dismissed it. Owners and admins only. Maps to PATCH /v1/channels/{id}/proactive-messages/{id}.",
		idempotent, nil, mcpTool{ops: []string{"UpdateProactiveMessage"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in updateProactiveMessageIn) (mcpProactiveMessage, error) {
			body := oas.ProactiveMessageUpdate{
				Name: in.Name, Text: in.Text, Translations: proactiveTranslations(in.Translations),
				DelaySeconds: in.DelaySeconds, BusinessHoursOnly: in.BusinessHoursOnly, Enabled: in.Enabled,
			}
			if in.URLPatterns != nil {
				body.UrlPatterns = &in.URLPatterns
			}
			res, err := c.s.UpdateProactiveMessage(ctx, oas.UpdateProactiveMessageRequestObject{ChannelId: in.ChannelID, ProactiveMessageId: in.ProactiveMessageID, Body: &body})
			if err != nil {
				return mcpProactiveMessage{}, err
			}
			return proactiveOut(oas.ProactiveMessage(res.(oas.UpdateProactiveMessage200JSONResponse))), nil
		}),
	defineTool("delete_proactive_message", "Delete a proactive message",
		"Deletes a proactive message for good; the conversations it started stay. To pause it, use update_proactive_message with enabled false. Owners and admins only. Maps to DELETE /v1/channels/{id}/proactive-messages/{id}.",
		destructive, nil, mcpTool{ops: []string{"DeleteProactiveMessage"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in proactiveMessageIDIn) (deleteProactiveMessageOut, error) {
			if _, err := c.s.DeleteProactiveMessage(ctx, oas.DeleteProactiveMessageRequestObject{ChannelId: in.ChannelID, ProactiveMessageId: in.ProactiveMessageID}); err != nil {
				return deleteProactiveMessageOut{}, err
			}
			return deleteProactiveMessageOut{ProactiveMessageID: in.ProactiveMessageID, Deleted: true}, nil
		}),
	defineTool("create_app_channel", "Create an app channel",
		"Creates an app channel for an iOS or Android app. Returns its public key (yuva_pk_..., not a secret) for the SDK's channel_key, and its update settings: with an App Store link the current version is looked up at once. Owners and admins only. Maps to POST /v1/inboxes/{id}/channels with kind app.",
		additive, map[string][]any{"platforms": {"ios", "android"}},
		mcpTool{ops: []string{"CreateChannel"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in createAppChannelIn) (mcpChannel, error) {
			res, err := c.s.CreateChannel(ctx, oas.CreateChannelRequestObject{InboxId: in.InboxID, Body: &oas.ChannelCreate{
				Kind: oas.ChannelKindApp, Name: in.Name, App: &oas.AppChannelInput{AllowAnonymous: in.AllowAnonymous, AskEmailOffline: in.AskEmailOffline, Platforms: channelPlatforms(in.Platforms), Updates: in.Updates.input()},
			}})
			if err != nil {
				return mcpChannel{}, err
			}
			return channelOut(oas.Channel(res.(oas.CreateChannel201JSONResponse))), nil
		}),
	defineTool("update_app_channel", "Change an app channel",
		"Renames an app channel, sets its platforms, turns anonymous users and asking for an e-mail address on or off, and sets what the app says about new versions (the prompt, its text, the App Store link, the Android version and the minimum versions); what is not given stays as it is. Owners and admins only. Maps to PATCH /v1/channels/{id}.",
		idempotent, map[string][]any{"platforms": {"ios", "android"}},
		mcpTool{ops: []string{"GetChannel", "UpdateChannel"}, allow: mayManage, denied: errNotManager},
		func(ctx context.Context, c *mcpCall, in updateAppChannelIn) (mcpChannel, error) {
			return c.updateAppChannel(ctx, in)
		}),
	defineTool("get_install_snippet", "Get the install code",
		"Returns the code that adds a chat channel to a site, filled with this server's URL and the channel's public key (not a secret), the install command when one is needed, where the code goes and the guide. purpose chat is the live chat bubble; docs is page feedback and discussions under documentation pages; subscribe is a <yuva-subscribe> form for the mailing lists in list_ids (html, react, nuxt or shadcn).",
		readOnly, map[string][]any{"framework": snippetFramework, "purpose": {"chat", "docs", "subscribe"}},
		mcpTool{ops: []string{"GetChannel"}},
		func(ctx context.Context, c *mcpCall, in installSnippetIn) (installSnippetOut, error) {
			ch, err := c.getChannel(ctx, in.ChannelID)
			if err != nil {
				return installSnippetOut{}, err
			}
			if ch.Chat == nil {
				return installSnippetOut{}, errNotChatTool
			}
			purpose := in.Purpose
			if strings.HasPrefix(in.Framework, "docs-") {
				purpose = "docs"
			} else if strings.HasPrefix(in.Framework, "subscribe-") {
				purpose = "subscribe"
			} else if purpose == "" {
				purpose = "chat"
			}
			server := c.s.auth.PublicURL
			var sn snippet
			if purpose == "subscribe" {
				nameRequired, err := c.subscribeFormChecks(ctx, ch, in.ListIDs)
				if err != nil {
					return installSnippetOut{}, err
				}
				sn = subscribeSnippet(in.Framework, server, ch.Chat.PublicKey, c.s.version, in.ListIDs, nameRequired)
			} else {
				sn = installSnippet(in.Framework, purpose, server, ch.Chat.PublicKey, c.s.version)
			}
			out := installSnippetOut{
				ChannelID: ch.Id, Framework: in.Framework, Purpose: purpose, Language: sn.language, Code: sn.code,
				Install: sn.install, Placement: sn.placement, GuideURL: sn.guide, ServerURL: server,
				PublicKey: ch.Chat.PublicKey, AllowedOrigins: channelOut(ch).AllowedOrigins,
			}
			if purpose == "subscribe" {
				out.ListIDs = in.ListIDs
			}
			return out, nil
		}),
}
