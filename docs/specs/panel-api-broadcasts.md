# New panel API plan: broadcasts

## Decisions (orchestrator, 2026-12-08)

Core: every verdict as planned. The "not built" gaps stay unbuilt because they follow written lines of
`docs/architecture.md`; the panel shows the alternative instead: Done without a count; no "Ask now" rating
(closing offers the rating); companies grouped in the panel by `attributes.company`; no member availability
history; the install snippet is copied or opened in a `mailto:` link; "Recently opened" kept in the browser;
no changelog reactions; a discussion's assignee instead of members following it; forwarding to an outside
address instead of sharing a conversation by link.
Analytics: `open_chats` counts every open chat conversation; funnel `compare` is left out silently when the
previous period leaves the raw window; busy properties may compare (cached, one after another).
Broadcasts: the author gets feed events for sign-off outcomes; push and e-mail for sign-off requests wait for a
later milestone; the sign-off policy also covers scheduling by keys; no server-side fetch of a logo URL (upload
only); bots, MCP and keys never answer a sign-off; the 0.1% complaint rate is shown as a target, no action.
Migration: "e-mail me when done" is on by default for whoever creates or starts the import; months are UTC
calendar months.

Migration numbers: core B 00151, C 00152, D 00153, E 00154, F 00155, G 00156, H 00157, I 00158, J 00159,
K 00160, M 00161, N 00162; migration MIG-2 00163; analytics A 00164; broadcasts P1 00165, P2 00166, P3 00167,
P4 00168, P5 00169, P7 00170.


Author: yuva-broadcasts. Source gaps: the Campaigns part of the new panel and the feed event
`broadcast_approval_requested`; boards Campaigns, BroadcastReview, BroadcastReport, Deliverability, List,
ListImport, TriggeredEmail, Triggered, Gallery.
Everything below was checked against `openapi/openapi.yaml`, the handlers in `api/internal/api/`,
the migrations (last is 00150) and `docs/architecture.md` › Broadcasts and e-mail designs (M13).
Migration numbers are written `000NN`; the orchestrator assigns them.

Rules kept as they are (nothing here bends them): consent is never assumed; no open pixel and no open
rate anywhere (every new figure is clicks, replies, bounces, complaints, unsubscribes); test sends go to
members only, at most 5, 20 an hour per workspace, through the inbox's e-mail channel; the broadcast
auto-pause limits (5% bounces after 200 tried, 0.3% complaints after 1,000 sent, per broadcast) and the
workspace suspension limits (0.3% complaints over at least 1,000 mails, 8% bounces over at least 2,000,
30 days) are unchanged; this plan only makes them readable.

Fact checked against its source: Google's sender guidelines (https://support.google.com/a/answer/14229414)
say to keep the user-reported spam rate below 0.1% and never let it reach 0.3%. Yuva's pause limit of 0.3%
is the "never reach" line, so the new rates endpoint also reports a 0.1% `target` for complaints (a hint
level; it blocks nothing).

## 1. Verdict per gap

| # | Gap | Verdict | Reason / design summary | Package | Size |
|---|---|---|---|---|---|
| 1 | Per-broadcast approval by a reviewer | build | Optional per-broadcast sign-off: request, approve (which schedules), request changes, withdraw; workspace policy `broadcasts_require_signoff` makes it mandatory for one-off broadcasts. Not the same as the operator gate `POST /v1/workspace/broadcast-approval` (named "sign-off" in the API to avoid the clash) | P2 | L |
| 1b | Comments | build | Team-only comments on a broadcast, in the activity stream | P1 | M |
| 1c | Activity | build | `broadcast_activity` rows written by the existing actions plus sign-off; `GET .../activity` | P1 | M |
| 2 | Feed event `broadcast_approval_requested` | build | New `FeedEvent`; `FeedItem.conversation` becomes optional, `FeedItem.broadcast` added; `member_feed.broadcast_id`. Two outcome events added for the author (open decision D4) | P2 | M (inside P2) |
| 3 | Blocked / suppressed addresses list | build | `GET /v1/suppressions` (workspace) with `list_id` filter that also serves the List page's "bounced addresses"; source broadcast stored from now on | P3 | M |
| 4 | Workspace 30-day bounce and complaint rates | build | `GET /v1/workspace/broadcast-rates`: the same sums the suspension check uses, plus the limits so the panel stops hard-coding them | P3 | S |
| 5 | Triggered e-mail "last 30 days" aggregate | build | `GET /v1/broadcasts/triggered-report` (all triggered e-mails, or one, with the previous window and a daily series) | P4 | M |
| 5b | Triggered "goal reached" | build, narrowed | A goal on a triggered e-mail counts visits with its `utm_campaign` that reached an Analytics goal, same visit. The board's "312 people within 7 days" is **not built**: it needs a contact-to-visit join that Analytics forbids without the visitor's `identify` consent (architecture.md, Analytics, Consent features) and daily-salted visitors cannot be followed across days. The panel word changes to "visits that reached the goal" | P4 | M |
| 6 | Report breakdown by list | build | `lists` in `BroadcastReport`, from `broadcast_deliveries.list_id` (first list in the broadcast's order, as sending does) | P4 | S |
| 7 | Report link overlay on the design | build, last | Links in the report get `block_id` and `label`; `POST /v1/email-designs/render` takes `annotate_blocks` so the preview carries `data-yuva-block`; never on sent mail | P6 | M |
| 8 | List "how they left" | build | `leavers` in `GET /v1/lists/{id}/growth`: unsubscribes by reason, and the broadcasts they followed (from `unsubscribe_broadcast_id`, already stored) | P5 | S |
| 9 | List bounced addresses | exists after P3 | Same endpoint as 3 with `list_id`: subscribers of the list whose address is suppressed (subscription stays, sending skips it) | P3 | in 3 |
| 10 | Hosted signup page | build | Server-rendered `/l/{token}` page on the link domain, same consent text, double opt-in and limits as the form; `MailingList.hosted_page` | P7 | M |
| 11 | Import: constant value for every row | build | `constants` next to `columns` in the mapping; fills only keys the contact lacks, like mapped attributes | P5 | S |
| 12 | Import limits | build | `limits` on `ListImportPage`; `size_bytes` on `ListImport` (the board's "86 KB / 20 MB") | P5 | S |
| 13 | Gallery: product colour and logo | build, narrowed | `branding` on the template reference: accent colour and an uploaded image for the template's `logo` block (every starter names it `logo`). The inbox's remote `logo_url` is **not fetched** by the server (outbound fetch of a customer URL, and designs allow no remote image); the panel offers "pick or upload a logo" | P8 | S |

Not built: the board's per-person 7-day goal window (5b), a block-by-block text diff of designs in
"changes since your review" (only the design name and version are compared), fetching a logo from the
inbox's URL (13), a push or e-mail notification for approval requests (D5, owner decision).

Already there, panel only: the `created_by` / `scheduled_by` facts behind "Mert prepared, Özge scheduled"
(`Broadcast.created_by`, `scheduled_by`); "Sent today / daily limit" (`WorkspaceBroadcasts.sent_today`,
`daily_limit`); the per-subscription `unsubscribe_reason`; `ListImportColumn` mapping of attributes.

## 2. Decisions to write into `docs/architecture.md` (text in section 6)

- D1. "Sign-off" is the API word for a per-broadcast approval; "approval" stays the operator's gate.
- D2. Four eyes: the answerer is never the requester. Approving **is** scheduling (same code path, same
  review, `confirm_recipients`, design freeze), done as the approver, so "who scheduled" is the approver.
- D3. People approve: a member session of an owner or admin. Keys, OAuth tokens and MCP can request,
  comment and read; they cannot answer (`403 member_session_required`), as with the operator gate.
- D4. The author is told the outcome by two more feed events (`broadcast_changes_requested`,
  `broadcast_approved`). Small; the same migration and enum change. Owner may drop them.
- D5. No push or e-mail for sign-off in this milestone: the notification matrix (`NotificationEvents`,
  push payload, per-member settings, mobile SDKs) is a larger contract. The feed and its bell carry it.
- D6. Goal reached counts visits, not people (see 5b).
- D7. The hosted page URL carries an opaque token, not a readable slug: no squatting of `/l/newsletter`
  on a shared server and no enumeration.

D8. The triggered aggregate groups every outcome under the day the mail was **sent** (a cohort), not the
day the outcome happened (the single-broadcast timeline groups by event time). One index serves it, rates
never exceed 100%, and today's and last week's columns fill in as outcomes arrive; the response says so.

## 3. Work packages and order

```
P1 activity + comments ──► P2 sign-off + feed event ──┐
P3 suppressions + workspace rates                      │  independent of each other;
P4 report: lists, goal, triggered aggregate  (markers need P1; ships without them if P1 is later)
P5 list leavers, import constants/limits/size          │  P5 before P7 (both edit the MailingList/list schemas)
P6 report link overlay                                 │  after P4 (same report schema section)
P7 hosted signup page                                  │
P8 gallery branding                                    ┘
```

Per package the order is the repo's: yuva-api (`openapi/` first: edit, lint, regenerate, then handlers and
store, `sdk/go` regenerated and committed) → yuva-panel (`panel/`, regenerates `src/lib/schema.gen.ts`,
wires the board elements the panel report lists as not built) → yuva-docs (`docs/*.md` and `docs/tr`,
`docs/de` in the same commit; `mcp.md`). yuva-widget, yuva-mobile and yuva-edge are not touched: none of
this is a client-API change (`/client/v1`) and `edge/` forwards `/l/` like `/m/` (check its route list when
doing P7). Checks are the ones in CLAUDE.md for each part.

Common to every migration: `workspace_id` on every new row; every new query filters by it; Down migrations
drop what Up added.

### P1. Activity and comments (M, yuva-api then panel)

Data (`000NN_broadcast_activity.sql`):

```
broadcast_activity (
  id uuid PK, workspace_id uuid NOT NULL -> workspaces ON DELETE CASCADE, broadcast_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('comment','test_sent','signoff_requested','signoff_changes_requested',
       'signoff_approved','signoff_withdrawn','scheduled','unscheduled','paused','resumed','cancelled')),
  member_id uuid NULL (FK (workspace_id, member_id) members ON DELETE SET NULL (member_id)),
  api_key_id uuid NULL, body text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL,
  FOREIGN KEY (workspace_id, broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE CASCADE)
INDEX (workspace_id, broadcast_id, created_at DESC, id DESC)
INDEX (workspace_id, kind, created_at) WHERE kind IN ('paused','resumed','cancelled','scheduled')   -- markers (P4)
```

No member and no key means the system (an automatic pause). "Created by" is not stored: the first entry is
synthesized from `broadcasts.created_at` / `created_by`, so nothing needs a back-fill and older broadcasts
show it too.

OpenAPI (tag `broadcasts`):

- `GET /v1/broadcasts/{broadcastId}/activity` (`listBroadcastActivity`): newest first, `Cursor` and `Limit`;
  `BroadcastActivityPage {items, next_cursor}`; the synthesized `created` entry is the last item of the last
  page. Item `BroadcastActivity {id, kind (adds "created"), actor {kind: member|api_key|system, member_id?,
  name}, body?, detail?, created_at}`. `detail` by kind: `test_sent` `{member_ids}`; `scheduled` `{send_at,
  recipients}`; `paused` `{reason (BroadcastPauseReason), detail}`; sign-off kinds as in P2. Who: owners,
  admins, agents of the inbox, keys with `broadcasts:read`. Errors 401, 403, 404.
- `POST /v1/broadcasts/{broadcastId}/comments` (`createBroadcastComment`): `{body: 1..2000}` → `201
  BroadcastActivity` with `kind: comment`. Owners, admins and keys with `broadcasts:write`; a personal
  mailbox's broadcast `404` for everyone else, as the broadcast itself. 30 comments an hour per actor
  (`429 rate_limited`, the shared problem).
- `DELETE /v1/broadcasts/{broadcastId}/comments/{activityId}` (`deleteBroadcastComment`): `204`; the author,
  or an owner or admin; only `kind: comment` (`409 not_a_comment`). A new path parameter `ActivityId`.
- No webhook, no `/v1/events` entry, no realtime frame; comments are team-only like contact notes and do
  **not** change `broadcasts.updated_at` (so a comment never makes a reviewer's schedule fail with
  `broadcast_changed`).

Server: `api/internal/api/broadcast_activity.go` (new: `noteActivity(ctx, q, p, b, kind, body, detail)`,
the three handlers), one-line calls in `broadcast_actions.go` (`SendBroadcastTest`, `ScheduleBroadcast`,
`UnscheduleBroadcast`, `ResumeBroadcast`, `CancelBroadcast`) and in the shared `pauseBroadcast` (so member
and automatic pauses both write a row, in the pause's transaction); `store/queries/broadcast_activity.sql`;
`openapi.yaml` sections: the broadcasts paths after `/review`, `components/parameters`, schemas next to
`BroadcastReport`. Audit log: none (not a security change).

MCP (`mcp_broadcasts.go`): `get_broadcast_activity`, `comment_on_broadcast` (text from the person, never
invented; comment shows as written through the client like other bot writes).

Panel: BroadcastReview activity list and the comment box ("Comments are visible to your team only").
Docs: `broadcasts.md` (+tr, de) "Activity and comments".

Tests: each action writes exactly one row with the right kind, actor and detail; an automatic pause writes
`system`; comments do not change `updated_at` and do not make `scheduleBroadcast` answer
`broadcast_changed`; delete rules (author, manager, stranger → 403); an agent of another inbox gets 404;
`workspace_id` isolation; cascade on broadcast delete; pagination order with the synthesized entry last.
Acceptance: schedule, pause (member and auto), resume and cancel a broadcast on the dev server; the
activity shows each once; a comment appears and is deletable.

### P2. Sign-off, workspace policy and the feed event (L, after P1)

Data (`000NN_broadcast_signoff.sql`):

```
broadcast_signoffs (                                  -- one row while a request or a change request exists
  workspace_id uuid NOT NULL, broadcast_id uuid NOT NULL, PRIMARY KEY (workspace_id, broadcast_id),
  state text NOT NULL CHECK (state IN ('requested','changes_requested')),
  requested_by uuid NULL, requested_by_key uuid NULL, requested_at timestamptz NOT NULL,
  reviewer_id uuid NULL (FK members ON DELETE SET NULL (reviewer_id)),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  send_at timestamptz NULL,                           -- the time the author wants (resolved instant)
  requested_revision text NOT NULL, snapshot jsonb NOT NULL,
  decided_by uuid NULL, decided_at timestamptz NULL, decided_snapshot jsonb NULL,
  FOREIGN KEY (workspace_id, broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE CASCADE)
INDEX (workspace_id, state) WHERE state = 'requested'
ALTER TABLE workspaces ADD COLUMN broadcasts_require_signoff boolean NOT NULL DEFAULT false;
ALTER TABLE member_feed
  ALTER COLUMN conversation_id DROP NOT NULL,
  ADD COLUMN broadcast_id uuid, ADD COLUMN body text NOT NULL DEFAULT '' CHECK (length(body) <= 300),
  FOREIGN KEY (workspace_id, broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE CASCADE,
  CHECK ((conversation_id IS NULL) <> (broadcast_id IS NULL)),
  event CHECK extended by 'broadcast_approval_requested','broadcast_changes_requested','broadcast_approved'
INDEX member_feed_broadcast_idx (workspace_id, member_id, broadcast_id) WHERE read_at IS NULL
```

An approved sign-off leaves no row: approving schedules, and the activity row `signoff_approved` is the
record. Unscheduling returns to a draft with no sign-off (a new request is needed).

Revision: SHA-256 (first 16 hex) of the canonical JSON of what a reviewer judges: subject, preheader,
translations, channel, `design_id` and the design's current version, audience, pace, timezone, send window,
click tracking, `utm`, `utm_campaign`, and the requested `send_at`. The name and the goal are not part of it.
`snapshot` keeps those fields as short display strings (design as "name · version N", audience as list
names) so "changes since your review" can show before and after without keeping old designs.

OpenAPI:

- `GET /v1/broadcasts/{broadcastId}/signoff` (`getBroadcastSignoff`) → `BroadcastSignoff {state: none |
  requested | changes_requested, required (the workspace policy applies to this broadcast), requested_by
  (actor), requested_at, reviewer {member id, name}, note, send_at, revision (the current one), stale
  (the draft changed after the request), changes_since {at, by, items[{field: subject|preheader|design|
  send_at|audience|channel|pace|send_window|click_tracking, before, after}]} (against the last
  change request, else the request), eligible (owners and admins who see the inbox, minus the requester),
  can_answer (for the caller)}`. Readers as the broadcast (`broadcasts:read`).
- `POST /v1/broadcasts/{broadcastId}/signoff` (`requestBroadcastSignoff`) `{note?, reviewer_id?, send_at?,
  send_at_local?}` → `200 BroadcastSignoff`. A draft of kind `once` whose review has no blocking item (the
  sign-off item itself excluded). `reviewer_id` must be an owner or admin who sees the inbox and is not the
  caller. Asking again while `requested` or `changes_requested` is a new request (new revision, note and
  time; the reviewer is told again). Owners, admins and keys with `broadcasts:write` (not under
  `YUVA_BROADCASTS=off`, `403 broadcasts_disabled`). Errors: `409 not_draft`, `409 review_failed` (items),
  `400 signoff_not_for_triggered`, `409 personal_mailbox`, `400 validation_failed` (reviewer, time in the past
  or beyond 90 days), `429` at 20 requests an hour per broadcast.
- `DELETE /v1/broadcasts/{broadcastId}/signoff` (`withdrawBroadcastSignoff`): `204`; the requester or any
  owner or admin. Removes the reviewers' unread feed items.
- `POST /v1/broadcasts/{broadcastId}/signoff/answer` (`answerBroadcastSignoff`) `{decision: approve |
  request_changes, comment?, revision, confirm_recipients?, send_at?, send_at_local?}` → `200 Broadcast`.
  Member session of an owner or admin who is not the requester (`403 member_session_required` for keys and
  OAuth tokens, `403 forbidden` for agents, `409 signoff_own_request`). `request_changes` needs `comment`
  and leaves the draft as it is with state `changes_requested`. `approve` needs `confirm_recipients` and
  `revision` equal to the current ones and runs the schedule code (the review, the workspace gates, the
  design freeze) as the approver, at the requested time or at `send_at` given now; `scheduled_by` is the
  approver. Errors: `409 signoff_not_requested`, `409 changed_since_review` (with the current `revision`),
  `409 audience_changed` (with `recipients`), `409 review_failed`, `409 send_at_passed` (the requested time
  is in the past and none was given), `403 broadcasts_disabled | broadcasts_approval_required |
  broadcasts_suspended`.
- `Broadcast.signoff` (summary: `state`, `requested_by`, `requested_at`, `reviewer_id`, `stale`), absent for
  `none`; `listBroadcasts` gets `signoff=requested|changes_requested` (the "awaiting approval" tab; the
  tab's number is `BroadcastPage.signoff_requested`, a count over the caller's visible broadcasts, added with
  the filter).
- Policy: `WorkspaceBroadcasts.require_signoff`; `WorkspaceUpdate.broadcasts_require_signoff` (owners and
  admins, member session, as `broadcasts_by_keys`); turning it on needs two owners or admins
  (`409 signoff_needs_two_managers`); audit `workspace.broadcasts_signoff_policy_changed`. While on,
  `scheduleBroadcast` of a one-off broadcast answers `409 signoff_required` unless it comes from the answer
  endpoint, and the review lists `signoff` (`blocking` until approved; listed only while the policy is on).
  Triggered e-mails are not covered (they have `confirm_service` and the operator gate).
- `BroadcastReviewKey` gets `signoff`; `AuditAction` gets `broadcast.signoff_requested`,
  `broadcast.signoff_approved`, `broadcast.signoff_changes_requested`, `broadcast.signoff_withdrawn` (target
  broadcast; details: reviewer, recipients, revision) and the policy action.
- Editing a draft (`PATCH`) keeps the sign-off; `stale` becomes true and approving needs the new revision, so
  an approval always covers exactly what the reviewer saw. Scheduling by someone else while the policy is
  off clears the sign-off and its feed items.
- Feed: `FeedEvent` gets `broadcast_approval_requested`, `broadcast_changes_requested`, `broadcast_approved`;
  `FeedItem.conversation` is no longer required, `FeedItem.broadcast {id, name}` and `FeedItem.text` (the
  note or comment cut to 140) are added; `actor` is the requester or answerer as for other events. Recipients:
  the reviewer, or every other owner and admin who sees the inbox; the outcomes go to the requester when a
  member. A request is written once per member while one is unread. Answering, withdrawing or scheduling
  marks the request items read for everyone. `GET /v1/me/feed` joins either the conversation or the
  broadcast and applies the inbox visibility to whichever it has; `CountUnreadFeed` the same.
  **Overlap:** the notifications plan also edits `FeedItem` and `listFeed` (state, `inbox_id`, `total`). One
  package must go first; this one only needs the optional `conversation`, `broadcast`, `text` and the three
  enum values, and its SQL change is in `ListFeed`/`CountUnreadFeed`/`InsertFeedItems` of `queries/feed.sql`.
- Events and webhooks: no new type. Every sign-off change emits `broadcast.updated` (the `Broadcast` now
  carries `signoff`), so the panel's realtime list updates; comments and activity emit nothing.

Server: `broadcast_signoff.go` (new), `broadcast_actions.go` (extract the body of `ScheduleBroadcast` after
its gates into `scheduleDraft(ctx, p, b, sendAt, confirm, viaSignoff)`; the review takes the same flag),
`broadcasts.go` (body, list filter), `feed.go`, `workspaces` update handler, `store/queries/broadcast_signoff.sql`
and `feed.sql`, `mcp_broadcasts.go`, openapi sections: broadcasts paths, `Broadcast`, `BroadcastReviewKey`,
`WorkspaceBroadcasts`, `WorkspaceUpdate`, `FeedEvent`, `FeedItem`, `AuditAction` (the long
`x-enum-varnames` line).

MCP: `request_broadcast_signoff`, `get_broadcast_signoff`. **No answering tool**: the tool list says a
person answers in the panel, as for `request_broadcast_approval`. `schedule_broadcast`'s description gains
`signoff_required`.

Panel: Campaigns "Awaiting approval" tab and queue row, BroadcastReview (request card, "changes since your
review", approvers, answer buttons, comments, activity), the editor's "Ask for approval" next to Schedule,
the bell row for the three events, Settings › Broadcasts policy switch. Docs: `broadcasts.md`, `mcp.md`
(+tr, de).

Tests: request needs a ready review and a draft of kind once; answer by the requester is refused; key and
agent refused; approve with a stale `revision` or a wrong `confirm_recipients` changes nothing; approve
schedules exactly like `scheduleBroadcast` (frozen design, links, start job, `scheduled_by` the approver);
request changes keeps the draft and notifies the requester; edit after request sets `stale`; withdraw
removes unread items; policy on blocks `scheduleBroadcast` for members and keys and the review item shows;
policy refuses with one manager; unschedule clears; feed visibility (an agent without the inbox sees no
item; a personal mailbox is refused); deleting the broadcast cascades the feed items; `workspace_id`
isolation; the review of a triggered e-mail never lists `signoff`.
Acceptance: two owners on the dev server: A requests with a note, B sees the bell item, requests changes, A
edits and asks again, B sees the diff and approves; the broadcast is scheduled with B as scheduler; a test
send goes to Mailpit; with the policy on A cannot schedule alone.

### P3. Suppressions and workspace rates (M, independent)

Data (`000NN_suppression_source.sql`): `ALTER TABLE email_suppressions ADD COLUMN source_broadcast_id uuid,
ADD FOREIGN KEY (workspace_id, source_broadcast_id) REFERENCES broadcasts (workspace_id, id) ON DELETE SET
NULL (source_broadcast_id)`; `INDEX (workspace_id, created_at DESC, email) WHERE scope <> 'confirmations'`.
No back-fill (older rows show no source). `SuppressEmail` takes `source_broadcast_id`; the writers pass it:
`broadcastBounced` and the complaint path in `broadcast_feedback.go` (delivery's broadcast), the send-time
5xx path in `broadcast_send.go`; mail-conversation bounces (`bounces.go`) pass none.

OpenAPI (tag `lists`):

- `GET /v1/suppressions` (`listSuppressions`): query `reason` (`bounce`|`complaint`), `broadcast_id`,
  `list_id` (addresses with a pending or subscribed subscription on that list: the List page's "bounced
  addresses"), `q` (address contains, at least 3 characters), `Cursor`, `Limit`. Answer `SuppressionPage
  {items, next_cursor, counts {all, bounce, complaint}}`; `counts` follow every filter except `reason`
  (the board's tab counts). `Suppression {email, reason, scope (all|broadcasts), kind (mailbox_missing |
  mailbox_full | domain_no_mail | rejected | spam_report | other), detail (the answer, 300 characters),
  broadcast (BroadcastRef), contact (SubscriptionContact), created_at}`; newest first, keyset on
  `(created_at, email)`. `confirmations`-scope rows are never listed. `kind` is derived at read time from
  the enhanced status code in `detail` (5.1.1 and 5.1.10-style mailbox answers, 5.1.2 domain, 5.2.2 full,
  other 5.x.x rejected, complaints `spam_report`) by one tested function; no stored column.
- Who: owners and admins; keys with `lists:read` and `contacts:read`. With `list_id`, whoever may read that
  list (`visibleList`). Opted-out addresses are **not** here by design (only a keyed hash exists; the board's
  footnote says so).
- `GET /v1/workspace/broadcast-rates` (`getWorkspaceBroadcastRates`, tag `workspace`): `WorkspaceBroadcastRates
  {window_days: 30, sent, bounced, complained, bounce_rate, complaint_rate, status (BroadcastsStatus),
  reason?, limits {suspend_bounce_rate 0.08, suspend_bounce_min_mails 2000, suspend_complaint_rate 0.003,
  suspend_complaint_min_mails 1000, pause_bounce_rate 0.05, pause_bounce_min_mails 200,
  pause_complaint_rate 0.003, pause_complaint_min_mails 1000, complaint_target 0.001}}`. It is the sum of
  `broadcast_sending_days` over 30 days that `checkWorkspaceRates` uses (status-page notice mail counts there
  too, and the description says so). The limits come from named constants that the checks use too
  (`broadcast_feedback.go`); a test fails if they differ. Any member and keys with `broadcasts:read`.
  `complaint_target` is Google's "stay below 0.1%" (source above) and only colours the meter.

MCP: `list_suppressions`, `get_broadcast_rates`. Panel: Deliverability (blocked addresses with tabs and
"from" filter, workspace rates), List page "bounced addresses", Campaigns right column; the panel's own
hard-coded 5% / 0.3% / 8% go. Docs: `deliverability.md`, `lists.md` (+tr, de).

Tests: a hard bounce and a complaint through the existing feedback paths write the source broadcast; the
list filter returns only subscribed or pending subscribers of that list and ignores other workspaces;
`counts` ignore `reason`; `kind` table test with real SMTP answers from the fixtures; keys without
`contacts:read` get 403; rates equal the operator digest's sums; the limits equal the constants; a boundary
test that `checkWorkspaceRates` suspends at exactly the advertised numbers.
Acceptance: bounce a simulator address (`bounce@simulator.amazonses.com`) in a throwaway workspace; it
appears with its broadcast; the rates move.

### P4. Report: by list, goal; triggered aggregate (M, markers need P1)

Data (`000NN_broadcast_goal.sql`): `ALTER TABLE broadcasts ADD COLUMN goal_id uuid, FOREIGN KEY
(workspace_id, goal_id) REFERENCES analytics_goals (workspace_id, id) ON DELETE SET NULL (goal_id)`;
`CREATE INDEX broadcast_deliveries_sent_idx ON broadcast_deliveries (workspace_id, broadcast_id, sent_at)
WHERE sent_at IS NOT NULL`.

OpenAPI:

- `BroadcastReport.lists` (`[{list MailingListRef, sent, rates}]`, largest first; absent for a triggered
  e-mail without lists; with `locale` it counts only that version's recipients). A recipient with several lists is counted under the first list of the broadcast
  (the list on the delivery), and the description says so. New store query next to
  `RecountBroadcastByLocale`: `GROUP BY list_id` over `broadcast_deliveries`.
- `Broadcast.goal_id` (nullable), `BroadcastCreate.goal_id`, `BroadcastUpdate.goal_id`: an Analytics goal
  the caller may read (`analytics:read` and the property's inbox rule; else `404 goal_not_found`);
  changeable in every state (it measures, it changes no mail) and not part of the sign-off revision.
- `BroadcastReport.goal {goal_id, name, property_id, property_name, visits, reached, conversion_rate}`:
  visits whose `utm_campaign` is the broadcast's from the day sending started, and how many of them reached
  the goal, from `analytics.Query` with the `utm_campaign` filter and `Goal` (as `campaignVisits` does), only
  with `analytics:read`. It counts visits, not people (D6). The implementer confirms in `analytics/goals.go`
  whether `conversions` counts visits or daily visitors and the field and docs say which.
- `GET /v1/broadcasts/triggered-report` (`getTriggeredReport`): query `days` (30|90, default 30), `inbox_id`,
  `broadcast_id` (one triggered e-mail; `400` for a one-off). `TriggeredReport {days, from, to, current
  TriggeredWindow, previous TriggeredWindow, series [{day, sent, bounced, complained, unsubscribed, replied,
  clicked}] (UTC days, no gaps), click_tracking_emails (how many contributing e-mails count clicks),
  markers [{at, kind: scheduled|paused|resumed|cancelled, reason?, broadcast BroadcastRef}]}`;
  `TriggeredWindow {sent, bounced, complained, unsubscribed, replied, clicked, click_base (sent by e-mails
  that count clicks), rates}`; the click rate uses `click_base`, which is the board's "on 4 e-mails". Cohort
  by send day (D8). Over the triggered e-mails the caller can see (inbox rule as `listBroadcasts`); keys
  with `broadcasts:read`. Markers come from P1's rows (empty before P1 or for history before it ships).

Server: `broadcast_actions.go` (`GetBroadcastReport`), new `triggered_report.go`, `broadcasts.go` (goal
validation and body), `store/queries/broadcasts.sql` (or `triggered.sql`), `broadcast_utm.go` (goal visits
beside `campaignVisits`). openapi: `BroadcastReport`, `Broadcast*`, a new path before `/{broadcastId}`.
MCP: `get_broadcast_report` shows lists and goal; new `get_triggered_report`; `create_triggered_email` and
`update_broadcast` take `goal_id`. Panel: Report "by list", TriggeredEmail "goal reached" (labelled as
visits) and "last 30 days", Triggered overview chart with pause markers. Docs: `broadcasts.md`,
`analytics.md` (+tr, de).

Tests: per-list counts add up to the report's totals; a multi-list contact counts once; goal on another
workspace or an unreadable property is 404; goal visits with a seeded analytics property; the aggregate
equals the sum of the single reports over the same cohort; previous window, gaps filled, one-off refused,
`broadcast_id` of another inbox 404; query plan uses the new index (explain in a test with a few thousand
deliveries is optional).
Acceptance: seed two triggered e-mails in a throwaway workspace and send to simulator addresses; the
aggregate matches the Triggered board's numbers.

### P5. List leavers, import constants, limits and size (M, independent)

Data (`000NN_list_import_constants.sql`): `ALTER TABLE list_imports ADD COLUMN constants jsonb NOT NULL
DEFAULT '[]', ADD COLUMN size_bytes bigint CHECK (size_bytes >= 0)`. No new index for leavers: it groups
`list_subscriptions` by `unsubscribe_reason` for one list and state (existing `list_subscriptions_list_idx`).

OpenAPI:

- `MailingListGrowth.leavers {total, by_reason [{reason UnsubscribeReason, count}], recent {days, count,
  top_broadcast {broadcast BroadcastRef, count}}}`: all unsubscribed subscriptions now, by how they left;
  `recent` counts those that left in the request's `days`, and `top_broadcast` is the broadcast most of
  them left from (`unsubscribe_broadcast_id`). It is the board's "5 of 9 after Kasım güncellemeleri",
  worded by the panel as "from". Scope `lists:read`.
- `ListImportConstant {attribute (the attribute key pattern), value (1..200, no control characters)}`;
  `ListImportMappingUpdate.constants` (max 10; an attribute may not also be a mapped column
  `400 validation_failed`), `ListImport.constants`, and the same JSON in `ListImportUpload.mapping`. A
  constant fills the key only for contacts that do not have it, exactly like a mapped attribute; it is
  not consent and changes no counts. Changing constants of a `ready` import does not re-run the validation.
- `ListImport.size_bytes` (the stored upload, absent for imports before this) and `ListImportPage.limits
  {max_bytes 20971520, max_rows (the server's `YUVA_IMPORT_MAX_ROWS`), running_per_workspace 1,
  error_rows_kept_days 7, unstarted_cancel_days 7}`.

Server: `lists.go` (growth), `list_imports.go`, `list_import_job.go` (apply constants where mapped
attributes are applied), `store/queries/lists.sql`, `list_imports.sql`. openapi: `MailingListGrowth`, the
`ListImport*` schemas. MCP: `update_list_import_mapping` takes `constants`; `get_list_import` shows
`size_bytes`. Panel: List "how they left", ListImport "add the same attribute to every row" and the limits
aside. Docs: `lists.md`, `importing.md` if it covers CSV (+tr, de).

Tests: reasons grouped over a seeded list including `erasure` and `complaint`; constants applied on new
and existing contacts without overwriting; duplicate with a column refused; over 10 refused; limits equal
the configured values; size stored; foreign-workspace list 404.
Acceptance: upload a CSV with a constant `event=zirve-2026` in a throwaway workspace; the contacts carry it.

### P6. Report link overlay (M, last of the report work)

OpenAPI: `BroadcastReportLink.block_id` and `label` (button text, link text or image alt, cut to 80);
`EmailDesignRenderRequest.annotate_blocks` (boolean, default false). With it the HTML carries
`data-yuva-block="<block id>"` on each block's row; `size_bytes` and `warnings` are computed without them,
and the broadcast and test senders never pass it. Block ids are computed for the base version (or the
`locale` asked for) by rendering the frozen document, the same way `trackableLinks` finds links; a URL that
is not in that version has no `block_id`.

Server: `api/internal/mail/design/render.go` records, while writing each `href`, the block being drawn
(`r.linkBlocks`, in output order); a test asserts the count equals the `hrefAttr` matches of the final
HTML and drops all ids otherwise; `broadcast_send.go` (`trackableLinks` returns the aligned ids),
`GetBroadcastReport`, the render handler in `designs.go`. The panel renders the frozen design version
(`GET /v1/email-designs/{id}/versions/{version}` then `render` with `annotate_blocks`) and puts the counts on
the elements. No sent mail changes byte for byte: a golden test renders every gallery template with and
without the flag and requires the unannotated output to be unchanged.
MCP: `preview_design` unchanged. Docs: `designs.md` note. Size M (the render package is shared with every
sent mail; the golden test is the guard).

### P7. Hosted signup page (M, after P5)

Data (`000NN_list_hosted_page.sql`): `ALTER TABLE mailing_lists ADD COLUMN hosted_page boolean NOT NULL
DEFAULT false, ADD COLUMN page_token text` back-filled with 20 random hex characters, then `NOT NULL` and
`UNIQUE`.

Contract: `MailingList.hosted_page {enabled, url}` (url only when enabled), `MailingListCreate` and
`MailingListUpdate` take `hosted_page: boolean`. Turning it on needs a `public` list of kind `list` that is
not archived and has a ready sender channel (`409 hosted_page_unavailable` with the reason). The page is a
plain handler like `/m/` (not in OpenAPI):

- `GET /l/{token}` renders the list's name, description, an optional name field, an address field, an
  **unchecked** required consent box with the text the form would use (the server's en, tr and de strings,
  else English; the text shown is the text stored), and a hidden sealed form token (2 seconds to 2 hours)
  and honeypot, as `<yuva-subscribe>`. `POST /l/{token}` calls `subscribeFromForm` with the list's channel;
  the answer is the same page for every address ("check your e-mail" when double opt-in). Consent proof:
  source `form`, page URL the hosted URL, the shown text, IP and user agent as other forms. Same limits as
  the form (`limitSubscribePerIP`, `budgetSubscribe` per list, 3 confirmations an address a day), suppressed
  and opted-out addresses give the same answer and no mail. A disabled, archived or unknown token answers
  the gone page. `X-Robots-Tag: noindex`, no third-party assets, no JavaScript needed. `/l/` joins
  `mailLinkPrefixes` so it works on the link domain.
- No change to `/client/v1`; no widget or SDK work.

Server: `list_pages.go` (handlers), `server.go` (routes and `mailLinkPrefixes`), `lists.go`, `store/queries/lists.sql`.
MCP: `create_mailing_list` and `update_mailing_list` take `hosted_page`. Panel: the board's "Hosted
sign-up page" card. Docs: `lists.md` (+tr, de), architecture "Signing up".
Tests: GET and POST happy path into Mailpit with the stored consent text equal to the shown text; token too
old or too fast; honeypot; same answer for a suppressed address; disabled and archived lists; other
workspace's list; the link-domain filter lets `/l/` through and nothing else; rate limits.
Abuse: a public form can be used to mail-bomb an address with confirmations; the per-address daily limit
and the per-IP and per-list budgets are the existing ones, no new surface beyond them. A CAPTCHA is not
added (the form has none); revisit if a hosted server sees abuse.

### P8. Gallery branding (S, independent)

OpenAPI: `EmailDesignTemplateRef.branding {accent (EmailColor), logo_image_id (uuid)}`. The server sets
`theme.colors.accent` (and `link`) and replaces the starter's image block with id `logo` by the uploaded
image (`image_id`, `alt` = the inbox's name; the template's `asset` goes). A starter without a `logo` block
ignores `logo_image_id`. The image must be one of the workspace's e-mail images (`404`), the colour valid
(`400`); the renderer's usual contrast warnings apply and the designer shows them. The server never fetches
the inbox's `branding.logo_url`.
Server: `designs.go` (`documentFromTemplate`), `gallery`; `templates/email/README.md` states the `logo`
block-id convention and a gallery test requires it in every starter. MCP: `create_design` takes `branding`.
Panel: the Gallery card uses `inbox.branding.color` and a logo picker. Docs: `designs.md` (+tr, de).
Tests: accent and logo applied to every starter in every language; unknown image 404; no `logo` block is
a no-op; contrast warning appears for a pale accent; no network call.

## 4. Risks

- P2 changes the schedule path (extracted function) and the feed query that every member's bell reads;
  both are reviewed in a fresh context (`/code-review`), and the feed change is the one shared with the
  notifications plan.
- Suppression addresses are personal data shown in a new list: managers only, no export, no delete here;
  clearing stays the contact's `clear_undeliverable`. Opted-out people stay invisible by design.
- The triggered aggregate scans a workspace's triggered deliveries for 60 days; the new index bounds it.
  Workspaces with millions of triggered mails need a rollup table; not planned until measured.
- P6 touches the renderer used for all sent mail; the golden test is the guard.
- Hosted page on the link domain puts a public form where tracking and unsubscribe links already live;
  that domain's reputation now also depends on form abuse. Limits are the existing ones.
- Naming: "sign-off" (API) vs "approval" (operator gate and the panel's word). Docs must say it once.

## 5. Open decisions only the owner can make

1. D4 outcome feed events for the author (recommended yes, small).
2. D5 a push and e-mail notification for sign-off requests (recommended next milestone: it widens
   `NotificationEvents`, push payloads and the mobile SDKs).
3. Whether the policy `broadcasts_require_signoff` should also cover keys' scheduling for workspaces that
   have `broadcasts_by_keys` on (planned: yes, they get `signoff_required`; the alternative is a bypass for
   keys, which defeats four eyes).
4. A server-side fetch of the inbox's `logo_url` for the gallery (needs a hardened outbound fetcher; not
   planned).
5. Whether a bot, MCP or key may ever answer a sign-off (planned: never).
6. Trial of Google's 0.1% as a visible warning level in the panel (planned: shown as `complaint_target`, no
   automatic action).

## 6. Proposed text for the orchestrator

### 6.1 `docs/architecture.md`, Broadcasts and e-mail designs (M13): add these bullets after "Hosted servers"

```
- **Sign-off (M46.2).** A draft one-off broadcast may be put to a reviewer: `POST
  /v1/broadcasts/{id}/signoff` (note, optional reviewer, the time the author wants) needs a ready review
  and notes `broadcast_signoffs` (state `requested|changes_requested`, a revision hash of what the
  reviewer judges, a snapshot for "changes since your review"). An owner or admin who is not the
  requester, with a member session, answers: `request_changes` (a comment) or `approve`, which is the
  schedule call itself, made as the approver (review, workspace gates, `confirm_recipients`, design
  freeze, `scheduled_by` the approver) and refused with `409 changed_since_review` when the draft changed
  since the revision the reviewer saw. Keys, OAuth tokens and MCP request, comment and read, never answer.
  `workspaces.broadcasts_require_signoff` (owners and admins; needs two of them) makes it mandatory for
  one-off broadcasts: `scheduleBroadcast` answers `409 signoff_required`, the review lists `signoff`.
  Triggered e-mails keep `confirm_service`. The API says "sign-off" because "approval" is the operator's
  gate (`YUVA_BROADCASTS=approval`). Requests and outcomes reach members as feed items
  (`broadcast_approval_requested`, `broadcast_changes_requested`, `broadcast_approved`;
  `member_feed.broadcast_id`); there is no push or e-mail for them yet. A change emits `broadcast.updated`
  and no other event or webhook.
- **Activity and comments (M46.1).** `broadcast_activity` keeps, per broadcast, what was done (test
  sends, scheduling, unscheduling, member and automatic pauses, resumes, cancel, sign-off steps) and
  team-only comments, newest first at `GET /v1/broadcasts/{id}/activity`; the creation is shown from
  `broadcasts.created_at`. Comments never change `updated_at` and emit no event.
- **Suppression list and rates (M46.3).** `GET /v1/suppressions` lists the addresses mail to which
  bounced or was reported (owners, admins, keys with `lists:read` and `contacts:read`; a list's own
  managers with `list_id`), with the broadcast that caused it from M46 on and a reason derived from the
  SMTP answer; opted-out people stay invisible, as only a keyed hash is kept. `GET
  /v1/workspace/broadcast-rates` reports the 30-day sums the suspension check uses and the limits (the
  checks read the same constants); Google's "below 0.1%, never 0.3%" is shown as a target, the pause and
  suspension limits above are unchanged.
- **Reports (M46.4, M46.6).** A report adds counts per list (a recipient counts under the first list of
  the broadcast) and, with a goal (`broadcasts.goal_id`, an Analytics goal), the visits of the campaign
  that reached it: visits, never people, because Analytics joins no visitor to a contact without the
  visitor's `identify` consent. `GET /v1/broadcasts/triggered-report` sums every triggered e-mail (or one)
  over 30 or 90 days against the previous window, by the day each mail was sent. A report's links carry the
  block they sit in; the render endpoint takes `annotate_blocks` for panel previews and sent mail never does.
- **Lists (M46.5, M46.7).** The growth endpoint adds how people left (`unsubscribe_reason`) and the
  broadcast most of them left from; an import's mapping may add constants (written only where the contact
  lacks the key) and its page reports the limits and the file size. A public list may have a hosted sign-up
  page at `/l/{token}` (opaque token, the form's consent text, double opt-in and limits, link domain
  included).
- **Gallery branding (M46.8).** Creating a design from a starter may set the accent colour and the image of
  the block with id `logo`; the server never fetches a logo from a URL.
```

### 6.2 `docs/roadmap.md`: add before "## Later"

```
## M46 — Campaigns API for the new panel

Status: released in `v0.6.0`. Plan in the M45 API plans (broadcasts). The new panel's Campaigns boards need data the API
did not have; nothing here changes consent, the no-open-rates rule, member-only test sends or the pause
limits.

- **M46.1 Activity and comments:** `broadcast_activity`, `GET .../activity`, comments.
- **M46.2 Sign-off:** request, approve (schedules), request changes, withdraw; the workspace policy; feed
  events `broadcast_approval_requested`, `broadcast_changes_requested`, `broadcast_approved`.
- **M46.3 Suppressions and rates:** `GET /v1/suppressions`, `GET /v1/workspace/broadcast-rates`.
- **M46.4 Reports:** report by list, a goal on a broadcast, `GET /v1/broadcasts/triggered-report`.
- **M46.5 Lists and imports:** how people left, import constants, limits and file size.
- **M46.6 Link overlay:** block ids in the report's links, `annotate_blocks` on render.
- **M46.7 Hosted sign-up page:** `/l/{token}`.
- **M46.8 Gallery branding:** accent colour and logo when creating a design from a starter.

Accept: every board element the panel report lists as not built reads real data; a second owner can
approve a broadcast, which schedules it, and with the policy on nobody schedules alone; the suppression
list, the rates and the leavers match the database; the hosted page stores the consent text it showed.
```

### 6.3 Issue bodies (title, then body)

**M46 Campaigns API for the new panel (umbrella)** — Plan: M45 API plans, broadcasts. Sub-steps M46.1 to
M46.8 below, each its own issue. Rules that stay: consent never assumed, no open rates, test sends to
members only (at most 5), pause limits unchanged. Order: M46.1 → M46.2; M46.3, M46.4, M46.5, M46.8
independent; M46.6 after M46.4; M46.7 after M46.5. Each step: yuva-api (contract first, `sdk/go`
regenerated), then yuva-panel, then yuva-docs (en, tr, de).

**M46.1 Broadcast activity and comments** — Table `broadcast_activity` (kinds listed in the plan);
`GET /v1/broadcasts/{id}/activity`, `POST /comments`, `DELETE /comments/{activityId}`; writes from test
send, schedule, unschedule, pause (member and automatic), resume, cancel; MCP `get_broadcast_activity`,
`comment_on_broadcast`. Comments do not change `broadcasts.updated_at`, emit no event. Check: api checks;
the tests of the plan (one row per action, system actor on auto pause, no `broadcast_changed` after a
comment, delete rules, isolation).

**M46.2 Broadcast sign-off** — Tables `broadcast_signoffs`, `workspaces.broadcasts_require_signoff`,
`member_feed.broadcast_id`; paths `GET|POST|DELETE /v1/broadcasts/{id}/signoff`, `POST .../signoff/answer`;
`Broadcast.signoff`, list filter, review key `signoff`, `409 signoff_required`; feed events and the
optional `FeedItem.conversation`; audit actions; MCP `request_broadcast_signoff`, `get_broadcast_signoff`
(no answering tool). Answering needs a member session, never the requester; approve = schedule as the
approver with `revision` and `confirm_recipients`. Coordinate the `FeedItem` change with the notifications
work. Depends on M46.1. Check: api checks plus `/code-review` in a fresh context (schedule path and feed
query).

**M46.3 Suppressions and workspace rates** — `email_suppressions.source_broadcast_id`; `GET
/v1/suppressions` (reason, broadcast, list, q, counts); `GET /v1/workspace/broadcast-rates` with the limits
from the constants the checks use; MCP `list_suppressions`, `get_broadcast_rates`. Tests include the limit
constants and the suspension boundary, and a bounce to `bounce@simulator.amazonses.com`.

**M46.4 Reports: by list, goal, triggered aggregate** — `BroadcastReport.lists` and `goal`,
`broadcasts.goal_id`, `GET /v1/broadcasts/triggered-report` (cohort by send day, previous window, markers
from M46.1), index on `broadcast_deliveries (workspace_id, broadcast_id, sent_at)`. Goal counts visits with
the campaign's `utm_campaign`, never people.

**M46.5 Lists and imports** — `leavers` in `GET /v1/lists/{id}/growth`; `constants` in the import mapping;
`ListImport.size_bytes`, `ListImportPage.limits`. Constants fill only missing contact attributes.

**M46.6 Report link overlay** — `block_id` and `label` on `BroadcastReportLink`; `annotate_blocks` on
`POST /v1/email-designs/render`; renderer records link blocks; golden test that sent mail is unchanged for
every gallery template. After M46.4.

**M46.7 Hosted sign-up page** — `mailing_lists.hosted_page`, `page_token`; `/l/{token}` GET and POST on the
link domain; consent text stored equals the text shown; existing limits; `MailingList.hosted_page`. After
M46.5.

**M46.8 Gallery branding** — `EmailDesignTemplateRef.branding {accent, logo_image_id}` applied to the
starter's `logo` block; no server-side fetching of logo URLs; README convention and gallery test.

## 7. Files per package (overlap check)

| Package | openapi.yaml sections | api files | migration |
|---|---|---|---|
| P1 | broadcasts paths, parameters, new schemas | `broadcast_activity.go`, `broadcast_actions.go` (one-liners), `mcp_broadcasts.go`, `queries/broadcast_activity.sql` | `broadcast_activity` |
| P2 | broadcasts paths, `Broadcast`, `BroadcastReviewKey`, `WorkspaceBroadcasts`, `WorkspaceUpdate`, `FeedEvent`, `FeedItem`, `AuditAction` | `broadcast_signoff.go`, `broadcast_actions.go` (schedule extraction), `broadcasts.go`, `feed.go`, workspace handler, `queries/feed.sql`, `queries/broadcast_signoff.sql` | `broadcast_signoff` |
| P3 | `/v1/suppressions`, `/v1/workspace/broadcast-rates`, schemas | `suppressions.go`, `broadcast_rates.go`, `broadcast_feedback.go` (constants, source), `broadcast_send.go` | `suppression_source` |
| P4 | `BroadcastReport`, `Broadcast*` goal, `/v1/broadcasts/triggered-report` | `triggered_report.go`, `broadcast_actions.go` (report), `broadcast_utm.go`, `broadcasts.go` | `broadcast_goal` |
| P5 | `MailingListGrowth`, `ListImport*` | `lists.go`, `list_imports.go`, `list_import_job.go` | `list_import_constants` |
| P6 | `BroadcastReportLink`, `EmailDesignRenderRequest` | `mail/design/render.go`, `broadcast_send.go`, `designs.go`, report | none |
| P7 | `MailingList*` | `list_pages.go`, `server.go`, `lists.go` | `list_hosted_page` |
| P8 | `EmailDesignTemplateRef` | `designs.go`, `gallery/`, `templates/email/README.md` | none |

Overlaps to sequence: P1/P2/P4/P6 all touch `broadcast_actions.go` and the broadcasts part of
`openapi.yaml` (P1 then P2 then P4 then P6, or the orchestrator runs them one after another); P2 with the
notifications plan on `FeedItem`; P5 and P7 on the list schemas.
