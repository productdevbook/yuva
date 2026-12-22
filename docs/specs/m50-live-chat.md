# Live chat (M50)

Visitors notice replies, leave their details, get proactive messages and find help while they type.
Scope: `sdk/js` `<yuva-chat>`, its shadcn blocks and headless client, `/client/v1`, and the chat
channel settings in `panel/`. Mobile SDKs change only for the greeting language.

Tags: **[New]**, **[Change]** (with the reason), **[Exists]** (read in the code, kept).

## 1. Decisions

1. **[Exists]** Contact scope stays: a contact session sees only its own conversations of one inbox;
   no channel gives the widget a new cookie or tracks a visitor. New browser state lives in the
   widget's own `localStorage` and `sessionStorage` keys.
2. **[Exists]** Reply preview is on by default, reply sound off by default, both per chat channel. A
   sound that starts on existing sites after an upgrade would surprise the site's owner. The visitor
   can mute. No browser Notification permission is requested.
3. **[Exists]** Pre-chat fields are asked and enforced by the widget. The server does not refuse a
   message without them: older widgets, headless clients and the mobile SDKs keep working, as a
   page URL never refuses a conversation today.
4. **[Exists]** A name typed by a visitor fills the contact's name only while it is empty or still the
   visitor's own earlier text. A name a member or an identity token gave is never overwritten.
5. **[Exists]** (the web widget's side is 4.5, the shadcn blocks' in 5) The next opening time is computed by the server (`opens_at`),
   once, for every client, so daylight saving is handled in one place. It skips the closed days of M49
   (`BusinessHours.closures`).
6. **[Exists]** The greeting is per language. Reason: the widget speaks 47 languages and the greeting was one string. The existing string stays the
   default.
7. **[Exists]** (the widget side is 4.7) A proactive message is a channel setting evaluated in the browser. Nothing is sent to
   the server when it is shown or dismissed, so there are no view counts; the panel shows only how
   many conversations each one started. No journeys, A/B tests, exit intent or targeting by
   attributes.
8. **[Exists]** When a visitor replies to a proactive message, its text is stored as a `system` message
   before theirs, so members see what was answered. It is a snapshot; later edits or deletion of the
   setting do not change it. It is not e-mailed and is not a member reply (no SLA, report or
   assignment effect).
9. **[Exists]** The launcher panel survives a page load within the tab. Reason: on a site without
   client-side routing every click closed the chat and dropped what was typed.
10. **[Exists]** A typed e-mail address follows the confirmation-link rule and its limits unchanged.

## 2. Contract

All member operations are workspace scoped; another workspace's ids answer `404 not_found`. A
personal mailbox's channels follow `requireChannelManager` (`404` for everyone but its owner).
Reads need `inboxes:read` and access to the inbox; writes need an owner or admin, or a key or OAuth
token with `inboxes:manage`; agents get `403 forbidden`. `PATCH /v1/channels/{id}` replaces
`chat` as a whole **[Exists]**; every field added here **keeps its stored value when absent**, as
`discussions` and `announce_updates` do, so older clients do not reset it.

### 2.1 Notifications **[Exists]**

`ChatChannel`, `ChatChannelInput`, `ClientChatSettings`: `reply_preview` (boolean, default
`true`), `reply_sound` (boolean, default `false`). Absent in `ClientChatSettings` (older server)
means `false`.

As built: migration 00184 (`chat_channels.reply_preview`, `reply_sound`). `ClientChatSettings` always sends both
and answers `false` for both on an `app` channel, whose SDKs have neither, as it answers `discussions` `off`.
Turning a setting on or off is sent to open widgets as `inbox.updated`. The MCP channel tools return both fields.

### 2.2 Pre-chat **[Exists]**

`ChatChannel.pre_chat`, `ChatChannelInput.pre_chat`:

| Field | Values | Default |
|---|---|---|
| `name` | `off`, `optional`, `required` | `off` |
| `email` | `off`, `optional`, `required` | `off` |
| `timing` | `before_first_message`, `after_first_message` | `before_first_message` |

All three are required in the object. `400 validation_failed` with
`chat.pre_chat.name must be off, optional or required`,
`chat.pre_chat.email must be off, optional or required`,
`chat.pre_chat.timing must be before_first_message or after_first_message`.
`ClientChatSettings.pre_chat` is absent when both fields are `off`.

`PUT /client/v1/contact` (contact session), body `ClientContactUpdate`
`{name?: string (1..200), email?: Email}`, answers `200 ClientContact`. Line breaks and control
characters in `name` become spaces.

| Status, code | Message |
|---|---|
| 400 `validation_failed` | `give name or email` |
| 400 `validation_failed` | `name must be 1 to 200 characters` |
| 400 `validation_failed` | `email is not a valid address` |
| 403 `forbidden` | `this channel does not ask for a name` |
| 403 `forbidden` | `this channel does not ask for an e-mail address` |
| 403 `forbidden` | `a signed-in contact is named by the identity token` |
| 401, 403 `origin_not_allowed` / `contact_blocked`, 429 `rate_limited` | **[Exists]** |

A request with both fields is one transaction; a refused field changes nothing. Rate limit: the
widget write limits **[Exists]**. The name is allowed when `pre_chat.name` is not `off`; the address
when `pre_chat.email` is not `off` or `ask_email_offline` is on. **[Change]**
`PUT /client/v1/contact/email` allows the same (today only `ask_email_offline`), so the existing
"change address" and "send again" work on a pre-chat channel.

Column `contacts.typed_name` (migration: contact typed name). `name` is set only when it is empty
or equals `typed_name`. Realtime `contact.updated` and the `contact.updated` webhook as for a typed
address. The confirmation mail never quotes the typed name. Deleted with the contact.

As built: migration 00185 (`contacts.typed_name`, `chat_channels.pre_chat_name`, `pre_chat_email`,
`pre_chat_timing`). Any other change of the name (a member, a key, an identity token, a merge) empties
`typed_name`, so a member who renames a contact and later puts the visitor's text back keeps it. A name that is not
stored is no error: the answer is `200` with the name that holds, and no event is sent when nothing changed. White
space and control characters collapse to one space. A disallowed field answers `403` before the limits and the
other checks. A contact named by a token keeps that name also against the browser's earlier anonymous session, unless
the token's name is the very text the visitor typed. A sign-in that merges the visitor into an existing contact gives
that contact the visitor's name only when it has none and the token has none. An `app` channel has no `pre_chat`: it is absent in
`ClientChatSettings` and a name answers `403`, while `email` follows `ask_email_offline`. The MCP channel tools
return `pre_chat` and take it whole.

### 2.3 Next opening **[Exists]**

`ClientInbox.opens_at` (date-time, UTC): present only when `open_now` is false and business hours are
enabled with at least one interval. It is the first interval start after now in the inbox's timezone
that is not on a closed day (M49), searched for two years; absent otherwise (also with hours disabled during a
closure). No schema change.

As built: `nextOpening` in `api/internal/api/presence.go`. **[Change]** The search does not stop 8 days past the end of the
current closure: on the evening before a two-week closure, or when a closed day falls on the only open weekday, the field
would be absent although the opening is known. Two years outlast the longest closure (366 days). A start that the spring
clock change skips counts from the moment the clock jumps, and one that the autumn change repeats is the first of the
two still ahead, as `open_now` reads them. No `inbox.updated` is sent when only the time has passed.

### 2.4 Greeting per language **[Exists]**

`InboxBranding.greeting_translations` and `ChatChannel`/`ChatChannelInput.greeting_translations`:
object of language tag to text, at most 50 entries, each 1 to 500 characters. Absent keeps, `{}`
clears. `400 validation_failed`:

- `<field>.greeting_translations has at most 50 languages`
- `<field>.greeting_translations.<tag> must be 1 to 500 characters`
- `<field>.greeting_translations keys must be language tags such as tr or pt-BR`
- `<field>.greeting is required when greeting_translations is set`

(`<field>` is `branding` or `chat`.) Keys compare without case and are unique.

On `/client/v1`, `chat.greeting` and `branding.greeting` carry the text for the request's language:
`Accept-Language` walked tag, then parents, else the default string (no English fallback, the default
is the team's choice). The channel's greeting and its translations win over the inbox's; the maps are
never sent to clients. `GET /client/v1/realtime` takes `locale` (language tag), since a browser cannot
set headers on a WebSocket; `inbox.updated` frames use it. The widget and the headless client send
`Accept-Language` with their own locale on session and channel requests, and so do the mobile SDKs **[Exists]**.

As built: migration 00186 (`chat_channels.greeting_translations`); the inbox's texts are in its `branding` JSON.
Keys are stored and returned in lower case. Two more messages: `<field>.greeting_translations keys must be unique: <tag>`
for tags that differ only in case and `<field>.greeting_translations.<tag> must be plain text` for a NUL character.
Absent keeps also when the same request empties the greeting, so a client that does not know the field gets the
`greeting is required` error instead of deleting the texts; send `{}` with it. `ChatChannel` always has the map,
`InboxBranding` only when it is not empty, and `/client/v1` has its own `ClientInboxBranding` without it. A header
that lists several languages takes the first one that has a text, before the default string: a browser set to
`en, tr;q=0.5` gets the Turkish text unless `en` has one too. `locale` on the WebSocket stands in for the
handshake's `Accept-Language` in every localized text of the frames, and a value that is no language tag answers
`400 validation_failed` (`locale must be a language tag such as en or tr`). A change that leaves a connection's own
text as it was sends it no `inbox.updated`. In `sdk/js` the client sends the header with all its session, channel and
conversation requests, lower case; a `locale` that is no language tag is left out, since other characters would make
browsers preflight the header. The widget sends its catalog's tag, so `es-AR` goes as `es-mx` and an unsupported
language as `en`. When `locale` changes, the client reconnects the WebSocket from its last event and the widget fetches the channel settings again.
The Swift and Kotlin SDKs send the app's language in `Accept-Language` with every request and as `locale` on the WebSocket, where
a tag the server would refuse is left out. When the app's language has changed since the session was read, the next `start()`, which
every screen calls, reads the session again and reconnects.

### 2.5 Latest page **[Exists]**

`ClientMessageCreate` and its multipart form: `page_url`, `page_title` with the limits and the rule of
conversation start **[Exists]** (origin and path, chat channel with an allowed origin, else dropped;
never refuses). `Conversation.latest_page` `{url, title?, seen_at}`, set on conversation start and by
each contact message that carries a kept page. Columns `conversations.latest_page_url`,
`latest_page_title`, `latest_page_at` (migration: conversation latest page). Only the last one is kept,
no history. A change of URL sends `conversation.updated` (realtime and webhook); the same URL does
not. A merge keeps the newer of the two. Trash, deletion and retention remove it with the
conversation. Never returned on `/client/v1`.

As built: migration 00187 (00188 validates its checks outside the lock), without a backfill: a conversation from before has no `latest_page` until a message
carries a page. `title` is empty again when the last kept page came without one, also on the same URL. A title that is
too long or holds a NUL character is dropped alone and the URL stays, at the start too. Page feedback sets it as a
start does. A message into a trashed conversation: the new conversation keeps the trashed one's start `page`, and its
`latest_page` is the message's page, else the trashed one's latest with its own `seen_at`. List items carry it as
well. `conversation.updated` for the page is separate from the one a reopened conversation or a changed
`client_info` sends for the same message. The widget and the headless client send the page with every
message; a retry sends the page of that moment.

### 2.6 Proactive messages **[Exists]**

Table `proactive_messages` (migration: proactive messages): `workspace_id`, `id`, `channel_id`
(cascade), `name`, `text`, `translations`, `url_patterns`, `delay_seconds`, `business_hours_only`,
`enabled`, `position`, `revision`, `created_at`, `updated_at`; index `(workspace_id, channel_id,
position)`. `conversations.proactive_message_id` (nullable, `ON DELETE SET NULL`, indexed with
`workspace_id`).

| Operation | Result |
|---|---|
| `GET /v1/channels/{channelId}/proactive-messages` | `200 {items}` by position |
| `POST` same path | `201 ProactiveMessage`, added last |
| `PATCH .../proactive-messages/{proactiveMessageId}` | `200`; absent fields keep |
| `DELETE` same | `204` |
| `PUT .../proactive-messages/order` `{ids}` | `200 {items}` |

`ProactiveMessage`: `id`, `name` (1..80, team only), `text` (1..500), `translations` (as 2.4),
`url_patterns` (1..10, each up to 500, starting with `/`, without `?` and `#`, `*` matches any characters;
matched against the path without query and fragment), `delay_seconds` (0..3600), `business_hours_only` (default
false), `enabled` (default true), `position`, `revision`, `conversations` (read only: conversations
it started, not counting trashed ones), `created_at`, `updated_at`. `revision` rises when text,
translations or patterns change.

| Status, code | Message |
|---|---|
| 400 `validation_failed` | `only chat channels have proactive messages` |
| 400 `validation_failed` | `name must be 1 to 80 characters` |
| 400 `validation_failed` | `text must be 1 to 500 characters` |
| 400 `validation_failed` | `url_patterns must list 1 to 10 paths such as /pricing or /billing/*` |
| 400 `validation_failed` | `delay_seconds must be 0 to 3600` |
| 400 `validation_failed` | `ids must list every proactive message of the channel once` |
| 403 `forbidden` | agents on a write |
| 404 `not_found` | unknown message or channel, another workspace, inbox not visible |
| 409 `limit_reached` | `a chat channel has at most 20 proactive messages` |

Audit (target `channel`): `channel.proactive_message_created`, `_updated`, `_deleted` with `name`, and
`fields` on update; never the text. No webhook and no member realtime event. Every change signals open
widgets to read the channel's settings again; they get `inbox.updated` when what they see differs, as for
every other channel setting, so a new `name` alone sends nothing.

As built: migrations 00193 (`proactive_messages`, `conversations.proactive_message_id`) and 00194 (its constraint
validated and its index built outside a transaction). `delay_seconds` is 0 when absent on a create; repeated
patterns are stored once. `text must be plain text` and `name must be plain text` answer a NUL character, and
`translations` has the messages of 2.4 with `translations` as the field. A `PATCH` that changes nothing is not
audited, and a new order never is. The error for other channel kinds also answers the `GET`.

Client **[Exists]**: `ClientChatSettings.proactive_messages` `[{id, revision, url_patterns, delay_seconds, text}]`,
enabled ones by position, text in the request's language, without `business_hours_only` ones while
closed; absent when none. `ClientConversationCreate.proactive_message_id` (uuid, also multipart): kept
when it names an enabled message of the session's channel, else dropped without an error. Kept, it
stores the `system` message (1.8) and `Conversation.proactive_message_id` (read only).
`message.created` fires for both messages.

As built: the stored text is in the language of the request that starts the conversation, one microsecond before the
visitor's message. It is stored as read by the contact, who saw it before the conversation existed, else their new
conversation would count as unread. A `business_hours_only` message answered just after closing is kept. The
`message` of the answer is the visitor's. A value that is no uuid is `400` in JSON and dropped in multipart, as for
`help_article_id`. A merge keeps the target's `proactive_message_id`; a split, and the conversation that replaces a
trashed one, get none. `inbox.updated` is not sent when the inbox opens or closes, as for `open_now`.

**[Exists]** The first-message lookup behind the new-conversation notification and redaction of the first
message's subject (`GetFirstPublicMessage`) skips `system` messages. Reason: the stored system message precedes the
visitor's, so a new live or async conversation would notify as a later message. It does not take the first contact
message: in a conversation the team started, the contact's first answer would then notify everyone as a new conversation
instead of its assignee.

MCP **[Exists]**: `list_proactive_messages`, `create_proactive_message`, `update_proactive_message`,
`delete_proactive_message`; owners and admins to write. `create_chat_channel` and
`update_chat_channel` take `reply_preview`, `reply_sound`, `pre_chat`, `greeting_translations`, and
`update_chat_channel` keeps what is not given.

## 3. Jobs and events

No new jobs. No new realtime types. `inbox.updated` **[Exists]** carries every new setting.
`conversation.updated` gains `latest_page` **[Exists]**. Widget DOM events are in 5.

## 4. Widget screens and states

### 4.1 Focus and keyboard **[Exists]**

- DOM order is launcher, then panel.
- Opening by the launcher or a method moves focus into the panel: the composer on a thread, else the
  screen's heading (`tabindex="-1"`) or its first control. A new screen (Home, list, thread, app, app
  sub-screen) does the same. A re-render of the same screen keeps focus on the same control.
- Escape closes the launcher panel from the panel or the launcher, unless an inner control used it;
  focus returns to the launcher.
- At 480 px and narrower the open panel has `aria-modal="true"` and Tab stays inside it.
- Nothing takes focus on page load: embedded, the `open` attribute, a restored panel.

As built: `sdk/js/src/panel/focus.ts` keeps focus for the panel and each app. While an app screen without a
heading loads, focus waits on its first control and moves to the heading when that arrives. A control that a
re-render removes or disables hands focus to the composer or heading. The `open` attribute never takes focus,
also when it is set after the page load. `Escape` clears a filled search field before it closes the panel.

### 4.2 Staying open across pages **[Exists]**

`sessionStorage` key `yuva:<channel>:tab`: `{sub, open, view, drafts, prefill, suggest_off, pre_chat_off}`, drafts by conversation id or
`new`, text only, at most 65,536 characters each; `prefill` is a `compose` text the visitor has not touched. Restored after a load: open state and view
(a missing conversation or app goes to Home) and the draft of that thread. Cleared by `signOut()` or a
different identity subject. Without storage nothing is restored. The embedded
layout restores view and draft, not focus.

As built: an identity change counts only when the subject changes; a renewed token of the same subject keeps the
state, since pages set the token on every load. A visitor who signs in on the page they are typing on is the same
visitor, so their text, attached files and screen carry over to the new subject; a change from one subject to
another or to none clears them. A stored state with a subject is neither shown nor cleared while the page has given no token yet:
it is restored when the token of that subject arrives, cleared by another one, and replaced once the anonymous
visitor types; opening, closing or navigating leaves it. A message stays in `drafts` until it is delivered, so one
that failed or was cut off by a page load is back in the composer, even if the server had already taken it. A page
restored from the back/forward cache reads the state again and drops its attached files. The embedded layout never
sets `open`, so it does not open the launcher on the next page. An app reopens on its first screen. When a conversation is removed while it is
open, its text moves to the new conversation if that has none.

### 4.3 Replies while away **[Exists]**

A new reply is a `message.created` from a `member` or `bot`.

- **Preview** (launcher layout, panel closed, `reply_preview`, launcher not hidden): a bubble above the
  launcher with the author's name (else the inbox's) and two lines of text ("Attachment" without
  text), a dismiss button, one at a time (the newest). It is a button that opens that conversation,
  comes before the launcher in tab order, and is announced once by a polite live region. It never
  takes focus. After a page load, one unread conversation not yet previewed or dismissed shows it.
  Reading, dismissing or removing the message hides it; other tabs follow through the `storage` event.
- **Title**: while the document is hidden and there are unread conversations, the title is
  `(n) <title>`. It is restored when visible or read; a title the page set meanwhile is kept.
- **Sound** (`reply_sound`, not muted): a short generated tone when the panel is closed or the document
  is hidden, only after a pointer or key event on the page, once per message across tabs. No audio file.
- **Mute**: a toggle in the Home header when `reply_sound` is on, `aria-pressed`, remembered in
  `localStorage`.

As built: one key, `yuva:<channel>:replies`, holds the mute, the last tone's message time and, for up to 50
conversations, the newest message previewed, dismissed or read. A reply counts as previewed only once the page was
visible with its bubble; opening the panel ends the preview, and it does not come back on closing. After a page load
the message is fetched, because the conversation list has no author name. Reading in one tab also clears the badge
and the title's count in the others. A tab whose open chat is on screen takes the reply, so no other tab
rings for it. The title counts in every layout. `Escape` on the bubble dismisses it. The mute stays after
`signOut()`. The tone also works for the `embedded` layout while its page is hidden.

### 4.4 Pre-chat **[Exists]**

Never for identified contacts or for a field the contact already has (name; `email` or `typed_email`).

- `before_first_message`: a card above the composer on a new conversation with the asked fields.
  Send stays disabled until required fields are valid. Values are held in the widget and sent with
  `PUT /client/v1/contact` just before the first message, so an abandoned form creates no contact.
- `after_first_message`: the card appears under the first message with Save, and Skip when nothing is
  required. A required field disables further sending until saved.
- States: empty, invalid (`Enter your name.`, `Enter a valid e-mail address.`), saving, failed
  (`Could not save your details. Try again.`), limited (`Too many attempts. Wait a moment and try
  again.`), saved (the card goes; the confirmation card **[Exists]** takes over for an address).
- `403 forbidden` (setting turned off meanwhile) drops the card and sends the message.
- `ask_email_offline` keeps working; it does not ask when the address is already known.

As built: `sdk/js/src/panel/details.ts`. Typed values are kept in memory only and a page load drops them, since they
are personal data. The message stays in the composer while the details are saved, and with the reason when that fails.
`Enter` with something missing shows what, as send is disabled; an invalid optional address holds the message too.
Before the browser has a session the widget cannot know what the contact already has, so it asks. The
`after_first_message` card is the last thing in the thread, where the confirmation card is, in every conversation with a
message of the visitor except feedback. Save and Skip hide what is optional until the tab ends (`pre_chat_off` in
4.2); a required field is asked regardless. While the card asks for an address, the `ask_email_offline` card does not.
An address that was typed but never confirmed counts as known, so after its link ran out and the page was loaded again
no card asks for it. Any other error than `403 forbidden` keeps the card; `400` with an address shows
`Enter a valid e-mail address.`

### 4.5 Away line **[Exists]**

With `opens_at`, in the visitor's locale and time zone, in the thread header and on Home:
`We're away. Back today at {time}`, `… tomorrow at {time}`, `… {weekday} at {time}` (within 6 days),
`… {date} at {time}`. At `opens_at` the widget fetches the settings again. Without it, today's text. After closed days (M49) the date can be weeks away; `{date}` covers it.

As built: `sdk/js/src/panel/away.ts`. Home had no away text, so without `opens_at` it still has none; the thread header
keeps "We're away right now". A date in another year names the year. The line is redrawn at the visitor's midnight, so
"tomorrow" becomes "today". When the inbox still answers closed at `opens_at` (a device clock that runs ahead) or the
request fails, the line falls back to "We're away right now" and the widget asks again after a minute, then after as
long as it is already late. Some translations put the day after a colon ("Back: Monday"), as their weekday names would need
another case.

### 4.6 Suggested articles **[Exists]**

New conversation, inbox with `help`, at least 12 characters typed: 600 ms after the last key,
`GET .../help/search?q=<first 200 characters>&locale=&limit=3` without `final`, so drafts are not
counted. Up to three titles above the composer under "These might help", with a dismiss button that
holds until the next conversation. Opening one shows the Help app article; Back returns to the composer
with the text, and the article id goes as `help_article_id` **[Exists]**. No results, an error, `429`
or `404 help_off` show nothing. Searching creates no session.

As built: the text is trimmed and counted in characters, not UTF-16 units, and an unchanged query is not searched
again. "Until the next conversation" means until this one is started: the dismissal is kept in the tab state of
4.2 as `suggest_off`, so a page load does not undo it. An opened suggestion is not reported to `searches/click`,
since its search is not counted. Both the panel's and the article's Back return to the composer; after a page load
on the article they lead to Home, where the unsent text is still in the new conversation.

### 4.7 Proactive messages **[Exists]**

Launcher layout with a visible launcher, panel closed, no unread preview, anonymous allowed or signed
in, no conversation of the contact that is not closed. The timer counts time the document is visible
on a matching path; a path change (`popstate`, `hashchange`, and a 1 s check) restarts it. The first
message by position whose delay passed shows in the preview bubble style. Dismiss or open records
`{id: revision}` in `localStorage`; after a dismiss no other one shows in that tab. Opening it starts a
new conversation showing the text as the team's bubble; sending passes `proactive_message_id`. No
session, contact or request before the visitor sends. Before showing, settings older than 5 minutes are
fetched again.

As built: `sdk/js/src/panel/proactive.ts`, a chunk of its own (3.9 kB gzip, the bubble included) that loads when the
settings carry messages and the launcher is visible; `yuva.js` grows by 0.3 kB. "No request" means nothing about the visitor or
the message: the settings, and on showing the language file, are read, and opening loads the panel as the launcher does. Opening
the chat of a signed-in visitor starts their session as before; until then, on a browser without a stored session, the widget
cannot know their open conversations and shows the message. A session another tab stored since the page loaded loads the
panel, which decides from the conversations. The timer starts once the widget has read its settings. A shown
message stays while the new path still matches it, and a reply preview takes its place. Opening the chat another way while a
message shows records it like opening it. The dismissal in a tab is the same key,
`yuva:<channel>:proactive`, in `sessionStorage`. When the settings or the language file cannot be read, or a channel closed to anonymous
visitors gets no identity token, nothing shows and the widget tries again after a minute. The message being answered is
kept in the tab state of 4.2 as `proactive` until the answer is delivered or the visitor goes Home or to another conversation.
After sending, the stored `system` message takes its place; the widget shows `system` messages under the inbox's name.

### 4.8 Theme and place **[Exists]**

`theme="light|dark|auto"` (default `auto`, changes live) on `<yuva-chat>`, covering launcher, bubble,
panel and in-panel apps. CSS custom properties `--yuva-offset-x` and `--yuva-offset-y` (default
`20px`) on `yuva-chat` move launcher and panel; the panel's height shrinks to stay in the viewport.
Safe-area insets are added.

As built: both are CSS only, so a theme change redraws nothing and keeps focus and typed text; any other `theme`
value acts as `auto`. `--yuva-offset-x` counts from the launcher's side, and the panel's width shrinks as well as its
height (`100dvh`, so a mobile browser's toolbar is left out). The offsets need a unit, also `0px`. The embedded
layout and the full-screen panel at 480 px and narrower ignore them; the full-screen panel pads its top and bottom by
the safe area. The bubbles of 4.3 and 4.7 take both from the element they sit in.

### 4.9 Drag and drop **[Exists]**

Dragging files over a thread shows "Drop files to attach"; dropping does what the picker does, with the
same size, type and count notes. Channels without attachments show nothing, and the browser never
navigates to the file while the pointer is over the panel.

As built: the whole panel is the target while a thread is open; on Home, in the lists and in the apps a dropped file is
refused, and dragged text is left to the browser. The picker cut a selection at 10 files without a word, so the count
note, "You can attach up to 10 files.", is new and also shows for picked and pasted files. The shadcn composer
(`yuva-chat-composer`) had no count limit and now has the same one. It takes drops on itself, or on the element its
`dropArea` ref names; the `yuva-chat` block passes its whole panel, and the hint covers the composer.

## 5. SDK surface

- **[Exists]** `compose(options?: {text?: string})`: opens a new conversation, `text` prefills the
  composer (editable, never sent by itself). As built: text the visitor typed stays and `text` goes below it; an
  earlier prefill they did not touch is replaced; the same text is not added twice. The prefill counts as unsent
  text in 4.2 and is not searched for suggestions (4.6) until the visitor edits it.
- **[Exists]** attribute `launcher="hidden"`: no launcher, preview or proactive bubble; `open()` and the
  rest work. Title and sound still follow the settings. As built: it changes live, the panel takes the launcher's
  place at the bottom, and closing gives focus back to the element that had it when a method opened the panel.
  4.3 and 4.7 read the attribute for their bubbles.
- **[Exists]** `yuva-open`, `yuva-unread`, `yuva-close`, `yuva-conversation-started` `{conversationId}`,
  `yuva-message-sent` `{conversationId}`; no message content, all bubbling and composed except `yuva-unread`,
  which stays on the element. As built: `yuva-close` follows only a `yuva-open`, and neither fires for the embedded
  layout. A conversation's first message fires both `yuva-conversation-started` and `yuva-message-sent`, as does the
  Feedback app; a message is reported once, by the tab that sent it, when the server has it.
- **[Exists]** `<YuvaChat>` in `useyuva/react` and `useyuva/nuxt`: `launcher`, the events, and `open`, `close`,
  `compose` through a ref (also `element`). Both take `theme` (4.8). As built: a prop that becomes
  undefined removes its attribute, and a `channel` set after the element is on the page starts the chat as one present from the beginning does.
  An `identityToken` function is read through its latest value, so a new one does not restart the chat; one that
  becomes null signs out. Another user without that step needs a new `key`.
- **[Exists]** headless: `client.updateContact({name?, email?})`.
- **[Exists]** headless: `sendMessage` sends the current page
  unless `clientInfo: false` or `page_url: null`, `createYuvaClient({locale})`. As built: `sendMessage` also takes its
  own `page_url` and `page_title`, sent also with `clientInfo: false`; the start of a conversation sends the page
  regardless of `clientInfo`. `setLocale(locale)` changes the language of a running client.
- **[Exists]** headless: `startConversation` takes `proactive_message_id`, as JSON and multipart.
- **[Exists]** shadcn blocks: pre-chat form, away line; file drop (4.9). No preview, sound or proactive bubble
  there: the host owns its page. As built: `YuvaChatComposer` renders the form (`yuva-chat-details.tsx`) above the message
  field in both timings, where the block has its confirmation card, so a composer used alone has it too. `useYuvaChat()`
  decides what to ask (`asking`) and has `saveDetails` and `skipDetails`; the skip is kept per contact in
  `sessionStorage`. The hook starts a session when it mounts, so here an abandoned form does not mean that no contact
  exists. The away line is in the header only, as the block has no Home; without `opens_at` the line is as before
  (the reply time, else "Away"). `ask_email_offline` no longer asks when an address was typed.
- **[Exists]** Swift and Kotlin send their locale (greeting language, 2.4). They get no pre-chat form.
- Every new string is in all widget catalogs. `yuva.js` grows by at most 3 KB gzip; the bubble and its
  scheduler load on first use.

## 6. Panel

Strings in all 47 panel languages; every new card, list and dialog works at 390 px, by keyboard, in light
and dark. Chat channel page, existing save cards:

- **Visitors** card: "Ask for name" and "Ask for e-mail" (Off, Optional, Required), "When to ask", next to
  anonymous and offline e-mail. A note when the inbox has no e-mail channel: `Add an e-mail channel so
  replies can reach this address.` **[Exists]**
- **Notifications** card: "Show a preview of new replies", "Play a sound for new replies". **[Exists]**
  - As built (#313): both cards use checkboxes, as `settings-forms.md` asks inside a form with a Save button. "When to
    ask" is disabled while neither field is asked. The note shows while either e-mail setting asks for an address. A
    `400` that names a field of the card shows at that field in the server's words; one that names a field of another
    card shows in the foot of the card that was saved. Agents could not open a channel's page before: they now open a
    chat channel's page from the inbox's channel list and see all its chat cards read only, without the install code,
    the sites seen, attachments and removal.
- **Greeting translations**: under the greeting on the channel and on the inbox's chat tab, a language
  row per translation, add and remove. **[Exists]**
  - As built (#314): "Greeting by language" in the Appearance card of the channel and the Chat window card of the inbox.
    A row holds one text; adding and removing count as changes of the card and are stored with its Save. A row without a
    text, or a list without a greeting above it, is not sent: the row or the greeting says why. A text the server
    refuses shows the server's words at its row. At 50 languages the picker gives way to the limit. The list goes out as
    a whole and only when it changed, and the inbox's color and logo go back as stored, so an inbox without a color
    does not get the panel's default one. Agents see the rows read only, and nothing when there are none.
- **Proactive messages** section: list with name, pages, delay, on/off, conversations started; drag or
  move up/down to order; dialog to add and edit; delete confirms. States: loading, empty (`No proactive
  messages yet`), error with retry, at 20 the add button is disabled with the reason; agents see it
  read only. **[Exists]**
  - As built (#315): the card follows the chat cards, before the install code. A row opens the dialog; its switch and a new
    order apply at once and go back when the server refuses them. The order changes by dragging the handle, by Alt with
    the arrow keys on it, or by "Move up" and "Move down" in the row's menu. The dialog holds every field, pages one per
    line, and an edit sends only the fields that changed. A value the server refuses shows its words at the field. Agents
    open the same fields read only. There is no member event (2.6), so another member's change shows when the list is
    read again, not live.
- Conversation details: "Page" row, "Latest page" row when its URL differs. **[Exists]**
  - As built (#316): both are in the Links section, with the title, else host and path, and a link. A conversation that
    has no start page shows "Latest page" alone. The row follows `conversation.updated`, which is sent for a new URL
    only, so a title that changes on the same URL shows with the next event or read.

## 7. Tests

- `api/internal/api/chat_test.go`: notification and pre-chat settings keep on absent; every pre-chat
  error; name never overwrites a member's; `opens_at` over a weekend and both daylight saving changes;
  greeting language order and no maps on `/client/v1`; latest page rules and events.
- `api/internal/api/proactive_test.go`: permissions for owner, admin, agent, key, OAuth, MCP; other
  workspace `404`; limit; dropped foreign id; system message order; delete keeps the message.
- `sdk/js/test/yuva-chat.test.ts`: focus moves and Escape, restore and clear, preview, title, sound
  gate, pre-chat, away line, suggestions, proactive rules, methods, events, theme, drop.
- Running-product check: keyboard pass, two tabs, phone width, dark, a second language.

## 8. Docs

`docs/widget.md` and `docs/headless.md` in en, tr and de; `docs/mcp.md` in en, tr and de;
`docs/architecture.md` (Live chat and async messaging, contact writes, audit actions) and
`docs/roadmap.md` M50 in English. The widget's storage table lists the new keys; the privacy text says
suggestions send the typed words to the help search and the latest page is kept.

## 9. Left out

Social channels, AI answers, open tracking, journeys, A/B tests, exit intent, targeting by visitor
attributes or visit counts, proactive view counts, browser push for web visitors, custom pre-chat
questions beyond name and e-mail, transcript download (mail is M49), an image viewer, pre-chat and
previews in the mobile SDKs.
