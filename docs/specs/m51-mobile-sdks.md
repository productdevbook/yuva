# Mobile SDKs: what the widget has (M51)

The Swift and Kotlin SDKs get files, an unread badge, e-mail capture, the help center, What's new, the
roadmap and messages that survive being offline. Server changes are three small ones; there is no
migration.

Tags: **[New]** does not exist, **[Change]** changes what exists (with the reason), **[Exists]** read in the
code and used as is.

## Decisions

1. The badge counts unread conversations, as the widget's `unread` does, not unread messages. The server
   counts them in one request, so an app does not page through every conversation. **[Exists]**
2. **[Exists]** The roadmap reads accept an `app` channel's key. Reason: `ClientInbox.roadmap` was already sent
   to app sessions, but the three reads answered `404` for an app key, so an app could not show what it was told
   existed. This reverses "Not in M21: the roadmap in the Swift and Kotlin SDKs" in `docs/architecture.md`, and
   "What's new screens in the Swift and Kotlin SDKs" in "Not in M22" is reversed too. Both notes say so.
3. **[Exists]** `ask_email_offline` is a setting of `app` channels. Reason: it was stored for them, always
   `true`, and no API, MCP tool or panel control could turn it off. Harmless while no app screen asked; not once
   the SDKs ask.
4. **[Exists]** The SDKs ask for an e-mail address only of anonymous users without a verified address. The widget
   also asks identified users who have none; in an app the host signed the user in and owns that address.
5. **[Exists]**: Voting, suggesting and replying on the roadmap need an identified session (`identityToken`).
   There is no reader sign-in window in the SDKs. An anonymous user reads and is told to sign in to the app;
   the host may pass a callback that starts its own sign-in.
6. Help articles (**[Exists]**) and What's new entries (**[Exists]**) are sanitized HTML from the server, shown
   in a system web view with JavaScript off. No third-party rendering dependency. Links open in the system
   browser, links between articles too.
7. **[Exists]** Unsent messages, drafts and downloaded attachments are device data: kept per channel, never in
   device backups, deleted at sign-out and when another user signs in.
8. **[Exists]** `sdk/` stays MIT with no new third-party dependency. Text comes in the 47 languages the SDKs
   already ship; where the widget has the same sentence, the SDKs use the same wording.

## Contract

No migration. No new table, job, webhook, realtime type, scope or MCP tool.

### Unread count [Exists]

`GET /client/v1/unread`, `operationId: getClientUnread`, tag `client`, security `contactSession`.

`200` `ClientUnread`:

| Field | Type | Meaning |
|---|---|---|
| `conversations` | int32, required, ≥ 0 | The session contact's conversations of this inbox, of both kinds, not in the trash, with a reply not read: the same rule as `ClientConversation.unread` |

| Status | Code | Message |
|---|---|---|
| 401 | `unauthenticated` | `start a contact session and send its token` |
| 403 | `contact_blocked` | `this contact may not chat` |
| 403 | `origin_not_allowed` | `this origin may not use the channel` |

Nothing is written. Another contact's, inbox's or workspace's conversations are never counted.

As built: `GetClientUnread` in `api/internal/api/client_conversations.go` runs `CountUnreadForContact`
(`queries/app_push.sql`), the query that already gives a push its badge, so the app's number and the push's
are the same; `chat.sql` has no second one. As with every contact request, a session not used for a while has
its last use and expiry moved.

### Roadmap reads for app channels [Exists]

- `GET /client/v1/channels/{channel_key}/roadmap`
- `GET /client/v1/channels/{channel_key}/discussions?kind=idea` (`stage`, `q`, `sort`, `cursor`, `limit`)
- `GET /client/v1/channels/{channel_key}/discussions/{discussionId}`, ideas only

An `app` key is accepted and needs no `Origin`. With a contact session of the same channel the caller's own
waiting ideas and replies are included and `mine`, `voted`, `following` are filled, `private, no-store`.
Unchanged for app keys: page threads (`kind` absent or `page`) answer `404 not_found`
(`no chat or app channel has this key` on the list, `no such discussion` for a page thread by id); page
ratings and reader tokens stay chat only. Errors that stay: `404 roadmap_off`
(`this inbox has no public roadmap board`), `401 unauthenticated`, `429 rate_limited`
(`too many requests; try again in …`).

Writes already work for an app session **[Exists]**, under the session's inbox:

| Call | Errors the SDK handles (code, message) |
|---|---|
| `POST /client/v1/discussions` with `kind: idea`, `title`, `body`, `Idempotency-Key` | `403 sign_in_required` `sign in to write in discussions`; `403 suggestions_off` `this board takes no suggestions`; `429 suggestions_full` `too many suggestions wait for a member; try again later`; `404 roadmap_off` |
| `POST /client/v1/discussions/{id}/posts`, `Idempotency-Key` | `403 sign_in_required`; `403 discussion_locked` `the thread is locked`; `404 not_found` `no such discussion` |
| `PUT`, `DELETE /client/v1/discussion-posts/{postId}/vote` | `403 sign_in_required`; `403 forbidden` `you cannot vote for your own post`; `409 idea_closed` `this idea is shipped or closed and takes no new votes` |

An anonymous app session gets `sign_in_required` on votes too.

As built: `discussionChannel` in `api/internal/api/discussions_client.go` takes both kinds of key, and
`pageDiscussionsOn` keeps page threads from an app key.

- With `YUVA_ROADMAP=off` the idea list says `this inbox has no public roadmap board` like the other two reads,
  also to a chat key; before it said `roadmap boards are off on this server`.
- A reply by an app session to an idea that is gone answered `403 discussions_off`; it is `404 not_found` as in
  the table now. A chat session on a channel with discussions off still gets `403 discussions_off`.
- Identified users publish at once, so waiting posts are those of a contact marked as spam, or ones the same
  contact wrote elsewhere before (as a reader on a page).

### App channel e-mail setting [Exists]

- `AppChannel.ask_email_offline`: boolean, required.
- `AppChannelInput.ask_email_offline`: boolean, optional; on create default `true`; on update absent keeps the
  stored value (before, every update rewrote it to `true`).
- MCP `create_app_channel` and `update_app_channel` take `ask_email_offline`
  ("ask signed-out users for an e-mail address when nobody is available").
- The SDKs keep reading `ClientInbox.chat.ask_email_offline` **[Exists]**.

Who may change it **[Exists]**, as any channel setting:

| Caller | May change |
|---|---|
| Owner, admin | yes |
| Agent | no, `403 forbidden` |
| API key, OAuth token, MCP | with `inboxes:manage`, acting for an owner or admin where the channel endpoints require it today |
| Contact session | no; reads the value |

A channel of another workspace is `404 not_found`. `ask_email_offline` on a channel that is not `app` sits in
`app` and is refused like any `app` block there. No audit entry, as for the chat channel's switch.

As built: a key or token without `inboxes:manage` is `403 insufficient_scope`. The MCP tools also return
`ask_email_offline` for app channels. While it is off, `PUT /client/v1/contact` refuses an `email` with the same
`403` as `PUT /client/v1/contact/email`.

### Used as is [Exists]

| Need | Endpoint or field |
|---|---|
| Inbox settings before a session | `GET /client/v1/channels/{channel_key}` |
| E-mail capture | `PUT /client/v1/contact/email`; `ClientContact.email_confirmation`; `contact.updated` on `/client/v1/realtime` |
| Files | multipart on conversations, messages and feedback; `ClientInbox.attachments` |
| Help | `/client/v1/channels/{channel_key}/help`, `/help/search`, `/help/collections/{id}`, `/help/articles/{id}`, `/reactions`, `/help/searches/click` |
| Article from a conversation | `help_article_id` on `POST /client/v1/conversations`; `cards` on a message |
| What's new | `/client/v1/channels/{channel_key}/whats-new`, `/{entryId}`; `ClientInbox.whats_new.latest_published_at` |
| Safe resend | `client_id` on conversations and messages: a repeat returns the stored one |

## SDK surface

Both SDKs, same names in the platform's style. Every new model field decodes as optional: an older server
simply hides the feature.

### Models [Exists]

`YuvaInbox.askEmailOffline`, `.help`, `.roadmap`, `.whatsNew`; `YuvaContact.emailConfirmation`
(`email`, `state`: `sent | undeliverable | confirmed | limited`, `expiresAt`); `YuvaMessage.cards`;
`YuvaEvent.contactUpdated(contact)`. Unknown enum values decode to a safe default, not an error.

**[Exists]** `askEmailOffline`, `emailConfirmation` and `contactUpdated`. As built: a confirmation whose
`state` the SDK does not know decodes as no confirmation. The client keeps `session.contact` current from
`setContactEmail` and `contact.updated`.

**[Exists]** `YuvaInbox.help` and `YuvaMessage.cards`. As built: a card has a `kind` (`article`, anything
else is `unknown`), `articleId`, `locale`, `title`, `excerpt` and `url`; one that cannot be read is left out
without losing the message.

**[Exists]** `.whatsNew` and `.roadmap`. As built: one that is there but cannot be read still counts as offered, with
empty fields and suggestions off.

### Unread [Exists]

- iOS: `client.unread`, a `@MainActor` observable like `client.updates`, with `messages: Int`,
  `whatsNew: Int` and `refresh() async`.
- Android: `client.unread.messages` and `.whatsNew` as `StateFlow<Int>`, `suspend fun refresh()`.
- Refreshed: `start()`, `identify()`, app to foreground, after the SDK's own `POST …/read`, realtime
  `message.created`, `conversation.created`, `conversation.removed`, `resync_required` and reconnect (bursts
  collapse to one request), and `refresh()`, which the host calls when its push arrives. The `read` frame is no
  reason to refresh: it says how far members have read. Nothing tells the app that the contact read on another
  device, so that shows at the next refresh.
- While the app is in the foreground and a session exists, `unread` holds the realtime connection, so the
  badge moves without any Yuva screen. It closes in the background.
- `refresh()` never creates a visitor: with no stored session and no identity token it sets `0` without a
  request. `signOut()` sets both to `0` at once.
- A failed request keeps the last number. A server without the endpoint (`404`) leaves `0`.

As built:

- Events are collected for 300 ms, then counted once. `refresh()` counts at once; asked again while a request runs,
  it counts once more after it.
- An anonymous session that expired is resumed by its visitor id. One the server refused (`401`) gives `0` until the
  app starts a session again, since asking for a new one could create a visitor.
- An answer that arrives after `signOut()`, or after another user came in, is dropped.
- The connection closes in the background unless a Yuva screen or the host still collects `events()`; that part is as it
  was. A client the host has let go gives it up: on iOS when it is released, on Android when a newer client for the same
  channel is created.
- The connection makes the contact `online` while the app is in the foreground, so a reply then moves the badge. If it
  is still unread when the app goes to the background, Yuva sends its push then.

### E-mail capture

`setContactEmail` **[Exists]**; the thread screen **[Exists]** uses it. Errors: `400 validation_failed`
`email is not a valid address`, `403 forbidden` `this channel does not ask for an e-mail address`,
`429 rate_limited`.

### Files

`YuvaUpload` **[Exists]** takes any type. **[Exists]** an upload from a file URL or content URI that reads the
size first and refuses with the existing `413 attachment_too_large` / `415 attachment_type_not_allowed`
before loading the file. At most 10 files per message **[Exists]**.

As built: `client.upload(contentsOf:)` (iOS) and `client.upload(uri)` (Android). The limit is the smaller of
`maxAttachmentSize` and the channel's. Android providers may report no size, so there reading stops just past
the limit.

### Help, What's new, roadmap [Exists]

`publicInbox()`; `help(locale)`, `searchHelp(query, locale, limit, final)`, `helpCollection(id)`,
`helpArticle(id)`, `rateHelpArticle(id, rating, previous, locale, search)`,
`helpSearchClicked(query, locale, articleId)`; `startConversation(..., helpArticleId:)`;
`whatsNew(locale, cursor)`, `whatsNewEntry(id)`, `markWhatsNewSeen(publishedAt)`;
`roadmap()`, `ideas(stage, sort, query, cursor)`, `idea(id)`, `suggestIdea(title, body)`,
`replyToIdea(id, body)`, `voteIdea(idea, voted)`.

Public reads need no session and create no contact; with a stored session the roadmap reads send it, so
votes show.

**[Exists]** `publicInbox()`, the help members and `startConversation(..., helpArticleId:)`. As built:
`helpCollection` and `helpArticle` take a `locale` too. Without one, reads and `searchHelp` send the device's
first language.

### Outbox [Exists]

`client.outbox`: `send(conversationId?, body, attachments, helpArticleId?)`, `pending(conversationId?)`,
`retry(clientId)`, `discard(clientId)`, `draft(conversationId?)`, `setDraft(conversationId?, text)`, and
`YuvaEvent.outboxChanged(conversationId?)`. `sendMessage` and `startConversation` stay as they are (they
throw); the SDK's screens use the outbox.

| Failure | What happens |
|---|---|
| no network, timeout, `429`, `5xx` | stays `queued`, retried with backoff (`Retry-After` honored) |
| `401` | new session once, then as above |
| any other `4xx` | `failed`, kept with its code and message; only the user retries or deletes it |

- Sent in order, one at a time per conversation, always with the first `client_id`. Messages typed after an
  unsent first message join the conversation that first one creates.
- Flushed at `start()`, app to foreground, realtime reconnect, thread opened and Retry. Nothing runs while
  the app is not running; no background task and no new permission.
- Stored under the app's private files, excluded from backup, per channel key and contact. At most 50
  messages and 100 MiB; over that `send` throws `outbox_full` (client-side code,
  `too many messages are waiting to be sent`). Drafts untouched for 30 days are dropped; queued messages
  stay until sent or discarded.
- Deleted: `signOut()`, `identify()` as a different user, a conversation's own on
  `conversation.removed`. With `merged_into_id` they move to that conversation instead. Anonymous to
  identified keeps them (the server moves the conversations).

As built:

- Without a `conversationId` the calls mean the conversation that does not exist yet; there is at most one. When
  its first message is sent, the others and its draft move to the new conversation. The same happens when the
  server answers a message to a trashed conversation from a new one.
- `408` counts as a timeout, and a second `401` after the new session stays `queued`. A failed message does not
  hold up the ones after it; retried, it goes to the conversation they created.
- Backoff doubles from 1 second to 60. A flush cuts it short, but not a `Retry-After`; only `retry(clientId)`
  does.
- There is one directory per channel, not one per contact: its index names the user it belongs to, so it is only
  ever one contact's, and offline the contact may not be known yet. Another user's token deletes it as soon as
  the host returns it, before the server is asked, so it also happens offline. An open thread then empties its
  composer if it still holds the restored draft, also when the user added to it.
- `send` also throws the existing `413` and `415` before anything is stored. The `outbox_full` error has status
  `0`. A stored file that cannot be read makes the message `failed` with `attachment_unreadable`.
- Android keeps it in `noBackupFilesDir`, at `yuva/<channel key>/outbox`. The app comes to the foreground when its
  first activity starts, a rotation included. An old client that is still in memory after the host replaced it
  does not send the messages of the user who came after.

## Screens and states

### Conversation list [Change]

Reason: the widget's home shows what else the inbox offers; the app has no way in. Without a `section`, up to
three rows above the list, each only when the session's inbox has it: **Help center** (`help`),
**What's new** with its unread number (`whats_new`), **Roadmap** (`roadmap`) (**[Exists]**). With
`section` set the host has chosen, and no rows show. `inbox.updated` adds and removes them live. An
unsent message shows as the preview, marked "Waiting to send" or "Not sent" (**[Exists]**). The Help center row
**[Exists]**.

As built: messages for a conversation that does not exist yet have a row of their own, which opens the
new thread. When the list cannot load, the conversations with unsent messages are shown, so they can be opened
offline. The Help center row also stands above the empty list and the one that could not load.

Each screen also opens on its own: `YuvaHelpView(client, article:, query:)` (**[Exists]**),
`YuvaWhatsNewView(client, entry:)`, `YuvaRoadmapView(client, idea:, onSignInRequired:)` (**[Exists]**). On Android each
also takes `onClose`.

### Thread: e-mail card [Exists]

Shown after at least one sent or waiting message, when the user is anonymous, has no verified address and
`ask_email_offline` is on. "Nobody available" is `open_now` false, or mode `async`, or presence not available.

| State | When | Shows |
|---|---|---|
| ask | nobody available, no confirmation | "Nobody is available right now. Leave your e-mail and we'll send the reply there too.", field, Save |
| sent | `sent` and not expired | "Check your inbox", "We sent a link to {address}. Open it so replies reach you by e-mail.", Change address, Send again |
| limited | `limited` | "We couldn't send the confirmation now. Try again later.", Change address, Send again |
| undeliverable | `undeliverable` | "We couldn't reach {address}", "That address doesn't accept mail. Check it for a typo.", field |
| confirmed | `confirmed` | "Replies will also reach {address}" |
| saved | saved, no confirmation returned | "Thanks! Once you confirm {address}, we'll e-mail you if you're gone when we reply." |
| editing | Change address | field with the address, Save, Cancel |

`contact.updated` moves the card live, and `resync_required` reads the contact again; an expired `sent` goes
back to ask. Save is disabled while sending and for an empty field; an invalid address shows its message under
the field. `403` hides the card.

As built:

- Only ask needs "nobody available"; the other states stay when someone comes online. An expired `sent` is
  treated as no confirmation, so it asks again only while nobody is available.
- Confirmed is the one state with a verified address: the server moves the address to `email` when it is
  confirmed.
- The messages are the widget's: "Enter a valid e-mail address." (`400`), "Too many attempts. Wait a moment and
  try again." (`429`), "Could not save your e-mail address. Try again."; without a network the SDKs' own "No
  connection. Check your internet and try again.". Send again answers "We sent it again.".

### Composer: files [Exists]

The attach button opens a menu: **Photos** (when images are allowed) and **Files** (when a type that is not
`image/*` is allowed); with one choice it opens it directly, with none it is hidden. iOS uses
`fileImporter`, Android `OpenMultipleDocuments`, both restricted to the channel's types (`*/*` is any file).
Chosen files show as chips with name, size and remove. Refusals use the existing messages. The Android
text "This kind of file can't be sent. Choose a photo or screenshot." **[Exists]** became "This kind of file
can't be sent." because files are now offered. The feedback form takes files the same way. A sent file
opens in Quick Look (iOS, with share) or the system viewer (Android **[Exists]**).

As built:

- The same text changed on iOS, which had it too.
- Chosen pictures keep their thumbnail with remove; other files are chips with name, size and remove.
- Photos are converted to JPEG, so Photos shows when `image/jpeg` is allowed and the size checked is the
  converted one. A picture chosen under Files is sent as it is.
- Before the inbox's limits are known, and for a server that does not send them, only Photos is offered.
- An eleventh file is not added and shows "You can attach up to 10 files.".

### Thread: waiting messages [Exists]

Sending shows "Sending…"; queued "Waiting to send"; failed the reason, **Try again** and **Delete**. The
composer restores its draft, text only.

As built: a full outbox shows "Too many messages are waiting to be sent." and leaves the text and files in
the composer. When the conversation is removed while its thread is open, its unsent messages go too; the text in
the composer stays.

### Help [Exists]

| Screen | Content |
|---|---|
| Home | search field, Popular articles, collections (sub-collections indented), "Message us" |
| Search | results with highlighted words, "No articles found."; `partial` is shown as results |
| Collection | description, sub-collections, articles |
| Article | title, body, "Was this helpful?" Yes / No, "Thanks for your feedback", Related articles, "Still stuck?" with "Message us" |

- Loading: "Loading…". Failure: "Could not load this. Try again." with Try again. `help_off`: the same, and
  the list row goes away. `404 not_found` `no such article`: "This article is no longer available."
- The locale is the device's; a `fallback` article shows as it comes. Search and click errors
  (`query_empty`, `locale_not_offered`, `rate_limited`) are silent except an empty result.
- `final=true` on Enter, on opening a result, or 1.5 s without typing. Opening a result sends the click.
  Changing Yes/No sends `previous`.
- "Message us" from an article opens a new thread whose conversation carries `help_article_id`; leaving that
  thread without sending forgets it.
- A message's `cards` show as article cards; the body's trailing "title - url" lines that repeat them are
  removed. A card opens the article in the app, or its `url` in the browser when the app cannot.

As built:

- Search starts at 2 characters and asks 250 ms after the last one. `final=true` goes once per query. A search
  refused with `rate_limited` keeps the results already shown.
- Yes/No and clicks send the article's own locale, not the device's: the server refuses a locale the center does
  not offer. The answer is remembered in memory, for `previous`, until `signOut()`, another user or the end of the
  app. If sending fails the choice goes back to what it was.
- `help_off` reads the inbox again only when there is a session, and that removes the list row. A collection that
  no longer exists shows the general failure.
- A card opens the article in a sheet over the thread. A card of an unknown kind, or one in an inbox without a
  published center, opens its `url`. The conversation list's preview is the server's text and keeps the
  "title - url" line.
- Android: `YuvaHelpView` also takes `modifier` and `onClose`, as the other views do. The article of a card covers
  the thread instead of a sheet, and Back returns to it. Yes and No are the connected buttons of the other
  two-way switches. The page takes its colours from the host's `MaterialTheme`, not from the system's dark mode.

### What's new [Exists]

List newest first: picture, labels (New, Improved, Fixed), date, title, excerpt, "Unread" dot; Load more.
Tap: the entry. Empty: "Nothing here yet." Unread is the entries published after the newest one seen on this
device, or in the last 30 days on a first run; the feed is read only when `latest_published_at` is newer
(the widget's rule). Opening the list marks the newest seen. The mark is not personal and survives sign-out.

As built:

- Client: `whatsNew(locale, cursor, limit)`, `whatsNewEntry(id, locale)`, `markWhatsNewSeen(publishedAt)`. The feed is
  always read past the HTTP cache, since its 60 s could hide the entry the badge just announced.
- The number needs a session, because `latest_published_at` comes with the session's inbox; without one it is `0`. It
  counts at most the ten newest entries. Without a new entry or a new mark the feed is not read again.
- Opening the list sets the number to `0`. The dots mark the entries that number counted: all of them stay until the
  list is closed, whichever entry is opened, and none is there the next time, as in the widget. An entry opened on its
  own marks nothing.
- An empty feed and `whats_new_off` show the same empty state; the latter reads the inbox again when there is a
  session, and that removes the row.

### Roadmap [Exists]

- Home: name, description, stage tabs Ideas, Planned, In progress, Shipped with counts, sort Top / New,
  rows with vote button, title, "Replies: n"; "Suggest" when `suggestions` is not `off`.
- Idea: stage, body, replies with a "Team" tag, "Write a reply". Own waiting posts show "Waiting for
  approval". "No replies yet."
- Suggest: title, description, up to 3 "Similar ideas" (`q`), "Send idea"; then "Thanks! The team will
  review your idea before it is shown." or "Thanks! Your idea is on the board."
- Anonymous: the vote button, Suggest and reply show "Voting and suggesting need a quick sign-in." and call
  `onSignInRequired` when given. Own idea: vote disabled. Shipped: no new votes.
- Errors: "Could not send. Try again.", "Too many attempts. Wait a moment and try again.",
  "You seem to be offline."; a vote that fails goes back to what it was.

As built:

- Client: `roadmap()`, `ideas(stage, query, sort, cursor, limit)`, `idea(id)`, `suggestIdea(title, body)`,
  `replyToIdea(id, body)`, `voteIdea(idea, voted)` and `canJoinRoadmap`. Reads carry the session when one is stored or an
  identity token can start one, and never create a visitor. Writes without an identified user fail with
  `sign_in_required` on the device, without a request.
- An unknown `stage` counts as `closed`, so it has no vote; unknown `suggestions` as `off`.
- `discussion_locked` shows "This discussion is locked." and reads the idea again, which hides the field.
  `idea_closed` reads the idea again. `suggestions_off` reads the board again, which hides Suggest. `suggestions_full` and
  `rate_limited` show "Too many attempts…". `roadmap_off` empties the screen and removes the row as `whats_new_off` does.
- A suggestion or a reply sent again after a lost answer carries the same `Idempotency-Key`, so it is stored once.
- After `onSignInRequired` the host signs the user in and calls `identify()`; the next tap works, and the lists are read
  again. The row in the conversation list opens the roadmap without that callback, so there only the sentence shows.
- A post without formatting is shown as text, any other in the web view of the help articles.

All screens: Dynamic Type and font scale, VoiceOver and TalkBack labels, right to left, dark mode, the
inbox's branding colour as the other screens use it.

### Panel [Exists]

App channel settings, in the section with platforms and "who can write": a switch **Ask for e-mail**, "When
nobody is available, signed-out users are asked for an address so replies reach them. Needs an e-mail channel
in the product." Saved with the section; errors inline as the section does; read-only for agents as the
section is.

## Device data and privacy

- Attachments are downloaded to one directory per channel (`tmp` on iOS, `cacheDir` on Android).
  **[Exists]** `signOut()` and `identify()` as another user delete it and the in-memory images. Reason: the
  files stayed for the next user of the device.
  As built: `yuva/<channel key>` in there. A user is another one when the `sub` of the identity token changes or
  the token goes away; an anonymous user who signs in keeps the files. A download still running at that moment
  is dropped, not stored.
  Up to 0.8.0 files were saved in `yuva/<attachment id>` on Android and `tmp/<attachment id>` on iOS. Android
  deletes the old directories when a client is created. iOS leaves them to the system's cleanup of `tmp`: they
  cannot be told apart from the host app's own directories there.
- **[Exists]** `YuvaKit` ships `PrivacyInfo.xcprivacy`: no tracking; `UserDefaults` reason `CA92.1`; e-mail
  address, customer support, other user content, photos or videos, user ID, device ID and diagnostics,
  linked, for app functionality. Reason: the package reads `UserDefaults`, as `YuvaAnalytics` does.
  As built: diagnostics is Apple's "other diagnostic data" type. A name reaches the server only when the
  host puts it in the identity token, so the host declares Name; the README and `docs/mobile.md` say so.
- Server retention and deletion are unchanged: nothing new is stored.

## Tests

| File | Covers |
|---|---|
| `api/internal/api/client_unread_test.go` | zero, two replies in one conversation count 1, read, trash, feedback kind, other contact, inbox and workspace; 401, blocked |
| `api/internal/api/roadmap_client_test.go` | app key reads board, list and idea; own pending idea with a session; page threads `404`; anonymous writes `sign_in_required`; private board `roadmap_off` |
| `api/internal/api/client_channel_test.go` | app `ask_email_offline` default, off, kept by an unrelated update, `PUT contact/email` 403; agent refused |
| `panel/test/appForm.test.ts` | the switch is read and sent |
| `sdk/swift/Tests/YuvaKitTests/{Unread,EmailCapture,Files,Outbox,Help,WhatsNew,Roadmap}Tests.swift` | per item |
| `sdk/kotlin/yuva/src/test/kotlin/dev/yuva/{Unread,EmailCapture,Files,Outbox,Help,WhatsNew,Roadmap}Test.kt` | per item, same cases |

## Docs

- `docs/mobile.md`, `docs/tr/mobile.md`, `docs/de/mobile.md`: files, badge, e-mail card, help, What's new,
  roadmap, offline sending, device data, the new views and client members.
- `help-center.md`, `whats-new.md`, `roadmap-board.md` (en, tr, de): say the apps show them.
- `docs/architecture.md`: "In-app messaging (mobile)", the two "Not in" notes, `GET /client/v1/unread`.
  `docs/roadmap.md`: M51.
- `sdk/swift/README.md`, `sdk/kotlin/README.md`; both sample apps show the badge and open each screen.

## Left out

Mailing list and status page screens (the clients and the status line exist), a reader sign-in window,
push for What's new or ideas, badge numbers in the push payload, background upload after the app is closed,
page-matched article suggestions (an app has no page URL), following ideas from the app, native HTML
rendering, discussion threads in apps.
