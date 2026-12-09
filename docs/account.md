# Your account and notifications

Your account belongs to you, not to a workspace: your name, picture, time zone and availability are the
same in every workspace you are a member of. This guide covers them, the notification feed, and joining,
leaving and signing out of workspaces. Everything here needs you signed in to the panel, not an API key
(`403 member_session_required`), and a session made through [single sign-on](sso.md) cannot change your
account or reach other workspaces (`403 sso_session_scope`).

## Profile and avatar

`PATCH /v1/me` changes your name and locale. `PUT /v1/me/avatar` sets your picture: send one `file` part as
multipart, PNG, JPEG or WebP, at most 2 MiB and 4,096 pixels on a side. Yuva crops it to its centre square
and stores a 256 by 256 PNG, which drops EXIF and location data. Anything else answers `400 invalid_image`,
a larger file `413 file_too_large`. You may upload 10 times an hour (`429` with `Retry-After`).
`DELETE /v1/me/avatar` removes it.

Teammates see the picture in the panel through `avatar_url` on you and on `GET /v1/members`. Customers
never see it: the widget and the contact API do not show member pictures.

## Time zone and availability

| Field of `PATCH /v1/me` | Meaning |
|---|---|
| `time_zone` | An IANA name such as `Europe/Istanbul`. Quiet hours and your [report summary](reports.md#7-summary-e-mail) follow it. |
| `availability` | `auto` or `away`; see [automatic assignment](assignment.md). |
| `availability_until` | With `away`: when you come back, from 1 minute to 30 days ahead. `null` is away until you change it. At that time Yuva sets you to `auto`, as if you had done it, and waiting conversations are offered for assignment. Setting `auto` clears it. |

## Pause notifications and quiet hours

`notifications_paused_until` stops push notifications and notification e-mails in every workspace until the
time you give, at most 7 days ahead; `null` resumes. The [feed](#the-notification-feed) is still written, so
you find everything when you are back.

`quiet_hours` hold back push for a repeating period. Give `days` (0 Sunday to 6 Saturday), `start` and `end` as
`HH:MM` in your time zone, which must be set first or in the same request. An `end` before `start` runs into
the next day: `22:00` to `08:00` on Friday ends on Saturday morning, and a period belongs to the day it starts.
Inside it no push is sent, and the notification e-mail that follows an unread push waits until the period
ends. The test push on your own devices is not held back. `null` removes quiet hours.

## The notification feed

The feed is the list behind the bell: what concerns you, newest first, in conversations, broadcasts and
discussions you can see. It holds a conversation assigned to you by someone else, a note that mentions you,
an answer to a forward, a breached SLA target, a scheduled message that failed, mail a filter forwarded to
you, a [broadcast waiting for your approval](broadcasts.md#approval-on-hosted-servers) and a post on
an [idea assigned to you](roadmap-board.md#assign-an-idea). Items stay for 90 days, whatever your
notification settings.

A broadcast item carries the broadcast's `inbox_id` and a `send_at`: the time an open sign-off request asks for, or
else the time the broadcast is scheduled for (absent when neither applies).

When your feed changes (an item arrives or wakes from a snooze, or is read, done, snoozed or restored from another tab
or device), the realtime connection sends you a `feed.changed` event with empty `data`. Only you receive it. It is not
stored, so it is not replayed after a reconnect and is not in `/v1/events`: fetch `GET /v1/me/feed` again when it
arrives and after every reconnect. Items the retention job removes send none.

| Call | Does |
|---|---|
| `GET /v1/me/feed` | A page of items. `state` is `inbox` (default), `snoozed` or `done`; `inbox_id` and `product_inbox_id` narrow it, `event` and `unread` filter. `total` counts all pages under the same filters and `unread` counts the unread items in `inbox`. |
| `GET /v1/me/feed/counts` | Unread, snoozed and done counts, and the unread items per event and per inbox, in one call. |
| `POST /v1/me/feed/read` | Marks items read. Reading a conversation past an item does too. |
| `POST /v1/me/feed/snooze` | Moves `ids` (1 to 100) to `snoozed` until `until` (1 minute to 366 days ahead) or, with `until_reply: true`, until the contact writes again; a note does not wake it. Send exactly one of the two. |
| `POST /v1/me/feed/done` | Marks `ids`, one conversation's items (`conversation_id`) or everything in the inbox (`all`) done; `done: false` undoes it. |

A snoozed item comes back to the inbox unread, at the top, within a minute of its time, with `returned_at`.
Snoozing a done item takes it out of done, and marking a snoozed item done stops its wait. Waiting for a
reply works only for items about a conversation.

## Invites, leaving and sessions

Signing in with a code accepts every invite to your address. To choose one at a time:

| Call | Does |
|---|---|
| `GET /v1/me/invites` | Invites to your address that are pending and not expired: workspace name, role, who invited you and when it expires. |
| `POST /v1/me/invites/{inviteId}/accept` | Joins with the invite's role and answers with your memberships. |
| `POST /v1/me/invites/{inviteId}/decline` | Deletes the invite. `204`. |

An invite that is not to your address, has expired, was withdrawn or has been answered is `404`.

`DELETE /v1/me/memberships/{workspaceId}` leaves a workspace. It works as removing a member does: your private drafts go, and the body says what happens to each personal
mailbox you own (`409 personal_mailbox` lists the ones you have not named). The only owner cannot leave:
make someone else an owner first (`409 last_owner`). Each membership in `GET /v1/me` shows `only_owner`,
`inbox_count`, `member_count` and your unread feed items, so a workspace switcher can warn before it asks.

`GET /v1/me/sessions` lists where you are signed in. `DELETE /v1/me/sessions/{sessionId}` ends one, with its
push subscriptions; its live updates close within a minute. The session you are using answers
`409 current_session`: sign out instead.

## Connect an assistant for drafts only

When you approve an [assistant or app](mcp.md#oauth), you can limit it to drafts. A drafts-only connection
writes every message as a draft for a member to send, and it cannot send drafts, forward mail, post in
discussions, schedule or resume broadcasts, or save an automation rule that sends replies, whatever the
workspace allows for [bots](headless.md#bots-may-send). Refused calls answer `403 bot_sending_disabled`, and
over MCP the sending tools are not offered. `GET /v1/oauth/grants` shows `drafts_only` for each connection;
approving the same app again replaces the setting.

## Limit an assistant to some products

On the consent screen you can also limit an [assistant or app](mcp.md#oauth) to some products. The screen lists the inboxes
you see in the workspace (owners and admins every shared inbox, and of personal mailboxes only their own); tick the ones the
connection may use. A limited connection sees only those inboxes, over the REST API, events, realtime and MCP, and only
while you still see them: an inbox you lose access to, or that is deleted, drops out at once, and a connection whose every
inbox is gone sees nothing. It has no rights in your personal mailbox unless that mailbox is one you ticked. Choosing none is refused
(`400 validation_failed`); leave the limit out to let the connection see what you see.

A limited connection cannot hold the manager scopes (`inboxes:manage`, `webhooks:manage`, `workspace:manage`,
`migrations:manage`, `analytics:manage`, `audit:read`, `integrations:manage`, `fields:manage`, `automations:manage`), and it cannot make
workspace-wide changes an owner or admin otherwise could: contact merges and deletions, SLA policies, report targets and shared
analytics segments. `GET /v1/oauth/grants` shows `inbox_ids` for each limited connection, the inboxes still in the limit (empty
when all are gone); approving the same app again replaces the set.
