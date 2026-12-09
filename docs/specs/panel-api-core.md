# New panel API plan: core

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
After wave 2 (2026-12-09): package Q closes the last board gaps the API could serve (broadcast details on
feed items, a member-only `feed.changed` signal, `online` on contact list items). "Reads, 30 days" stays
empty for documentation sites and status pages: documentation pages live on the product's own site, and a
status page loads no analytics script, so an outage page stays as light as it can be. The People board's
bulk "Add to list" stays unbuilt (consent is recorded per import with an attestation), and the contact
Activity has no host-app events.

Migration numbers: core B 00151, C 00152, D 00153, E 00154, F 00155, G 00156, H 00157, I 00158, J 00159,
K 00160, M 00161, N 00162; migration MIG-2 00163; analytics A 00164; broadcasts P1 00165, P2 00166, P3 00167,
P4 00168, P5 00169, P7 00170.


Area: conversations and inbox, notification feed, contacts, account and setup, shell and overview,
support reports (targets, two-key `group_by`, `sla_policy`, availability, summary e-mail), product and
inbox settings; plus the team/workspace/you settings batch and the public pages batch sent later.
`MigrationCounts.months` and `MigrationOptions.notify` are the migration architect's. Funnels and
realtime analytics are not here.

Read: `openapi/openapi.yaml` (grep), `docs/architecture.md`, `docs/roadmap.md`, the handlers and
queries named below. Migration numbers are `000NN`; the orchestrator assigns them (last pushed: 00150).
"A" = architecture.md line.

## 1. Verdicts

### Conversations and inbox

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| `message_count` per row | build | `ConversationListItem.message_count`: one grouped count per page over `messages_conversation_idx` (kind `message`, not draft, not redacted), the `ListConversationsWithAttachments` pattern | A | S |
| `closed` in `/v1/conversations/counts` | not built | A1889-1892: counts are one read of the waiting index and "closed ones are not counted", so their cost follows the backlog, not history. The band shows Done without a number, or today's `activity.days[-1].closed` from `/v1/home` | – | – |
| Bulk Move | build | `inbox_id` on `ConversationBulkUpdate`, alone (like `trashed`); each id through `moveConversation`'s code | A | S |
| Merge conversations | build | `POST /v1/conversations/{id}/merge`: same inbox, same contact, same channel kind; sources deleted with a redirect row | B | L |
| `waiting_since` on draft cards | build | optional `ConversationSummary.waiting_since`, filled by `GET /v1/drafts` from `WaitingConversations` with `ids` | A | S |
| "9 of them by you" | build | `HomeActivityDay.closed_by_me` (and on `HomeActivity`), a `FILTER` on `HomeClosedByDay` | A | S |
| Live chat "Ask now" rating | not built | A2391-2393: a contact rates a *closed* conversation, once per close; a rating request into an open chat contradicts it. Closing already offers the rating (`can_rate`) | – | – |
| Linked issue title and state | exists | `Conversation.issues[]` is `IssueLink` with `title`, `state`, `progress`, `url` | – | – |
| Channel kind on group rows | build | optional `ConversationSummary.channel_kind` (stored column) | A | S |
| Conversations over target by breach date | build | `sla_breached_after`, `sla_breached_before`, `sla_policy_id` on `GET /v1/conversations` (EXISTS on `sla_outcomes`) | A | S |

### Notification feed

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Snoozed / Done, row snooze and done, back from snooze | build | `member_feed.done_at`, `snoozed_until`, `snooze_until_reply`, `returned_at`, `sort_at`; `POST /v1/me/feed/snooze`, `POST /v1/me/feed/done`; `state=inbox\|snoozed\|done`; per-minute `feed_wake` | C | M |
| Broadcast approval in the feed | build, after campaigns | generalised feed subject (`broadcast` next to `conversation`); the event `broadcast_approval_requested` is written by the per-broadcast approval the broadcasts architect plans; this package only makes the feed able to carry it | C | S |
| "All 9" total | build | `FeedPage.total` under the same filters (bounded: one member, 90 days) | C | S |
| SLA policy name and target on SLA rows | build | `member_feed.sla_target`; `FeedItem.sla {target, policy_id, policy_name, target_minutes}` joined at read | C | S |
| Product filter, per-filter unread counts | build | `inbox_id` / `product_inbox_id` on `GET /v1/me/feed`; `GET /v1/me/feed/counts` (unread per event and per inbox, snoozed, done) | C | S |

### Contacts and companies

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Saved views for people | build | `saved_views.object` (`conversation` default, `contact`); filters parsed by the contacts list parser | J | M |
| Lists column | build | `Contact.list_ids` (subscribed and pending) on `GET /v1/contacts` and `/{id}`, only with `lists:read`; one grouped query per page | J | S |
| Kind tabs with counts | build | `GET /v1/contacts/counts` (`total`, `known`, `visitor`, `has_open`) under the list's filters, one second per count then `count_unavailable`, as views do (A391) | J | S |
| Bulk add to list | not mine | consent: goes to the broadcasts architect (lists and consent). Note for them: bulk `add_subscription` must keep the per-person consent statement rule | – | – |
| Plan / Country / attribute filters | build | `attribute.<key>=<value>` on `GET /v1/contacts` (repeatable, `attributes @> $1`, new GIN `jsonb_path_ops` index), same shape as `field.<key>` on conversations. Plan and country are host attributes; Yuva stores no country of its own | J | S |
| Duplicates across the workspace | build | `GET /v1/contacts/duplicates` (same normalised name, or same external id value in two inboxes) and `PUT /v1/contacts/duplicates/dismissals` | J | M |
| Companies resource | not built | A19: "Not goals: a CRM". The panel's grouping by `attributes.company` or work-address domain stays client-side; `attribute.company=` (above) gives server filtering | – | – |
| Activity timeline | build | `GET /v1/contacts/{id}/timeline`: a read-only union like `GET /v1/activity` (A1901) | J | M |
| "Identity verified" chip | build | `ExternalId.verified` (`contact_external_ids.source` = `token`, `api`, `import`; older rows `unknown` → false) | J | S |
| Merge: pick the other value | build | `ContactMerge.prefer: [name, locale, attribute keys]` | J | S |
| Merge and list subscriptions | exists, doc only | merge already moves them (`MoveContactSubscriptions`, `contacts.go:877`); the contract's merge description gains one sentence | J | S |
| Import people without a list | build | list import with `list_id` absent: contacts only, no subscription, no attestation | J | M |
| Product page fields | partly exists | business hours (`Inbox.business_hours`), response times (`/v1/reports?inbox_id`), help search gaps (`/v1/help-centers/{id}/report`) exist. Build `Inbox.description` and `Inbox.languages` | K | S |

### Account, auth, setup

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Consent: limit a grant to products | build | `OAuthApproval.inbox_ids`; the grant becomes a viewer like an inbox-limited key | I | L |
| Consent: drafts only | build | `OAuthApproval.drafts_only`; such a grant delivers nothing even when `bots_may_send` is on | H | S |
| My invitations, accept, decline | build | `GET /v1/me/invites`, `POST /v1/me/invites/{id}/accept`, `/decline` | H | S |
| Leave a workspace | build | `DELETE /v1/me/memberships/{workspaceId}` | H | S |
| Sign out one session | build | `DELETE /v1/me/sessions/{sessionId}` | H | S |
| "only owner", product count | build | `Membership.only_owner`, `inbox_count`, `member_count`, `unread` | H | S |
| Send the snippet to a developer | not built | the server mailer would send to any address a member types, a spam and reputation risk for the operator for what Copy (and a `mailto:` link the panel builds) already does | – | – |
| "Chat loaded on your site" / "site not allowed" | build | `channel_origins` (first and last seen per origin, allowed or refused) and the member event `channel.origin_seen` | M | M |
| Periods ready, e-mail me when done | not mine | migration architect | – | – |
| Share a conversation by link | not built | contradicts written decisions; see §3 | – | – |

### Shell and overview

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Unread per other workspace, "N products · N people" | build | `Membership.unread`, `inbox_count`, `member_count` | H | S |
| Away "how long?" | build | `Person.availability_until` | F | S |
| Pause notifications | build | `Person.notifications_paused_until` | F | S |
| Over-target count | build | `HomeInbox.sla_breached`, `HomeProduct.sla_breached` (open conversations whose `sla_due_at` is past, `conversations_sla_due_idx`) | A | S |
| Goal targets, "Edit goals" | build | the report targets of package D; Home reads them | D | M |
| On-time share | build | `sla_met`, `sla_breached` on `HomeActivity`, `HomeActivityTotals`, `HomeProduct` (from `sla_outcomes_at_idx`) | A | S |
| Recent activity | exists | `GET /v1/activity` (A1901-1916): closed, rated, incident updated, article published, broadcast sent | – | – |
| Command menu "Recently opened" | not built | per member and device UI state; the panel keeps it in `localStorage` per workspace. A server copy would need a write on every opened conversation for little gain | – | – |

### Support reports

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Targets strip, target line, over-target marks | build | `report_targets` per workspace and inbox; `/v1/report-targets` | D | M |
| `group_by` with two keys | build | `group_by=inbox,channel` (at most two); `ReportGroup.key2` | D | M |
| `group_by=sla_policy` | build | rollup dimension `policy_id` (SLA facts only) | D | M |
| Member availability history | not built | a history of when each member was online or away is working-time monitoring of employees that no part of the design keeps (per-member hours were left out of M28, A426); one row per connect and disconnect for a board footnote. The report can say "group without member" instead | – | – |
| Summary by e-mail | build | `report_subscriptions` per member, weekly or monthly, counts only | E | M |
| SLA 7-day met/breached per policy (settings-a) | build | answered by `group_by=sla_policy` with a 7-day range | D | – |

### Settings (products, inbox)

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Label description | build | `Label.description` | K | S |
| Saved reply variables | build | `{{contact.first_name}}` etc.; `GET /v1/canned-replies/variables`; expanded by the server in rule replies, by the composer on insert | K | M |
| Saved reply per-inbox | build | `CannedReply.inbox_ids` (empty = all); list `inbox_id` filter | K | S |
| Macro per-inbox, conversation preview | build | `Macro.inbox_ids`; `POST /v1/macros/{id}/preview` | K | S |
| SLA policy 7-day counts | build | `group_by=sla_policy` (D) | D | – |
| Custom field per-inbox | build | `CustomField.inbox_ids`; `required_on_close` only applies there | K | S |
| Rule last run, failed count | build | `AutomationRule.runs {last_run_at, last_outcome, applied_30d, failed_30d}` on the list | L | S |
| Mail filter "try on past mail" | build | `POST /v1/automation-rules/preview` | L | M |
| Product intro counts | build | `Inbox.channel_counts` per kind; open counts exist (`/v1/conversations/counts` `inboxes`) | K | S |
| Chat tab 30-day reply time | exists | `GET /v1/reports?inbox_id=…&channel_kind=chat&metrics=first_reply` | – | – |
| Feedback categories "Add language" | exists | `feedback_categories[].names` is a language-tag map already (A44-47) | – | – |

### Settings: team, workspace, connections, you (second batch)

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Workspace name and logo | build | `name`, `logo` upload on the workspace | G | S |
| Report time zone, first day of week | build | `Workspace.timezone`, `week_start`; reports take `week_start` | G (+D) | S |
| Member last activity | build | `Member.last_active_at`, owners and admins only | G | S |
| Team mention handle | build | `Team.handle`; the composer expands a team handle to its members' ids in `mentions` | G | S |
| Join by domain | build | `sso_domains.join` on a verified domain, `Workspace.join_role`; code sign-in joins | G | M |
| Audit CSV export, retention note | build | `GET /v1/audit-log/export`; `AuditLogPage.retention_days` | G | S |
| Profile photo | build | `PUT/DELETE /v1/me/avatar`, `Person.avatar_url` | F | M |
| Profile time zone | build | `Person.time_zone` | F | S |
| Quiet hours (with pause and away duration) | build | `Person.quiet_hours`, `notifications_paused_until`, `availability_until`, one package | F | M |

### Public pages (third batch)

| Gap | Verdict | Reason or design | Pkg | Size |
|---|---|---|---|---|
| Reads per docs site and page | exists (analytics) | Yuva stores nothing of the documentation (A2423); a site with the analytics script has its page views in the property (`/v1/analytics/...` pages) | – | – |
| Views and reactions per changelog entry | views exist, reactions not built | views: the changelog's `analytics_property_id` (A4383). Reactions: "Not in M22. Reactions or comments on entries" (A4459) | – | – |
| Roadmap board reads, status page reads | exists (analytics) | both send cookieless page views to their `analytics_property_id` (A4100, status pages likewise) | – | – |
| "Reading ended without a conversation" | exists | `HelpReportArticle.views − conversations`; the panel derives it (views are approximate, the description says so) | – | – |
| Article draft author | exists | `HelpArticleTranslation.updated_by_member_id`; revisions carry `author_member_id` | – | – |
| Compare draft with published | exists | `HelpArticleTranslation.published` holds the published copy beside the draft | – | – |
| Merge duplicate suggestions | build | `POST /v1/discussions/{id}/merge` (ideas) | N | M |
| Customers on idea cards | build | `Discussion.linked_contacts` (up to 3, with `linked_count` as the total) on `kind=idea` lists, with `contacts:read` | N | S |
| Link unlinked feedback to an idea | exists | `GET /v1/discussions?kind=idea&q=` and `PUT /v1/discussions/{id}/conversations/{conversationId}` | – | – |
| Votes from linked customers | build | `GET /v1/discussions/{id}/voters` (contacts only, `contacts:read`) | N | S |
| A member follows a thread | not built | A2565: "Followers are contacts (members see threads in the panel)". The assignee (below) is the member who watches a thread | – | – |
| Discussion assignee | build | `Discussion.assignee_id`; feed event `discussion_post` to the assignee | N | S |
| Turn into an article | build | `POST /v1/discussions/{id}/article`: a help article draft from the title and the accepted answer, nothing published | N | S |
| Turn into a private conversation | exists | `DiscussionAuthor.contact_id` + `POST /v1/conversations` with that contact | – | – |
| Hide from readers | exists | `PATCH /v1/discussions/{id}/posts/{opening post}` `state: hidden` (A152) or bulk `hide` | – | – |
| Monitor 24h / 7d / 30d, daily uptime | build | `range=30d` (daily buckets; `status_checks` are kept 30 days, A3703) on `checks/summary` | O | S |
| Notice e-mail preview of an update | build | `POST /v1/status-pages/{pageId}/incidents/{incidentId}/updates/preview` | O | S |
| Certificate expiry | exists | `StatusMonitor.cert_expires_at`, `http.cert_warn_days` | – | – |

## 2. Packages

Order: A → C (both touch `conversationSummaries`). D before E. F before E and G. H before I. C before N.
Everything else is independent. Every package: contract first, lint, `go generate`, implement, the
`api/` and `sdk/go` checks of CLAUDE.md, curl against a local Postgres including another workspace
refused. Changes to the contract, migrations or permissions get `/code-review` before commit.

---

### A. Inbox list and home figures (S–M, no migration)

Files: `api/internal/api/conversations.go`, `drafts.go`, `mentions.go` (`conversationSummaries`),
`home.go`, `bulk.go`, `mcp_tools.go`; `queries/conversations.sql`, `home.sql`. openapi: paths
`/v1/conversations` (GET params), `/v1/conversations/bulk`, `/v1/home`; schemas
`ConversationListItem`, `ConversationSummary`, `ConversationBulkUpdate`, `HomeActivity`,
`HomeActivityTotals`, `HomeActivityDay`, `HomeInbox`, `HomeProduct`.

Contract:
- `ConversationListItem.message_count` (int64, required): messages to or from the contact, not
  drafts, notes or events; redacted ones still count (the line stays). Query
  `CountConversationMessages(workspace_id, ids[])` grouped, beside `ListConversationsWithAttachments`.
- `ConversationSummary.channel_kind` (optional `ChannelKind`), `waiting_since` (optional date-time,
  filled only by `GET /v1/drafts`; `WaitingConversations` with `ids` = the page's conversations).
  Every place that builds a summary (drafts, mentions, feed) fills `channel_kind` from the row.
- `ConversationBulkUpdate.inbox_id` (uuid): moves every conversation as `POST .../move` does; goes
  alone (`400 validation_failed` with other changes), like `trashed`. The target inbox must be one the
  caller sees, else whole-request `400` ("inbox_id must be an inbox you can see"). Per-id failures carry
  the move's codes: `not_found`, `no_email_channel`, `purpose_mismatch`, `forbidden` (out of a personal
  mailbox). Scope `conversations:write`. MCP `bulk_update` gains `inbox_id`.
- `GET /v1/conversations`: `sla_breached_after`, `sla_breached_before` (date-time), `sla_policy_id`
  (uuid). A conversation matches when an `sla_outcomes` row with outcome `breached` has `at` in the
  range (and that policy). Saved views take them (same parser). MCP `search_conversations` gains them.
- Home: `HomeActivityDay.closed_by_me`, `HomeActivity.closed_by_me` (closes whose event author is the
  caller); `HomeActivity`/`HomeActivityTotals`/`HomeProduct` gain `sla_met`, `sla_breached` (outcomes
  in the period from `sla_outcomes_at_idx`, inboxes the member sees, mail inboxes left out as now);
  `HomeInbox.sla_breached`, `HomeProduct.sla_breached` (open, not spam, not trashed, `sla_due_at < now`).
  Still at most sixteen queries: the new figures are columns of existing grouped queries
  (`HomeClosedByDay`, `HomeInbox`) plus one `sla_outcomes` grouped read.

Tests: message_count ignores drafts, notes, events; bulk move with one refused id (`no_email_channel`)
and one moved, other workspace's id `not_found`; breach filter matches only breaches in range; Home
`closed_by_me` counts only the caller's closes; agent sees no SLA figure of an inbox outside access.

---

### B. Conversation merge (L, migration)

Files: new `api/internal/api/conversation_merge.go`, `queries/conversations.sql` (merge queries),
`client_conversations.go` and the e-mail threading lookup (redirect), migration. openapi: new path
`/v1/conversations/{conversationId}/merge`, schema `ConversationMergeRequest`, `MessageEvent` type
`merged`, event `conversation.deleted` payload gains `merged_into_id`.

Contract: `POST /v1/conversations/{id}/merge` `{source_ids: uuid[1..10]}` → `200 Conversation` (the
target). Rules: the caller sees every one (`404`); all in the target's inbox (`409 inbox_mismatch`:
move first), same contact (`409 contact_mismatch`), same `channel_kind` (`409 channel_mismatch`);
none trashed, spam or a private draft (`409 not_mergeable`); a personal mailbox only by its owner.
Scope `conversations:write`; agents with write access to the inbox (nothing is lost, unlike trash).

Effect, one transaction, conversations locked `FOR UPDATE` in id order: messages, attachments,
`message_emails`, participants (union), labels (union), notes, `member_feed`, `sla_outcomes`
(`ON CONFLICT` kept on the target), roadmap and issue links of a feedback (target keeps its own;
a source link moves only when the target has none) move to the target; source read cursors, stars,
pins and `conversation_sla` are dropped; the target's SLA is re-evaluated. Each source is then deleted
through the batch-delete path (events and webhook deliveries by index, A5216) after writing
`conversation_redirects (workspace_id, from_id PK, to_id, created_at)`; lookups by id that miss
(`GET /v1/conversations/{id}` answers `404` with `merged_into_id` in the problem, `/client/v1`
message posts, the conversation reply token in e-mail threading) follow one redirect. Target timeline
gets a `merged` event `{source_count}` (no subjects). Events: `conversation.deleted`
`{id, inbox_id, contact_id, merged_into_id}` per source, `conversation.updated` for the target;
contact stream `conversation.removed` for sources. Audit `conversation.merged` (target, details
`{inbox_id, source_count}`). Reports: rebuilt windows count the source no longer as `opened` (stated
in the description). MCP: none (left out like deletes).

Migration: `conversation_redirects` with FK `(workspace_id, to_id)` to conversations `ON DELETE
CASCADE`, index `(workspace_id, to_id)`.

Tests: merge moves messages and threading (a reply to the source's Message-ID lands in the target);
`/client/v1` post to the source id lands in the target; mismatch codes; other workspace `404`; audit
row without content; chained redirect (A into B, B into C) resolves.

---

### C. Notification feed state (M, migration)

Files: `api/internal/api/feed.go`, `sla_notify.go` (target on insert), `mentions.go` (summary),
the notify job where feed rows are written, a new periodic `feed_wake`; `queries/feed.sql`. openapi:
`/v1/me/feed`, `/v1/me/feed/read`, new `/v1/me/feed/snooze`, `/v1/me/feed/done`,
`/v1/me/feed/counts`; schemas `FeedItem`, `FeedPage`, `FeedEvent`, new `FeedSnooze`, `FeedDone`,
`FeedCounts`, `FeedSla`, `FeedBroadcast`.

Migration:
```
ALTER TABLE member_feed
  ALTER COLUMN conversation_id DROP NOT NULL,
  ADD COLUMN broadcast_id uuid, ADD COLUMN discussion_id uuid,
  ADD COLUMN sla_target text CHECK (sla_target IN ('first_reply','next_reply','resolution')),
  ADD COLUMN done_at timestamptz, ADD COLUMN snoozed_until timestamptz,
  ADD COLUMN snooze_until_reply boolean NOT NULL DEFAULT false,
  ADD COLUMN returned_at timestamptz, ADD COLUMN sort_at timestamptz;
UPDATE member_feed SET sort_at = created_at;  ALTER ... SET NOT NULL
CHECK (num_nonnulls(conversation_id, broadcast_id, discussion_id) = 1)
FKs (workspace_id, broadcast_id) → broadcasts, (workspace_id, discussion_id) → discussions, ON DELETE CASCADE
event CHECK adds 'broadcast_approval_requested', 'discussion_post'
index member_feed_member_idx → (workspace_id, member_id, sort_at DESC, id DESC)
index (snoozed_until) WHERE snoozed_until IS NOT NULL
```
Contract:
- `FeedItem.conversation` becomes optional; new optional `broadcast {id, name}` and `discussion {id,
  title, kind}` (exactly one present). Visibility: broadcast items need `broadcasts:read`-equivalent
  member access to its inbox; discussion items the discussion's inbox. `FeedItem.state`
  (`inbox|snoozed|done`), `snoozed_until`, `returned_at`, `sla` (`FeedSla {target, policy_id,
  policy_name, target_minutes}`, from `conversation_sla.policy_id` → `sla_policies`, absent when the
  policy is gone).
- `GET /v1/me/feed`: `state` (default `inbox`: not done and not snoozed), `inbox_id`,
  `product_inbox_id` (as elsewhere). `FeedPage.total` (matches over all pages under the filters).
  `unread` keeps counting inbox-state unread items only.
- `POST /v1/me/feed/snooze` `{ids[1..100], until?: date-time (1 min..366 days), until_reply?: true}`
  (exactly one of `until`, `until_reply`; `until_reply` only for conversation items) → `{snoozed}`.
  `POST /v1/me/feed/done` `{ids | conversation_id | all, done: bool}` (`done:false` undoes) → `{changed}`.
- Waking: `feed_wake` (every minute) sets `returned_at = sort_at = now`, clears `snoozed_until`,
  `read_at = NULL` for due rows, 500 per run per workspace, `FOR UPDATE SKIP LOCKED`. A contact
  message in a conversation wakes its `snooze_until_reply` rows in the same notify job.
- `GET /v1/me/feed/counts` → `{unread, snoozed, done, events: [{event, unread}], inboxes: [{id,
  unread}]}` in one grouped read. Member sessions only, like the feed.
- The broadcast approval writer belongs to the broadcasts plan; this package adds the enum and the
  subject so it is one insert there.

Tests: snooze hides from `inbox`, wake returns it unread at the top with `returned_at`; until-reply
wakes on a contact message, not on a note; done and undo; counts agree with the list; `total`; SLA
item shows policy name; another member's ids are ignored; another workspace's ids ignored.

---

### D. Report targets, two-key groups, SLA policy groups, week start (M–L, migration)

Files: `reports.go`, `reports_rollup.go`, `home.go` (targets in Home), `mcp_reports.go`, new
`report_targets.go`; `queries/reports.sql`. openapi: `/v1/reports`, `/v1/reports/export`, new
`/v1/report-targets`; schemas `ReportGroupBy`, `ReportGroup`, `Report`, new `ReportTarget`,
`ReportTargetList`, `ReportTargetsUpdate`; parameter `ReportGroupBy`, new `ReportWeekStart`.

Migration:
```
CREATE TABLE report_targets (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  id uuid PRIMARY KEY, inbox_id uuid NULL,
  metric text NOT NULL CHECK (metric IN ('first_reply_median','first_reply_p90','resolution_median',
         'resolution_p90','sla_met_share','good_rating_share')),
  value bigint NOT NULL CHECK (value > 0),   -- seconds, or per-mille for shares
  created_at, updated_at,
  FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes ON DELETE CASCADE);
CREATE UNIQUE INDEX ON report_targets (workspace_id, coalesce(inbox_id, '00000000-...'), metric);
ALTER TABLE report_rollups ADD COLUMN policy_id uuid;   -- set on sla_* facts only
UPDATE report_rollup_state SET recomputed_on = NULL, recompute_at = NULL;
```
(SLA outcomes exist only since 00109, so rebuilding the last 31 days leaves earlier policy groups
under "no policy"; the description says so, as for `origin`.)

Contract:
- `GET /v1/report-targets` (`reports:read`; agents see workspace targets and those of inboxes they
  see) → list. `PUT /v1/report-targets` `{inbox_id?: uuid|null, targets: [{metric, value}]}` replaces
  the set for that scope (owners, admins, keys with `workspace:manage`; inbox-limited keys refused).
  `Report.targets` lists the targets that apply to the request's inbox scope; `Home` gains
  `targets` the same way (overview goals).
- `group_by`: array, `style: form, explode: false`, 1–2 distinct values; values gain `sla_policy`.
  `ReportGroup.key2` (second key, absent for "none"). Groups capped at 500; beyond that `400
  too_many_groups`. `sla_policy` groups carry only the `sla` metric (others absent). CSV export: one
  column per key. MCP `get_report` takes two keys.
- `week_start` (`monday` default, `sunday`, `saturday`) on reports and export; week buckets shift by
  the offset before `date_trunc`. Defaults from `Workspace.week_start` (package G) in the panel, not
  the server.

Tests: two keys equal the sum of one-key groups; `sla_policy` totals equal the `sla` totals; a
target scoped to an inbox the agent cannot see is not listed; week start sunday cuts weeks on Sunday
across a DST change; other workspace's target id refused.

---

### E. Report summary e-mail (M, migration; after D and F)

Files: new `report_mail.go` (job + template), `me.go`; `queries/reports.sql`. openapi: new
`/v1/me/report-subscription` (GET, PUT), `/v1/me/report-subscription/send` (POST, sends one now to
the caller); schemas `ReportSubscription`.

Migration `report_subscriptions (workspace_id, member_id PK pair, cadence text CHECK ('weekly',
'monthly'), inbox_ids uuid[] NOT NULL DEFAULT '{}', last_period date, last_sent_at, created_at,
updated_at)`, FK member `ON DELETE CASCADE` (the `analytics_subscriptions` shape).

Job `report_mail_scan` hourly: for each subscription whose period ended in the member's
`Person.time_zone` (else the workspace's, else UTC) and Monday 08:00 local has passed, one
`report_mail` job unique by (member, period); `last_period` guards against double sends. Content:
counts, medians, SLA met share, targets vs actual, per inbox the member still sees at send time;
no subject, name, address or text of any conversation. Server mailer, member's locale. Member
session only; owners see nobody else's subscription. No audit, no MCP.

Tests: a weekly subscription sends once per period across two scans; an inbox the member lost is
left out; the mail holds no customer content (assert on the rendered body).

---

### F. Person preferences and avatar (M, migration)

Files: `me.go`, `notifications.go` (push and e-mail fallback), `assignment.go` (away wake), new
`avatars.go`; `queries/people.sql`, `notifications.sql`. openapi: `/v1/me` (`Person`, `MeUpdate`),
new `/v1/me/avatar` (PUT multipart, DELETE), `/v1/people/{personId}/avatar` (GET); schemas
`QuietHours`.

Migration on `people`: `time_zone text`, `availability_until timestamptz`,
`notifications_paused_until timestamptz`, `quiet_hours jsonb` (`{days:[0-6], start:"22:00",
end:"08:00"}`), `avatar_key text`, `avatar_version int`. (`people` is person-scoped, the written
exception at A5300.) Index `(availability_until) WHERE availability_until IS NOT NULL`.

Contract and behaviour:
- `MeUpdate.time_zone` (IANA, validated), `availability` + `availability_until` (only with `away`;
  1 minute to 30 days; `null` = until changed). A per-minute `availability_wake` sets `auto` and
  queues `assign_waiting` for each workspace, as a manual change does, with the `member.presence`
  notice.
- `notifications_paused_until` (`null` clears; at most 7 days): push and notification e-mails are
  not sent while it is in the future; the feed is still written (A2253). `quiet_hours` in
  `time_zone`: push skipped inside them, the e-mail fallback check is scheduled at their end. Both
  apply in every workspace (push subscriptions are per person, A2266).
- Avatar: `PUT /v1/me/avatar` multipart `file` (png, jpeg, webp; ≤ 2 MiB; ≤ 4096 px a side),
  decoded and re-encoded to a 256×256 PNG (drops EXIF and location), stored under storage key
  `avatars/<person>/<version>.png`, old file through `storage_delete`. `GET
  /v1/people/{id}/avatar` for a member session that shares a live workspace with the person (else
  `404`), `Cache-Control: private, max-age=31536000, immutable` with `?v=`. `Person.avatar_url` and
  `Member.avatar_url` = that path with the version. Account deletion deletes the file. Widget and
  `/client/v1` do not show it (unchanged).
- Rate limit: 10 avatar uploads an hour per person.

Tests: away until wakes and assigns waiting; paused member gets no push job but a feed row; quiet
hours delay the e-mail check to their end; avatar re-encoded (EXIF gone), served to a teammate,
`404` to a member of another workspace; bad image `400`.

---

### G. Workspace, members, teams, audit, join by domain (M, migration; after F)

Files: `system.go`/workspace handler, `members.go`, `teams.go`, `audit.go`, `signin.go`,
`sso_settings.go`, `auth.go` (last activity throttle); queries `workspaces.sql`, `members.sql`,
`teams.sql`, `audit.sql`, `sso.sql`, `invites.sql`. openapi: `/v1/workspace`, new
`/v1/workspace/logo` (PUT, DELETE), `/v1/workspaces/{workspaceId}/logo` (GET), `/v1/members`,
`/v1/teams`, `/v1/audit-log`, new `/v1/audit-log/export`, `/v1/sso/domains/{id}`; schemas
`Workspace`, `WorkspaceUpdate`, `Member`, `Team`, `TeamCreate`, `TeamUpdate`, `AuditLogPage`,
`SsoDomain`.

Migration: `workspaces.timezone text`, `week_start text CHECK (monday|sunday|saturday) DEFAULT
'monday'`, `logo_key`, `logo_version`, `join_role text CHECK (agent|admin) DEFAULT 'agent'`;
`members.last_active_at timestamptz`; `teams.handle text` + unique `(workspace_id, lower(handle))`
where not null; `sso_domains.join boolean NOT NULL DEFAULT false`.

Contract:
- `WorkspaceUpdate.name` (1–80, owners and admins; audit `workspace.renamed` `{from, to}`),
  `timezone`, `week_start` (owners and admins, keys with `workspace:manage`). Logo: the avatar code
  of F, 512 px PNG; `Workspace.logo_url`, `Membership.workspace.logo_url`; served to members of that
  workspace only.
- `Member.last_active_at`: set by authenticated member requests and realtime heartbeats at most
  once per 10 minutes (the contacts' throttle, A2943); returned to owners and admins only (absent
  for agents and keys).
- `Team.handle` (`^[a-z0-9][a-z0-9_-]{1,31}$`, optional, unique per workspace, `409 handle_taken`).
  Mentions stay member ids (A2226); the composer turns `@handle` into the team members who see the
  inbox. No server parsing.
- `GET /v1/audit-log/export`: the list's filters, CSV, formula-safe cells (A477), streams all
  matches; owners and `audit:read`. Writes `audit_log.exported` (`{count}`) when streaming starts.
  `AuditLogPage.retention_days` = `YUVA_AUDIT_DAYS`.
- Join by domain: `PATCH /v1/sso/domains/{id}` `{join: bool}` on a verified domain (owners only, like
  SSO, `409 domain_not_verified`); `WorkspaceUpdate.join_role`. At code verify, an address whose
  domain is a verified `join` domain of a workspace, with no person or no membership there, gets a
  membership with `join_role` (never owner) in the same transaction as invites; under `invite`
  sign-up a code is also sent to such an address. When the domain's workspace requires SSO, SSO
  JIT decides instead. Audit `member.joined` `{via: domain}`. A lapsed domain (sweep) turns `join`
  off.

Tests: rename audited; agent sees no `last_active_at`; handle conflict case-insensitive; export
CSV escapes `=`; join domain creates an agent on code sign-in and nothing for an unverified domain;
another workspace's domain id `404`.

---

### H. Account: invites, leave, sessions, memberships, drafts-only grants (S–M, migration)

Files: `me.go`, `invites.go`, `sessions.go`, `members.go` (remove path), `oauth_consent.go`,
`oauth.go`, `auth.go` (`deliversAsBot`/may-deliver), `mcp.go` (tool listing); queries `invites.sql`,
`members.sql`, `sessions.sql`, `oauth.sql`. openapi: `/v1/me`, new `/v1/me/invites`,
`/v1/me/invites/{inviteId}/accept`, `/decline`, `/v1/me/memberships/{workspaceId}`,
`/v1/me/sessions/{sessionId}`, `/v1/oauth/requests/{id}/approve`, `/v1/oauth/grants`; schemas
`Membership`, `MyInvite`, `OAuthApproval`, `OAuthGrant`.

Migration: `oauth_grants.drafts_only boolean NOT NULL DEFAULT false`.

Contract:
- `GET /v1/me/invites`: pending, unexpired invites for the person's address in live workspaces
  (person-scoped read, A5300): `{id, workspace {id, name}, role, invited_by, expires_at}`.
  `accept` runs `acceptInvites` for that workspace (`404` when gone or expired); `decline` deletes it,
  audit `invite.declined` in that workspace. Member session.
- `DELETE /v1/me/memberships/{workspaceId}`: the remove-member path with the person as actor;
  `409 last_owner` when they are its only owner; audit `member.removed` `{self: true}`. Their
  private drafts, hidden conversations and mailboxes follow the existing removal rules.
- `DELETE /v1/me/sessions/{sessionId}`: ends that session with its push subscriptions and reader
  tokens (as `DELETE /v1/me/sessions` per session); the current one `409 current_session` (use
  sign-out); a session of someone else `404`. SSO-scoped sessions may end others too (it only
  lowers access).
- `Membership`: `only_owner`, `inbox_count` (support inboxes the member sees), `member_count`,
  `unread` (feed unread in that workspace). One grouped query per figure over the person's
  memberships.
- `OAuthApproval.drafts_only`: the grant's every outgoing message must be a draft and it cannot send
  drafts, whatever `bots_may_send` (`403 bot_sending_disabled`); MCP lists no sending tools for it.
  `OAuthGrant.drafts_only` shown in Connected apps. Audit `oauth_grant.created` details gain it.

Tests: invite accept creates the membership; decline removes it and is audited; leaving as only
owner `409`; ending another session kills its push subscription; drafts-only grant refused a direct
send with `bots_may_send` on; `unread` per membership.

---

### I. Grant limited to products (L, migration; after H; security review)

Files: `auth.go` (principal for grants), `access.go`, `oauth_consent.go`, `realtime.go` and the MCP
listen filter, `scopes.go`; migration with the `inbox_viewers` view. openapi:
`/v1/oauth/requests/{id}` (inboxes offered per workspace), `/approve` (`OAuthApproval.inbox_ids`),
`OAuthGrant.inbox_ids`.

Design: `oauth_grant_inboxes (workspace_id, grant_id, inbox_id)` FK to grants and inboxes `ON
DELETE CASCADE`. `inbox_viewers` gains a branch: viewer = grant id for each listed inbox the grant's
member may see now (owners and admins any non-personal inbox; others through
`member_inbox_access`; a personal mailbox only its owner). A limited grant's principal: `limited =
true`, viewer id = grant id, `seesAllInboxes` false; draft privacy and personal-mailbox rights keep
using `memberID`. Manager scopes refused at approve as for limited keys (A744). A grant whose every
inbox is gone sees nothing. Re-approval replaces the set. Audit `oauth_grant.created` gains
`inbox_count`. Every `viewer_id` site that uses `p.memberID` for a grant moves to one
`p.viewerID()` helper; a test fails on a raw `memberID` as viewer in handlers (like
`TestNoRawInboxMembersReads`).

Tests: a limited token lists and counts only its inboxes, `404` on others, realtime and
`/v1/events` skip others, MCP `search_conversations` and resources too; losing inbox access
narrows the grant at once; manager scope refused.

---

### J. Contacts (M–L, migration)

Files: `contacts.go`, new `contact_duplicates.go`, `contact_timeline.go`, `views.go` (object),
`identity.go` (external id source), `list_imports.go` (no-list import; coordinate with the
broadcasts owner, who also edits it), `mcp_contacts.go`; queries `contacts.sql`, `saved_views.sql`,
`list_imports.sql`. openapi: `/v1/contacts` (params), new `/v1/contacts/counts`,
`/v1/contacts/duplicates`, `/v1/contacts/duplicates/dismissals`, `/v1/contacts/{id}/timeline`,
`/v1/contacts/{id}/merge`, `/v1/views`, list import paths; schemas `Contact`, `ExternalId`,
`ContactMerge`, `SavedView`, `ContactCounts`, `ContactDuplicate*`, `ContactTimeline*`.

Migration: `saved_views.object text NOT NULL DEFAULT 'conversation' CHECK (conversation|contact)`;
`contact_external_ids.source text NOT NULL DEFAULT 'unknown' CHECK (token|api|import|unknown)`;
GIN `contacts (attributes jsonb_path_ops)` (CONCURRENTLY, own `NO TRANSACTION` file);
`contact_duplicate_dismissals (workspace_id, contact_a, contact_b, member_id, created_at, PK
(workspace_id, contact_a, contact_b), CHECK contact_a < contact_b)` with contact FKs `ON DELETE
CASCADE`; `list_imports.list_id` nullable.

Contract:
- Views: `object` on create (immutable) and `?object=` on list; contact filters parsed by the
  contacts list parser; counts as conversation views (1 s, cap 1000).
- `Contact.list_ids` (lists the contact is `subscribed` or `pending` on; only with `lists:read`,
  and only lists of inboxes the caller sees).
- `attribute.<key>=<value>` (repeatable, key `^[a-z][a-z0-9_]{0,39}$`, at most 10) on the list,
  counts, views and MCP `search_contacts`.
- `GET /v1/contacts/counts` → `{total, known, visitor, has_open, total_unavailable?}` under `q`,
  `inbox_id`, `product_inbox_id`, attributes; same visibility rule as the list (A35).
- `GET /v1/contacts/duplicates?limit&cursor` → pairs `{a, b, reason: same_name|same_external_id}`
  of visible contacts, dismissed pairs left out, names normalised (lower, unaccented, trimmed, at
  least 3 characters; single-word names need the same e-mail domain); cursor-paged, at most 50 a
  page, 2 s budget. `PUT .../dismissals {a, b}` / `DELETE`. `contacts:read` to list, `contacts:write`
  to dismiss; owners, admins and keys only (merge is theirs).
- `GET /v1/contacts/{id}/timeline?cursor&limit&kinds=` → items `{kind, at, ...}` newest first:
  `conversation_started`, `conversation_closed`, `rated` (conversation ids, no text),
  `visit` (with `analytics:read`), `subscribed`, `unsubscribed` (with `lists:read`), `bounced`
  (suppression rows), `merged`. One union, each branch filtered by workspace and the caller's
  visibility, cursor `(at, id)` like `/v1/activity`. Member and key callers with `contacts:read`.
- `ExternalId.verified` true when `source = token`; set by identity tokens, `api` by `/v1`,
  `import` by migrations.
- `ContactMerge.prefer` (up to 50 of `name`, `locale`, `attributes.<key>`): those take the source's
  value. Merge description adds: "List subscriptions move to this contact; when both are on the same
  list, the one with the stronger state is kept (subscribed > pending > unsubscribed) with both
  consent histories." (verify against `MoveContactSubscriptions` and the list unique key while
  implementing; fix the code if it conflicts.)
- No-list import: `POST` list import without `list_id` → contacts created or updated by e-mail, no
  subscription, no consent attestation, `contacts:write` (not `lists:write`); results as now.

Tests: attribute filter and count agree; agent counts only visible contacts; duplicates skip a
dismissed pair and contacts of another workspace; timeline hides visits without `analytics:read`;
`verified` only for token-made ids; merge `prefer` takes the source name.

---

### K. Settings objects (M, migration)

Files: `labels.go`, `canned_replies` handlers, `macros.go`, `custom_fields.go`, `inboxes.go`,
`automation.go` (rule reply expansion), `mcp_tools.go` (`create_label`, canned reply tools);
queries `labels.sql`, `canned_replies.sql`, `macros.sql`, `custom_fields.sql`, `inboxes.sql`.
openapi: those paths and schemas, new `/v1/canned-replies/variables`, `/v1/macros/{id}/preview`.

Migration: `labels.description text NOT NULL DEFAULT ''` (≤ 500); `canned_replies.inbox_ids`,
`macros.inbox_ids`, `custom_fields.inbox_ids` `uuid[] NOT NULL DEFAULT '{}'`; `inboxes.description
text NOT NULL DEFAULT ''` (≤ 1000), `inboxes.languages text[] NOT NULL DEFAULT '{}'` (BCP 47, ≤ 20).
Deleting an inbox strips its id from the three arrays in the same transaction (as labels are
stripped from views, A383).

Contract:
- `inbox_ids` on canned replies, macros, custom fields: empty means every inbox; ids must be inboxes
  the writer sees; lists take `inbox_id` (items for that inbox plus the unrestricted ones). For
  custom fields, `required_on_close` applies only in those inboxes. Canned replies and macros: a
  display scope; a rule's canned-reply action outside the reply's inboxes fails the run
  (`canned_reply_gone`-style reason `canned_reply_inbox`).
- Variables: `{{contact.name}}`, `{{contact.first_name}}`, `{{member.name}}`,
  `{{member.first_name}}`, `{{inbox.name}}`. `GET /v1/canned-replies/variables` lists `{key,
  description}`. `CannedReply.variables` = keys used. Unknown `{{…}}` refused `400` at save. The
  composer expands on insert; a rule reply is expanded by the server (member = none → the inbox
  name); an empty value becomes empty text (first names fall back to "").
- `POST /v1/macros/{id}/preview {conversation_id}` → `{body (expanded), changes: ConversationUpdate
  as it would apply, skipped: [..]}`; nothing written. `conversations:read`.
- `Label.description`; `Inbox.description`, `Inbox.languages`, `Inbox.channel_counts {email, chat,
  app, api}` (list and get, one grouped query).

Tests: field required only in its inbox; reply filtered by `inbox_id`; inbox deletion strips ids;
variable expansion in a rule reply; macro preview writes nothing; unknown variable `400`.

---

### L. Automation rule summary and dry run (M, no migration)

Files: `automation_rules.go`, `mail_filters.go` (`MailFactsOf`, condition evaluation); queries
`automation.sql`. openapi: `/v1/automation-rules` (list), new `/v1/automation-rules/preview`;
schemas `AutomationRule.runs`, `AutomationRulePreview`, `AutomationRulePreviewResult`.

- `AutomationRule.runs {last_run_at, last_outcome, applied_30d, failed_30d}` from one grouped read
  over `automation_runs_log_idx` (runs are kept 30 days; trashed conversations' runs left out as the
  log does).
- `POST /v1/automation-rules/preview {inbox_id, trigger, conditions}` → `{count, scanned, items:
  [{conversation_id, message_id, at}]}`: evaluates the conditions with the rule engine's own code on
  the last 30 days of trigger messages in that inbox, newest first, at most 1000 scanned and 50
  returned; nothing written, no actions. Same access as creating that rule (personal mailbox: owner
  only; `automations:read`). Customer text is not returned, only ids.

Tests: preview matches what a saved rule then applies; personal mailbox preview by another member
`404`; scanned cap.

---

### M. Widget origins seen (M, migration)

Files: `client_session.go` / CORS check in `client_auth.go`, `channels.go`, `realtime.go` (event);
queries `channels.sql`. openapi: `Channel.origins_seen`, event `channel.origin_seen` in the
realtime event list.

Migration `channel_origins (workspace_id, channel_id, origin, allowed bool, first_seen_at,
last_seen_at, PK (workspace_id, channel_id, origin))`, FK channel `ON DELETE CASCADE`.

- An allowed origin is recorded when a widget session starts from it (insert on first sight,
  `last_seen_at` at most hourly). A refused origin (CORS refusal on `/client/v1` with a valid
  channel key) is recorded only while the channel has fewer than 20 refused rows, and only for a
  syntactically valid `https` origin; at most one insert per channel a minute. No visitor data.
- The first sight of an origin writes the member event `channel.origin_seen {channel_id, inbox_id,
  origin, allowed}` (realtime to members who see the inbox; not a webhook). `Channel.origins_seen`
  lists them (owners, admins, `inboxes:read`). Rows older than 90 days without a sight are deleted
  by the cleanup job.

Tests: first load emits one event; refused origin recorded, capped at 20; another workspace's
channel unaffected.

---

### N. Roadmap and discussions (M, migration; after C)

Files: `roadmap_ideas.go`, `discussions_team.go`, `help_articles.go`; queries `discussions.sql`,
`roadmap.sql`. openapi: `/v1/discussions`, `/v1/discussions/{id}`, new `/merge`, `/voters`,
`/article`; schemas `Discussion`, `DiscussionUpdate`.

Migration: `discussions.assignee_id uuid` (FK member `ON DELETE SET NULL`), `discussions.merged_into_id
uuid`; index `(workspace_id, assignee_id) WHERE assignee_id IS NOT NULL`.

- `DiscussionUpdate.assignee_id` (a member who sees the inbox; `null` clears), list filter
  `assignee=me|<id>`. A published reader post in an assigned thread writes a `discussion_post` feed
  item for the assignee (package C's subject). Member sessions and keys with `roadmap:write` /
  `conversations:read` as other team writes.
- `POST /v1/discussions/{id}/merge {target_id}` (ideas of the same board): votes move (one per
  voter, duplicates dropped), followers and feedback links move (5,000-link cap), issue links move
  when the target has none; the source gets `state: hidden`, `merged_into_id`, a member reply "Merged
  into …" with the link and is locked; readers following it are told by the existing reply
  notification. Owners, admins, keys with `roadmap:write`. Event `discussion.updated` for both.
- `Discussion.linked_contacts` (≤ 3 `{id, name}`, most recent links) on `kind=idea` lists, only with
  `contacts:read` and only contacts the caller sees.
- `GET /v1/discussions/{id}/voters?cursor` → voters who are contacts in the workspace `{contact_id,
  name, voted_at}` plus `others` (votes from readers without a contact here, counted only).
  `contacts:read` and `roadmap:read`.
- `POST /v1/discussions/{id}/article {center_id, collection_id?}` → a help article draft (title =
  thread title, body = accepted answer, else the opening post), nothing published, reader names not
  copied. `help:write`; the center must belong to the thread's inbox.

Tests: merge moves votes once per voter; voters list excludes readers without a contact; assignee
gets a feed item on a reader post, not on their own; article draft not published.

---

### O. Status monitor and notice preview (S, no migration)

Files: `status_monitors.go`, `status_notices.go`; openapi `StatusCheckRange` adds `30d` (daily
buckets, UTC days), new `/v1/status-pages/{pageId}/incidents/{incidentId}/updates/preview` with
`IncidentUpdateCreate`-shaped body → `{subject, html, text}` rendered by the notice code with the
page's sender, nothing stored or sent. Scope `status:read` for the summary, `status:manage` for
the preview.

Tests: 30d has 30 buckets with uptime; preview stores no update and sends no mail.

### Q. Feed details, feed signal, contacts online (S, no migration)

- `FeedBroadcast` gains `inbox_id` and `send_at` (the open sign-off request's time, else the scheduled
  time, else absent), read in the `ListFeed` joins.
- `feed.changed` (data `{}`) reaches only the member whose feed changed and is never stored: new items,
  items returned from snooze, the member's own read, done and snooze changes, and other members' items a
  sign-off removes or marks read; it is sent after the transaction commits. Removal by retention sends
  none.
- `GET /v1/contacts` items carry `online`, with the rule of `GET /v1/contacts/{id}/presence`, one query
  per page.

Tests: only the member concerned hears `feed.changed`, a rolled-back transaction sends nothing; `online`
follows a fresh connection and never another workspace's.

## 3. Sharing a conversation by link: not built

The board lets anyone with a URL read a customer conversation without signing in. That contradicts
written decisions:

- A2481-2482: "a conversation is one contact and the team, private"; A2478 "Private help stays
  private"; A2562 and A4027: even turning a conversation into a public thread makes "nothing of the
  conversation" public.
- A4957: stored objects "are never public"; attachments are served only through
  `/v1/attachments/{id}`, which checks inbox access.

An outsider (the service company on the board) is already brought in by forwarding
(`POST /v1/conversations/{id}/forward`, `draft_forward` in MCP): it is recorded in the timeline,
their answer comes back into the conversation, and it reaches one named address rather than whoever
holds a URL. Building the link needs the owner to change those lines first. If that happens, the
design must cover, at minimum: creation by members who see the conversation (agents included),
optionally restricted by a workspace switch off by default; a snapshot at creation (messages only;
notes, drafts, events, labels, assignees, participants and addresses never), surname and contact
details masked by default, no attachments (or a per-link opt-in served through the token); token
`yuva_cs_…` stored as SHA-256, expiry 1 hour to 30 days (default 7), revoke at once; `noindex`,
`Referrer-Policy: no-referrer`, token left out of logs as `/share/{token}` is for analytics (A3224);
redaction, trash, contact deletion and retention end the link and delete the snapshot; audit
`conversation.share_created` and `.share_revoked` (no content), and a timeline event; per-address
rate limits on the public read.
