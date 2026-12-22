# Headless

Everything the panel and the widget do is open to your own code: your own inbox on `/v1`, your own
chat on the contact API, or a bot that answers with drafts. Working code is in
[`examples/`](../examples), MIT licensed.

## API keys

Your code talks to `/v1` with an API key. Owners and admins make keys in Settings → API keys, or on
the server:

```sh
yuva api-key create --workspace <id|name> --name "Support bot" --scope conversations:read --scope messages:write
```

Give a key only the [scopes](#scopes) it needs (no `--scope` means all); `--inbox <id>` limits it
to some inboxes. Every key is a bot whose name shows on what it writes. Keep keys on your servers.

## Your own inbox UI

Read and write conversations with the typed client (`npm install useyuva`):

```ts
import { createYuvaApi } from "useyuva/api";

const api = createYuvaApi({ server: "https://support.example.com", apiKey: process.env.YUVA_API_KEY! });
const { data } = await api.GET("/v1/conversations", { params: { query: { status: ["open"] } } });
```

In Go: `github.com/productdevbook/yuva/sdk/go/client` ([README](../sdk/go/README.md)). Other
languages: the [OpenAPI contract](../openapi/openapi.yaml). A UI for your team can act as each
member through [OAuth](mcp.md#oauth).

To follow changes, either:

- **Poll the event feed.** Start from `GET /v1/events/latest`, then call
  `GET /v1/events?after=<position>&limit=100`, handle `events`, store `next`, and repeat at once
  while `has_more` is true. See [`examples/inbox-feed`](../examples/inbox-feed).
- **Keep a WebSocket open** on `GET /v1/realtime` with `Authorization: Bearer <key>`. Reconnect
  with `?last_event_id=<last id handled>` to get what you missed.

## Your own chat UI

Contacts use the contact API (`/client/v1`) with their own session, never an API key.
`createYuvaClient()` wraps it without any DOM, for browsers, Node 22+, Bun, Deno and workers:

```ts
import { createYuvaClient } from "useyuva";

const yuva = createYuvaClient({
  server: "https://support.example.com",
  channel: "yuva_pk_…",
  identityToken: () => fetch("/my/yuva-token").then((r) => r.text()),
});

yuva.on("event", (event) => console.log(event.type));
await yuva.connect();
const { conversation } = await yuva.startConversation({ body: "Hello" });
```

For a badge, `GET /client/v1/unread` with the contact's session answers `{"conversations": 2}`: how many of their
conversations in this inbox, feedback included, have a reply they have not read. Several replies in one
conversation count once. Ask again after marking a conversation read, when the stream sends `message.created`,
`conversation.created` or `conversation.removed`, and after a reconnect. The stream's `read` frame says what your
team has read and does not change the number.

A conversation a member deleted is gone from `/client/v1`, and the realtime stream sends a
`conversation.removed` frame (`data: { id }`): drop it from your list and close it if it is open. A message
sent to that id starts a new conversation; the answer's `conversation_id` names it. If the conversation is
restored, it arrives again as `conversation.created`. `createYuvaClient()` emits it as the
`conversationRemoved` event (`{ id }`), the React hooks drop the conversation, and the Swift and Kotlin SDKs
send `YuvaEvent.conversationRemoved(id:)` / `YuvaEvent.ConversationRemoved(id)`.

When a member [removes a message](#removing-a-message), the stream sends a `message.redacted` frame whose
`data` is the message with `redacted: true`, an empty `body` and no attachments: replace it in place and show
"This message was removed". The same message in a later replay or list carries `redacted: true` too.
`createYuvaClient()` passes the frame on its `event` event, the React hooks update the message, and the Swift and
Kotlin SDKs send `YuvaEvent.messageRedacted(_:)` / `YuvaEvent.MessageRedacted(message)`.

### The AI agent

Where the channel's [AI agent](ai-agent.md) answers by itself, the contact API says so: `ai` on the inbox (`name`,
`now`, `ask_consent`, `privacy_url`), `ai_handling` on a conversation and `ai: true` on the author of its messages.
When creating a conversation or sending a message, `ai_consent: true` records the customer's agreement and `ask_person: true`
hands over; send the request as the text too. Show the label "AI" and offer "Talk to a person" while `ai_handling`
is true.

### Live connection limits

`GET /client/v1/realtime` limits what one visitor or one address can hold open:

| Limit | Value |
|---|---|
| Open connections | 20 per session and 200 per address, on each server |
| New connections | 30 a minute per session and 120 a minute per address; more answer `429 rate_limited` with `Retry-After`, which a browser reports as a closed socket (1006) |

A connection beyond an open-connection limit is accepted and closed at once with code `1013` and the
reason `too_many_connections;retry_after=30`; connections that are open stay. Wait at least that many
seconds, keep backing off while it repeats, and reconnect only when the page or app is in use again.

A connection replays at most 1,000 events and nothing from before its session was created. When more lie
between `last_event_id` and now it sends `resync_required`: reload over HTTP, as for an expired position.

### The visitor's language

Send the visitor's language as `Accept-Language` on `/client/v1` requests. `inbox.chat.greeting` and
`inbox.branding.greeting` then carry the greeting in that language (`de-AT` also takes a `de` text), or the default
greeting when there is none. A browser cannot set headers on a WebSocket, so give `GET /client/v1/realtime` the
same tag as `?locale=`: its `inbox.updated` frames use it. A value that is no language tag answers `400`.
`createYuvaClient({ locale })` does both. `setLocale(locale)` changes it later and reconnects; call `refresh()` or
`channelSettings()` for the settings in the new language. The widget sends its own `locale`.

Set the texts with `greeting_translations` next to `greeting`, in `chat` on a chat channel or in `branding` on an
inbox: an object of language tag to text, at most 50 of up to 500 characters each. A channel's greeting wins over
the inbox's. An update without the field keeps the texts and `{}` clears them; `greeting` cannot be empty while
there are any.

### The visitor's name and e-mail address

When a chat channel asks for them, `inbox.chat.pre_chat` on the session and channel answers says so: `name` and
`email` are each `off`, `optional` or `required`, and `timing` is `before_first_message` or
`after_first_message`. It is absent when both are `off`. Your client asks for them and enforces `required`; the server
never refuses a message without them. Send one or both with `PUT /client/v1/contact`:

```bash
curl -X PUT https://support.example.com/client/v1/contact \
  -H "Authorization: Bearer $SESSION_TOKEN" -H "Origin: https://www.example.com" \
  -H "Content-Type: application/json" \
  -d '{"name": "Ada Lovelace", "email": "ada@example.com"}'
```

With `createYuvaClient()` that is `yuva.updateContact({ name, email })`.

- It answers the contact. The name is used only while the contact has none or still has the one the visitor typed
  before: a name your team gave stays, and the answer shows it.
- `403 forbidden`: the channel does not ask for that field, or a signed-in contact sent a name (the
  [identity token](identity.md) names them). Nothing is stored; drop the form and go on.
- `email` is also allowed when `ask_email_offline` is on, and is treated like any typed address:

An address a visitor types (`PUT /client/v1/contact` or `PUT /client/v1/contact/email`, the feedback form, or an unconfirmed `email` in an
[identity token](identity.md)) is kept apart. Nothing but one confirmation link is mailed to it, and replies
are e-mailed only after it is confirmed. `email_confirmation` on the contact says where it stands:

| `state` | Meaning |
|---|---|
| `sent` | A link went out and is neither confirmed nor bounced; `expires_at` is when it runs out (24 hours). |
| `undeliverable` | The link or an earlier mail bounced: ask for another address. |
| `confirmed` | The address is now the contact's `email`. |
| `limited` | No link went out because the address, the visitor's network, the contact or the workspace reached its limit of confirmation mails for now. Say so, and ask the visitor to try later or to use another address; do not say a link was sent. |

`email_confirmation` is absent when nothing was started: the contact already typed three addresses in the
last hour, or the address belongs to another contact of the workspace. Treat it like `limited` in what you
show the visitor.

A `contact.updated` frame on the live connection carries each change. The limits are 3 a day per address from
one network, 10 a day per address on the server, 6 a day per contact, 30 a day per network and workspace and
2,000 a day per workspace.

### App and device details

The widget and the SDKs send what support needs for a bug report without the customer typing it, as
`client_info` on `POST /client/v1/session`. A `client_info` on `POST /client/v1/conversations` or
`POST /client/v1/conversations/{id}/messages` (in multipart, a `client_info` part holding the JSON object)
replaces the session's from that request on. Every field is optional:

| Field | Limit | Example |
|---|---|---|
| `app_version`, `build` | 50 characters | `2.3.1`, `231` |
| `sdk_name`, `sdk_version` | 50 characters | `yuva-js`, `yuva-swift`, `yuva-kotlin`; `0.5.0` |
| `platform` | `ios`, `android` or `web` | `android` |
| `os`, `os_version` | 50 characters | `Android`, `15` |
| `device_manufacturer`, `device_model` | 100 characters | `samsung`, `SM-S911B` |
| `app_locale`, `device_locale` | 35 characters | `tr`, `tr-TR` |
| `timezone` | 64 characters, an IANA time zone | `Europe/Istanbul` |
| `screen` | 50 characters, width x height in pixels | `1080x2340` |
| `free_storage_mb` | an integer, 0 or more | `5120` |

Values are trimmed, blank values count as absent and unknown keys are dropped. A longer value, another
`platform` or a NUL character answers `400` and nothing is stored. The names are the feedback form's
`app_version`, `build`, `os`, `os_version` and `device_model`.

Members read the latest value as read-only `client_info` and `client_info_at` on the conversation
(`GET /v1/conversations/{id}`) and on the contact (`GET /v1/contacts/{id}`, the latest across all their
conversations), and in the events and webhooks that carry them; MCP's `get_conversation` and `get_contact`
return it inside `customer_content`. `/client/v1` never returns it. The server keeps what it gets: to send
nothing, pass `clientInfo: false` to `createYuvaClient()`, set `client-info="off"` on the widget, or
`sendsClientInfo: false` in the Swift and Kotlin configuration.

### The page the visitor is on

`POST /client/v1/conversations` and `POST /client/v1/conversations/{id}/messages` (JSON or multipart) take
`page_url` and `page_title`:

```json
{"body": "Is VAT included?", "page_url": "https://www.example.com/pricing?plan=pro", "page_title": "Pricing"}
```

The server keeps the address without query and fragment, and only on a `chat` channel that allows its origin.
Anything else is dropped, also a title over 300 characters: the page never refuses a message. Members read the page
of the visitor's latest message that carried one as `latest_page` (`url`, `title`, `seen_at`) on the conversation,
next to `page`, where it started. Only the last page is kept, no history, and it goes with the conversation; a merge
keeps the newer one. `conversation.updated` is sent when the address changes, not for another message from the same
page. `/client/v1` never returns it. The widget and `createYuvaClient()` send the page with every message in a browser.
`clientInfo: false` or `client-info="off"` keeps it out of later messages, but not out of a conversation's start;
`page_url: null` in `startConversation()` or `sendMessage()` leaves it out of that one, and your own `page_url` replaces it.

### When the team is back

The inbox settings (`GET /client/v1/channels/{key}`, the session and the `inbox.updated` frame) carry `open_now` and,
while it is `false`, `opens_at`: when the weekly business hours open next, in UTC. Closed days and clock changes in the
inbox's time zone are already counted, so show it in the visitor's own time zone and language:

```json
{"open_now": false, "opens_at": "2027-04-26T06:00:00Z"}
```

`opens_at` is absent while the inbox is open, when weekly hours are off (also on a closed day) or have no intervals, when no
opening comes within two years, and from older servers: then only say that nobody is there. Nothing is sent when the hours
begin or end, so read the settings again at `opens_at`.

### Transcripts and split conversations

While `inbox.chat.transcript` is `true`, the visitor may have a copy of a conversation [mailed to them](widget.md#transcripts):

```ts
const { state } = await yuva.sendTranscript(conversationId, "ada@example.com");
```

Without an address it goes to the contact's verified one. `sent`: it is on its way. `confirm_email`: it goes out once the
visitor opens the confirmation link; call `refresh()` and read the contact's `email_confirmation` to see
[whether a link went out](#the-visitors-name-and-e-mail-address). It throws an `ApiError` with `409 no_contact_address` (ask
for an address), `409 suppressed` (mail to the verified address bounced or was reported as spam), `409 transcript_empty`,
`409 no_email_channel`, `403 forbidden` (transcripts are off) or `429 rate_limited` (3 a day for a conversation, 5 for a
contact).

When a member splits a conversation, some of its messages move to a new one. The new one arrives as `conversation.created`,
and the `conversation.updated` frame of the original carries a new `split_at`. When it differs from the `split_at` you know,
load that conversation and its messages again: the moved ones are no longer in it. `useConversations()`, `useMessages()` and
the widget do this themselves.

### Answering a proactive message

`chat.proactive_messages` of the inbox settings (`GET /client/v1/channels/{key}`, the session and the `inbox.updated`
frame) lists the [proactive messages](widget.md#proactive-messages) to offer now, the first in the team's order first:

```json
[{"id": "018f…", "revision": 2, "url_patterns": ["/pricing"], "delay_seconds": 20, "text": "Questions about a plan?"}]
```

Only enabled ones are listed, with the text in the request's language, and those for business hours only while the inbox is
open; the field is absent when there are none and on `app` channels. Your page decides when to show one: compare the
patterns with the page's path, and use `id` and `revision` to remember what a visitor dismissed. Opening and closing
hours send no `inbox.updated`.

When the visitor answers, send the id with the new conversation (JSON or multipart):

```json
{"body": "Is there a discount for schools?", "proactive_message_id": "018f…"}
```

With the client that is:

```ts
await yuva.startConversation({ body: "Is there a discount for schools?", proactive_message_id: "018f…" });
```

The conversation then starts with the text the visitor answered as a `system` message (`direction: "out"`), followed by
the visitor's own; `message.created` is sent for both. It is not e-mailed and does not count as a reply. Members read
`proactive_message_id` on the conversation until the proactive message is deleted; the text stays. An id that is not an
enabled message of the session's channel is dropped and the conversation starts without it.

Outside a browser, use an `app` channel's key; `chat` channels accept only their allowed origins.
React hooks are in `useyuva/react`; every option is in the [SDK README](../sdk/js/README.md).

## Posting a customer's message

A key posts what a customer wrote with `direction: "in"` on `POST /v1/conversations/{id}/messages`. `reopen`
decides what happens to a conversation that is closed, pending or snoozed:

| `reopen` | Effect |
| --- | --- |
| `true` | The conversation reopens, as with a message by chat or e-mail: rules, assignment and SLA targets follow. |
| `false` | The message is kept as history. The status stays, and the AI agent never answers it. |
| not sent | The status stays. Only in a channel where the AI agent answers by itself (mode `automatic`) does it reopen. |

Send `false` when you copy old messages into Yuva.

## A bot that answers with drafts

The [AI agent](ai-agent.md) is different: it is part of Yuva, answers from your knowledge with your Claude or OpenAI key
and is turned on per channel, whatever [Bots may send](#bots-may-send) says. A bot of your own, below, is your code;
[Bots may send](#bots-may-send) decides whether it only drafts.

1. Add a [webhook](webhooks.md) for `message.created` that points at your bot.
2. [Verify the signature](webhooks.md#verify-the-signature) and act only on `data.message` with
   `direction: "in"` and `kind: "message"`.
3. Post the answer as a draft. An `Idempotency-Key` from the incoming message stops a retried
   webhook from making a second draft:

```sh
curl -X POST https://support.example.com/v1/conversations/$CONVERSATION/messages \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: draft-bot:$INCOMING_MESSAGE_ID" \
  -d '{"kind": "message", "direction": "out", "draft": true, "body": "Thanks, we are on it."}'
```

A member sees the draft with the bot's name and sends, edits or discards it. See
[`examples/draft-bot`](../examples/draft-bot).

### Bots may send

The workspace setting **Bots may send** (Settings → API keys) is off by default: a key's outgoing
message must then be a draft (`403 bot_sending_disabled` otherwise). When on, a key with
`messages:write` replies directly, and with `drafts:send` also sends drafts. Only an owner or admin
signed in to the panel can change it (`bots_may_send` on `PATCH /v1/workspace`), never a key.

The setting holds for every assistant, not only keys: a token of a connected app (an [OAuth](mcp.md#oauth)
client) delivers as drafts unless it is on, whichever resource the token was issued for. Only [member
apps](#member-apps) send as the member whatever it says.

[Automation rules](automation.md) reply to customers with a canned reply. A canned reply has `saved_by`: who
last set its text. While **Bots may send** is off, a rule sends it only when an owner or admin saved it.

## Teams

A team is a named group of members that is granted inboxes. A member reaches an inbox through their
own grant, through any team they belong to, or both: access is the union, so removing one grant
changes nothing while another still gives the inbox. A conversation can be assigned to a team as well
as to a member.

```sh
curl -X POST https://support.example.com/v1/teams \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Billing", "description": "Invoices and refunds"}'
curl -X PUT https://support.example.com/v1/teams/$TEAM/inboxes/$INBOX -H "Authorization: Bearer $YUVA_API_KEY"
curl -X PUT https://support.example.com/v1/teams/$TEAM/members/$MEMBER -H "Authorization: Bearer $YUVA_API_KEY"
```

| Call | Does |
|---|---|
| `GET /v1/teams` | Lists teams by name: `{"items": [...]}`. |
| `POST /v1/teams` | Creates one (`name` 1 to 64 characters, unique: `409 team_taken`; optional `description`, up to 500). `201`. |
| `GET`, `PATCH`, `DELETE /v1/teams/{teamId}` | Reads, renames or describes (`PATCH` needs at least one field), or deletes a team. |
| `PUT`, `DELETE /v1/teams/{teamId}/members/{memberId}` | Adds or removes a member. `204`; repeating it changes nothing. |
| `PUT`, `DELETE /v1/teams/{teamId}/inboxes/{inboxId}` | Grants or revokes an inbox. `204`; repeating it changes nothing. |
| `GET /v1/inboxes/{inboxId}/members` | Who has access to an inbox. Each member has `via` (`direct`, or `team` when only teams give it) and `team_ids`, the teams that give the inbox. |

A team and an inbox can also hand out conversations by themselves: see [Automatic assignment](assignment.md).

A team has `id`, `name`, `description`, `member_ids`, `inbox_ids` (both in the order added),
`created_at` and `updated_at`. At most 500 members and 100 inboxes per team (`403 team_limit`); an
unknown team, member or inbox is `404`.

Reading needs `inboxes:read`; writing needs `inboxes:manage` and an owner, admin or key not limited to
inboxes (agents get `403 forbidden`). Owners, admins and unlimited keys see every team; an agent sees
the teams they belong to and the teams granted an inbox they see; a key limited to inboxes sees the
teams granted one of those inboxes. A team you cannot see is `404`, and the `inbox_ids` you get list
only the inboxes you can see.

Removing the direct grant of a member (`DELETE /v1/inboxes/{inboxId}/members/{memberId}`) does not
remove what a team gives them; take the member out of the team or revoke the team's inbox instead.

### Assigning to a team

`PATCH /v1/conversations/{conversationId}` takes `team_id` (a team id, or `null` to clear it) next to
`assignee_id`. The team must hold the conversation's inbox, otherwise the call answers
`422 team_access`; so does a team deleted or revoked while the call runs. Moving a conversation with
`POST /v1/conversations/{conversationId}/move` keeps its team only if the team holds the target
inbox. Deleting a team, or revoking its inbox, clears `team_id` on the conversations concerned, each
with a `conversation.updated`. The conversation carries `team_id` when it has one; it is a separate
field, and `assignee=unassigned` still means "no member" whatever the team.
`POST /v1/conversations/bulk` takes `team_id` too, and `priority`: a conversation whose inbox the team does
not hold is listed in `failed` with `team_access`. `POST /v1/conversations` does not take a team.

| List filter | Shows |
|---|---|
| `GET /v1/conversations?team_id=<id>` | Conversations assigned to this team. |
| `GET /v1/conversations?team=mine` | Conversations assigned to a team of the calling member. Member sessions only; a key gets `400`. |

`GET /v1/conversations/counts` has `teams` (open conversations that are not spam, per team id) and
`mine_teams` (open conversations assigned to any team of the caller; `0` for keys).

### Team handles

A team can have a `handle`, 2 to 32 characters of lower-case letters, digits, `_` and `-` (starting with a letter or
digit): `billing`. The composer turns `@billing` into mentions of the team's members who can see the conversation's
inbox; the server reads no `@` itself. Set it with `handle` on `POST /v1/teams` or `PATCH /v1/teams/{teamId}` (`null`
removes it). Upper case is turned to lower case, a handle another team has (compared without case) answers
`409 handle_taken`, and anything else outside the pattern is `400`. Teams carry `handle`, and the MCP tool
`list_teams` shows it.

### Events

- `team.created`, `team.updated` and `team.deleted` go to the [event feed and realtime](#event-feed-and-realtime)
  and to [webhooks](webhooks.md#events). `team.updated` follows a rename, a new description and every
  member or inbox change; members taken out of the team are in `removed_member_ids`. They need
  `inboxes:read` and reach callers who see every inbox, the team's members and callers who see one of
  its inboxes.
- `inbox_access.changed` is sent once for each member and inbox whose access flipped, whether the
  cause was a direct grant, a team or its removal. A change that leaves access as it was sends none.
- Assigning a team shows in `conversation.updated`, whose payload carries `team_id`.
- The [audit log](operations.md#audit-log) records `team.created`, `team.deleted`,
  `team.member_added`, `team.member_removed`, `team.inbox_access_granted` and `team.inbox_access_revoked`.

[MCP](mcp.md) assistants use `list_teams`, `assign` with `team_id` or `remove_team`, and
`search_conversations` with `team_id`.

## Automation rules

Triggers, conditions, actions and a log of every run: see [Automation rules](automation.md). Manage them with
`/v1/automation-rules` (`automations:read` to read, `automations:manage` to write).

## SLA policies

Response-time targets with business hours, warnings and breaches: see [SLA policies](sla.md). Manage them
with `GET`, `POST /v1/sla-policies`, `GET`, `PATCH`, `DELETE /v1/sla-policies/{slaPolicyId}` and
`PUT /v1/sla-policies/order` (`inboxes:read` to read, `inboxes:manage` to write; owners, admins and keys
not limited to inboxes). Conversations carry `sla`, the list takes `sort=sla_due` and `sla_state`, and
`conversation.sla_warning` and `conversation.sla_breached` reach the event feed and webhooks.

## Counts, over-target lists and moving in bulk

Each conversation in `GET /v1/conversations` carries `message_count`: its messages, with redacted ones
counted and notes, timeline events, forwards and drafts left out. To list conversations that missed an
[SLA](sla.md#8-read-the-state) target, give `sla_breached_after` and `sla_breached_before` (date-times), and
`sla_policy_id` for one policy. Any of the three asks for a breach, and all you give must hold for the same
breach: a target breached in that range, under that policy. An `after` that is not before `before` answers
`400 validation_failed`, and a policy that does not exist matches nothing. [Saved views](#saved-views) take
these filters too.

`POST /v1/conversations/bulk` also moves up to 100 conversations to another inbox: send `inbox_id` alone,
as the move of one conversation would do. An inbox you cannot see answers `400` for the whole request. A
conversation that cannot go is listed in `failed` with the code of the move: `not_found`,
`no_email_channel` (an e-mail conversation into an inbox without an e-mail channel), `purpose_mismatch` (a
chat, app or API conversation into a mail inbox), `forbidden` (out of another member's personal mailbox) or
`validation_failed` (already there); the others move. Moving into a personal mailbox you only read, through
[delegation](team-mail.md#delegation), answers `403` for the whole request.

## Merging conversations

When one customer has written twice about the same thing, merge the copies into one. `POST
/v1/conversations/{conversationId}/merge` takes `source_ids` (1 to 10 conversations) and moves everything
of them into the conversation in the path, the target, then deletes them. Messages, notes, attachments, labels,
participants, SLA outcomes, links to incidents, ideas and issues, and notifications all move; each source's
read positions, stars and pins do not. The target opens when any source is open, takes the assignee of the
latest source that has one if it has none, and gets its SLA worked out again from all the messages. Its
timeline shows a `merged` event with the number of conversations merged, never their subjects.

Every conversation must be one you can see (`404` otherwise, also for another workspace's), in the same inbox
(`409 inbox_mismatch`: move it first), of the same contact (`409 contact_mismatch`) and the same channel
(`409 channel_mismatch`), and none may be in the trash, spam or a member's unsent new mail
(`409 not_mergeable`). The target among the sources is `400 validation_failed`. Agents merge in inboxes they
may write to; in a personal mailbox only its owner does (`403 forbidden`). It needs `conversations:write`,
and repeating a merge that went through answers `200` and changes nothing.

Each merged conversation's id keeps working. `GET /v1/conversations/{id}` answers `404` with `merged_into_id`
when you can see the target, a contact's calls on it and a visitor's message in the widget land in the
target, and an e-mail reply to any of its messages threads into the target. Webhooks and realtime send
`conversation.deleted` for each source with `merged_into_id`, and `conversation.updated` for the target. The
[audit log](operations.md#audit-log) records `conversation.merged`.

## Saved views

A saved view is a named set of conversation list filters. Personal views belong to one member; workspace views are
shared with everyone; team views are shared with one team.

```sh
curl -X POST https://support.example.com/v1/views \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"visibility": "workspace", "name": "Open Pro refunds",
       "filters": {"status": "open,pending", "q": "refund -spam", "field.plan": "pro"}}'
```

| Call | Does |
|---|---|
| `GET /v1/views` | Your personal views, the workspace's views and the views of your teams, each by `position` and name: `{"items": [...]}`. With `?team_id=` only that team's views, for its members, owners, admins and keys not limited to inboxes (others get `404`). |
| `POST /v1/views` | Saves one: `visibility` (`personal`, `workspace` or `team`), `name`, `filters`, `team_id` for a team view, optional `position`. `201`. |
| `GET`, `PATCH`, `DELETE /v1/views/{viewId}` | Reads, changes or deletes a view. `PATCH` takes `name`, `filters` (replaces the whole set) and `position`; visibility and team cannot change. |
| `PUT /v1/views/order` | `{"ids": [...]}`, 1 to 50 views: each gets the position of its index. Every view must be visible to you (`404`) and changeable by you (`403`); otherwise nothing moves. `204`. |

A view has `id`, `visibility`, `owner_member_id` (personal only), `team_id` (team only), `name`, `filters`,
`position`, `count`, `count_capped`, `count_unavailable`, `created_at` and `updated_at`.

### Filters

A view holds conversation filters or, with `object: "contact"`, [contact filters](contacts.md#4-saved-contact-views).

`filters` is an object of the query parameters of `GET /v1/conversations` and their values as strings, for example
`status`, `label_id`, `assignee`, `team`, `q` and `field.<key>`. `cursor` and `limit` are not filters. A filter is
checked as the list checks it, for the caller who saves it: an unknown name, a value the list refuses, or a label or
team that does not exist answers `400 validation_failed` with `field` naming the parameter. A view holds at most 30
filters of 2000 characters. `assignee=me`, `team=mine` and `pinned` resolve for whoever reads the view.

### Counts

Each view carries `count`: its open conversations under its filters, counted with the reader's own inbox access, so a
shared view never counts what the reader cannot see. A status filter without `open` counts 0.

| Field | Meaning |
|---|---|
| `count` | At most 1000. Absent when the filters do not apply to the reader (an inbox they cannot see, `assignee=me` for an API key) and when counting failed. |
| `count_capped` | `true` when more than 1000 matched. |
| `count_unavailable` | `true` when counting took longer than a second. |

### Who may do what

| Who | May |
|---|---|
| Any member, signed in | Manage their own personal views and read the workspace views and those of their teams. |
| Owners and admins | Also manage workspace and team views. Agents get `403 forbidden`. |
| Connected apps (OAuth) | Personal views with `views:write`; workspace and team views for owners and admins with `views:write`. |
| API keys | Workspace views, and team views when not limited to inboxes, with `views:write`. Personal views: `403 member_session_required`. |

Team members see their team's views but cannot change them. Another member's personal view answers `404`.
A key with only `views:write` gets `403 insufficient_scope` on every views endpoint: add `conversations:read`.

A member keeps at most 50 personal views, the workspace 50 workspace views and each team 50 team views
(`403 view_limit`).

### When something is deleted

Deleting a label, a team or a custom field removes `label_id`, `team_id` or `field.<key>` from every view that used
it; the rest of each view stays. Renaming changes nothing. Deleting a team deletes its team views, and removing a
member deletes their personal views. A view that names a deleted inbox, contact or idea stays and counts 0 or has no
`count`.

## Custom fields

Typed values on conversations and contacts, filters on the list, and a rule that blocks closing without one: see [Custom fields](custom-fields.md). The key needs `fields:manage` to define them.

## Canned replies, labels and inboxes

A canned reply is a saved text with a `shortcut` that members insert while writing. `GET /v1/canned-replies`
lists them (`?inbox_id=` keeps those offered in one inbox), and `POST`, `PATCH` and `DELETE` keep them (scope
`canned_replies:write`).

- **Inboxes.** `inbox_ids` offers a reply, a [macro](#macros) or a [custom field](custom-fields.md#6-limit-a-field-to-some-inboxes)
  in some inboxes only, up to 100; `[]` means every inbox. Every id must be an inbox you can see
  (`400 validation_failed`). A key or an agent limited to some inboxes does not see an item offered only
  elsewhere, and what it saves keeps the ids it cannot see. Deleting an inbox takes its id out of every item
  and deletes the items that were offered only there.
- **Variables.** A reply or macro body may hold `{{contact.name}}`, `{{contact.first_name}}`,
  `{{member.name}}`, `{{member.first_name}}` and `{{inbox.name}}`; `GET /v1/canned-replies/variables` lists them
  (`conversations:read`). The composer fills them in when a member inserts the text. Any other `{{...}}`, or a stray
  `{{` or `}}`, answers `400 validation_failed`. A reply carries `variables`: the keys it uses.
- **Labels and inboxes** have a `description` (labels up to 500 characters, inboxes up to 1000), and an inbox
  has `languages`, the BCP 47 tags the team answers in (up to 20), and `channel_counts`, how many e-mail,
  chat, app and API channels it has.

## Macros

A macro is a saved reply plus actions: labels to add or remove, an assignee, a status, a snooze or a
priority. Sending a message with a macro writes the message and applies the actions in one step. A
macro is `personal` (yours alone) or `shared` (the whole workspace).

```sh
curl -X POST https://support.example.com/v1/macros \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"visibility": "shared", "name": "Refund done", "shortcut": "refund-done",
       "body": "Your refund is on its way.",
       "actions": {"add_labels": ["'$LABEL'"], "status": "closed"}}'

curl -X POST https://support.example.com/v1/conversations/$CONVERSATION/messages \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"kind": "message", "direction": "out", "body": "Your refund is on its way.", "macro_id": "'$MACRO'"}'
```

| Call | Does |
|---|---|
| `GET /v1/macros` | Your personal macros first, then the shared ones, each by `position` and name: `{"items": [...]}`. A key sees the shared ones only. |
| `POST /v1/macros` | Creates one: `visibility`, `name`, `shortcut`, and a `body`, `actions` or both; optional `position` (0 to 10000). `201`. |
| `GET`, `PATCH`, `DELETE /v1/macros/{macroId}` | Reads, changes or deletes a macro. `PATCH` takes `name`, `shortcut`, `body` (`null` removes the text), `actions` (replaces the whole set) and `position`; the visibility cannot change. |

A macro has `id`, `visibility`, `owner_member_id` (personal only), `name`, `shortcut`, `body`, `actions`,
`position`, `created_at` and `updated_at`. `actions` may hold:

| Action | Effect |
|---|---|
| `add_labels`, `remove_labels` | Label ids, up to 50 each; a label cannot be in both. A deleted label drops out of the macro. |
| `assignee_id` | A member to assign; `null` unassigns. A removed member drops out of the macro. |
| `status` | `open`, `pending`, `snoozed` or `closed`. `snoozed` needs `snooze_minutes`. |
| `snooze_minutes` | 1 to 525600; snoozes from the moment the message is sent and implies `status: snoozed`. |
| `priority` | The conversation's priority. |

A shortcut is unique among the shared macros and among each member's personal ones
(`409 shortcut_taken`); it may equal a canned reply's. Unknown labels, an assignee who is not a member,
the same label added and removed, `snoozed` without `snooze_minutes`, or a macro with neither body nor
actions answer `400 validation_failed`.

| Who | May |
|---|---|
| Any member, signed in | Read, create, change and delete their own personal macros and read the shared ones. |
| Owners and admins | Also create, change and delete shared macros. Agents get `403 forbidden`. |
| Connected apps (OAuth) | Personal macros with `conversations:write`; shared macros with `canned_replies:write`. |
| API keys | Read shared macros with `conversations:read`; manage them with `canned_replies:write` (`403 insufficient_scope` without it). Personal macros: `403 member_session_required`. |

Another member's personal macro, and a macro of another workspace, answer `404`.

### Sending with a macro

`POST /v1/conversations/{conversationId}/messages` takes two optional fields (as a JSON string
`then` in a multipart request):

| Field | Meaning |
|---|---|
| `macro_id` | Apply this macro's actions with the message. Shared macros work for keys. |
| `then` | A `ConversationUpdate` applied after the macro, field by field: `then.status` replaces the macro's status and snooze, `then.labels` replaces the labels (the macro's additions and removals included). |

The message and the changes are one transaction. If the message is refused (invalid mention, delivery
refusal) nothing is applied; if an action is refused (an assignee in `then` without access to the inbox,
a snooze in the past) the message is not written either. The exception is the macro's own assignee: when
that member was removed or has lost access to the inbox, the reply and the other actions go through and
the assignee is skipped. Both fields need `conversations:write` for keys and tokens, are refused on a
draft (`400 validation_failed`), and are not applied again when a repeated `client_id` returns the
stored message. A snooze counts from the server time of the send.

The conversation's timeline gets a `macro_applied` event right after the message, with `macro` (`id`,
`name`) and, when the assignee was skipped, `skipped: ["assignee"]`, then the usual `assigned`,
`status_changed` and `labels_changed` events. Priority changes have no timeline event.

### Preview a macro

`POST /v1/macros/{macroId}/preview` with a `conversation_id` shows what applying the macro would do, and writes
nothing: `body` with the variables filled in for that conversation's contact, `changes` (the update it would
send, with `labels` as the whole resulting set) and `skipped` (actions it would leave out, such as an assignee
who has no access to the inbox). A key or an app gets the inbox's name for the member. It needs
`conversations:read`; a macro or conversation you cannot see is `404`. A macro offered only in other inboxes
(`inbox_ids`) answers `409 macro_inbox`, here and when you send with it.

[MCP](mcp.md) assistants read macros with `list_macros`; tools never apply them. Use a macro's `body`
with `draft_reply`.

## Reference

### Scopes

A call without the needed scope answers `403 insufficient_scope`.

| Scope | Allows |
|---|---|
| `conversations:read` | Conversations, messages, attachments, labels, canned replies, the event feed and realtime |
| `conversations:write` | Status, assignee, snooze, priority, labels; move and bulk-update conversations |
| `conversations:delete` | Move conversations to the Trash, restore them, list the Trash. Not included in any other scope: name it. Offered only to owners' and admins' keys and tokens. |
| `conversations:export` | `/v1/conversation-exports`: export conversations with their messages as a ZIP of JSON or CSV, list, download and delete the exports. Not included in any other scope: name it. Offered only to owners' and admins' keys and tokens; a key limited to inboxes exports only those. |
| `messages:write` | Messages and drafts: create, edit, discard |
| `messages:redact` | [Remove a message's content](#removing-a-message). Not included in any other scope: name it. |
| `drafts:send` | Send a draft, together with `messages:write` |
| `notes:write` | Notes |
| `contacts:read` | Contacts, lookups, presence |
| `contacts:write` | Create, update, delete and merge contacts |
| `inboxes:read` | Workspace, members, inboxes, channels |
| `inboxes:manage` | Create, change and delete inboxes and channels, inbox access, secrets |
| `labels:write` | Labels |
| `canned_replies:write` | Canned replies |
| `webhooks:manage` | Webhooks, their deliveries and attempts |
| `workspace:manage` | Workspace settings and usage |
| `migrations:manage` | [Moving a mailbox to Yuva](migrate.md): detect, create, connect, scan, start, finish, remove imported history. Never given to agents or to keys limited to inboxes. |
| `analytics:read` | [Analytics](analytics.md#api): properties, numbers, realtime, health |
| `analytics:write` | Send [server-side events](analytics-server.md) (`POST /v1/analytics/properties/{propertyId}/events`). API keys only, never offered to OAuth clients. |
| `analytics:manage` | Create, change and delete properties, rotate their keys, delete their data. Never given to agents or to keys limited to inboxes. |
| `status:read` | [Status pages](status-pages.md): pages, components, incidents, notices, monitors and their checks |
| `status:manage` | Change status pages, set states, post incident updates, manage monitors, link conversations to incidents and reply to them. Does not include `status:read`. |
| `help:read` | [Help centers](help-center.md): centers, collections, articles with drafts and revisions, search, the report |
| `help:write` | Create and change collections and articles, save drafts, upload images |
| `help:publish` | Publish, unpublish and delete published help articles; with `inboxes:manage`, also write the texts the AI agent may tell customers. Not included in any other scope: name it. |
| `roadmap:read` | [Roadmap boards](roadmap-board.md): boards, stage history, what became of a reply to linked feedback |
| `roadmap:write` | Create, change and delete boards, link feedback to ideas, reply to linked feedback. Linking and reading ideas also need `conversations:read`. |
| `roadmap:stage` | Move an idea's stage, which sets the progress of its linked feedback. Not included in any other scope: name it. |
| `changelog:read` | [What's new](whats-new.md): changelogs, entries with drafts, preview |
| `changelog:write` | Write entries and translations, upload images |
| `changelog:publish` | Create, change and delete changelogs; publish, schedule, unpublish and delete published entries. Not included in any other scope: name it. |
| `audit:read` | `GET /v1/audit-log`, the [audit log](operations.md#audit-log). Not included in any other scope: name it. Only an owner can give it to a key, and a key limited to inboxes cannot hold it. It works only while the member who made the key is still an owner. `yuva api-key create` leaves it out unless you name it. |
| `fields:manage` | Create, change and delete [custom field](custom-fields.md) definitions. Owners and admins only; a key limited to inboxes cannot hold it. Not included in any other scope: name it. Writing values needs `conversations:write` or `contacts:write`. |
| `views:write` | Save, change, reorder and delete [saved views](#saved-views). Every views endpoint, reads included, also needs `conversations:read`. |
| `automations:read` | [Automation rules](automation.md) and their logs |
| `automations:manage` | Create, change, reorder and delete automation rules. Owners and admins only; a key limited to inboxes cannot hold it. Not included in any other scope: name it. |
| `reports:read` | [Reports](reports.md) and their CSV export, over the inboxes the caller can see |
| `integrations:read` | `GET /v1/issue-integrations` and one integration: the [GitHub and Linear](issue-trackers.md) connections, never a token. |
| `integrations:manage` | Connect, change and disconnect GitHub and Linear, make a new webhook secret. A key limited to inboxes cannot hold it. |
| `issues:write` | Create, link and unlink GitHub and Linear issues on feedback and ideas (`/v1/conversations/{id}/issues`, `/v1/discussions/{id}/issues`), together with `conversations:read`. |
| `feedback:write` | `POST /v1/feedback` |

### OAuth clients

| Rule | Detail |
|---|---|
| Resource | A client other than a member app may ask only for `resource=<YUVA_PUBLIC_URL>/mcp`. Asking for `<YUVA_PUBLIC_URL>`, the whole API, is refused on the redirect with `error=invalid_target`; the server does not fall back to `/mcp`. |
| Earlier grants | A grant for `<YUVA_PUBLIC_URL>` made before 0.1.0 by such a client keeps its `/v1` access but sends like any assistant, as drafts unless **Bots may send** is on. |
| `redirect_uri` | If the authorization request carried one, the token request must repeat it exactly, else `400 invalid_grant`. |
| Presence | A member counts as online (for automatic assignment and presence) only through their own session or a member app, never through an API key or an assistant. |

### Member apps

A member app signs in as a member and acts as them: with their role and inboxes, and nothing it writes says
`via`. Yuva's own iOS and Android apps are built-in member apps; they can sign in unless the operator
sets [`YUVA_MEMBER_APPS=off`](configuration.md#server). The operator can list others in
[`YUVA_OAUTH_FIRST_PARTY_CLIENTS`](configuration.md#server).

| Rule | Detail |
|---|---|
| Can the apps sign in? | `GET /v1/version` has `member_apps` (`api`, the contract version, and `push`) while the apps are on and the panel is served. |
| Built-in clients | `yuva_client_ios` and `yuva_client_android`, redirect `yuva://oauth/callback`. Whatever `scope` asks, they get `conversations:read`, `conversations:write`, `messages:write`, `messages:redact`, `drafts:send`, `notes:write`, `contacts:read`, `contacts:write` and `inboxes:read`. They cannot work with fewer: an approval that leaves one out is refused with `400 validation_failed`. A listed client gets the scopes it asks for that the member's role allows; the consent page offers no choice. |
| `GET /oauth/authorize` | Also takes `device_name` (1 to 100 characters, shown on the consent page) and `workspace_id` (preselected there; ignored when the person is not a member of it). |
| No limits | An approval with `drafts_only` or `inbox_ids` is refused with `400 validation_failed`. |
| Token response | Also has `workspace_id` and `member_id`: the membership in `GET /v1/me` the token acts as. A token works in that workspace only; another one in `Yuva-Workspace` answers `403 workspace_mismatch`. |
| More than a key | The signed-in person (`GET` and `PATCH /v1/me`, avatars, workspace logos), read and unread, pin, star, typing, scheduling, moving and cancelling a send (`send_at`), mentions, the notification feed, notification settings and signatures, listing the member's own addresses, and the person's [signed-in apps](#sign-in-sessions). What shows conversations needs `conversations:read`, changing a signature `messages:write`. A listed client signs out only itself. |
| Never | Members, invites, API keys, single sign-on, passkeys, sessions, other connected apps and deleting the account or workspace: `403 member_session_required`. |
| Single sign-on | An app approved from a single sign-on session sees only that workspace in `GET /v1/me` and cannot change what belongs to the person everywhere (`403 sso_session_scope`). It stays signed in for 30 days after the approval, as such a session does; then a refresh answers `400 invalid_grant` and the person signs in through the provider again. |
| One grant per device | Each sign-in is its own grant, named by `device_name`: revoking one leaves the member's other devices signed in. A member has at most 20 in a workspace; the next one signs the least recently used out. The person is e-mailed about each new one. |
| Push | The app makes a key of 32 random bytes and registers its device with `POST /v1/me/devices` (`platform`, `environment`, `token`, `app_id`, `key`; a session gets `403 member_app_required`). It then gets what [Web Push](configuration.md#web-push) sends to browsers, under the same settings. The payload is base64 of a 12-byte nonce, the AES-256-GCM ciphertext and the tag, with the device `id` as additional data: a `PushNotification` with `badge`, the member's unread count. `GET /v1/me/devices`, `DELETE /v1/me/devices/{deviceId}` and `POST /v1/me/devices/{deviceId}/test` also take a member session. An app without `conversations:read` gets no push. Signing the app out removes its device. `404 push_disabled` when [`YUVA_PUSH_RELAY=off`](configuration.md#server). |
| Refresh tokens | Valid 90 days, renewed with every refresh (30 days for other clients). When the answer was lost, the same refresh token may be sent again within 60 seconds while its successor is unused: the app gets a new pair and the lost one stops working. Any later reuse, or using the lost refresh token after all, answers `400 invalid_grant` and signs the device out, so refresh one request at a time. |
| `Idempotency-Key` | Belongs to the member, not the grant, so a retry after signing in again does not send twice. |

### Sign-in sessions

A member sees and ends their own sessions, with a member session (keys and connected apps get
`403 member_session_required`). The `/v1/me/apps` calls also take a member app's token.

| Call | Does |
|---|---|
| `GET /v1/me/sessions` | `{"items": [...]}`, most recently seen first. Each has `id`, `method` (`code`, `passkey` or `sso`), `current`, `device` (such as `Firefox on Linux`, absent when unknown), `user_agent`, `created_at`, `last_seen_at` (updated at most once a minute) and `expires_at`. |
| `DELETE /v1/me/sessions` | Ends every other session of the person, with their push subscriptions and reader tokens, signs their member apps out in every workspace, and answers `{"revoked": n, "apps_revoked": n}`. Live updates close within a minute. |
| `GET /v1/me/apps` | `{"items": [...]}`: the person's signed-in member apps in every workspace, most recently used first. Each has `id`, `client_name`, `device_name`, `workspace_id`, `workspace_name`, `created_at`, `last_used_at` (absent before the first request) and `current`. |
| `DELETE /v1/me/apps/{grantId}` | Signs one app out: `204`, or `404 not_found` when it is not the person's or is signed out already. |

Removing a passkey (`DELETE /v1/me/passkeys/{passkeyId}`) ends the other sessions and the apps too. A session made
through single sign-on lists only itself and the apps of its workspace, and cannot end the other sessions
(`403 sso_session_scope`).

### Keys

| Setting | Detail |
|---|---|
| Scopes, inboxes | Fixed at creation. An inbox-limited key cannot hold `inboxes:manage`, `webhooks:manage` or `workspace:manage`. |
| Expiry | Optional, fixed. Then `401 api_key_expired`. |
| Name, bot name, avatar | Shown on what the key writes. Change with `PATCH /v1/api-keys/{id}`. |

### Drafts

| Call | Does |
|---|---|
| `PATCH /v1/messages/{id}` | Edits a draft. |
| `DELETE /v1/messages/{id}` | Discards it. |
| `POST /v1/messages/{id}/send` | Delivers it; `sent_by` names who sent it. |

On a message that is not a draft: `409 not_a_draft`. Drafts emit `draft.created`, `draft.updated`
and `draft.deleted`.

### Event feed and realtime

| Rule | Detail |
|---|---|
| Retention | 7 days. An older position answers `410 cursor_expired`; realtime sends `resync_required`. Reload and restart from `GET /v1/events/latest`. |
| `after=0` | Starts at the oldest kept event. |
| Pages | May hold fewer than `limit` while `has_more` is true. |
| Scopes | `conversations:read`; contact events also `contacts:read`. |
| Typing | `typing` frames have no `id` and are not replayed. |
| Feed | `feed.changed` (empty `data`) goes only to the member whose [feed](account.md#the-notification-feed) changed, after the change committed. It has no `id`, is not stored and is not replayed: refetch `GET /v1/me/feed` when it arrives and after a reconnect. |

### Deleting conversations

`DELETE /v1/conversations/{conversationId}` moves a conversation to the Trash. Only owners and admins,
and keys and connected apps holding `conversations:delete`, can do it; agents get `403 forbidden`. A key
limited to inboxes can delete in those inboxes. `yuva api-key create` leaves the scope out unless you
name it.

| Rule | Detail |
|---|---|
| Trash | The conversation disappears from every list, count, search and figure, for the team, the contact, apps and assistants, and nobody can change it. Doing it twice changes nothing. |
| See the Trash | `GET /v1/conversations?trashed=true`, for owners, admins and `conversations:delete`; the conversation then has `trashed_at` and `deletes_at`. |
| Restore | `POST /v1/conversations/{conversationId}/restore` within 30 days, with its status, assignee and labels. After that it answers `409 trash_expired`. |
| After 30 days | The hourly cleanup deletes it for good, with its messages, attachments and stored files. |
| Several at once | `POST /v1/conversations/bulk` with `trashed: true` or `false` and nothing else, up to 100. |
| The contact writes again | A new conversation starts, by e-mail, chat or app; the trashed one is never reopened. |

In the panel, owners and admins find Delete in a conversation's menu and for a selection, `#` as the shortcut, and
a Trash tab with Restore.

Webhooks send `conversation.trashed` and `conversation.restored` (the conversation and contact) and, after
30 days, `conversation.deleted` with only `id`, `inbox_id` and `contact_id`. The
[audit log](operations.md#audit-log) records who trashed or restored each conversation, and the final
deletion as done by the system.

### Removing a message

`POST /v1/messages/{messageId}/redact` removes the content of one message or note and keeps a line in the
thread: "Removed by <name>" with the time. It answers `200` with the message, which has `redacted_at`,
`redacted_by`, an empty `body` and no `html`, attachments, cards or mentions. Owners and admins can remove any
message, other members only the messages and notes they wrote (`403 forbidden`). A key needs `messages:redact`
and can remove any message it can see; `yuva api-key create` leaves the scope out unless you name it.

| Rule | Detail |
|---|---|
| Removed | The text, HTML, attachments and their stored files, and for e-mail the subject, headers and original message, in one step. The files are deleted by a job right after. |
| Stays | The author, the time, the position in the thread and, for e-mail, the delivery state. |
| Other copies | Earlier events, stored webhook deliveries and previews lose the content, and the message leaves search. |
| Quoted by the contact | If the contact's later e-mail answers a removed e-mail and quotes all of it, the quote and that e-mail's original are removed too; what they wrote new stays. A partial quote stays. |
| First message | Removing a feedback's first message clears its `feedback.text`; removing the e-mail that gave a conversation its subject clears the subject. Both send `conversation.updated`. |
| E-mail not yet sent | A queued e-mail is not sent and shows `failed`. |
| E-mail already sent | It stays in the recipient's mailbox: Yuva cannot take it back. |
| Again | Removing a removed message answers it unchanged. |
| Not removable | A draft (discard it with `DELETE`) and a timeline event answer `409 not_redactable`. A conversation in the Trash answers `404`. |

Webhooks send [`message.redacted`](webhooks.md#events) without the old content; delete any copy you keep. The
[audit log](operations.md#audit-log) records each removal, never the text.
In the panel, **Remove** is on every message and note for owners, admins and the author. A confirmation names the
consequence, including that a sent e-mail stays in the recipient's mailbox, and `Delete` on a focused message opens
it too. Everyone with the conversation open then sees the line "Removed by <member>" with the time, live.


### Idempotency

Every authenticated `POST` on `/v1` and `/client/v1` accepts `Idempotency-Key` (1 to 255 printable
ASCII characters), kept 24 hours per caller. `5xx` answers are not stored. Sign-in, the contact
session request and `/v1/me/…` ignore it.

| Retry | Answer |
|---|---|
| Same key, same request | The first response, with `Idempotent-Replayed: true` |
| Same key, different request | `409 idempotency_key_reused` |
| Same key, first still running | `409 idempotency_key_in_use` |

### API-only servers

| Variable | Effect |
|---|---|
| `YUVA_PANEL=off` | No panel, and no OAuth consent page; API keys keep working. |
| `YUVA_WIDGET=off` | No `/yuva.js` or `/yuva-chat.js`; the contact API stays. |

See [Configuration](configuration.md#server).
