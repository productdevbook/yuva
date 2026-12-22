# Support workflow

Conversation numbers, priority, snooze, followers, splitting, transcripts and exports: the tools a support
team uses to route its work and miss nothing. Panel names below are the English ones.

## Conversation numbers

Every conversation has a number, such as `#1234`, shown in the list and above the conversation. Search for
`#1234` to open it; a merged conversation opens the one it was merged into. A conversation in Spam or the
Trash is found only from that view.

Customers do not see numbers in the chat or the apps. To quote one in mail, write
`#{{conversation.number}}` in a saved reply, a macro or a [rule reply](automation.md#variables-in-the-reply).
It is empty in a new mail that has no conversation yet.

## Priority

A conversation is `Urgent`, `High`, `Normal` or `Low`.

- Set it from the conversation (key `v`), for a selection of conversations, or with a
  [rule](automation.md#4-actions). An [SLA policy](sla.md) can match it.
- In the inbox, filter by **Priority** and sort by **Highest priority first**.
- A selection can also be given to a **Team**, or set to **No team**. Conversations in an inbox the team has
  no access to are refused and stay selected.

## Snooze

When a snooze ends by time, the conversation shows **Back from snooze** until you reply or change its
status. It is marked unread for the assignee, else for the member who snoozed it, who is also
[notified](#notifications). A conversation that a customer's message reopens carries no mark.

## Follow

Choose **Follow** in the conversation's menu (key `+`) to hear about a conversation you are not assigned
to. Followers are listed beside the conversation, and only you can add or remove yourself.

To follow automatically, turn on **When I reply or write a note** or **When someone mentions me in a note**
under Settings → You → Notifications. Both are off until you turn them on.

## Notifications

Choose push, e-mail, both or nothing for each kind under Settings → You → Notifications, also per inbox.

| Kind | Default | You are told when |
|---|---|---|
| A snoozed conversation comes back | Push | The snooze of a conversation assigned to you ends, or of one you snoozed while nobody is assigned. |
| Activity in a conversation I follow | Push | The contact writes, or someone else replies or writes a note. |
| A reply could not be delivered | Push and e-mail | A message you sent fails or bounces, or one in a conversation you are responsible for. |
| A conversation is assigned to my team | Push | It is given to your team and nobody is assigned. Its later messages reach the team too, not everyone with access. |
| A conversation is rated bad | Push and e-mail | It is assigned to you, or you replied last and nobody is assigned. |

Related:

- [SLA warnings and breaches](sla.md#member-notifications) and [closed days](sla.md#closed-days).
- [A channel that cannot send](email.md#when-a-channel-cannot-send) and a webhook Yuva
  [turned off](webhooks.md#delivery) are told to owners and admins.
- Your own systems can listen to the [`message.failed` webhook](webhooks.md#events).

## Split a conversation

When a customer brings up something new, move it to its own conversation: choose **Split from here…** on
one of their messages (key `%`), then move only that message or it and every later one, and give a subject
if you like.

- The new conversation is open, with the same contact, inbox, priority, team, labels and fields, and a new
  number. Followers are not copied. Both timelines link to each other.
- Nobody is notified, and no rules or automatic replies run.
- You cannot split off your own messages or notes on their own, or leave nothing behind. Feedback, spam,
  trashed and unsent conversations cannot be split. In a personal mailbox only its owner can.
- There is no undo; [merge](headless.md#merging-conversations) the two to bring them back together.

## Send a transcript

**E-mail transcript…** in the conversation's menu (key `&`) mails the contact a copy to one of their
addresses. The inbox needs an [e-mail channel](email.md) that can send. It holds the latest 200 messages,
without notes, drafts and forwards, and at most 3 go out per conversation in an hour.

Chat visitors can ask for their own copy, see [Transcripts](widget.md#transcripts). The API is described
under [Sending a transcript](email.md#sending-a-transcript). The mobile apps have no transcripts.

## Files on saved replies and macros

Under **Attachments** on a saved reply or macro, add up to 10 files. They are added and removed at once,
apart from the Save button. Inserting the reply puts the files on your message; you can remove any before
sending. A message holds 10 files in all, and messages already sent keep their copy.

## Export conversations

Owners and admins export under Settings → Workspace → Exports. Pick JSON or CSV, and if you like an inbox,
a person, a date range and **Include internal notes** (which adds forwards too).

- The download is a ZIP, kept for 7 days. Attachments are listed by name, not included.
- Spam, the Trash, personal mailboxes and drafts are left out.
- One export runs at a time, at most 5 in 24 hours. Deleting a contact, a conversation for good or a
  message deletes the existing exports.

## API

| Request | Does | Scope |
|---|---|---|
| `GET /v1/conversations?number=1234` | Finds a conversation by number. | `conversations:read` |
| `GET /v1/conversations?priority=urgent,high&sort=priority` | Filters and sorts by priority. | `conversations:read` |
| `POST /v1/conversations/bulk` | Sets `priority` or `team_id` on many. | `conversations:write` |
| `PUT`, `DELETE /v1/conversations/{conversationId}/follow` | Follows and unfollows; `?following=true` lists yours. Members and OAuth tokens, not API keys. | `conversations:read` |
| `PATCH /v1/me/notifications` | `follow_on_reply`, `follow_on_mention` and the kinds above. | Member sessions |
| `POST /v1/conversations/{conversationId}/split` | `message_id`, `include_later`, `subject`. | `conversations:write` |
| `POST /v1/conversations/{conversationId}/transcript` | `to`, one of the contact's addresses. | `conversations:read`, `messages:write` |
| `POST /v1/conversation-exports`, `GET …/{exportId}/download` | `format`, `inbox_id`, `contact_id`, `since`, `until`, `include_notes`. | `conversations:export` |

Keys and scopes are explained in [Headless](headless.md#scopes), assistants in [MCP](mcp.md).
