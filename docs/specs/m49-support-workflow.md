# Support workflow (M49)

Status: planned, milestone M49. Builders: yuva-api (`openapi/`, `api/`, MCP, `sdk/go`), yuva-panel
(`panel/`), yuva-widget (`sdk/js`). Goal: a support team misses nothing and routes work faster.
Every point is tagged [New], [Change] (with the reason) or [Exists] (read in the code).

## 1. Decisions

1. [Exists] A conversation has a number, unique in its workspace, from 1. Quoted as `#1234`. It is a plain
   counter, not the product alias of #210. The client API and the widget do not carry it: a sequential
   number tells a customer the team's volume. Customers learn it from mail that uses the variable.
2. [Exists] Priority is a list filter and a sort. It is part of bulk changes. [Exists] the field, its four
   values, automation `set_priority`, SLA matching and the row badge.
3. [Exists] Bulk change takes `team_id` and `priority`. Reason: triage of many conversations needs both.
   This replaces the "no `team_id`" of #138 as built.
4. [Exists] A snooze that ends by time notifies one member: the assignee, else the member who snoozed. A
   reopen by a customer message does not.
5. [Exists] Members follow conversations. Following is personal; only the member adds or removes it.
   Both auto-follow settings are off by default.
6. [Exists] A failed reply (SMTP or bounce) notifies its author, else the assignee, else the team, else
   the inbox's members. As built (#266): automatic mail (system messages, replies of rules) notifies
   nobody, only the webhook reports it; its bounces are mostly forged senders.
7. [Exists] A conversation given to a team with no member assigned notifies the team, and its later
   messages reach the team instead of everyone with access. Reason: team assignment notified nobody.
8. [Exists] A `bad` rating notifies the assignee, else the last member who replied.
9. [Exists] An SLA warning or breach with no assignee and no team goes to members chosen on the
   policy, else everyone with a grant on the inbox, else owners and admins. Reason: it notified nobody.
10. [Exists] Business hours have closed days. Reason: holiday calendars were left out of M28 for scope.
    They are dates the team types, not a public-holiday database.
11. [Exists] Changing business hours, time zone or closures recomputes running SLA targets. Reason:
    before, only a policy change or a move to `mail` did, so due times kept the old calendar.
12. [Exists] Saved replies and macros hold files; a sent message gets its own copy.
13. [Exists] Split moves a customer message (and optionally what follows) to a new conversation. There is
    no undo other than merge [Exists].
14. [Exists] A transcript is mail about a conversation, not a message in it. A visitor gets it only at a
    verified address. The mobile SDKs get none: the app keeps the history.
15. [Exists] Owners and admins are told of a disabled webhook endpoint and of a failing e-mail channel.
16. [Exists] Conversations export as a ZIP of JSON or CSV, kept 7 days. Personal mailboxes are never in
    it. Attachments are references, not files. No MCP tool. The archive of one person's data with files
    is M52's contact data export; this one is for periods and inboxes, and the two share the ZIP job
    code.

## 2. Contract (`openapi/openapi.yaml`)

All lists, objects and errors follow the existing problem format. Another workspace's id is always
`404 not_found`; a conversation in an inbox the caller cannot see is `404 not_found`.

### 2.1 Numbers

- [Exists] `Conversation.number`, `ConversationSummary.number` (integer, required, >= 1); so list items,
  single reads, feed items, mentions, realtime and webhook payloads carry it.
- [Exists] `GET /v1/conversations?number=1234`: that conversation, or the one it was merged into; empty
  when none is visible. Other filters still apply. As built: `number` below 1 is `400 validation_failed`;
  `number` and a `q` of another conversation's number give an empty list.
- [Exists] `q` that is exactly `#<digits>` searches by number (same redirect). `#` elsewhere stays text.
- [Exists] Variable `{{conversation.number}}` in saved replies, macro bodies and rule replies; listed by
  `GET /v1/canned-replies/variables`. With no conversation yet (new mail) it expands to "".
  As built: the value is the bare digits, so a reply writes `#{{conversation.number}}`.

### 2.2 Priority

- [Exists] `priority` on `GET /v1/conversations` and `GET /v1/conversations/counts` (repeated or comma
  separated `Priority`); `400 validation_failed` "priority must be low, normal, high or urgent".
  Saved views take it through `conversationFilter` [Exists]. As built: it limits every count but `trash`, the
  number that emptying the trash confirms.
- [Exists] `sort=priority`: urgent, high, normal, low, then `last_activity_at` and id descending; own
  cursor kind. The `sort` error becomes "sort must be last_activity, sla_due, waiting or priority".
  `scheduled=mine` refuses it as it refuses `sla_due`.
- [Exists] `ConversationBulkUpdate` has `priority` and `team_id` (uuid or null). Unknown team:
  whole request `400 validation_failed` "team_id must be a team of the workspace". A team without the
  inbox: that id in `failed` with `422 team_access` [Exists]. Each id goes through
  `changeConversationBySender`, so events, SLA and rules run as for one. As built: both combine with the
  other changes, but not with `inbox_id` or `trashed`, which go alone.
- [Exists] MCP `bulk_update` takes `priority`, `team_id`, `remove_team`.
- [Exists] MCP `search_conversations` takes `priority`, `sort=priority` and `number`. As built: one priority a
  call, as its `status` and `sla_state`.

### 2.3 Snooze return

- [Exists] `Conversation.snooze_returned_at` (date-time, absent otherwise): set by the wake job, cleared by
  the next status change or the next sent reply.
- [Exists] `MessageEvent.reason` `snooze_ended` on the wake's `status_changed`.
- [Exists] Member who snoozed is stored (`snoozed_by_member_id`, not in the API); keys and rules store none.

As built (#264): a reply of a member or key clears `snooze_returned_at`, an automatic reply of a rule does
not. A merge that takes over a source's snooze takes over who set it.

### 2.4 Follow

- [Exists] `PUT` and `DELETE /v1/conversations/{id}/follow`, `204`, idempotent. Member session or OAuth
  token with `conversations:read`; a key gets `403 member_session_required`. Following needs read
  access, so delegates of a mailbox may follow it. The operations are `accessMemberOrKey` in
  `operationAccess` with `conversations:read` in `operationScopes` (a token cannot call any other
  kind today), and the handler refuses a key.
- [Exists] `Conversation.follower_ids` (array, required, may be empty), in every payload that carries a
  conversation. `GET /v1/conversations?following=true|false` (member sessions and tokens; a key gets
  `400 validation_failed` "following needs a member session").
- [Exists] `NotificationSettings.follow_on_reply`, `follow_on_mention` (booleans, default false), writable
  with `PATCH /v1/me/notifications`. They apply to the member's own sent replies and notes, and to
  being mentioned, after that moment.

As built (#265): `follow_on_reply` also covers a new conversation the member writes and a draft they send;
mentioning oneself follows nothing. A follow or its end sends `conversation.updated`.

### 2.5 Notification kinds and webhooks

[Exists] `NotificationEvents`, `NotificationEventsUpdate`, `PushNotification.event`:

| Key | Default push / e-mail | Feed event | Body (en) |
|---|---|---|---|
| `snooze_returned` | on / off | yes | "Snooze ended" |
| `followed_activity` | on / off | yes | start of the message, after the author's name for a reply or note |
| `reply_failed` | on / on | yes | "Your reply was not delivered: <error>" |
| `assigned_to_my_team` | on / off | yes | "Assigned to <team>" |
| `rated_bad` | on / on | yes | the rating comment, else "Rated bad" |

[Exists] `snooze_returned`. As built (#264): it also reaches an `away` member, and `FeedEvent` has it. The
database already accepts all five feed events; the API names each with its own item.

[Exists] `followed_activity`.

[Exists] `reply_failed`. As built (#266): the author is also the member who sent a key's draft. Author and
assignee are told while `away`; an `away` member of the team or inbox gets the feed item only. The feed
item's `text` is the error, its `actor` the author unless the reader is.

[Exists] `assigned_to_my_team`. As built (#276): the feed item's `actor` is the member who assigned it, absent
for a key or a rule. Later messages keep the kind `message_in_unassigned_conversation`; for the team's members,
agents too, its push is on by default.

[Exists] `rated_bad`. As built (#277): it also reaches an `away` member. The feed item is about the `rated` event
message; its `text` is the comment (absent without one), it has no `actor`, the contact is the conversation's.

For a reply that is not the reader's own, `reply_failed` reads "A reply was not delivered: <error>".
Per-inbox overrides, quiet hours, pause and the e-mail fallback work as for other kinds [Exists].

- [Exists] Webhook type `message.failed`: `data` = `{conversation_id, message_id, reason: smtp|bounce,
  error, message}`, on every change of an outgoing message or forward to `failed`, system mail
  included. `sdk/go/webhook` gets the type. As built (#266): derived from the stored `message.updated` event;
  a forward's goes only to endpoints with `include_notes`, like its `message.created`, because a forward
  is internal; a second report about the same failure sends nothing.
- [Exists] `MessageEvent.type` `team_assigned` with `team_id` and `previous_team_id` (either absent). As built
  (#276): also when a team is deleted or loses the inbox, which wrote no timeline event before; MCP's
  message events carry both ids.

### 2.6 Rule conditions and SLA recipients

- [Exists] `AutomationConditionField.contact_email` with `contains`, `not_contains`, `equals`; value 3 to
  200 characters. `equals` with a local part is a whole address; `@example.com` or `example.com` is the
  exact domain (not its subdomains). Any of the contact's addresses counts, case ignored;
  `not_contains` holds when none contains it, also with no address. All triggers but
  `mail_received` (it has `from`): `400 validation_failed` "contact_email is not for mail_received;
  use from". SLA policy conditions are unchanged: a rule sets priority or a label they match. As built
  (#269): the value has no spaces or commas, as for `from`; the detail starts with the condition's place
  (`conditions[0]: `); a typed address counts once confirmed. The panel's rule editor already lists the
  field, because it drops conditions it does not list when it saves a rule; the rest of its form is #284 [Exists].
- [Exists] `SlaPolicy.notify_member_ids` (array, at most 50; create and update). `400 validation_failed`
  "notify_member_ids must be members of the workspace". A removed member is stripped. As built (#270): 51 or
  more is `400 validation_failed` "notify_member_ids holds at most 50 members"; repeats are dropped; a member
  without access to the inbox may be listed and is passed over when notifying.

### 2.7 Closed days

- [Exists] `BusinessHours.closures`: at most 100 of `{from: date, to: date, yearly: bool, name: string
  (0 to 100)}`. Absent on write keeps the stored list, so older clients do not erase it; `[]` clears.
- Errors, all `400 validation_failed`: "closures[i].to must not be before from", "a closure spans at
  most 366 days", "a yearly closure spans at most 31 days".
- Whole civil days in the inbox's time zone; yearly ignores the year (29 February only in leap years).
- [Exists] `enabled: false` means always open except on closures. Reason: a team without weekly hours
  still has holidays.
- [Exists] `open_now`, presence, automatic assignment and the `business_hours` condition use
  `inboxOpen`; SLA uses `businessClock`. Both know closures (`closedDays` in
  `api/internal/api/closures.go`); M50's `opens_at` reads the same. `ClientInbox.business_hours` omits
  `name`.
- As built (#271): `yearly` and `name` may be left out and are stored as `false` and `""`; answers always carry
  `closures`. More errors, same code: "business_hours has more than 100 closures", "closures[i] needs from
  and to", "closures[i].name must be at most 100 characters". A yearly closure over the end of February
  closes 29 February too. When yearly closures cover every day the SLA counts plain time.

### 2.8 Saved files

- [Exists] `CannedReply.files`, `Macro.files`: `{id, filename, content_type, size_bytes}`.
- [Exists] `POST /v1/canned-replies/{id}/files` (multipart `file`, `201`),
  `GET` and `DELETE /v1/canned-replies/{id}/files/{fileId}`; the same under `/v1/macros/{id}`.
  Permission as editing that reply or macro (`canned_replies:write`; personal macros: owner). A
  drafts-only grant cannot change them.
- Limits: 10 files each. `400 validation_failed` "a saved reply holds at most 10 files";
  `413 attachment_too_large`, `415 attachment_type_not_allowed` with the server's limits [Exists].
- [Exists] `MessageCreate.saved_file_ids` (JSON and multipart, at most 10, and 10 files together with uploaded
  ones): the server copies each file onto the message, within the channel's limits. `422 saved_file_gone` "a saved file no longer
  exists; remove it and add it again". A file of a reply the caller cannot see is `saved_file_gone`.
- [Exists] A file change counts as saving the reply (`saved_by`), so the rule-reply approval holds. Macros have
  no `saved_by`; theirs changes `updated_at`.
- As built (#272): the channel's limits are checked on the stored size and type before the bytes are copied, so
  a refused message stores nothing. `saved_file_gone` carries the file's id in `field`, and a repeated
  `client_id` answers the stored message also after a file went. A rule reply whose files break the channel's
  limits fails its run with that code. Downloading needs the same permission as editing; a drafts-only grant
  may download.

### 2.9 Split

[Exists] `POST /v1/conversations/{id}/split` `{message_id, include_later?: false, subject?}` answers `201`
with the new `Conversation`. Scope `conversations:write`, write access to the inbox (as merge).
`Idempotency-Key` works [Exists]. No MCP tool, as for merge.

| Error | Message |
|---|---|
| `400 validation_failed` | "message_id must be a message of this conversation" |
| `422 split_not_from_contact` | "choose a message the customer wrote" |
| `409 split_nothing_left` | "the conversation would be left empty; choose a later message" |
| `409 not_splittable` | "feedback, spam, trashed and unsent conversations cannot be split" |

- Moves the message and, with `include_later`, every later public message, note and forward, with
  attachments and e-mail records. Events and drafts stay. A redacted message cannot be chosen.
- New conversation: same contact, inbox and channel; status `open`; labels, priority, team, assignee
  (if still allowed), fields and participants copied; followers not. Subject: given, else the moved
  e-mail's subject, else the old one. New number. `split_from_id` and `split_at` set.
- Both timelines get an event (`split_from` / `split_to` with the other id).
- [Exists] `ClientConversation.split_at` (date-time, absent otherwise) on the original conversation too:
  the last time it was split or was created by a split. Clients reload its messages when it changes.
- The `conversation.created` of a split carries `split_from_id`; automation, automatic assignment and
  notifications skip it, as they skip an imported one. Webhooks receive it.
- Rules and automatic assignment do not run; no notification, auto-reply or greeting.
- Unread state: the new one is read up to the last moved message for whoever had read that far.

As built (#278):

- Only messages, not notes, count as left behind for `split_nothing_left`: the contact would see an empty
  conversation. Automatic messages (a proactive message, an auto-reply, a rating request) do not count either. A reply, note, forward, event or draft as `message_id` is `split_not_from_contact`.
- In a personal mailbox only its owner splits (`403 forbidden`), as for merge.
- The id in both timeline events is `MessageEvent.conversation_id`.
- `split_at` is also on `ClientConversationStatus`, so `conversation.updated` tells a connected contact.
- Whoever had read part of what moved is read that far; a cursor of the original on a moved message goes
  back to a message that stayed.
- Stored events and webhook deliveries of moved messages are filed under the new conversation, so redaction
  and deletion reach them. Slack threads, incident and issue links stay with the original.
- The new conversation counts as one in the workspace's usage.

### 2.10 Transcript

- [Exists] `POST /v1/conversations/{id}/transcript` `{to?}` answers `202 {to}`. Scopes `conversations:read`
  and `messages:write`, write access, and `mayDeliver` [Exists] (else `403 bot_sending_disabled`).
- [Exists] `POST /client/v1/conversations/{conversationId}/transcript` `{email?}`, contact session, own
  conversation only. `202 {state: "sent"}` to a verified address of the contact, or
  `202 {state: "confirm_email"}` after the confirmation link [Exists] went out; confirming sends it.
- [Exists] Chat channel setting `transcript` (default true); `ClientInbox.chat.transcript` is true only
  when it is on and an e-mail channel of the inbox can send. Off: `403 forbidden` "transcripts are off".
  Absent on `PATCH` keeps the stored value (`chat` is replaced as a whole); MCP `create_chat_channel`
  and `update_chat_channel` take `transcript`.

| Error | Message |
|---|---|
| `409 no_email_channel` | "the inbox has no e-mail channel that can send" |
| `409 no_contact_address` | "the contact has no e-mail address" |
| `400 validation_failed` | "to must be one of the contact's addresses" |
| `409 suppressed` | "mail to this address bounced or was reported as spam" |
| `409 transcript_empty` | "there is nothing to send yet" |
| `429 rate_limited` | with `Retry-After` |

- [Exists] Content: the latest 200 public messages (not drafts, notes, events, forwards or redacted ones),
  author (members as the widget names them), time in the inbox's zone, text, attachment names, the
  number. HTML and text, server templates in the contact's language, else the inbox's.
- [Exists] Sent through the inbox's e-mail channel with `Auto-Submitted: auto-generated` and the
  conversation's token in the Message-ID, so an answer joins the conversation. Not a message: a timeline event
  `transcript_sent` with the address.
- [Exists] Limits: member 3 per conversation per hour; visitor 3 per conversation and 5 per contact per day,
  plus the confirmation limits.
- As built (#279): the token is in the Message-ID, not in the `Reply-To`, which is the channel's address as for
  every reply. An e-mail conversation sends through its own channel first. In it, mail the contact was not on
  is left out: a participant may have written to us alone. Text is cut at 1 MB. `confirm_email` is also the
  answer for another contact's address and for a suppressed unverified one, so nothing is revealed;
  `suppressed` is only for a verified address. One that waits for a confirmation counts against the visitor's limits.
  The event is written when the mail is queued; a mail refused for good is only logged, and a bounce marks
  the contact's address, not the event.

### 2.11 Failing channel and disabled webhook

- [Exists] `Channel.sending` on e-mail channels: `{state: ok|failing, failing_since?, last_error?,
  last_error_at?}`, for those who read channels; a personal mailbox's only for its owner.
- Failing: at least 3 consecutive send attempts through the channel's support SMTP failed for the
  account (connect, TLS, sign-in, sender refused), over 15 minutes or more. A refused recipient does
  not count. A successful send or a change of the SMTP settings clears it. [Exists] broadcast SMTP
  has its own pause. `inbox.updated` is sent on each change of state. As built (#262): replies, forwards and
  list mail count; a refused recipient or message neither counts nor clears; the three fields are there
  only while `failing`; `inbox.updated` carries the inbox, so clients read the channel again.
- [Exists] One mail per incident to owners and admins (personal mailbox: its owner), by the server's own
  mailer, in their language, with the error and a link. The same for a webhook endpoint Yuva disables
  [Exists disabling]; audit `webhook.disabled` by `system` with `host` and `reason`. No server mailer:
  the state shows in the panel only. As built (#262): a mail is claimed before it is sent, so at most one
  goes out, and none when the channel recovered or the endpoint was enabled first; the stored `reason`
  leaves the URL out, since its path can hold a secret.

### 2.12 Export

[Exists] `POST /v1/conversation-exports` `{format: json|csv, inbox_id?, contact_id?, since?, until?,
include_notes?: false}` (`202`), `GET` list, `GET` and `DELETE /{exportId}`,
`GET /{exportId}/download` (workspace query parameter allowed, as analytics downloads). Not under
`/v1/conversations/`: the router (Go `ServeMux`) would panic on `.../exports/{exportId}` beside
`/v1/conversations/{conversationId}/messages`. Owners and admins, and keys or tokens with the new scope
`conversations:export` (never implied; an inbox-limited key exports its inboxes only, and sees only
exports inside them). Agents: `403 forbidden`. The scope joins `allScopes` and `managerScopes`, and,
like `roadmap:stage`, is not offered to an OAuth request that names no scope (`offeredScopes`).

- `ConversationExport`: `{id, state: pending|running|done|failed, format, filters, include_notes, conversations?,
  messages?, size_bytes?, error?, created_by?, created_at, finished_at?, expires_at}`.
- Selection: conversations with a message between `since` and `until` (created, when none); spam and
  trash left out; personal mailboxes left out.
- ZIP: `json` is `conversations.ndjson`, one conversation per line with its messages; `csv` is
  `conversations.csv` and `messages.csv`, cells through `csvCell` [Exists]. Attachments are
  `{id, filename, size_bytes, path}`; redacted messages carry no content.

| Error | Message |
|---|---|
| `400 validation_failed` | "format must be json or csv", "since must be before until" |
| `404 not_found` | unknown or invisible `inbox_id` or `contact_id` |
| `429 rate_limited` | "this workspace already runs an export; wait for it to finish", or more than 5 a day |
| `409 export_not_ready` | "the export has not finished" [Exists] |
| `404 not_found` | an expired or deleted export, as analytics exports |
| `409 personal_mailbox` | "personal mailboxes are not exported", for the caller's own as `inbox_id` |

Audit: `conversation_export.created`, `.downloaded`, `.deleted` with `format`, `include_notes` and the
filter ids, never content.

As built (#280): `since` counts from that time on, `until` before it; the message that selects a conversation is one
the export would hold, and the whole conversation is exported. `include_notes` also adds forwards, which the contact
never sees either; drafts and timeline events are never exported. HTML bodies are only in `json`. The list is the newest 50,
not paged. The 5 a day count exports asked for, also those deleted since. Over 2 GiB: `failed` with `too_large`.

## 3. Tables (migrations named by purpose; take the next free number)

Every new table has `workspace_id` and every query filters by it.

- **conversation numbers** [Exists]: `conversation_counters (workspace_id PK, last_number bigint)`;
  `conversations.number bigint NOT NULL`, unique `(workspace_id, number)`; a `BEFORE INSERT` trigger
  takes the next value, which covers all creation paths (ingress, client, compose, API, feedback,
  migration); backfill in `(created_at, id)` order. The counter row stays locked to commit, which
  serialises creation per workspace; a creating transaction takes its other row locks before the
  insert, so two creations cannot deadlock on the counter; numbers are never reused. `conversation_redirects.from_number`.
  As built (migration 00176): what a creator writes after the insert is locked by the trigger (its contact
  and inbox) or before it (other contacts). `from_number` is nullable: earlier merges deleted their
  source and have no number.
- **priority sort** [Exists]: index `(workspace_id, priority rank DESC, last_activity_at DESC, id DESC)`. As built
  (migration 00177): the rank is the place in `{low,normal,high,urgent}`, descending like the other columns, so
  a cursor is one index range.
- [Exists] **snooze return and feed events**: `conversations.snoozed_by_member_id` (`SET NULL`),
  `snooze_returned_at`; `member_feed_event_check` gains all five events of 2.5 at once.
- [Exists] **failed replies**: `messages.failure_notified` (the one push was given out, also after the feed item was
  deleted) and `notification_emails.failed_through` (the e-mail fallback's progress over failures, apart
  from `through` over messages).
- [Exists] **followers**: `conversation_followers (workspace_id, conversation_id, member_id, created_at,
  PK all three)`, cascading; member columns `follow_on_reply`, `follow_on_mention`.
- [Exists] **sla recipients** (migration 00191): `sla_policies.notify_member_ids uuid[] NOT NULL DEFAULT '{}'`.
- [Exists] **closures**: no table or migration; they live in `inboxes.business_hours` jsonb.
- **saved files** [Exists] (migration 00200): `saved_files (id, workspace_id, canned_reply_id, macro_id, storage_key unique,
  filename, content_type, size_bytes, created_at)`, exactly one owner.
- [Exists] **split**: `conversations.split_from_id` (`SET NULL`), `split_at` (set on both sides), migrations 00189
  and 00190.
- **transcripts** [Exists] (migration 00201): `email_confirmations.transcript_conversation_id`, without a foreign
  key so that it survives a merge; channel setting `transcript`. The mail's record is a `message_emails` row of the event.
- **channel sending state** [Exists] (migration 00192): `email_channels.send_failures`, `failing_since`,
  `last_send_error`, `last_send_error_at`, `failing_notified_at` (beside the SMTP account, not on `channels`);
  `webhook_endpoints.disabled_notified_at`.
- **conversation exports** [Exists] (migration 00202): `conversation_exports` modelled on `contact_data_exports`, with
  `inbox_ids` (null for all shared inboxes) and `generation`, which goes up when a running export must read again.

## 4. Jobs, events, deletion

- Snooze: [Exists] `snooze_wake` sets `snooze_returned_at`, marks the conversation unread for the
  responsible member (`conversation_member_states.marked_unread_at` [Exists]), writes the feed item
  and queues the push. No assignee and no snoozer, or lost access: nobody. As built (#264): the member is
  picked in the wake's transaction and the `notify` job sends to whoever the feed item names.
- [Exists] Followers: the `notify` job adds followers for contact messages, member and bot replies and
  notes (not system or automatic ones, not events). One kind per member per message: mentioned, then
  the assignee's kind, then `followed_activity`, then the unassigned or new kinds. The actor and a
  member viewing get none; away followers get none. At most one unread followed feed item per
  conversation: a merge and the end of an item's snooze drop the others, keeping the one that came back.
  Access is checked at send time; revoking access, moving a conversation and removing a
  member delete the rows in the same transaction. Merge unions followers. As built (#265): lowering a role and
  removing a delegate end follows too; the member who sends another author's draft is an actor as well; an
  away or viewing follower still gets the feed item, only push and e-mail are left out; an unread item that
  is snoozed also counts as the one item.
- [Exists] Failed reply: queued in the transaction of `setDeliveryTx` when the state becomes `failed`, from
  both `SendEmails` and `recordBounce`. Retries in progress queue nothing. One feed item and push
  per message (unique on message and event); the push URL adds `&message_id=`. A later `sent`
  (`retry`, [Exists]) deletes the item. Scheduled messages that never queued keep
  `scheduled_send_failed` [Exists]. As built (#266): when a message sent again fails again, its item comes
  back unread and the e-mail may follow, without a second push.
- [Exists] Team: `team_assigned` is notifiable while the conversation has no assignee; recipients are team
  members with access, minus the actor. An unassigned conversation's later messages go to them; a team
  with none falls back to everyone. As built (#276): the fallback is for messages only, the assignment itself
  tells nobody then; the notify job for a rule's assignment runs 10 seconds later, so automatic
  assignment picks first; `away` members get the feed item only.
- [Exists] Rating: the `rated` event `rate` writes queues the `notify` job; only `bad` is notifiable. A close is rated
  once (`409 already_rated` [Exists]), so there is no second rating of the same close; a `bad` rating of a
  later close replaces the member's unread item. As built (#277): an assignee without access is passed over
  for the last member who replied; the member who sent a key's draft counts as its author, automatic
  replies count for nobody; a rating that a newer one overtook before the job ran notifies nobody.
- [Exists] SLA: `NotifySLA` uses the order of decision 9; away members are skipped, paused ones not pushed;
  each target still notifies once. As built (#270): a team none of whose members sees the inbox counts as no team;
  a step whose members are all away does not pass to the next; a breach leaves a feed item for everyone in
  the step, away ones included; the breach e-mail's footer also names conversations nobody has.
- [Exists] Reclock: in the inbox update's transaction, as the move to `mail` does: remaining time with
  the old calendar, new due time with the new one, new `sla_check` jobs; breached and met untouched. As built
  (#271): paused targets keep their remaining time, a due time already passed stays, a target warned once
  is not warned again, and a row whose policy stopped applying keeps the time it had left when it was dropped.
- [Exists] Split: one transaction, locks as merge; `conversation.updated` (original), `conversation.created`
  (new), re-evaluated SLA for both. No target of the new one starts before `split_at`.
  `FindConversationByHeaders` prefers the `In-Reply-To` match over newer `References` ones,
  so an answer to a moved mail lands in the new conversation. Audit `conversation.split` with
  `source_id`, `inbox_id`, `message_count`. As built (#278): the original's SLA is not built anew, which would
  lose its pauses and breach late replies again; only a running reply target that a moved message started
  moves to the oldest unanswered message that stayed, or ends without an outcome. A match in a conversation
  of the sender's contact still comes before the `In-Reply-To` one.
- [Exists] Failing mails run as River jobs, `channel_failing` and `webhook_disabled` (#262).
- [Exists] Transcript mails run as River jobs; audit `conversation.transcript_sent` for member
  sends (no address, no content).
- [Exists] Export: job `conversation_export` writes to object storage; the daily clean-up deletes files after
  7 days; workspace deletion deletes them. Deleting or redacting data (a contact, a conversation for
  good, a message) deletes the workspace's export files and rows, so no copy outlives it; an export
  still running restarts its read. They can be made again. As built (#280): the ZIP is written to a temporary file
  first, as the contact data export's; failed rows go too, a discarded draft deletes nothing, and a merge neither. An
  export that had to read again 10 times in each of its 3 attempts fails with `internal`.
- Retention and trash [Exists] cascade to followers. [Exists] Deleting a saved reply or macro deletes its files
  through `storage_delete`; messages already sent keep their copies. As built (#272): so do an inbox that alone
  offered it, the member who owned a personal macro, their account, and the workspace.
- Realtime: no new event types; `conversation.updated` carries followers, priority and the returned
  mark, `feed.changed` follows new items.

## 5. Panel (`panel/`)

Strings through Lingui in every panel language (`panel/src/localeList.ts`, 47): CI extracts and runs
`lingui compile --strict`, so a missing translation fails. An API change that adds an enum value the
panel's types require exhaustively adds its label, in all of them, in the same PR. Every new screen and
dialog has loading, empty and error states and works at 390 px, by keyboard, in light and dark.

- [Exists] List: Priority in the filter menu (multi-select) and in sort; both in the address and saved views.
  Empty result shows the existing filtered-empty state. As built: the address carries `priority=urgent,high` and
  `order=priority`; the active filters show one chip for all the chosen priorities.
- [Exists] List: rows and header show `#1234`; the command
  menu and search open `#1234`, with "No conversation #1234" when none. As built: the print view shows it too, and
  so do the command menu's results. Enter in the inbox search opens the conversation even when the list's view or
  filters leave it out; without Enter the empty list offers "Open conversation". A conversation in spam is found
  only from the Spam view and one in the trash only from the Trash view, as the API lists them.
- [Exists] Bulk bar: Priority and Team (with "No team"); failures use the existing list with "This team has
  no access to the inbox". As built: Team is a menu of the bar, no longer under More, and lists every team of the
  workspace, not only those with access to all the chosen inboxes. When part of a selection fails, the refused
  conversations stay selected; before, the bar and its failure list closed with the rest.
- [Exists] Conversation: Follow / Following in the action menu, followers in the details panel; "Back from
  snooze" mark on row and header. As built (#283): "Following" carries a check mark and choosing it ends the
  follow; both are also in the command menu and on the key `+`, not in the trash. The toggle shows at once, a
  refused one goes back with the reason in a toast. On a phone the row shows the mark as an icon.
- [Exists] Feed: an item of the five kinds opens its conversation, `reply_failed` at the message, from the feed
  and from the push (`message_id` becomes the panel's `m`).
- [Exists] Conversation: "Split from here" on customer messages (dialog: this message or
  this and later ones, subject; errors inline); "E-mail transcript" (dialog with the contact's
  addresses; disabled with the reason when there is no address or channel). As built (#287): both are in the
  conversation's menu and the command menu too, on the keys `%` and `&`; there the split starts at the focused
  customer message, else at the newest one. In a personal mailbox only its owner sees the split. The transcript
  dialog always opens and its Send is off with the reason. The lines "Split …" of both timelines link to the
  other conversation, and a changed `split_at` reads the messages again. The channel's `transcript` setting is a
  checkbox under Visitors.
- [Exists] Settings: the five kinds, with their per-inbox override, and the two follow switches under
  Notifications. As built (#283): the switches are a card of their own that saves each choice at once.
- [Exists] Settings: contact e-mail in the rule editor; "Notify when unassigned" on an SLA policy. As built
  (#284): a refused condition of any field shows the reason at its own row in the rule and mail filter
  editors, until something in the form changes. The preview counts the condition for the two triggers it can
  try, with an inbox chosen; "idle" and "status changed" have no preview. The recipients are a card of their
  own on the policy and a field of a new one; every member can be picked, also one without access to the
  inbox, who is passed over.
- [Exists] Settings: "Closed days" beside business hours (list, add, edit, delete, empty state "No closed
  days"). As built (#285): a card of its own on the office hours page, between the hours and the time zone,
  whose rows are edited in place and saved one by one. "Every year" is a checkbox, as `settings-forms.md` asks
  inside a form with a Save button. The limits of 2.7 show under the dates before saving, a server's refusal
  in the open row. A yearly entry shows its days without a year. With weekly hours off and closed days set,
  the page no longer says the inbox is always open.
- [Exists] Settings: files on saved reply and
  macro editors with upload progress and errors; composer shows inserted files as removable chips. As built
  (#286): files are added and removed at once through their own endpoints, apart from the form's Save, so a new
  reply or macro takes files after it is created. The chips go with notes too. When a reply and the files already
  there pass 10, the ones that fit are added and the composer says so. `saved_file_gone` marks its chip and
  reads the replies and macros again.
- [Exists] Channel list and page: "Sending fails since …" with the last error. Webhook list shows disabled and
  why. As built (#288): a card above the list, one for each failing channel, and at the top of the channel's page,
  with the time of the last error and, for owners and admins, a link to the SMTP account; the badge says "Sending
  fails". It stands beside a notice of the channel's setup (address, SES) and does not replace it.
  `inbox.updated` reads the inbox's channels again, so it comes and goes without a reload. The webhook list only
  said "Turned off by Yuva" and the reason was on the endpoint's page; the list now shows it too.
- [Exists] Workspace settings: "Export conversations" for owners and admins: form, list with state, download,
  delete; states empty, running, failed with reason. As built (#289): the page is "Exports" under Workspace. The
  two dates are whole days in the browser's time zone, the last one included. While one export runs the button is
  off and the list is read every 3 seconds, as no event tells of it. `conversations:export` is in the scopes of a
  new API key, never in a preset.

## 6. SDK (`sdk/js`)

- [Exists] Chat menu item "E-mail me this conversation", shown when `chat.transcript`. States: address form
  (prefilled, when none is verified), "Sent to …", "Check your e-mail to confirm", "Try again later"
  (429), "This address cannot receive mail" (409).
- [Exists] Headless: `sendTranscript(conversationId, email?)` of the client.
- [Exists] When a conversation's `split_at` changes the client reloads its messages.
- Swift and Kotlin: no change; they ignore unknown fields.

As built (#290):

- The widget had no menu: "More options" in a conversation's header is new and holds this one item, once the
  conversation has a message that was not removed. The form and its answer stand above the message field.
- `confirm_email` says nothing about delivery, so the widget reads the contact again: "Try again later" also when the
  confirmation was held back, "This address cannot receive mail" also when it bounced, "Sent to …" once confirmed.
- After `409 suppressed` the form asks for another address. Any other failure: "Could not send. Try again."
- The React hooks `useMessages` and `useConversations` and the shadcn chat hook reload too. The `resync_required` that
  follows a split and the changed `split_at` are answered by one reload; text and messages not sent yet stay.

## 7. Permissions

| Action | Owner, admin | Agent | API key | OAuth, MCP |
|---|---|---|---|---|
| Priority, team, bulk, split | yes | own inboxes, write | `conversations:write` | same scope; no split tool |
| Follow [Exists] | yes | own inboxes | no | token yes, no tool |
| Saved files [Exists] | yes | no, but own personal macros | `canned_replies:write` | not drafts-only |
| Transcript [Exists] | yes | write access | `messages:write`, bots may send | same, no tool |
| Export [Exists] | yes | no | `conversations:export` | token with scope, no tool |

## 8. Tests

Written with each item, in `api/internal/api`: `conversation_numbers_test.go` (concurrent creation,
backfill, merge, other workspace), `priority_test.go`, `bulk_test.go`, `snooze_return_test.go`,
`follow_test.go`, `reply_failed_test.go`, `team_notify_test.go`, `rating_notify_test.go`,
`sla_notify_test.go`, `automation_test.go`, `closures_test.go` (DST, yearly, reclock),
`saved_files_test.go`, `split_test.go`, `transcript_test.go`, `channel_health_test.go`,
`conversation_export_test.go`; `sdk/js` transcript tests; `panel/test` for the address filters.

## 9. Docs

`docs/architecture.md`: each item writes its own paragraph with the reasons of section 1, including the
changes to "bulk takes no `team_id`", "Member notifications", the SLA recipients sentence, "Left out of
M28: holiday calendars" and the scope list. `docs/roadmap.md`: an M49 section. New guide
`docs/support-workflow.md` (priority, numbers, snooze, follow, notifications, split, transcript,
export) with `docs/tr/` and `docs/de/`; `sla.md`, `automation.md`, `webhooks.md`, `widget.md`,
`email.md` and their translations.

## 10. Left out

Public-holiday calendars, per-member hours; adding other members as followers; following by a team;
mobile SDK transcripts and numbers in the widget; split of agents' messages alone, moving messages
between existing conversations, undoing a split; attachments inside exports, scheduled exports, export
of personal mailboxes; failing state for broadcast SMTP and app push; SLA policy conditions on e-mail;
social channels, AI, open tracking, journeys, A/B tests, API monitoring.
