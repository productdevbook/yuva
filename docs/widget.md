# Web widget

`<yuva-chat>` puts live chat on your website, or a conversation thread inside your own product. It
works in any page or framework.

## 1. Create a chat channel

In the panel: Settings → the inbox → Channels → Chat. Add every origin that may show the widget,
such as `https://www.example.com`, then copy the channel's public key (`yuva_pk_…`). The key is not
a secret.

## 2. Embed it

```html
<script src="https://support.example.com/yuva.js" defer></script>
<yuva-chat channel="yuva_pk_xxxxxxxxxxxxxxxx"></yuva-chat>
```

This shows a floating launcher. With a bundler: `npm install useyuva`, `import "useyuva/chat"` and
set the `server` attribute. In Nuxt: `modules: ["useyuva/nuxt"]`, `yuva: { server, channel }` in
`nuxt.config` and `<YuvaChat />`. If your site sends a Content Security Policy, allow your Yuva
server in `script-src` and `connect-src` (`https://` and `wss://`).

## 3. Signed-in users

Your backend signs an [identity token](identity.md) for the current user; the widget asks for it:

```js
document.querySelector("yuva-chat").setIdentityToken(async () => {
  const response = await fetch("/api/yuva-identity-token");
  return response.ok ? (await response.json()).token : null;
});
```

Return `null` for anonymous visitors. Call it again after sign-in, and `signOut()` after sign-out.

In React and Nuxt, pass the function as `identityToken`. A new function in a later render does not restart the
chat; changing it to `null` signs the visitor out. When another user can sign in without that step, give
`<YuvaChat>` the user's id as its `key`.

## 4. Your own button

`launcher="hidden"` removes the floating launcher. Open the chat from anything on your page:

```html
<yuva-chat channel="yuva_pk_xxxxxxxxxxxxxxxx" launcher="hidden"></yuva-chat>
<button id="ask">Ask about this order</button>
<script>
  const chat = document.querySelector("yuva-chat");
  document.getElementById("ask").addEventListener("click", () => chat.compose({ text: "I have a question about order 42." }));
  chat.addEventListener("yuva-conversation-started", (event) => console.log(event.detail.conversationId));
</script>
```

`compose()` opens a new conversation with the text in the message field. The visitor can change it, and nothing is
sent until they send it. Text they had already typed stays, with yours below it. When the panel closes, focus
returns to your button.

In React, `<YuvaChat>` from `useyuva/react` takes the attributes as props:

```tsx
import { useRef } from "react";
import { YuvaChat, type YuvaChatHandle } from "useyuva/react";

function Support() {
  const chat = useRef<YuvaChatHandle>(null);
  return (
    <>
      <button onClick={() => chat.current?.compose({ text: "Hello" })}>Contact us</button>
      <YuvaChat ref={chat} server="https://support.example.com" channel="yuva_pk_…" launcher="hidden" />
    </>
  );
}
```

Its events are `onOpen`, `onClose`, `onUnread`, `onConversationStarted` and `onMessageSent`. In Nuxt,
`<YuvaChat launcher="hidden" />` emits `@open`, `@close`, `@unread`, `@conversation-started` and
`@message-sent`. In both, a ref has `open()`, `close()`, `compose()` and `element`, the `<yuva-chat>` itself.

## 5. Theme and position

The chat follows the visitor's light or dark setting. If your site has its own switch, set `theme` to `light`,
`dark` or `auto` (the default). It covers the launcher, the panel and its apps, and changes while the page is open:

```js
document.querySelector("yuva-chat").setAttribute("theme", "dark");
```

In React and Nuxt it is the `theme` prop.

Two CSS custom properties move the launcher and the panel away from the corner, for example above a cookie bar:

```css
yuva-chat {
  --yuva-offset-x: 24px;
  --yuva-offset-y: 88px;
}
```

`--yuva-offset-x` is the distance from the side the launcher is on, `--yuva-offset-y` from the bottom. Both are
`20px` by default and need a unit, also for zero (`0px`). The panel gets smaller to stay on the screen. On phones
the safe areas around a notch and the home indicator are added when your page's viewport meta tag has
`viewport-fit=cover`. The `embedded` layout and the full-screen panel on screens up to 480 px wide do not use the
offsets.

## What visitors see

The panel opens on a home screen: who is available, the latest conversation to continue and a button
to write a message. A conversation shows day separators, "joined" and "closed" lines, attachment
cards (uploading, failed and sent), a typing indicator, "Seen" under the last message the team has
read, and a jump-to-latest button with the unread count when a visitor has scrolled up. The composer
takes files, pasted images and, where the browser allows it, a screenshot of the page. Files can also be dragged onto
an open conversation, which then shows "Drop files to attach". A message holds up to 10 files.

Outside the inbox's business hours, Home and the header of a conversation say when your team is back, for example
"We're away. Back tomorrow at 9:00 AM": today, tomorrow, the weekday within six days, else the date, in the visitor's
language and time zone. Closed days are skipped. At that time the widget reads its settings again. Without weekly hours,
or when nobody is online during them, a conversation in a `live` inbox shows only "We're away right now".

Home also opens apps inside the same panel, each only when the channel has what it needs, and loads
them on first use. **Feedback** sends a category, text and files as a feedback conversation that
the visitor finds in their messages. **Status** shows the inbox's published status page: the overall
state, the components with their last 60 days, and open and recent incidents. **Get updates**
subscribes the visitor to the inbox's public mailing lists and sends the consent text as it was
shown. **Help center** appears when the inbox has a published [help center](help-center.md), together
with a search field on Home: it shows the articles that fit the page the visitor is on, the popular
ones and the collections, opens articles inside the panel with "Was this helpful?" (after No it asks [what was missing](help-center.md#in-the-web-widget)) and ends with a
"Message us" button. A conversation started after reading an article records it, and an article your
team sends in a reply opens in the same app. **Roadmap** appears when the inbox has a public [roadmap board](roadmap-board.md): ideas by stage and votes, an idea with its replies, and Suggest an idea. Voting and suggesting need a sign-in, which opens the reader window unless the visitor has an identity token. **What's new** appears when the inbox has a published [What's new](whats-new.md) changelog with an entry: a tile with the unread count, then the entries newest first with labels, date, picture and text.

While a visitor types the first message of a new conversation, the widget suggests up to three help center
articles above the message field. It searches once at least 12 characters are typed and typing pauses for 0.6
seconds. An article opens in the panel, Back returns to the unsent text, and the conversation then records the
article. The visitor can dismiss the suggestions until that conversation is started. For this the typed text
(its first 200 characters) goes to your Yuva server's help search before the visitor sends the message. The
search creates no session or contact and is not counted in the help center's report. Without a published help
center nothing is searched.

A message a member removed shows as "This message was removed", in the conversation and in its preview on
the conversations list, and changes live while the panel is open.

On pages you chose, a [proactive message](#proactive-messages) shows above the closed launcher, in the look of a reply
preview: your product's name and the first two lines of the text. It needs a visible launcher, a visitor who may chat, no
reply preview on screen and no conversation that is not closed. The delay counts only the time the page is visible; going
to another path starts it again, also on a site that changes pages without a reload. One message shows at a time, the
first in your order that is due. Opening it starts no conversation yet: the text stands in a new conversation as your
team's message, and only the visitor's answer creates a session, contact and conversation. A visitor who opens a message,
opens the chat while it shows or dismisses it does not see it again in that browser until you change its text, a translation
or a page; after a dismissal no other one shows in that tab. Settings older than five minutes are read again before one shows.

When the [pre-chat form](#channel-settings) is on, the widget asks anonymous visitors for their name, e-mail address
or both:

- **Before the first message**, above the message field of a new conversation. Sending waits until the required fields
  are filled in. The details are saved just before the message, so a visitor who leaves without writing creates no contact.
- **After the first message**, at the end of the conversation, with Save, and Skip when nothing is required. A
  required field holds further messages until it is saved.

It never asks signed-in users or for something the contact already has. When the details cannot be saved, the message
stays in its field with the reason.

When nobody is available and the channel asks for an e-mail address, the thread asks for one, unless the visitor
already gave one. After
the visitor saves it, the thread says a confirmation link went out (with Change address and Send
again), asks again when the address bounced or the link ran out (after 24 hours) while the page was open, and shows a quiet
line once it is confirmed. The panel follows `prefers-color-scheme` unless you set
[`theme`](#5-theme-and-position), uses the channel's launcher colour as its accent and the page's Geist font
when it has one, else the system font.

Replies are e-mailed to a typed address only after the visitor confirms it: anyone can type any address, so
nothing but the confirmation link goes to it before. Confirmation links are limited: 3 a day per address from
one network, 10 a day per address on the server, 6 a day per visitor, 30 a day per network and workspace, and
2,000 a day per workspace. When a limit holds a link back, none goes out and the visitor's
`email_confirmation` has the state `limited` ([details](headless.md#the-visitors-name-and-e-mail-address)). An `email`
in an identity token that your backend has not marked `email_verified` gets one confirmation link in the same
way, while `email_verified: true` makes it the visitor's address at once.

The chat stays with the visitor from page to page in the same browser tab: when the next page loads, an open
panel is open again on the same screen, and text typed but not sent is back in its conversation. Attached files
are not kept. A conversation or app that is no longer there opens Home instead. For signed-in users this waits
until the page has given the identity token. The `embedded` layout restores the screen and the text.

In the panel, members see the page a conversation started on as "Page" under Links, beside the conversation. When
the visitor writes from another page, "Latest page" under it links to the page of their latest message; it changes
while the conversation is open. No earlier pages are kept.

## AI agent

Where the chat channel's [AI agent](ai-agent.md) answers by itself, the widget says "An AI agent answers first." before
the first message, with your privacy link, and marks its messages "AI". If you ask customers first, the visitor chooses
"Ask the AI agent" or "Talk to a person"; a message sent without a choice goes to the team. While the agent answers,
"Talk to a person" stands under the message field. There is nothing to set in the embed code.

## Replies while the chat is closed

A new reply from a member or a bot reaches a visitor who is not looking at the chat:

- **Preview.** Above the closed launcher a small bubble shows who wrote and two lines of the text ("Attachment"
  when there is none), only the newest reply. A click opens that conversation; the visitor can dismiss it. It goes
  away when the reply is read, dismissed or removed, also in another tab. After a page load, one conversation with an
  unread reply that was not yet previewed or dismissed shows it. With `launcher="hidden"` and in the `embedded`
  layout there is no preview.
- **Page title.** While the tab is in the background, the title starts with the number of unread conversations,
  `(2) Pricing`. It goes back when the visitor returns or has read them; a title your page sets meanwhile stays.
- **Sound.** Off until you turn on [Reply sound](#channel-settings). A short tone plays when the chat is closed or the
  tab is in the background, once per reply however many tabs are open. Browsers allow it only after the visitor has
  clicked or typed on the page. A button in the header of the chat's Home mutes it, and the browser remembers that.

The widget never asks for the browser's notification permission.

## Keyboard and screen readers

- The preview of a reply comes before the launcher in the tab order, is announced politely once and never takes
  focus. `Escape` on it dismisses it.
- Opening the panel with the launcher, `open()` or `openApp()` moves focus into it: to the message field in a
  conversation, else to the screen's heading or its first control. Every new screen does the same, and a new
  message or a changed setting leaves focus where it is.
- `Escape` closes the panel from the panel or the launcher and focus returns to the launcher. In a search
  field with text, the first `Escape` clears the field.
- On screens up to 480 px wide the open panel covers the page: it is a modal dialog and `Tab` stays inside it.
- Nothing takes focus while your page loads: not the `embedded` layout, not the `open` attribute and
  not a panel restored from the previous page. Setting `open` later does not move focus either; call `open()`
  for that.

## What the widget stores

The widget keeps its session in your page's `localStorage`, so a visitor's conversation survives a
reload, and the state of the open chat in `sessionStorage`, which ends with the tab. Everything is scoped
to your page's origin.

| Key | Holds |
|---|---|
| `yuva:<channel>` | The session token and its expiry, the anonymous visitor id and the launcher state. |
| `yuva:<channel>:tab` (`sessionStorage`) | Whether the panel is open, its screen, the unsent text of each conversation (up to 65,536 characters each), whether article suggestions were dismissed, whether the pre-chat form was saved or skipped (never what was typed in it), the proactive message being answered and the identity token's `sub`. Without `sessionStorage` nothing is restored. |
| `yuva:<channel>:replies` | The time of the last reply previewed, dismissed or read for up to 50 conversations, the time of the last reply that played a sound, and whether the visitor muted it. No message text. |
| `yuva:<channel>:proactive` | The id and revision of up to 50 proactive messages the visitor opened or dismissed. The same key in `sessionStorage` says that one was dismissed in this tab. |
| `yuva:reader:<server> <channel>` | The reader token, after a reader signs in on a documentation page. |

The tokens are random strings that Yuva stores only hashed and can end at any time. Because the
storage belongs to your origin, a script injected into your page (XSS) can read them and act as that
visitor until the token expires or is ended. What you can do:

- **Sign out.** `signOut()` ends the session on the server and removes it from storage; the visitor id,
  launcher state, muted sound and the proactive messages already seen stay. It also clears the open screen, unsent text and attached files, as another
  user's identity token does. `readerSignOut()` ends the reader token and clears its key. Call them when
  your user signs out of your app.
- **Use identity tokens** for signed-in users. A [short-lived token](identity.md) signed by your
  backend proves who the user is, so the stored session is not the only thing that vouches for them.
- **Send a Content Security Policy** that limits `script-src` to sources you trust; it is the main
  protection against injected scripts.
- **Keep the token out of `localStorage`** when you build your own UI: `createYuvaClient()` takes a
  `storage` option, any object with `getItem` and `setItem`, for example one that wraps
  `sessionStorage` or keeps the values in memory. The `<yuva-chat>` element has no such option and
  always uses `localStorage`; if `localStorage` is unavailable, memory is used.

## With shadcn/ui

For React sites on [shadcn/ui](https://ui.shadcn.com) that want the chat as their own code. The blocks use the same
chat channel and settings:

```sh
npx shadcn@latest add https://useyuva.com/r/yuva-chat.json
```

```tsx
import { YuvaChat } from "@/components/yuva-chat";

<YuvaChat server="https://support.example.com" channel="yuva_pk_…" />
```

- **Next opening**: while the inbox is closed, the line under the name says when your team is back, as in the widget. The
  hook redraws it at midnight and reads the settings again when the inbox opens.
- **Pre-chat form**: `YuvaChatComposer` shows it above the message field, before or after the first message as the
  channel says, with the widget's rules. Skip and Save are remembered per contact in `sessionStorage`
  (`yuva:<channel>:pre-chat-skipped`, the contact's id). With a composer of your own, use `asking`, `saveDetails()` and
  `skipDetails()` of `useYuvaChat()`.
- **Language**: labels are English by default. Pass `labels` and the same language as `locale`, for example
  `labels={{ awayTomorrow: (time) => … }} locale="tr"`.

Your page decides where the chat stands, so the blocks have no launcher, reply preview, sound or proactive message. The
form and the next opening need a `useyuva` newer than 0.8.0. To update blocks you installed earlier, run the command
again with `--overwrite`; it replaces your changes to those files.

## Troubleshooting

- **Nothing appears**: the page's origin is not allowed (the console names it), or the key is wrong.
- **"Sign in to chat with us."**: the channel is closed to anonymous visitors and no token was given.

## Sites the widget loaded on

After you embed the widget, check that it reached your site: `GET /v1/channels/{channelId}` (and
`GET /v1/inboxes/{inboxId}/channels`) lists `origins_seen` for a chat channel, the web origins it was loaded
from, most recently seen first, each with `origin`, `allowed`, `first_seen_at` and `last_seen_at`. The panel
shows it as "Chat loaded on your site" in setup and offers to allow a refused origin.

- An allowed origin is recorded when the widget loads or starts a chat there. A refused one is recorded when
  a page with a valid channel key is turned away: add it to Allowed origins and it flips to allowed.
- Only `https` origins that are not your own server are recorded, never anything about the visitor. A channel
  keeps at most 20 refused origins, and one not seen for 90 days is dropped. `last_seen_at` moves at most
  once an hour.
- Owners, admins and keys with `inboxes:read` see the list. A realtime message of type `channel.origin_seen`
  arrives the first time an origin is seen, and when it changes between refused and allowed. It is not a
  webhook.

## Reference

### Attributes

| Attribute | Meaning |
|---|---|
| `channel` | The chat channel's public key. Required. |
| `server` | Yuva server URL. Defaults to where `yuva.js` came from. |
| `layout` | `launcher` (default) or `embedded`, for a thread inside your page; give it a height. |
| `launcher` | `hidden`: no floating launcher; open the chat with the methods below. |
| `theme` | `light`, `dark` or `auto` (default, the visitor's setting). Changes live. |
| `locale` | One of the 47 [languages](#languages), such as `en`, `tr`, `de`, `pt-BR` or `ar`. Defaults to the browser's language; a language Yuva does not have falls back to English. The channel's greeting follows it, also when you change it while the page is open. |
| `dir` | `ltr` or `rtl`. Defaults to the locale's direction. |
| `identity-token` | A token string; `setIdentityToken` is usually better. |
| `open` | Present: the panel is open. It opens without taking focus. |
| `app-version`, `build` | Your site's or app's version, sent with the [app and device details](headless.md). |
| `client-info` | `off`: send no app and device details, and no page with later messages; a new conversation still names the page it starts on. |

### Languages

The widget speaks 47 languages: `en`, `tr`, `de`, `fr`, `fr-CA`, `es`, `es-MX`, `pt-BR`, `pt-PT`, `it`, `nl`, `sv`, `da`, `nb`, `fi`, `pl`, `cs`, `sk`, `sl`, `hr`, `hu`, `ro`, `ca`, `ja`, `ko`, `zh-Hans`, `zh-Hant`, `ru`, `uk`, `el`, `id`, `ms`, `ar`, `he`, `ur`, `hi`, `bn`, `mr`, `pa`, `gu`, `or`, `kn`, `ml`, `ta`, `te`, `th`, `vi`. Arabic, Hebrew and Urdu lay out right to left. A tag such as `pt-BR`, `zh-TW` or `es-AR` picks the closest of these; `no` and `nn` use `nb`. A language not in the list falls back to English.

### Methods and events

| Member | Meaning |
|---|---|
| `open()`, `close()`, `toggle()`, `isOpen` | The launcher's panel. |
| `compose({ text? })` | Opens a new conversation with `text` in the message field, never sent by itself. |
| `yuva-open`, `yuva-close` events | The launcher's panel opened or closed. Not sent by the `embedded` layout. |
| `yuva-conversation-started` event | The visitor started a conversation, also from the Feedback app; `detail.conversationId`. |
| `yuva-message-sent` event | The server has a message the visitor sent in this tab, also the first one of a conversation; `detail.conversationId`. |
| `unread`, `yuva-unread` event | Replies not yet seen; the event has `detail.count`. |
| `setIdentityToken(fn)`, `signOut()` | Signed-in users, as above. |
| `rate(conversationId, "good" \| "bad", comment?)` | Rates a closed conversation; `409 already_rated` or `rating_unavailable` when it cannot. |
| `openApp(kind, params?)` | Opens the panel on an app: `"help"` (`{ article }` or `{ query }`), `"feedback"`, `"status"`, `"subscribe"`, `"roadmap"` (`{ idea }` opens that idea) or `"whats-new"` (`{ entry }` opens that entry). |

Events never carry message text. All of them bubble, so you can listen on `document`, except `yuva-unread`: listen
for that one on the element.

### Channel settings

| Setting (API field) | Meaning |
|---|---|
| Allowed origins (`allowed_origins`) | 1 to 20 origins, compared exactly. |
| Anonymous visitors (`allow_anonymous`) | Visitors without an identity token may chat. |
| Ask for an e-mail address when offline (`ask_email_offline`) | Ask for an address when nobody is available. Unread replies are mailed after `YUVA_CHAT_EMAIL_DELAY` (default 5 minutes). Needs an e-mail channel in the inbox. |
| Greeting (`greeting`) | Shown before the first message. |
| Greeting by language (`greeting_translations`) | Up to 50 texts by language tag, such as `{"tr": "Merhaba", "pt-BR": "Olá"}`; every other language sees `greeting`, which is then required. The widget's `locale` decides, else the browser's language: `pt-BR` takes a `pt` text when it has none of its own. |
| Launcher (`launcher`) | `position` and `color` (`#rrggbb`). |
| Announce updates (`announce_updates`) | Off by default. The launcher shows the number of unread [What's new](whats-new.md#4-in-the-widget) entries while no messages are unread. |
| Show a preview of new replies (`reply_preview`) | On by default. Shows a [preview](#replies-while-the-chat-is-closed) of a new reply above the closed launcher. |
| Play a sound for new replies (`reply_sound`) | Off by default. Plays a short [sound](#replies-while-the-chat-is-closed) for a new reply, which the visitor can mute. |
| Transcripts by e-mail (`transcript`) | On by default. Visitors may have a copy of a conversation [mailed to them](#transcripts), only to an address they confirmed. Needs an e-mail channel in the inbox. In the panel: **Visitors can e-mail themselves the conversation**, or over the API or [MCP](mcp.md). |
| Ask for name, Ask for e-mail, When to ask (`pre_chat`) | The pre-chat form, off by default. `name` and `email` are each `off`, `optional` or `required`; `timing` is `before_first_message` or `after_first_message`. Asks anonymous visitors only. Replies reach a typed address only when the inbox has an e-mail channel. The server never refuses a message without these details. See [what visitors see](#what-visitors-see). |

In the panel, owners and admins change these settings on the channel's page, under Channels in the product's
settings. "Greeting by language" is under the greeting: add a language, write its text and save. The product's own
greeting and its languages are under Chat in the product's settings; a channel with a greeting uses only its own
texts. Agents with access to the inbox see the same pages read only.

Over the API: `POST /v1/inboxes/{inboxId}/channels` with `kind: "chat"` and a `chat` object, as an
owner or admin.

A chat channel can also narrow the server's [attachment limits](configuration.md#attachments-and-storage) with
`attachments`. The widget reads them: it refuses a file that is too large or of another type with a note before uploading it,
restricts the file picker to the allowed types, and hides the attach button and the screenshot picker when no
type is allowed. Dropped files follow the same rules; when no type is allowed, nothing is added. Channel owners and admins set them in the panel under the channel's settings, Attachments.

### Transcripts

A visitor can ask for a copy of a conversation by e-mail: in an open conversation, "More options" in the header has "E-mail
me this conversation".

- A verified address gets it at once, and the widget says "Sent to" with the address.
- Without one, the widget asks for an address, with the one the visitor typed before filled in, and then says "Check your
  e-mail to confirm". It changes to "Sent to" when the visitor confirms while the conversation is open.
- "Try again later": a limit was reached, of transcripts or of confirmation links. "This address cannot receive mail": mail
  to it bounced or was reported as spam; the visitor can enter another one.

Your own chat calls `sendTranscript()` of the [headless client](headless.md#transcripts-and-split-conversations) or the
client API with the visitor's session token:

```sh
curl -X POST https://support.example.com/client/v1/conversations/$ID/transcript \
  -H "Authorization: Bearer $SESSION_TOKEN" -H "Origin: https://www.example.com" \
  -H "Content-Type: application/json" -d '{"email": "jane@example.com"}'
```

- `{"state": "sent"}`: the address is verified, or `email` was left out and the visitor has a verified one.
- `{"state": "confirm_email"}`: the visitor first opens the confirmation link mailed to the address; that sends the
  transcript. Nothing of the conversation goes to an address nobody confirmed.

The widget offers it, and your chat should, only while `chat.transcript` of the session's inbox is `true`: the setting is on and the inbox has an e-mail
channel that can send. A visitor gets at most 3 a day for a conversation and 5 a day in all. The mobile SDKs have
no transcripts. What a transcript holds is described under [Sending a transcript](email.md#sending-a-transcript).

### Proactive messages

A chat channel can hold up to 20 messages for visitors on chosen pages, such as "Questions about a plan?" on
`/pricing`. Owners and admins keep them in the panel, under "Proactive messages" on the channel's page; agents can
read them there. The launcher layout [shows them](#what-visitors-see).

Add a message with its name, text, pages and delay, and its text in other languages if you need them. The switch on
its row turns it on or off at once. To change the order, drag a row by its handle, press Alt with the arrow keys on
the handle, or use the row's menu, which also edits and deletes. Each row shows how many conversations it started.

Owners, admins and keys with `inboxes:manage` also keep them over the API or [MCP](mcp.md):

```sh
curl -X POST "$YUVA_URL/v1/channels/$CHANNEL_ID/proactive-messages" \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Pricing", "text": "Questions about a plan?", "url_patterns": ["/pricing"], "delay_seconds": 20}'
```

| Field | Meaning |
|---|---|
| `name` | 1 to 80 characters, for your team only. |
| `text` | What visitors see: 1 to 500 characters of plain text. |
| `translations` | The text by language tag, as for `greeting_translations`; every other language sees `text`. |
| `url_patterns` | 1 to 10 paths. Each starts with `/` and is compared with the whole path, without query and fragment; `*` matches any characters, so `/billing/*` covers everything under `/billing/`. |
| `delay_seconds` | How long the visitor sees a matching page first: 0 (default) to 3600. |
| `business_hours_only` | Off by default. Offer it only during the inbox's business hours. |
| `enabled` | On by default. |

`GET` on the same path lists them in order, each with `conversations`, the number of conversations it started
(without the trash). Nothing is sent to the server when a message is shown or dismissed, so there are no view counts.
`PATCH` and `DELETE` on `…/proactive-messages/{proactiveMessageId}` change and delete one;
`PUT …/proactive-messages/order` with `{"ids": [...]}` naming all of them sets the order. `revision` rises when
the text, a translation or a pattern changes.

The client API offers a visitor the enabled ones in `chat.proactive_messages` of the inbox settings, with the text in
their language. When the visitor answers one, the conversation starts with its text as a system message, so your team
sees what was answered; [Headless](headless.md#answering-a-proactive-message) has the calls. Later changes to the
proactive message, or deleting it, leave that text as it was. Creating, changing and deleting them is in the
[audit log](operations.md#audit-log), without the text.
