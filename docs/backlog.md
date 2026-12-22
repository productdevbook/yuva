# Backlog

Every work item, numbered once in build order. `Y-N` is GitHub issue `#N`; IDs are never reused, and
a withdrawn item stays here marked withdrawn. Work before `Y-117` is tracked in the milestone issues
#1–#116 listed in `roadmap.md`.

## M24 — Tidy for 0.1.0

### Y-117 · Roadmap status lines match the code

- **Area** docs · **Owner** orchestrator · **Priority** P0 · **Depends on** – · **Chapters** roadmap
- **Acceptance**
  - M6.1: API, widget, Swift and Kotlin SDKs and panel done; acceptance pending (Y-126).
  - M8: done in `v0.0.1`, without the `CHANGELOG.md` pointer.
  - M17 and M18: done, each with the first tag that carries it.
  - M19: done; the Status lines of M19.3 and M19.6 come before their bullets like the other parts.
  - M13 and M14: the tag that carried them next to the deploy date.
  - M16: a one-line entry saying it was withdrawn (#63 closed as not planned, #72 closed).
  - M10: no version in the heading; listed under Later.

### Y-118 · `architecture.md` matches the code

- **Area** docs · **Owner** orchestrator · **Priority** P1 · **Depends on** – · **Chapters** architecture
- **Acceptance**
  - The panel's Lingui catalogs are the six in `web/lingui.config.ts` (now says three).
  - The mobile SDK summary lists rating, status line, subscriptions, shake feedback and analytics.
  - The OAuth and token passages that name "member apps (M10)" say these apps are planned, not
    present.

### Y-119 · Nothing internal in the repository; `CLAUDE.md` current

- **Area** docs · **Owner** orchestrator · **Priority** P0 · **Depends on** – · **Chapters** –
- **Acceptance**
  - `.claude/agents/yuva-video.md` names no path on our servers or the Mac; it says where to look
    in words (the ops notes, the Mac clone) without the path.
  - `CLAUDE.md` lists `yuva-video` among the agents.
  - The `CLAUDE.md` check table covers what CI runs: govulncheck, the generated-code diff, Helm lint
    and kind install, the `examples/*` builds and the Dovecot migration tests.
  - `git grep -nE '/srv/|/Users/|server1'` outside test fixtures finds nothing.
- **As built**
  - `.claude/agents/yuva-video.md` is excluded in `.git/info/exclude` and was never in the
    repository, so it keeps its paths and stays out of the public agent list.

### Y-120 · Configuration reference covers every server setting

- **Area** docs · **Owner** yuva-docs · **Priority** P1 · **Depends on** – · **Chapters** configuration
- **Acceptance**
  - `YUVA_STATUS_CANARY_URLS` and `YUVA_STATUS_MIN_INTERVAL` are in `docs/configuration.md` and its
    `tr` and `de` copies, with defaults from `api/internal/config/config.go`.
  - Every `YUVA_*` variable read by the server (`YUVA_SMTP_*`, `YUVA_SES_*`, `YUVA_MICROSOFT_*`,
    `YUVA_MAIL_PREVIEW_DIR`) is documented or listed as internal; CLI and test-fixture variables
    stay out.

### Y-121 · Stale pointers in README, examples and the changelog

- **Area** docs · **Owner** yuva-docs · **Priority** P2 · **Depends on** – · **Chapters** –
- **Acceptance**
  - `README.md` points "What changed" at GitHub Releases.
  - `examples/README.md` drops the "0.0.7 or later" constraint.
  - `CHANGELOG.md` stays frozen at 0.0.3 and says so in its first lines.

### Y-122 · Swift SDK German strings

- **Area** sdk · **Owner** yuva-mobile · **Priority** P1 · **Depends on** – · **Chapters** –
- **Acceptance**
  - The 15 keys without `de` in `sdk/swift/Sources/YuvaKit/Resources/Localizable.xcstrings`
    (`conversations.messages`, `feedback.attachments`, `feedback.resolvedNote`, `feedback.state.*`,
    `feedback.view`, `feedback.progressNote.*`) have German, worded like the Kotlin `de` strings.
  - `swift build && swift test` passes on the Mac.

### Y-123 · Unused queries and the empty Go package

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Depends on** – · **Chapters** –
- **Acceptance**
  - The 13 queries no code calls are removed from `api/internal/store/*.sql` and regenerated:
    `CountPublicIdeas`, `FindThreadSentTo`, `GetPersonReaderSettings`, `IsChatVisitor`,
    `ListBroadcastsByIDs`, `ListMigrationFolderSeen`, `LockChangelogEntryByID`,
    `MarkEmailImagesSent`, `SetConversationSpam`, `SetMigrationFolderLabel`, `TouchHelpCollection`,
    `TouchRoadmapBoard`, `TrimAnalyticsDaily`; a query that turns out to be needed is used instead.
  - The empty `sdk/go/health/` directory is gone.
  - The `api/` and `sdk/go/` checks pass.
- **As built**
  - `TrimAnalyticsDaily` stays: the analytics retention job calls it through a function list.

### Y-124 · Unused shadcn primitives in the panel (withdrawn)

- **Area** web · **Owner** yuva-panel · **Priority** – · **Depends on** – · **Chapters** –
- Withdrawn on 2026-10-23: the owner keeps the unused primitives in `web/src/components/ui/`.

### Y-125 · Release stage wording

- **Area** docs · **Owner** yuva-docs · **Priority** P1 · **Depends on** owner decision · **Chapters** –
- **Acceptance**
  - `SECURITY.md`, `site/src/copy/contact.ts` and the README use the stage the owner chose for
    0.1.0 instead of "pre-alpha", in `en`, `tr` and `de`.
  - `SECURITY.md` › Supported versions names the latest 0.1.x.

### Y-133 · Mobile SDK strings in every locale

- **Area** sdk · **Owner** yuva-mobile · **Priority** P1 · **Depends on** Y-122 · **Chapters** –
- **Acceptance**
  - Every key in `sdk/swift/Sources/YuvaKit/Resources/Localizable.xcstrings` has a value in all 47
    locales (now 15 keys missing in each of 45).
  - No string in `sdk/kotlin/yuva/src/main/res/values-*/strings.xml` repeats the English text unless
    the word is the same in that language (e.g. "Feedback" in German); the Messages tab, feedback
    states, notes and "View feedback" are translated in all 45.
  - Swift and Kotlin use the same wording per locale.
  - The `sdk/swift` and `sdk/kotlin` checks pass on the Mac.

## M25 — Acceptance for 0.1.0

### Y-126 · M6.1 satisfaction ratings on a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P0 · **Depends on** – · **Chapters** roadmap M6.1
- **Acceptance**
  - The M6.1 Accept: a widget visitor and an e-mail contact each rate a closed conversation; the
    panel shows both; a webhook receiver gets `conversation.rated`; a second rating of the same close
    gets `409`.
  - Screenshots (WebP) of the widget rating card, the e-mail rating page and the panel thread.

### Y-127 · M17 Home and setup on a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P0 · **Depends on** – · **Chapters** roadmap M17
- **Acceptance**
  - The M17 Accept, including that an agent at `/` sees no inbox or property they may not see.
  - Screenshots of Home for an owner, `/setup` before and after, and `/` for an agent.

### Y-128 · M23 MCP coverage with Claude Code

- **Area** verify · **Owner** yuva-verifier · **Priority** P0 · **Depends on** – · **Chapters** roadmap M23
- **Acceptance**
  - The M23 Accept on a fresh throwaway workspace, test mail to simulator addresses only; the
    workspace is deleted afterwards.

### Y-162 · Home shows each site's visitors and the last broadcast from one request

- **Area** web · **Owner** yuva-panel · **Priority** P0 · **Depends on** – · **Chapters** architecture
- **Acceptance**
  - Found by Y-127: the panel redesign (`513aa3bb`) dropped `PropertyCard` and the last-broadcast
    block from Home, and Home fetches about 20 endpoints next to `GET /v1/home`.
  - Home shows, in the redesigned layout, visitors today, in the last 30 minutes and per day for
    seven days for each property in `home.analytics`, and the last sent broadcast's recipients,
    sent, clicked and replied from `home.broadcasts`.
  - Home's own content reads only `GET /v1/home`; requests the sidebar and top bar make on every
    page stay. The network log on `/` lists them and nothing else.
  - An agent's `/` is unchanged (the inbox).
  - The `web/` check passes; screenshots of Home for an owner with two properties and a sent
    broadcast, light and dark.

### Y-177 · Deleting your account right after deleting your workspace answers 500

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** – · **Chapters** architecture
- **Acceptance**
  - Found by the M17 re-run: `DELETE /v1/me` sent right after `DELETE /v1/workspace` (or `yuva
    workspace delete`) answered `500`, the server log showing `deadlock detected (SQLSTATE 40P01)`.
  - The cause is found and named in the commit; the two deletes in that order succeed, and a test
    runs them back to back against Postgres.
  - The `api/` check passes with `YUVA_TEST_DATABASE_URL` set.

## M26 — Release 0.1.0

### Y-129 · Security review since 0.0.1

- **Area** api · **Owner** yuva-api · **Priority** P0 · **Depends on** Y-123 · **Chapters** architecture
- **Acceptance**
  - Reviewed: OAuth and MCP, scoped keys, reader accounts, status page own domains, list imports
    and consent, e-mail image uploads, migrations' source credentials, analytics ingest.
  - Each finding that affects correctness or security is its own backlog item, fixed before Y-132.

### Security findings from Y-129 (this session's areas)

Each finding below is its own GitHub issue with the full acceptance; all are fixed before Y-132.

- **Y-182 · E-mail channel addresses are claimed without proof and act server-wide** · Area api · Owner yuva-api · Priority P0 · Depends on – · issue #182
- **Y-183 · DMARC result is read from the first dmarc= anywhere in the trusted header** · Area api · Owner yuva-api · Priority P0 · Depends on – · issue #183
- **Y-184 · Auto-replies go to unauthenticated senders (backscatter)** · Area api · Owner yuva-api · Priority P1 · Depends on – · issue #184
- **Y-185 · Address confirmation mails can be sent in bulk to any address** · Area api · Owner yuva-api · Priority P0 · Depends on – · issue #185
- **Y-186 · Whole-API OAuth tokens let any assistant send while bots may not** · Area api · Owner yuva-api · Priority P0 · Depends on – · issue #186
- **Y-187 · Per-channel rate limits let anyone lock out a channel's visitors** · Area api · Owner yuva-api · Priority P1 · Depends on – · issue #187
- **Y-188 · No limit on client realtime sockets** · Area api · Owner yuva-api · Priority P1 · Depends on – · issue #188
- **Y-189 · Deleting a contact or inbox leaves event and webhook copies for 7 days** · Area api · Owner yuva-api · Priority P0 · Depends on – · issue #189
- **Y-190 · Ingress hardening (cap starvation, unsigned v2 default, HTML cost, metadata ranges, CSS url)** · Area api · Owner yuva-api · Priority P2 · Depends on – · issue #190
- **Y-191 · Public surface hardening (Caddy check, unconfirmed address, share passwords, analytics keys, caches, limiter fail-open)** · Area api · Owner yuva-api · Priority P2 · Depends on – · issue #191
- **Y-192 · Sessions and tokens (redirect_uri at token, OAuth presence, sign out everywhere)** · Area api · Owner yuva-api · Priority P2 · Depends on – · issue #192
- **Y-193 · Data handling hardening (storage deletes, audit of sending settings, run log, logs)** · Area api · Owner yuva-api · Priority P2 · Depends on – · issue #193
- **Y-194 · Master key rotation** · Area api · Owner yuva-api · Priority P2 · Depends on – · issue #194

### Y-130 · Version 0.1.0 everywhere

- **Area** release · **Owner** orchestrator · **Priority** P0 · **Depends on** M24, M25, M27–M33, Y-129 · **Chapters** –
- **Acceptance**
  - `0.1.0` in `openapi/openapi.yaml`, `sdk/js/package.json`, `sdk/swift/Sources/YuvaKit/Yuva.swift`,
    `sdk/kotlin/gradle.properties`, `deploy/helm/yuva/Chart.yaml` (version and appVersion),
    `deploy/mcpb/manifest.json`, `server.json`, the site's `VERSION`, `README.md`, `docs/mobile.md`
    and the `docs/install.md` build example.
  - `git grep -n '0\.0\.32'` finds only history (blog posts, release notes).
  - Every check in the `CLAUDE.md` table passes.

### Y-131 · Release notes and the 0.1.0 post

- **Area** docs · **Owner** yuva-docs · **Priority** P1 · **Depends on** Y-130 · **Chapters** –
- **Acceptance**
  - A post on the site for 0.1.0 in `en`, `tr` and `de`: what Yuva does today, how to install, what
    0.1 means for upgrades.
  - The site check passes.

### Y-132 · Tag and publish 0.1.0

- **Area** release · **Owner** orchestrator · **Priority** P0 · **Depends on** Y-130, Y-131 · **Chapters** –
- **Acceptance**
  - `v0.1.0` tagged after the owner's go-ahead; GitHub Release notes from changelogithub.
  - The container image, npm `useyuva`, JitPack, SwiftPM and the MCP registry entry report `0.1.0`.
  - A fresh install from `docs/install.md` on a clean host serves `/healthz` and `/v1/version`
    with `0.1.0`.

### Y-180 · SSO sessions limited to the workspace they came through

- **Area** api · **Owner** yuva-api · **Priority** P0 · **Depends on** – · **Chapters** architecture › Single sign-on
- **Acceptance**
  - A session created through a workspace's SSO acts only in that workspace (and as a reader); other workspaces of the same person need their own sign-in (`403 sso_session_scope` with a hint).
  - SSO sign-in accepts only that workspace's pending invites, never invites of other workspaces.
  - Passkey registration, workspace creation and reader-token creation are refused from an SSO session made by another workspace.
  - The person is e-mailed on every SSO sign-in to a workspace for the first time and on every passkey added or removed.
  - Verified SSO domains are re-checked daily; a claim whose TXT record has been gone for 7 days is unverified, `sso_required` turns off with it, and the owner is told; a lapsed claim no longer blocks another workspace.
  - `architecture.md` › Single sign-on records the changed decision (sessions are no longer person-wide for SSO); `docs/sso.md` (tr, de) explain it.
  - Tests: the cross-tenant takeover from the #129 finding M2 fails at each step.

### Y-181 · Slack replies and queued actions pass the SSO gate

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** – · **Chapters** architecture › Single sign-on
- **Acceptance**
  - A Slack thread reply or `!reply` from a member covered by `sso_required` is refused with an ephemeral "sign in through SSO" message and changes nothing.
  - Queued actions replayed as a member (`callerPrincipal`: linked replies, issue-link and roadmap actions) apply the same gate and stop for a covered member.
  - Tests for both.

### Y-195 · App push previews follow redaction, trash and deletion

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** – · **Chapters** architecture › In-app messaging (mobile)
- **Acceptance**
  - The `app_push_send` job carries no message text; the preview is rendered when the job runs, and a redacted, trashed or deleted message, a trashed conversation or a deleted contact sends nothing.
  - Pending and retrying jobs queued before this change are handled the same way (or dropped on upgrade).
  - Tests: redact, trash and contact deletion between enqueue and send.

### Y-196 · Slack posts follow redaction, trash and deletion

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** – · **Chapters** architecture › Slack (M32)
- **Acceptance**
  - When a message whose text was posted to Slack is redacted, its Slack post is updated with `chat.update` to the removed line; when the conversation is trashed or deleted, or the contact is deleted, the conversation's Slack posts are updated to a placeholder without names or text (or deleted with `chat.delete`; decide and document).
  - Retries and Slack rate limits as for other Slack calls; disconnected Slack is skipped.
  - `architecture.md` › Privacy and data and `docs/slack.md` (tr, de) say what happens to Slack posts.
  - Tests against the fake Slack.

### Y-197 · Help-desk migration rows forget people's names and addresses

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** – · **Chapters** architecture › Moving to Yuva (M14)
- **Acceptance**
  - Migration work rows (planned tickets, requester names and addresses, cursors with personal data) are cleared when the migration completes, is cancelled or fails for good, keeping only counts.
  - Contact deletion clears that person's names and addresses from any running migration's rows.
  - Tests for both.

## M27 — Scale and safety

### Y-134 · Rate limits shared across replicas

- **Area** api · **Owner** yuva-api · **Priority** P0 · **Depends on** – · **Chapters** architecture › Server
- **Acceptance**
  - Every limit in `api/internal/api/ratelimit.go` and the per-feature limiters (sign-up, analytics
    collect and query, list imports, monitors, migration tests) counts in Postgres, not in process
    memory, so N replicas allow the same number of requests as one.
  - The hot path stays one statement per check; expired windows are swept by a River job.
  - A test runs two servers on one database and shows the 31st session request in a minute from one
    address gets `429` whichever server answers.
  - `deploy/helm/yuva/values.yaml` and `docs/operations.md` say limits hold across replicas.

### Y-135 · Workspace audit log

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Privacy and data
- **Acceptance**
  - An `audit_log` table with `workspace_id`, actor (member, API key, OAuth grant, operator CLI),
    action, target and time, written in the same transaction as: member invite, role and access
    changes, member removal, API key and webhook create/revoke/secret rotation, channel credential
    and identity secret changes, retention change, exports, deletes of inboxes, contacts and the
    workspace, broadcast approval.
  - No message content and no secret in a row.
  - `GET /v1/audit-log` for owners and keys with a new `audit:read` scope, filtered by actor, action
    and time; kept `YUVA_AUDIT_DAYS` (365).
  - Panel: Settings › Audit log for owners. `migration_audit` stays as it is.

### Y-136 · Attachment limits per channel

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P2 · **Depends on** – · **Chapters** architecture › Storage
- **Acceptance**
  - A channel can narrow `YUVA_ATTACHMENT_MAX_BYTES` and `YUVA_ATTACHMENT_TYPES`, never widen them.
  - The widget and the SDKs read the channel's limits from `/client/v1` and refuse a file before upload.
  - Inbound e-mail over the limit keeps the message and records the dropped attachment as now.
  - The "per-channel limits can narrow them later" line in `architecture.md` is replaced.

### Y-137 · OpenTelemetry tracing

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Depends on** – · **Chapters** architecture › Server
- **Acceptance**
  - OTLP traces for HTTP requests, River jobs, SMTP sends, webhook deliveries and Postgres queries,
    off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set (standard `OTEL_*` variables).
  - No message body, address or secret in span attributes; workspace and inbox ids only.
  - Log lines carry the trace id when tracing is on.
  - `docs/operations.md` and `docs/configuration.md` (with `tr`, `de`) document it.

### Y-178 · Deleting a conversation

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-135 · **Chapters** architecture › Privacy and data
- **Acceptance**
  - `DELETE /v1/conversations/{id}` moves a conversation to the trash (`trashed_at`, the member who
    did it); `POST /v1/conversations/{id}/restore` brings it back within 30 days; after 30 days the
    retention job deletes it for good with its messages, attachments, raw e-mails and stored files.
  - In a support inbox only owners, admins and keys with a new `conversations:delete` scope may delete;
    agents get `403 forbidden`. Bulk delete through `/v1/conversations/bulk`, up to 100.
  - A trashed conversation is gone everywhere a contact or a list reads it (`/client/v1`, counts,
    search, stats, MCP) and shows only in the panel's Trash view.
  - `conversation.trashed`, `conversation.restored` and `conversation.deleted` as events and webhook
    types; each step in the audit log.
  - A new message from the contact in a trashed conversation starts a new conversation.

### Y-179 · Redacting a message

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-135 · **Chapters** architecture › Privacy and data
- **Acceptance**
  - `POST /v1/messages/{id}/redact` removes a message's text, HTML, attachments and stored files, and
    for e-mail its raw source, in one transaction plus a storage job; the message stays in the thread
    as "Removed by <member>" with its time.
  - Owners, admins and the member who wrote it may redact; keys need `messages:redact`.
  - The contact sees the removed line in the widget and the SDKs; `message.redacted` reaches realtime
    and webhooks without the old content.
  - The panel says that a sent e-mail cannot be taken back from the recipient's mailbox.
  - Each redaction in the audit log, without the removed content.

## M28 — Team workflow

### Y-138 · Teams

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** – · **Chapters** architecture › Concepts
- **Acceptance**
  - Owners and admins create teams of members; a team can be granted inbox access like a member, and a
    member's access is the union of their own grants and their teams'.
  - A conversation can be assigned to a team, a member or both; "Unassigned" and "Mine" filters gain
    "My teams".
  - `/v1/teams`, events, webhooks and MCP `list_teams`; agents see the teams they belong to.
  - A removed member loses team access at once; an agent never sees a conversation of an inbox no
    grant gives them.

### Y-139 · Automatic assignment

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** Y-138 · **Chapters** architecture › Concepts
- **Acceptance**
  - Per inbox (and per team): off, round robin or least open conversations, with a per-member cap.
  - Only members who are online, not `away` and inside the inbox's business hours are chosen; a
    conversation waits unassigned when nobody is, and is assigned when someone becomes available.
  - Reopened conversations go back to their last assignee when that member is still eligible.
  - The assignment is an event like a manual one, with webhooks; concurrent arrivals never exceed a cap
    (test with parallel inserts).

### Y-140 · SLA policies

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** – · **Chapters** architecture › Concepts
- **Acceptance**
  - Policies with first-reply, next-reply and resolution targets, counted in the inbox's business hours,
    applied by inbox, channel kind, label or priority.
  - Each conversation shows its due time and state (on track, due soon, breached) in the list and the
    thread; the list sorts by due time.
  - A breach and an approaching breach notify the assignee (and team) and fire
    `conversation.sla_breached`; snoozed and pending time pauses the clock.
  - `/v1/stats` and the reports count met and breached per inbox and member.

### Y-141 · Automation rules

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** Y-138 · **Chapters** architecture › Concepts
- **Acceptance**
  - Rules per workspace or inbox: a trigger (conversation created, message received, status changed,
    idle for a time), conditions (channel, kind, category, subject or body contains, contact attribute,
    label, priority, business hours) and actions (label, assign, priority, status, snooze, note, reply
    with a canned reply, webhook).
  - Rules run in a River job after the change commits, in a set order, each at most once per trigger, and
    a rule's own change never triggers a rule (no loops).
  - Every action is an event naming the rule; a rule log shows the last runs and failures.
  - A rule never sends a reply to an auto-reply or bounce (the existing loop protection holds).

### Y-142 · Macros

- **Area** web · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Panel
- **Acceptance**
  - A macro is a canned reply plus actions (labels, assignee, status, priority, snooze), personal or
    shared, chosen from the composer's `/` menu and the command palette.
  - Applying it fills the composer and applies the actions only when the reply is sent, with the usual
    undo.
  - `/v1/macros` and MCP `list_macros`; canned replies keep working unchanged.

### Y-143 · Saved views

- **Area** web · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Panel
- **Acceptance**
  - Any list filter and search can be saved as a view, personal or shared with the workspace or a team,
    with its count in the rail.
  - A shared view shows each member only conversations they may see.
  - `/v1/views`; views survive a renamed or deleted label (the filter drops it).

### Y-144 · Custom fields

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Concepts
- **Acceptance**
  - Owners define typed fields (text, number, date, select, checkbox) for conversations and contacts;
    contact attributes that match a field are validated by it, others stay free-form.
  - Fields show and edit in the thread sidebar, filter the conversation list and views, and appear in
    the API, webhooks and MCP.
  - A field marked required on close blocks closing without it (`409 field_required`).

## M29 — E-mail and reports

### Y-145 · Cc and Bcc on replies

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** – · **Chapters** architecture › E-mail
- **Acceptance**
  - Inbound `Cc` addresses are kept on the conversation as participants; a reply goes to the contact
    and, by default, to the participants, editable per reply with Cc and Bcc fields.
  - A participant's reply joins the same conversation, not a new one; loop and spam protection hold.
  - Bcc is never shown to the contact or stored in sent headers.
  - The "no `Cc`" line in `architecture.md` › E-mail is replaced by the rule.

### Y-146 · Forward a conversation by e-mail

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-145 · **Chapters** architecture › E-mail
- **Acceptance**
  - A member forwards a message or the whole conversation to any address, with a note and attachments,
    from the inbox's e-mail channel.
  - A reply from that address joins the conversation as a participant message.
  - The forward is an event in the timeline; notes are never forwarded.

### Y-147 · Reports

- **Area** web · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** Y-140 · **Chapters** architecture › Panel
- **Acceptance**
  - A Reports section: conversations opened and closed, first-reply and resolution times (median, p90),
    SLA met and breached, ratings, by day or week, broken down by inbox, channel, label, team and member,
    over up to 13 months.
  - Answers come from daily rollups, not from scanning `messages`, and agree with `/v1/stats` for today.
  - CSV export of each report; agents see only their inboxes.

## M30 — Own domains and content

### Y-148 · Own domains for help centers, roadmaps and What's new

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Status pages, Help center
- **Acceptance**
  - The status page custom-domain machinery (CNAME and TXT checks, `YUVA_STATUS_DOMAINS=ask` and
    `cloudflare`) serves help centers, roadmap boards and changelogs too.
  - The domain check answers for any of them; one domain belongs to one page of one workspace.
  - The "later" lines in M20, M21 and M22 of `architecture.md` are replaced.

### Y-149 · Feedback categories per inbox

- **Area** api · **Owner** yuva-api, then yuva-panel, yuva-mobile, yuva-widget · **Priority** P2 · **Depends on** – · **Chapters** architecture › Concepts
- **Acceptance**
  - An inbox lists its feedback categories (key, name per locale, icon); the default stays `bug`, `idea`,
    `praise`, `other`.
  - `/client/v1` returns them and the widget and SDKs render them without a release.
  - A removed category keeps its feedback, shown under Other.

### Y-150 · Help article import from Zendesk and Help Scout

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P2 · **Depends on** – · **Chapters** architecture › Help center
- **Acceptance**
  - Categories, sections and articles with translations and images import into a help center as drafts,
    with redirects from the old URLs listed for the owner.
  - Read-only access to the source; tests against recorded API answers.
  - Guides in en, tr, de.

## M31 — More help desks

### Y-151 · Help-desk API tokens and a source registry

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** – · **Chapters** architecture › Moving to Yuva
- **Acceptance**
  - The two-way `if source == zendesk … else helpscout` switches (`helpdeskSource`, `helpdeskHost`,
    `helpdeskScopes`, `syncStart`, `deskAttributes`, `presetSource`, `Helpdesk`) read one registry
    entry per help desk: API hosts, file hosts, auth kind, limit and retry headers, the limit's
    window (per minute, per 10 seconds, per day), default budget, contact attribute prefix and sync
    cursor. Zendesk and Help Scout behave exactly as before (their recorded-answer tests unchanged).
  - A help desk whose auth is `token` connects with `PUT /v1/migrations/{id}/credentials`
    (`kind: token`, the token, and for a source that needs them a second secret, an account
    subdomain or an HTTPS base URL); the secret is sealed like OAuth tokens, never answered, logged
    or put in job arguments, and deleted when the migration completes or is cancelled. The
    `set_credentials` action is listed for these sources; `sign_in` is not.
  - The token goes only in the source's own auth header (Bearer, Basic or a named header) and only
    to the source's API hosts; a team-entered base URL is dialled through `checkedDial` (private
    addresses only with the operator's `AllowPrivate`). A transport test proves that a non-`GET`,
    a non-HTTPS URL, another host, a redirect and an attachment host never receive the token.
  - `Budget` keeps a per-day class next to per-minute, and reads a limit header whose window is
    not a minute; `420` answers count as limit answers like `429`. The dry run's time estimate uses
    the daily budget when there is one.
  - Panel: the Connect step shows a token form (fields per source, the guide inline) in place of
    "Sign in"; strings in the `en`, `tr`, `de` catalogs. MCP: `create_migration` for such a source
    returns `connect_url` to that form; no tool takes the token.
  - Spec first: `MigrationAuth` gains `token`, `MigrationCredentials` documents it; Redocly lint,
    regenerate, and the generated-code diff is clean.

### Y-152 · Front history import

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** Y-151 · **Chapters** architecture › Moving to Yuva
- **Acceptance**
  - Connects with an API token a Front admin creates (Settings › Developers › API tokens) with the
    feature "Access resources", the Global and Shared namespaces (Private only if personal inboxes
    move) and the permission Read only. Yuva sends it as Bearer to `api2.frontapp.com` only. Unsure:
    whether Front lets a caller read the token's permissions; if the token's claims carry them, a
    token with Write, Delete or Send is refused as `scope_too_broad`, else the guide asks for Read
    and the GET-only transport enforces it.
  - Maps shared inboxes to folders and inboxes, conversations to conversations, inbound messages
    to messages in and teammates' messages to messages out, comments to notes, tags to labels,
    teammates to members, the assignee to the assignee, contacts and their e-mail handles to
    contacts, message attachments (on the API host, with the token) to files. Status: archived or
    resolved to closed, waiting or snoozed to pending, others open; deleted and spam never read
    (confirm Front's current status fields).
  - Copy lists each inbox's conversations with Front's page token; sync reads changes through
    `GET /conversations/search/{query}` with `after:` (a `GET`, under the search guard of 40% of
    the limit) from the scan's start minus the overlap (confirm the filter).
  - Budget: half of `x-ratelimit-limit` (Starter 50, Professional 100, Enterprise 200 a minute),
    at most 2 a second per conversation for Front's per-resource guard, `retry-after` honoured
    on 429; a killed copy resumes from the stored page token without duplicates.
  - Tests against recorded answers in `helpdesktest/testdata/front` (invented data, listed in
    `NOTICE`): two inboxes, paged conversations, messages, comments, an attachment, a 429 with
    `retry-after`, and a request log showing only `GET`s to `api2.frontapp.com` with the token.
  - Panel: Front on the Source step, its token form on Connect; guide `docs/migrate-front.md` with
    `docs/tr/` and `docs/de/` (where to create and later delete the token, what is and is not
    copied, limits, the cutover). MCP: `front` in `create_migration`'s providers and the
    `move_to_yuva` prompt names where to delete the token.

### Y-153 · Freshdesk history import

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** Y-151 · **Chapters** architecture › Moving to Yuva
- **Acceptance**
  - Connects with the API key of a Freshdesk admin (Profile settings › View API key) and the
    account subdomain; sent as Basic `key:X` to `<subdomain>.freshdesk.com` only. Freshdesk has no
    scopes or read-only key: the GET-only transport is the only guard, and the guide says so. The
    connection test reads `GET /api/v2/agents/me` and refuses an agent who is not an admin, as
    Zendesk does.
  - Maps tickets to conversations (the description as the first message), incoming conversations
    to messages in, replies to messages out, private and public notes to notes (public notes are
    not mailed to the requester; confirm), tags to labels, agents to members, the responder to the
    assignee, requesters to contacts, products to folders and inboxes (tickets without a product to
    the default), attachments to files. Status 2 open, 3 pending, 4 and 5 closed, custom statuses
    open. Spam and deleted tickets are not in Freshdesk's default listing and are never read.
  - Lists `GET /api/v2/tickets?updated_since=…&order_by=updated_at&order_type=asc&per_page=100`;
    Freshdesk stops a listing after 300 pages, so the reader starts a new listing at the last
    ticket's `updated_at` and dedupes by ticket id. Attachments are pre-signed URLs on another host
    that expire: fetched by the attachment client without the key, and a refused one refetches the
    conversation once for a fresh URL.
  - Budget: half of `X-RateLimit-Total` (the plan's per-minute limit; 50 a minute until the first
    answer), `Retry-After` honoured on 429; invalid requests count against Freshdesk's limit, so a
    4xx other than 404 on an item stops the slice. Resume and sync from the stored `updated_since`.
  - Tests against recorded answers in `helpdesktest/testdata/freshdesk`: a listing that hits the
    300-page cut (served small), conversations with notes, an expired attachment URL, a 429, and a
    request log with only `GET`s and the key only on the account host.
  - Panel and guide `docs/migrate-freshdesk.md` in en, tr, de (reset the API key after the move,
    since Yuva cannot revoke it); MCP `freshdesk` provider as for Zendesk.

### Y-154 · Intercom history import

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** Y-151 · **Chapters** architecture › Moving to Yuva
- **Acceptance**
  - Connects with the access token of a private app the team creates in its own workspace
    (Developer Hub › Configure › Authentication) with only the read permissions: read
    conversations, read and list users and companies, read admins, read tags. Sent as Bearer to the
    workspace's region host (`api.intercom.io`, `api.eu.intercom.io` or `api.au.intercom.io`,
    chosen on Connect) with a pinned `Intercom-Version` (2.17 is current in the docs; pin what the
    recorded answers follow). Unsure: whether Intercom reports a token's permissions; the GET-only
    transport is the guard either way. OAuth is not used: a team's own app needs none, and a public
    app needs Intercom's review.
  - Maps conversations to conversations, user comments to messages in, admin and bot comments to
    messages out, `note` parts to notes, assignment and state parts to nothing, tags to labels,
    admins to members, the admin assignee to the assignee, teams to folders and inboxes
    (unassigned to the default), contacts (users and leads) to contacts, attachments
    (Intercom's CDN, fetched without the token) to files. State: open open, snoozed pending,
    closed closed.
  - No search: Intercom's search endpoints are `POST`, which the transport refuses. Copy and sync
    page through `GET /conversations` (cursor `starting_after`, `per_page` 150, newest change
    first; confirm the order) and stop at the cursor's time; `GET /conversations/{id}` returns
    the parts. Confirm whether a very long conversation's parts are capped; if so the cut is
    recorded as a failed item, not skipped silently.
  - Budget: half of the limit, read from `X-RateLimit-Limit`, which counts 10-second windows
    (10,000 a minute per workspace's private apps, shared between them); 429 honoured with
    `X-RateLimit-Reset` when `Retry-After` is missing.
  - Tests against recorded answers in `helpdesktest/testdata/intercom`: paged conversations, parts
    of every kind, a team, a contact without e-mail, a CDN attachment, a 429, and a request log
    with only `GET`s and the token only on the region host.
  - Panel and guide `docs/migrate-intercom.md` in en, tr, de (delete the app afterwards); MCP
    `intercom` provider as for Zendesk.

### Y-155 · Crisp history import

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** Y-151 · **Chapters** architecture › Moving to Yuva
- **Acceptance**
  - Connects with a website token the workspace owner generates (Settings › Workspace Settings ›
    Advanced configuration › API Token) and the website id; sent as Basic `identifier:key` with
    `X-Crisp-Tier: website` to `api.crisp.chat` only. Crisp documents no read-only scope for a
    website token: the GET-only transport is the guard. Plugin tokens (Marketplace, scope review)
    are not used. Unsure: which Crisp plans offer the website token.
  - Maps the website to one folder and inbox, conversations (sessions) to conversations, user
    messages to messages in, operator messages to messages out, `note` messages to notes, events
    and pickers to nothing, segments to labels, operators to members, the assigned operator to the
    assignee, the conversation's person (email, nickname, phone) to a contact, `file` and
    `animation` messages to files fetched from Crisp's storage hosts without the token. State:
    pending and unresolved open, resolved closed.
  - Lists conversations page by page ordered by last update (confirm `order_date_updated` and the
    date filters) and each conversation's messages backwards with `timestamp_before`; the cursor
    is the page and the newest update seen, so a resume repeats at most one page.
  - Budget: the website token's quota is 10,000 requests a day, so Yuva uses at most 5,000 a day
    through the daily class, about 2 requests per conversation; the dry run states the days it
    will take. Crisp sends no limit headers: a 429 or 420 waits a minute, then halves the pace.
  - Tests against recorded answers in `helpdesktest/testdata/crisp`: two pages of conversations,
    paged messages with a note and a file, an anonymous visitor, a 420, the daily budget running
    out and resuming the next day on the test clock, and a request log with only `GET`s.
  - Panel and guide `docs/migrate-crisp.md` in en, tr, de (roll the token afterwards); MCP `crisp`
    provider as for Zendesk.

### Y-156 · Chatwoot history import

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Depends on** Y-151 · **Chapters** architecture › Moving to Yuva
- **Acceptance**
  - Connects with the access token of a Chatwoot administrator (Profile Settings › Access Token),
    the base URL (`https://app.chatwoot.com` or the team's own HTTPS host, dialled through the
    address checks) and the account, picked from `GET /api/v1/profile`; sent in the
    `api_access_token` header to that host only. Chatwoot has no read-only token: the GET-only
    transport is the guard. The connection test refuses a user who is not an administrator of the
    account, since agents see only their inboxes.
  - Maps inboxes to folders and inboxes, conversations to conversations, incoming messages to
    messages in, outgoing to messages out, private messages to notes, activity messages to
    nothing, conversation labels to labels, agents to members, the assignee to the assignee,
    contacts to contacts, attachments to files (the instance's storage URLs, fetched without the
    token). Status: open open, pending and snoozed pending, resolved closed.
  - Lists `GET /api/v1/accounts/{id}/conversations?status=all` by last activity and each
    conversation's messages backwards with `before=<message id>` (confirm page sizes); sync reads
    the listing until the cursor's time.
  - Budget: Chatwoot sends no limit headers and throttles per IP (self-hosted default from
    `RACK_ATTACK_LIMIT`; Chatwoot Cloud publishes no figure): a fixed 60 requests a minute,
    `Retry-After` honoured on 429 when present, else a minute.
  - Tests against recorded answers in `helpdesktest/testdata/chatwoot`: profile with two accounts,
    inboxes, paged conversations and messages with a private note and an attachment on another
    host, a 429 without `Retry-After`, a base URL resolving to a private address refused, and a
    request log with only `GET`s and the token only on the base host.
  - Panel and guide `docs/migrate-chatwoot.md` in en, tr, de (reset the access token afterwards);
    MCP `chatwoot` provider as for Zendesk.

## M32 — Integrations and push

### Y-157 · Slack

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Webhooks
- **Acceptance**
  - A workspace connects Slack through OAuth; an inbox posts new conversations, mentions and SLA
    breaches to a chosen channel.
  - Replying in the Slack thread posts a note (or, with a command, a reply) as the Slack user's linked
    member; unlinked users can do nothing.
  - No message body leaves for Slack unless the inbox setting allows content; otherwise a link only.

### Y-158 · Feedback to GitHub and Linear issues

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Feedback (M18)
- **Acceptance**
  - From a feedback or a roadmap idea a member creates or links a GitHub or Linear issue.
  - The issue's state sets the feedback's progress (open → planned, in progress, closed → done) the way
    roadmap stages do; a progress set by hand holds until the next change.
  - Tokens stored encrypted under the master key; the link shows in the thread and the API.

### Y-159 · Push sent by Yuva

- **Area** api · **Owner** yuva-api, then yuva-mobile · **Priority** P2 · **Depends on** – · **Chapters** architecture › In-app messaging
- **Acceptance**
  - An `app` channel can hold APNs (token key) and FCM (service account) credentials, encrypted; Yuva
    then sends the reply push itself when the contact is not connected, with `yuva_conversation_id`.
  - Hosts that send their own push keep working with the setting off.
  - Swift and Kotlin register the device token with `/client/v1`; invalid tokens are removed.
  - The "later, optional channel setting" line in `architecture.md` is replaced.

## M33 — Single sign-on for members

### Y-160 · Sign in with OpenID Connect

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-135 · **Chapters** architecture › Panel
- **Acceptance**
  - A workspace configures an OIDC provider (Google Workspace, Microsoft Entra, Okta, Keycloak) and
    claims its e-mail domains after a DNS TXT check.
  - People of a claimed domain sign in through it; optionally codes and passkeys are refused for them.
  - Just-in-time membership with a default role, off by default; sign-ins in the audit log.

### Y-161 · Sign in with SAML

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P2 · **Depends on** Y-160 · **Chapters** architecture › Panel
- **Acceptance**
  - SAML 2.0 SP-initiated sign-in on the same domain claim and membership rules as OIDC.
  - Signed assertions only; replay and clock-skew tests.

## M34 — Mail inboxes

### Y-163 · Inbox purpose `support` or `mail`

- **Area** api · **Owner** yuva-api · **Priority** P0 · **Depends on** – · **Chapters** architecture › Team mail
- **Acceptance**
  - `inboxes.purpose` is `support` (every existing inbox) or `mail`, set on create and changeable by
    owners and admins; contract first, in `/v1`, MCP and the CLI (`yuva inbox create --purpose`).
  - A `mail` inbox has only e-mail channels (`409 purpose_mismatch` for chat, app and api), asks no
    rating, is left out of SLA policies, automatic assignment, the greeting auto-reply, status, help,
    roadmap and What's new pickers, and out of support stats and reports.
  - Conversations keep their model: `closed` is Archived for a `mail` inbox, `pending` and `snoozed`
    unchanged; webhooks and events carry `purpose`.
  - Moving a conversation between a `support` and a `mail` inbox works as `move` does today.

### Y-164 · Mail section in the panel

- **Area** web · **Owner** yuva-panel · **Priority** P0 · **Depends on** Y-163, Y-178 · **Chapters** architecture › Team mail
- **Acceptance**
  - A Mail entry in the rail (`/mail`, its own `G` shortcut, an unread badge) for members with a
    `mail` inbox; Conversations and its counts leave `mail` inboxes out, as Feedback is left out today.
  - Folders Inbox, Starred, Snoozed, Sent, Drafts, Archive and Trash per mail inbox and for all of
    them; rows read as mail (sender, subject, first line, attachment mark, time), the thread as stacked
    messages with headers, not chat bubbles.
  - Archive, Trash, Star, Snooze, Mark unread with undo; a starred and a trashed state per conversation
    (`starred_by` per member, `trashed_at`, emptied after 30 days, from Y-178).
  - en, tr, de and the other panel catalogs; screenshots (WebP) at desktop and phone width.

### Y-165 · Choosing support, mail or both

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Depends on** Y-164 · **Chapters** architecture › Panel › Home and setup
- **Acceptance**
  - A new workspace's owner is asked "Support, team mail or both"; the answer orders the `/setup`
    cards and the rail, and can be changed in workspace settings.
  - Mail-only workspaces land on `/mail`; Home leaves out support blocks they do not use.
  - `get_setup_state` and `GET /v1/home` report the mail card.

## M35 — Writing mail

### Y-166 · New mail to many recipients

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** Y-145, Y-163 · **Chapters** architecture › E-mail
- **Acceptance**
  - A member writes a new mail from a `mail` inbox with To, Cc and Bcc (each up to 50 addresses), a
    subject and attachments; it opens a conversation whose participants are the recipients.
  - Any participant's reply joins it; "Reply" and "Reply all" choose the recipients; loop, spam and
    suppression rules hold.
  - Recipients are suggested from contacts the member may see; an unknown address becomes a contact.

### Y-167 · Sending as the member

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P0 · **Depends on** Y-166 · **Chapters** architecture › E-mail
- **Acceptance**
  - A `mail` channel sends either from the channel address with the member's name
    (`Ayşe Yılmaz (Acme) <sales@acme.com>`) or, for a personal mailbox, from the member's own address.
  - A member's own address is used only after it is verified by a code sent to it and its domain is a
    verified sending domain of the channel (SPF, DKIM, DMARC alignment by the deliverability check).
  - Replies to either come back into the conversation through the channel's address or the member's
    address routed to Yuva.

### Y-168 · Signatures

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › E-mail
- **Acceptance**
  - Each member has a signature per inbox (Markdown, images from `/i/{token}`), and an inbox has a
    default with `{{member.name}}` and `{{member.title}}`.
  - The composer inserts it below the reply and above the quote; members can turn it off per message.
  - Support inboxes can use it too; chat and app replies never carry one.

### Y-169 · Scheduled send and member drafts

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-166 · **Chapters** architecture › E-mail
- **Acceptance**
  - A member's unsent reply or new mail is saved as their own draft as they type and opens on any
    device; drafts are visible only to their author (bot drafts keep their review flow).
  - "Send later" schedules a mail; it is listed under Scheduled, can be edited or cancelled until it
    goes, and goes once even with several replicas.
  - Undo send keeps its few seconds for both.

## M36 — Personal mailboxes

### Y-170 · Personal mailboxes and their privacy

- **Area** api · **Owner** yuva-api · **Priority** P0 · **Depends on** Y-163, Y-135 · **Chapters** architecture › Team mail, Concepts
- **Acceptance**
  - A `mail` inbox can be personal: `owner_member_id` set, created by the member for themself or by an
    owner or admin for a member.
  - Only the owner and the members they delegate to (Y-171) read its conversations,
    contacts' mail in it, attachments, drafts and events; owners and admins, API keys and other
    members get `404`, in `/v1`, realtime, MCP, search, exports and webhooks. Owners and admins see its
    name, address, size and usage only.
  - A personal mailbox sends no webhooks and no MCP access except through its owner's own OAuth grant.
  - Workspace retention, contact export and deletion, and workspace deletion still cover it.
  - Tests for each surface: an owner of the workspace gets `404` on a conversation of a member's
    personal mailbox.

### Y-171 · Delegation

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-170 · **Chapters** architecture › Team mail
- **Acceptance**
  - The owner of a personal mailbox grants another member read, or read and send; sending shows
    "on behalf of" in `Sender` and the timeline names who sent it.
  - Revoking takes effect at once, including open realtime connections.
  - Each grant and revoke is in the audit log.

### Y-172 · When a member leaves

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-170 · **Chapters** architecture › Team mail, Privacy and data
- **Acceptance**
  - Removing a member with a personal mailbox asks the owner or admin to choose: delete it, or hand it
    to a named member; a handed-over mailbox becomes that member's personal mailbox.
  - The choice is in the audit log; nobody reads the mailbox before the hand-over.
  - Deleting one's own account follows the same choice for its mailboxes, made by an owner afterwards.

## M37 — Organizing mail

### Y-173 · Mail filters

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-141, Y-164 · **Chapters** architecture › Team mail
- **Acceptance**
  - Filters on the automation rules engine with mail conditions (from, to, cc, subject, has
    attachment, list-id) and actions (label, star, archive, trash, snooze, forward to a teammate).
  - A personal mailbox's filters are its owner's; a shared mailbox's are set by owners and admins.
  - "Filter messages like this" from a message.

### Y-174 · Mail search operators

- **Area** api · **Owner** yuva-api, then yuva-panel · **Priority** P2 · **Depends on** Y-164 · **Chapters** architecture › Team mail
- **Acceptance**
  - The conversation search takes `from:`, `to:`, `cc:`, `subject:`, `has:attachment`, `is:starred`,
    `in:<folder>`, `before:` and `after:` on top of the existing full-text search.
  - Operators are parsed on the server, in `/v1` and MCP alike; unknown ones are searched as text.

## M38 — Team mail acceptance

### Y-175 · Team mail guides

- **Area** docs · **Owner** yuva-docs · **Priority** P1 · **Depends on** M34–M37 · **Chapters** –
- **Acceptance**
  - `docs/team-mail.md` with `tr` and `de`: shared and personal mailboxes, routing a domain's mail to
    Yuva, moving history with M14, sending as yourself, privacy, delegation, leaving members.
  - The site's feature pages say what team mail is and is not.

### Y-176 · Team mail on a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P0 · **Depends on** M34–M37 · **Chapters** roadmap M34–M38
- **Acceptance**
  - The Accept items of M34 to M37 on a server built from `main`, mail to simulator addresses and
    Mailpit only, in a throwaway workspace deleted afterwards.
  - Screenshots (WebP) of the Mail section, the composer and a delegated mailbox.

## M39 — Bulk actions

### Y-198 · Delete conversations for good, many at once

- **Area** api, web · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** Y-178 · **Chapters** architecture › Privacy and data
- **Acceptance**
  - In the Trash, owners and admins select conversations and "Delete forever", or "Empty trash" for
    everything in it; both ask for confirmation with the count. API: up to 100 trashed conversations
    per request, each deleted as the 30-day purge does, failures listed per id as in
    `POST /v1/conversations/bulk`; emptying the whole trash runs as a job and answers `202` with the count.
  - In the Spam view, many conversations are marked "Not spam" or moved to the Trash at once
    (`spam` in the bulk update).
  - Only owners, admins and keys or tokens with `conversations:delete`; each deletion is in the audit
    log with the count, never the content; files go through the retried `storage_delete` job.

### Y-199 · Delete contacts from the panel, one and many

- **Area** api, web · **Owner** yuva-api, then yuva-panel · **Priority** P1 · **Depends on** – · **Chapters** architecture › Privacy and data
- **Acceptance**
  - The contact page has "Delete contact" for owners and admins; the confirmation says how many
    conversations go with it (`DELETE /v1/contacts/{id}` already deletes them).
  - The contact list selects many contacts and deletes them: up to 100 per request, each as the single
    delete, failures listed per id, the count confirmed (`confirm_count`) so a changed selection is
    refused.
  - Audit log entries per contact without personal data; MCP has no bulk delete.

### Y-200 · Select many in content lists

- **Area** api, web · **Owner** yuva-api, then yuva-panel · **Priority** P2 · **Depends on** – · **Chapters** architecture › Panel
- **Acceptance**
  - One bulk pattern for resources without one: `POST /v1/<resource>/bulk` with up to 100 ids and one
    action, each item changed in its own transaction with the same events, audit and webhooks as the
    single change, failures listed per id.
  - The panel selects many (checkbox, shift-click, select all on the page) with the same bar as the
    conversation list in: help center articles (delete, publish, unpublish, move to a collection),
    What's new entries (delete, publish), mailing list subscribers (unsubscribe, delete), e-mail images
    and designs (delete), broadcast drafts (delete) and discussions (hide, mark spam, delete).
  - Undo where the single action has it; en, tr, de and the other catalogs; screenshots (WebP).

## M48 — Fixes and proof

Everything already shipped is correct, measured and proven on a running server: open bugs, red nightly
checks, stale versions and unproven Accept lines. Design: `docs/specs/m48-fixes.md`.

### Y-8 · One week of real support is handled only in Yuva

- **Area** verify · **Owner** project owner · **Priority** P2 · **Size** M · **Depends on** –
- **Why** docs/roadmap.md:99 reads in progress; issue #8's last comment says only the one-week run remains.
- **Acceptance**
  - For seven consecutive days no support conversation is answered outside Yuva
  - Problems found are filed as issues without customer data
  - docs/roadmap.md marks M7 done and #8 is closed
- **Decision** M7 stays in progress until the team runs the week; it does not hold the rest of M48. Confirm or revert.

### Y-245 · Exactly one theme switcher is visible in the page header area at every width

- **Area** web · **Owner** yuva-docs · **Priority** P2 · **Size** S · **Depends on** –
- **Why** site/src/ui/TopLinks.tsx:27 has 'hidden md:inline-flex min-[1180px]:hidden'; the built CSS orders
  min-[1180px] before md, so from 1180px the header switcher stays beside the one in
  site/src/shell/PageShell.tsx:125.
- **Acceptance**
  - The class is 'hidden md:max-[1180px]:inline-flex'
  - On the landing page and a guide at 390 (menu open), 800, 1179, 1180 and 1515 px exactly one switcher
    shows outside the footer
  - API reference and shadcn pages show exactly one in the header from 768px
  - A browser check records no failed font request on the built site; if it does, it is filed apart
  - The site check passes and the pull request closes #245
- **Decision** The footer switcher on full-footer pages stays. Confirm or revert.

### Y-252 · Every panel route passes keyboard, phone, light, dark and console checks in a browser

- **Area** verify · **Owner** yuva-verifier · **Priority** P1 · **Size** L · **Depends on** –
- **Why** new-panel.md §6 requires these for every step and nothing records that it was done for the shipped panel.
- **Acceptance**
  - Every route of routes.tsx and settingsRoutes.tsx opens with keyboard reach, at 390px with no sideways
    scroll, in light and dark, with no console error
  - The capability list of each M45 step is ticked; panel parts of M44 and M46 read real data
  - Run as owner, admin and a one-inbox agent
  - WebP screenshots and a pass/fail table go to the orchestrator for #260; each fail is filed and fixed
    before M48 closes
  - Headless browsers are closed afterwards

### Y-253 · The nightly analytics load run is green and really measures ingest

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** The load generator sends from 100.64.0.0/10 (api/internal/api/analytics_load_test.go, loadIngest).
  visitorIP treats that as not public (api/internal/api/analytics_collect.go, sharedAddressSpace), so every
  request shares one 120 a minute limit: 'accepted 120 (2/s), other 299880' and the test does not fail on
  it. The 10M targets also miss: 12-month overview at line 405, funnel by device at line 437 (3.97 to 13.0 s
  against 3.9 s on 2026-12-18 to 21).
- **Acceptance**
  - loadIngest draws addresses from 11.0.0.0/8 and the report prints 429 apart from other statuses
  - The test fails with 'ingest accepted %d of %d offered' under 99% accepted, 'ingest ran at %.0f events a
    second, under 4900' under that rate, and 'stored %d of %d accepted events' under 99% of rows in
    analytics_events
  - The 12-month overview and funnel-by-device queries are improved from EXPLAIN (ANALYZE, BUFFERS) plans;
    api/internal/analytics/funnel_db_test.go passes unchanged
  - A target still missed by the median of three workflow runs becomes median x 1.3 and docs/architecture.md
    (Analytics) records target, measurement, date and runner size; the same for the ingest rate or 384 MiB
  - Two consecutive scheduled or manual runs of analytics-load.yml succeed
  - The api check in CLAUDE.md passes; a needed index is a migration named 'analytics load indexes'
- **Decision** Targets stay; only a target still missed after the speed-up is raised to the measured median x 1.3 and
  recorded. Confirm or revert.

### Y-254 · A new pull request gets a working CLA status

- **Area** release · **Owner** orchestrator · **Priority** P2 · **Size** S · **Depends on** –
- **Why** 63 pull_request_target runs of .github/workflows/cla.yml from 2026-12-09 ended startup_failure with no
  job. GitHub blocks pull_request_target by default in public repositories from 2026-12-02
  (github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/), so the file is not
  at fault.
- **Acceptance**
  - A repository Actions event policy (Settings > Actions > Policies) allows pull_request_target for
    .github/workflows/cla.yml only; cla.yml is unchanged and checks out no code
  - A new pull request shows a completed CLA run
  - A non-allowlisted author is asked to sign and the signature is recorded on branch cla-signatures
  - Open pull requests are rechecked with the comment 'recheck'
  - CONTRIBUTING.md says the bot asks when a pull request opens and that 'recheck' asks again
- **Decision** Keep pull_request_target and allow it for this one workflow; if the orchestrator's token cannot set the
  policy, the owner sets it and nothing else waits. Confirm or revert.

### Y-255 · The panel's first load is measured in CI and within a recorded budget

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** –
- **Why** docs/specs/hamur-panel.md records / at +17.5% and /inbox at +17.0% gzip over Vite, where 10% is allowed;
  new-panel.md and one-inbox.md ask under 700 KB uncompressed; no CI step measures either.
- **Acceptance**
  - panel/test/firstLoad.ts (bun run budget) serves panel/dist, opens / and /inbox signed in with stubbed
    /v1 answers in Chrome via playwright-core, service worker blocked, and reports gzip level 6 of HTML, JS,
    CSS and uncompressed JS with catalogs apart; a route that does not render fails
  - The Vite baseline is measured once with the same script on the parent of b8633250
  - The oxc minifier runs over built files and the CSP hash still matches
  - Limits in panel/test/budget.json: Vite x 1.10, or where still over (or uncompressed over 700 KB) the
    measured figure + 3%, written in hamur-panel.md, new-panel.md and one-inbox.md
  - Failure message 'first load of <route>: <what> <n> bytes is over the budget of <limit>'
  - The CI panel job runs it after the build; the panel check passes and every route still opens
- **Decision** If the framework runtime keeps the panel over the written budget, record measured + 3% as the new budget
  instead of leaving Hamur. Confirm or revert.

### Y-256 · The website shows the release it was built from and runs the current SDK

- **Area** docs · **Owner** yuva-docs · **Priority** P1 · **Size** S · **Depends on** –
- **Why** site/src/lib/routes.ts:141 hardcodes VERSION = "0.5.0" (footer, docs badge, softwareVersion, release link)
  while openapi info.version is 0.8.0. Missed by the seed: site/package.json:54 pins useyuva 0.0.26, so the
  shadcn previews run a client from 0.0.x against components built from current source.
- **Acceptance**
  - site/scripts/version.ts writes the git-ignored site/src/lib/version.gen.ts from openapi/openapi.yaml
    info.version before dev, i18n and build; routes.ts re-exports it
  - Changing info.version and rebuilding changes footer, badge, softwareVersion and release link with no
    edit in site/src
  - site depends on file:../sdk/js, built first; .github/workflows/site.yml paths and the site filter in
    ci.yml include sdk/js/
  - The site check passes (bun run format:check, lint, i18n, build, links)

### Y-257 · The install guide installs the current release and a Helm user can upgrade, roll back, back up and restore

- **Area** docs · **Owner** yuva-docs · **Priority** P1 · **Size** M · **Depends on** –
- **Why** docs/install.md:37,81,180,278, docs/email.md:106, docs/mobile.md:35, README.md:102,
  deploy/helm/yuva/README.md:52,91 and the tr and de copies pin 0.5.0 (release is 0.8.0).
  docs/analytics-apps.md:25,106 and copies pin 0.0.1. docs/operations.md:105-155 covers upgrade, backup and
  restore only for Compose.
- **Acceptance**
  - Every install snippet in README.md, the chart README and
    docs/{,tr,de}/{install,email,mobile,analytics-apps}.md names openapi info.version
  - docs/operations.md, docs/tr/operations.md and docs/de/operations.md have a Kubernetes (Helm) part:
    upgrade with the migrate init container and rollout status; rollback by restoring the pre-upgrade dump
    (helm rollback does not undo migrations); pg_dump from a temporary postgres:18 pod reading
    YUVA_DATABASE_URL from the Secret; attachment archive of claim <fullname>-attachments from a pod on the
    same node; restore with scale to 0 and /readyz; the S3 case; the master key kept apart
  - Commands are written for release name yuva and match values.yaml and the templates
  - Links resolve and the site check passes

### Y-258 · SDK READMEs describe both ways to send the reply push

- **Area** sdk · **Owner** yuva-mobile · **Priority** P3 · **Size** S · **Depends on** –
- **Why** sdk/swift/README.md:18 and sdk/kotlin/README.md:24 say 'Push stays with your app' although setPushToken
  exists (Yuva.swift:16, YuvaClient.kt:169) and Yuva can send the push itself.
- **Acceptance**
  - Both READMEs describe setPushToken with APNs or FCM keys on the app channel, and the message.created
    webhook with data.contact.online false as the alternative
  - Snippets match the public API as it is; no SDK code changes
  - They agree with docs/mobile.md 'Push sent by Yuva'

### Y-259 · Every roadmap and spec status line names its release, and the roadmap has M48

- **Area** docs · **Owner** yuva-docs · **Priority** P3 · **Size** S · **Depends on** –
- **Why** docs/roadmap.md:181-182 says M13.8 planned and M13.9 in progress (migration 00141 exists); :801, :816,
  :852 say built, not released. docs/specs new-panel.md, one-inbox.md (in progress), triggered-emails.md,
  conversation-designs.md, panel-redesign.md (planned) and hamur.md are stale too.
- **Acceptance**
  - M13.8 and M13.9 name v0.3.0; M44, M45, M46 name v0.6.0
  - Status lines of new-panel, one-inbox, hamur, hamur-panel, panel-redesign, conversation-designs,
    triggered-emails, app-updates and the M46 block of panel-api-broadcasts name the release found with git
    tag --contains
  - No shipped code reads planned or in progress
  - docs/roadmap.md has an M48 section with the Accept lines of docs/specs/m48-fixes.md §14

### Y-260 · Every API and mail Accept line of M44 to M46, M13.8 and M13.9 has a result from a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P1 · **Size** L · **Depends on** –
- **Why** docs/roadmap.md:801, :816, :852 read built, not released with no verification recorded; a milestone is
  done only when its Accept items are shown on a running instance.
- **Acceptance**
  - Server built from main with Postgres and Mailpit; throwaway workspaces, deleted afterwards; mail only to
    Mailpit
  - one-inbox.md §7, M45.7 to M45.28, the M45 feed line, M46.1 to M46.8, M13.8 and M13.9 each reported pass,
    fail or not proven (needs what) with request and answer or message id
  - Permission lines are run as owner, admin, one-inbox agent, API key with and without inbox limit, OAuth
    token, MCP and a second workspace (404 not_found)
  - A second owner or admin approves a broadcast and that schedules it; the requester, keys, tokens and MCP
    cannot answer; with the policy on nobody schedules alone
  - A 05:00-12:00 Europe/Berlin window with per_day 100 sends nothing outside it; a multilingual design
    reaches contacts in their own language
  - The result table is handed to the orchestrator for #260; each fail is filed as an issue with steps,
    expected and got, and fixed with a test before M48 closes
- **Decision** Fixes are separate issues and pull requests, not part of this pass. Confirm or revert.

### Y-261 · Delivery, own domains, Slack, mobile push and Zendesk Guide import are proven against the real services

- **Area** verify · **Owner** project owner · **Priority** P2 · **Size** M · **Depends on** –
- **Why** docs/roadmap.md M29, M30 and M32 were proven only against fakes; real DNS, delivery, Slack, devices and
  Zendesk were never run.
- **Acceptance**
  - A hosted reply passes SPF, DKIM and DMARC at the probe
  - A help center answers on a verified real domain over HTTPS
  - A message appears in a real Slack workspace and a thread reply becomes a note
  - Swift and Kotlin samples receive a reply push while closed on physical devices
  - A real Zendesk Guide imports as drafts with images
  - Each proven line is recorded next to M29, M30 or M32 in docs/roadmap.md; no key, address or ticket data
    enters the repository
- **Decision** Lines without the owner's accounts are recorded as not proven and do not hold the rest of M48. Confirm or
  revert.

### Y-273 · CI proves the guide's Kubernetes backup and restore on kind

- **Area** release · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-257
- **Why** The helm job in .github/workflows/ci.yml installs the chart and checks /readyz only; no backup or restore
  command for the chart has ever run.
- **Acceptance**
  - deploy/helm/yuva/ci/backup-restore.sh holds the guide's commands: create a marker row and a marker file,
    back up, delete both, restore, assert both and /readyz 200
  - The CI helm job runs it after install and fails when a step fails
  - A command that needed changing is changed in docs/operations.md in en, tr and de in the same pull
    request

### Y-274 · A version left stale anywhere fails CI, and SECURITY.md supports the current release

- **Area** release · **Owner** orchestrator · **Priority** P2 · **Size** S · **Depends on** Y-256, Y-257
- **Why** release.yml checks only contract, SDKs, manifests and chart, at tag time; docs stayed on 0.5.0 for three
  releases and analytics-apps.md on 0.0.1. SECURITY.md:7-13 says only 0.1.x gets security fixes while 0.8.0
  is current.
- **Acceptance**
  - .github/scripts/version-check.sh [version] checks release.yml's file list plus image tags, 'charts/yuva
    --version', 'VERSION=', 'productdevbook:yuva:v', 'productdevbook:yuva-analytics:v' and Swift 'exact:
    "X"' in README.md, docs/ (not docs/specs) and deploy/helm/yuva/README.md
  - Failure prints '<file>:<line>: version is <found>, expected <version>' and exits 1; blog posts,
    CHANGELOG.md and the sdk_version example in headless.md are not checked
  - A CI job 'versions' runs it on every pull request; release.yml calls it instead of its inline list
  - It is shown to fail on a deliberately stale line
  - SECURITY.md says only the latest release gets security fixes, with no version number
- **Decision** Support policy is 'latest release only', as today's intent for 0.1.x. Confirm or revert.

### Y-275 · The App updates Accept lines are proven on a server and both sample apps

- **Area** verify · **Owner** yuva-verifier · **Priority** P2 · **Size** M · **Depends on** –
- **Why** docs/roadmap.md M47 reads done in v0.8.0 with no 'verified on' note, unlike earlier milestones, and it can
  lock users out of a host app.
- **Acceptance**
  - A channel predating the migration answers prompt true with no minimum
  - A real App Store link shows its version; a wrong link says why and stores none; a minimum above the
    store version is refused
  - On an iOS simulator and an Android emulator an older build shows the soft prompt once per version, a
    build below the minimum is blocked, and with the server unreachable the app opens normally
  - Agent and second-workspace callers cannot change the settings; the change is in the audit log
  - M47 in docs/roadmap.md says 'verified on <date>' or the failures are filed

## M49 — Support workflow

A support team misses nothing and routes work faster: priority, follow, snooze return, delivery failures,
numbers, split, transcripts, holidays and export. Design: `docs/specs/m49-support-workflow.md`.

### Y-262 · Owners and admins are told when a webhook endpoint is disabled or an e-mail channel keeps failing

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** Disabling an endpoint only records a reason (api/internal/api/webhooks.go:1033); channels have no failing
  state or last error.
- **Acceptance**
  - Channel.sending {state, failing_since, last_error, last_error_at}; failing after 3 consecutive account
    failures over at least 15 minutes (recipient refusals do not count); cleared by a successful send or an
    SMTP change; inbox.updated on change
  - One server-mailer message per incident to owners and admins (personal mailbox: owner only) in their
    language with a link; the same for an auto-disabled endpoint; audit webhook.disabled by system with host
    and reason
  - Without a server mailer the state still shows; other workspaces and agents without access never see it
  - api/internal/api/channel_health_test.go
  - docs/email.md and docs/webhooks.md in en, tr, de and docs/architecture.md in the same PR

### Y-263 · The API filters and sorts conversations by priority

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** –
- **Why** conversationFilter has no priority parameter and allows only last_activity, sla_due and waiting
  (api/internal/api/conversations.go:528-566).
- **Acceptance**
  - priority (repeated or comma separated) on GET /v1/conversations and /v1/conversations/counts; 400
    validation_failed "priority must be low, normal, high or urgent"; saved views and their counts take it
  - sort=priority: urgent, high, normal, low, then last_activity_at and id descending, with its own stable
    cursor; error text "sort must be last_activity, sla_due, waiting or priority"; refused with
    scheduled=mine
  - MCP search_conversations takes priority and sort=priority
  - api/internal/api/priority_test.go: filter, paging across equal priorities, counts, saved view, inbox
    access
  - docs/architecture.md in the same PR; guides in en, tr, de come with Y-291

### Y-264 · The responsible member is notified when a snooze ends and the conversation is marked returned

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** –
- **Why** WakeSnoozedIn only reopens (api/internal/api/sla.go:928); no notification or feed kind exists for it and
  the snoozer is not stored.
- **Acceptance**
  - Every snooze path stores snoozed_by_member_id; wake sets snooze_returned_at and MessageEvent.reason
    snooze_ended, marks unread for the assignee else the snoozer (with access), writes one snooze_returned
    feed item and one push
  - snooze_returned in NotificationEvents, its update and the push enum; push on, e-mail off by default;
    per-inbox override, quiet hours and pause apply
  - A customer reply reopening a snoozed conversation sends no snooze_returned; snooze_returned_at clears on
    the next status change or sent reply
  - Migration extends member_feed_event_check with all five new events: snooze_returned, followed_activity,
    reply_failed, assigned_to_my_team, rated_bad
  - The new enum value gets its label in all 47 panel catalogs and the panel CI commands pass
  - api/internal/api/snooze_return_test.go: assignee, unassigned snoozer, rule or key snooze, lost access,
    setting off, customer reply
  - docs/architecture.md (Member notifications) in the same PR; guides in en, tr, de come with Y-291

### Y-265 · Members follow conversations through the API and are notified of activity

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-264
- **Why** Member conversations have no follow (only reader discussions do); notification kinds cover only assignee,
  unassigned and mention (api/internal/api/notifications.go:321).
- **Acceptance**
  - PUT and DELETE /v1/conversations/{id}/follow answer 204, idempotent; member session or OAuth token with
    conversations:read (accessMemberOrKey with an operationScopes entry); API key 403
    member_session_required from the handler; no access or other workspace 404 not_found
  - Conversation.follower_ids (required array) in every payload; GET /v1/conversations?following=true|false
    for sessions and tokens, a key gets 400 "following needs a member session"
  - NotificationSettings.follow_on_reply and follow_on_mention, default false, on PATCH /v1/me/notifications
  - followed_activity (push on, e-mail off) for contact messages, others' replies and notes; one kind per
    member per message; at most one unread feed item per conversation
  - Revoking access, moving a conversation and removing a member delete follows in the same transaction;
    merge unions them
  - api/internal/api/follow_test.go covers each bullet including an OAuth token; docs/architecture.md in the
    same PR; guides in en, tr, de come with Y-291
  - The new enum value gets its label in all 47 panel catalogs
- **Decision** Both auto-follow settings are off by default and nobody adds another member as follower. Confirm or
  revert.

### Y-266 · A reply that fails or bounces reaches its author and sends message.failed

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-264
- **Why** setDeliveryTx emits only message.updated (api/internal/api/outbound.go:811) and notifiable() looks only at
  message.created (notifications.go:267).
- **Acceptance**
  - reply_failed (push and e-mail on) to the author, else assignee, else team, else inbox members; one feed
    item and push per message, the url carrying message_id
  - A permanent SMTP error, the last failed attempt, an SES bounce and a DSN each notify once; retries in
    progress notify nobody; a later sent state deletes the item
  - Webhook message.failed {conversation_id, message_id, reason: smtp|bounce, error, message} for every
    outgoing message or forward that turns failed; sdk/go/webhook has the type; the panel webhook event
    picker lists it
  - The new enum values get their labels in all 47 panel catalogs
  - api/internal/api/reply_failed_test.go: SMTP, SES, DSN, retry success, system message, limited inbox
  - docs/webhooks.md in en, tr, de and docs/architecture.md in the same PR

### Y-267 · Conversations have a short number that the API searches and reply variables quote

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** –
- **Why** Conversation has only a UUID (openapi/openapi.yaml:29183); no number column in
  api/internal/store/migrations.
- **Acceptance**
  - Conversation.number and ConversationSummary.number (integer, required) in reads, list items, feed,
    realtime and webhook payloads; not on /client/v1
  - Migration: conversation_counters(workspace_id PK, last_number), conversations.number NOT NULL unique per
    workspace, BEFORE INSERT trigger, backfill in (created_at, id) order, conversation_redirects.from_number
  - GET /v1/conversations?number=1234 and q="#1234" return the conversation or its merge target; invisible
    or other workspace gives an empty list
  - {{conversation.number}} works in canned replies, macro bodies and rule replies, is listed by GET
    /v1/canned-replies/variables and is empty with no conversation; MCP search_conversations takes number
  - api/internal/api/conversation_numbers_test.go: no duplicates under concurrent creation on every creation
    path, backfill order, merge redirect, other workspace
  - docs/architecture.md and docs/roadmap.md M49 line in the same PR; guides in en, tr, de come with
    Y-291
- **Decision** Numbers are not exposed to the widget or client API because they reveal volume. Confirm or revert.

### Y-268 · Bulk change sets priority and team

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** –
- **Why** BulkUpdateConversations accepts neither (api/internal/api/conversation_actions.go:50-53), although the
  single change takes both.
- **Acceptance**
  - ConversationBulkUpdate.priority and team_id (uuid or null); each id goes through
    changeConversationBySender with events, SLA re-evaluation and automation
  - 400 validation_failed "priority must be low, normal, high or urgent" and "team_id must be a team of the
    workspace"; a team without the inbox is that id in failed with 422 team_access; the "name at least one
    change" message lists priority and team_id
  - MCP bulk_update takes priority, team_id and remove_team
  - api/internal/api/bulk_test.go: success, per-item failure, limited key, other workspace
  - docs/architecture.md drops "bulk update takes no team_id" in the same PR; guides in en, tr, de come with
    Y-291

### Y-269 · Automation rules can test the contact e-mail address or domain

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** –
- **Why** The only sender condition is from, for mail_received (openapi/openapi.yaml:35528).
- **Acceptance**
  - contact_email with contains, not_contains, equals (address, or `@domain`/domain exact without
    subdomains) over any of the contact's addresses, case-insensitive, on all support triggers and the
    preview
  - mail_received answers 400 validation_failed "contact_email is not for mail_received; use from"; value 3
    to 200 characters
  - The new enum value gets its label in all 47 panel catalogs
  - api/internal/api/automation_test.go
  - docs/automation.md in en, tr, de and docs/architecture.md in the same PR
- **Decision** SLA policy conditions stay without e-mail; a rule sets a priority or label they match. Confirm or revert.

### Y-270 · SLA warnings and breaches on unassigned conversations reach chosen members or the inbox

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** –
- **Why** slaRecipients returns nobody with no assignee and no team (api/internal/api/sla_notify.go:46).
- **Acceptance**
  - SlaPolicy.notify_member_ids (max 50); 400 validation_failed "notify_member_ids must be members of the
    workspace"; removed members are stripped
  - With no assignee and no team member: the policy list (with access), else members with a grant on the
    inbox, else owners and admins; away skipped, paused not pushed, once per target
  - api/internal/api/sla_notify_test.go
  - docs/sla.md in en, tr, de and docs/architecture.md in the same PR
- **Decision** Default recipients are the inbox's grant holders. Confirm or revert.

### Y-271 · Inboxes have closed days that SLA, availability and assignment respect

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** BusinessHours is only weekly intervals (openapi/openapi.yaml:26889); inboxOpen (presence.go:29) and
  businessClock (sla_clock.go:39) know no dates; an hours change does not recompute running targets
  (inboxes.go:632).
- **Acceptance**
  - BusinessHours.closures [{from,to,yearly,name}] max 100; absent keeps, [] clears; 400 validation_failed
    "closures[i].to must not be before from", "a closure spans at most 366 days", "a yearly closure spans at
    most 31 days"
  - Closed days apply in the inbox time zone, also with enabled false, to open_now, presence,
    auto-assignment, the business_hours condition and SLA; the client payload omits name
  - Changing hours, time zone or closures recomputes running targets and re-queues sla_check; met and
    breached stay
  - api/internal/api/closures_test.go: yearly, 29 February, DST, recompute, write from an older client
  - docs/sla.md in en, tr, de and docs/architecture.md (holiday calendars leave the Left out list) in the
    same PR
- **Decision** Closed days are typed dates, not a public-holiday database. Confirm or revert.

### Y-272 · Saved replies and macros carry files that are copied into sent messages

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** canned_replies and macros hold text and actions only (openapi/openapi.yaml:32613;
  api/internal/api/labels.go:223).
- **Acceptance**
  - CannedReply.files and Macro.files; POST, GET and DELETE under /v1/canned-replies/{id}/files and
    /v1/macros/{id}/files; permission as editing the object; drafts-only grant refused
  - At most 10: 400 validation_failed "a saved reply holds at most 10 files"; 413 attachment_too_large; 415
    attachment_type_not_allowed
  - MessageCreate.saved_file_ids copies the bytes, then channel limits apply; 422 saved_file_gone "a saved
    file no longer exists; remove it and add it again"
  - Rule replies include the files; a file change updates saved_by; deleting the reply removes its files
    through storage_delete and sent copies stay
  - api/internal/api/saved_files_test.go
  - docs/architecture.md in the same PR; guides in en, tr, de come with Y-291

### Y-276 · A conversation given to a team with no assignee notifies the team

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-264
- **Why** classify reads only ev.AssigneeId (api/internal/api/notifications.go:321-358) and recordChanges writes no
  timeline event for a team change (conversations.go:368), so assigning to a team tells nobody.
- **Acceptance**
  - MessageEvent team_assigned {team_id, previous_team_id} is written on every team change and shown in the
    panel timeline
  - assigned_to_my_team (push on, e-mail off) plus a feed item to team members with access except the actor,
    only while there is no assignee (none when auto-assignment picks one first)
  - Later contact messages in an unassigned team conversation reach that team only; a team with no member
    with access falls back to everyone
  - The new enum values get their labels in all 47 panel catalogs
  - api/internal/api/team_notify_test.go: manual, rule, bulk, auto-assign, empty team, away member
  - docs/architecture.md (Member notifications, with the reason) in the same PR; guides in en, tr, de come
    with Y-291
- **Decision** Messages in unassigned team conversations go to the team instead of every member with access. Confirm or
  revert.

### Y-277 · A bad rating notifies the person who handled the conversation

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** Y-264
- **Why** rate() emits conversation.updated and a timeline event that notifiable() ignores
  (api/internal/api/ratings.go:51-57), so a bad rating is seen only by chance.
- **Acceptance**
  - rated_bad (push and e-mail on) plus a feed item to the assignee, else the last member who replied;
    nobody if neither has access; good ratings notify nobody
  - A second rating of the same close replaces the unread item
  - The new enum value gets its label in all 47 panel catalogs
  - api/internal/api/rating_notify_test.go
  - docs/architecture.md (Satisfaction ratings) in the same PR; guides in en, tr, de come with Y-291

### Y-278 · A customer message can be split into a new conversation through the API

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** Y-267
- **Why** Merge exists (api/internal/api/conversation_merge.go:32) with no inverse; FindConversationByHeaders takes
  the newest match (api/internal/store/queries/email.sql:95-101).
- **Acceptance**
  - POST /v1/conversations/{id}/split {message_id, include_later, subject} answers 201; conversations:write
    and write access; Idempotency-Key works
  - 400 "message_id must be a message of this conversation"; 422 split_not_from_contact "choose a message
    the customer wrote"; 409 split_nothing_left "the conversation would be left empty; choose a later
    message"; 409 not_splittable "feedback, spam, trashed and unsent conversations cannot be split"
  - Moves messages, attachments and e-mail records as specified; split_from_id and split_at; split_from and
    split_to events; audit conversation.split
  - ClientConversation.split_at on both the original and the new conversation
  - The new conversation's conversation.created carries split_from_id and is skipped by automation,
    auto-assignment and notifications; webhooks receive it; no auto-reply or greeting
  - A reply to the moved e-mail lands in the new conversation (In-Reply-To preferred); SLA of both is
    re-evaluated and no target of the new one starts before split_at
  - api/internal/api/split_test.go
  - docs/architecture.md in the same PR; guides in en, tr, de come with Y-291
  - New enum values get their labels in all 47 panel catalogs
- **Decision** A split runs no rules or auto-assignment and its SLA starts at the split. Confirm or revert.

### Y-279 · A chat transcript can be e-mailed by a member or requested by the visitor

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-267
- **Why** No transcript route exists; panel print is for the member only and continuity mails only unread replies
  (api/internal/api/continuity.go:77).
- **Acceptance**
  - POST /v1/conversations/{id}/transcript {to?} answers 202; messages:write and mayDeliver (403
    bot_sending_disabled)
  - POST /client/v1/conversations/{conversationId}/transcript {email?}: 202 state sent to a verified
    address, else confirm_email and sent on confirmation; ClientInbox.chat.transcript; off gives 403
    forbidden "transcripts are off"
  - Chat channel setting transcript defaults true, keeps its stored value when absent on PATCH, and MCP
    create_chat_channel and update_chat_channel take it
  - 409 no_email_channel "the inbox has no e-mail channel that can send", no_contact_address "the contact
    has no e-mail address", suppressed, transcript_empty "there is nothing to send yet"; 400 "to must be one
    of the contact's addresses"; 429 rate_limited with Retry-After (member 3 per hour per conversation;
    visitor 3 per conversation and 5 per contact a day)
  - Only public messages, latest 200, in the contact's language; Auto-Submitted and the Reply-To token;
    timeline transcript_sent; audit conversation.transcript_sent without address
  - api/internal/api/transcript_test.go: notes never included, suppression, unverified address, another
    contact's conversation, keep-on-absent
  - docs/email.md and docs/widget.md in en, tr, de and docs/architecture.md in the same PR
  - New enum values get their labels in all 47 panel catalogs
- **Decision** Mobile SDKs get no transcript and visitors receive only at verified addresses. Confirm or revert.

### Y-280 · Owners and admins export conversations with their messages as a ZIP

- **Area** api · **Owner** yuva-api · **Priority** P3 · **Size** L · **Depends on** Y-267
- **Why** Only audit, consent, report and analytics exports exist; there is no conversation export route.
- **Acceptance**
  - POST and GET /v1/conversation-exports, GET and DELETE /v1/conversation-exports/{exportId}, GET
    .../download (workspace query parameter allowed); filters inbox_id, contact_id, since, until; format
    json|csv; include_notes default false
  - Owners, admins and keys or tokens with conversations:export (never implied; limited keys only their
    inboxes); agents 403 forbidden; the scope is in allScopes and managerScopes and is not offered to an
    OAuth request that names no scope
  - 400 "format must be json or csv", "since must be before until"; 404 not_found; 429 rate_limited "this
    workspace already runs an export; wait for it to finish"; 409 export_not_ready; after 7 days 404
  - CSV cells through csvCell; attachments as references; spam, trash, personal mailboxes and redacted
    content left out
  - Audit conversation_export.created, .downloaded, .deleted; files deleted by clean-up and workspace
    deletion; deleting a contact, deleting a conversation for good or redacting a message deletes the
    workspace's export files and rows, and a running export restarts its read
  - api/internal/api/conversation_export_test.go
  - docs/architecture.md in the same PR; guides in en, tr, de come with Y-291
- **Decision** This bulk export stays separate from M52's per-person archive, has no MCP tool and leaves personal
  mailboxes out; any deletion or redaction discards existing export files. Confirm or revert.

### Y-281 · The panel filters, sorts and bulk-changes by priority and team

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-263, Y-268
- **Why** panel/src/features/inbox/filters has no priority filter and the bulk bar has no Priority or Team.
- **Acceptance**
  - Filter menu (multi-select) and sort by priority survive in the address and in saved views;
    filtered-empty state
  - Bulk bar offers Priority and Team (with "No team"); failures are listed and team_access reads "This team
    has no access to the inbox"
  - Works at 390px and by keyboard
  - panel/test covers the address round trip
  - Strings in all 47 panel catalogs; guide text in Y-291

### Y-282 · The panel shows conversation numbers and opens #1234

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** S · **Depends on** Y-267
- **Why** Rows and header show no reference a colleague can quote (panel/src/features/inbox/ConversationRow.tsx).
- **Acceptance**
  - #number on list rows, header and print view, also at 390px
  - Search and command menu open #1234, also a merged number; "No conversation #1234" otherwise
  - The saved reply editor offers the variable
  - Strings in all 47 panel catalogs; guide text in Y-291

### Y-283 · The panel offers follow, the returned-from-snooze mark and the new notification settings

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-264, Y-265, Y-266, Y-276, Y-277
- **Why** There is no follow action or returned mark, and the five new kinds need settings, feed sentences and icons
  (panel/src/features/notifications/feedText.ts:25-60).
- **Acceptance**
  - Follow and Following in the action menu and palette; followers listed in details; a failed toggle
    reverts and says why
  - "Back from snooze" on row and header while snooze_returned_at is set
  - Notification settings list the five kinds with per-inbox override and the two follow switches
  - Feed items open the conversation (reply_failed at the message); works at 390px
  - Strings in all 47 panel catalogs; guide text in Y-291

### Y-284 · The rule editor offers contact e-mail and SLA policies choose who hears about unassigned targets

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-269, Y-270
- **Why** ConditionRow has no contact e-mail condition and PolicyPage has no recipients.
- **Acceptance**
  - Contact e-mail condition with its operators and the server error inline; the preview counts it
  - "Notify when unassigned" member picker on the SLA policy, empty meaning everyone with access to the
    inbox
  - Works at 390px
  - Strings in all 47 panel catalogs; guide text is in docs/sla.md and docs/automation.md from the API items

### Y-285 · The panel edits closed days next to business hours

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-271
- **Why** HoursTab edits only weekly intervals (panel/src/features/settings/products/HoursTab.tsx).
- **Acceptance**
  - "Closed days": add, edit and delete a day or range, yearly switch, name; empty state "No closed days";
    server errors inline; edit-in-place pattern; works at 390px
  - Strings in all 47 panel catalogs; guide text is in docs/sla.md from Y-271

### Y-286 · Saved replies and macros take files and the composer inserts them

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-272
- **Why** The saved reply and macro editors and the composer handle no saved files.
- **Acceptance**
  - Upload with progress, remove, and the count, size and type errors on both editors
  - Choosing a reply or macro adds removable chips; send passes saved_file_ids; saved_file_gone marks the
    file
  - Works at 390px
  - Strings in all 47 panel catalogs

### Y-287 · Members split a conversation and e-mail a transcript from the panel

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-278, Y-279
- **Why** The conversation menus have neither action (panel/src/features/conversation/useActions.ts).
- **Acceptance**
  - "Split from here" on customer messages: dialog with this or this-and-later and a subject, errors inline,
    opens the new conversation; timeline lines link both ways
  - "E-mail transcript" picks a contact address; disabled with the reason when there is no address or
    channel; 429 and suppressed messages shown
  - Transcript switch in the chat channel settings
  - Dialogs work at 390px
  - Strings in all 47 panel catalogs; guide text in Y-291

### Y-288 · The panel shows that a channel stopped sending

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-262
- **Why** channelState.ts has no state for failing SMTP (panel/src/features/settings/products/channelState.ts).
- **Acceptance**
  - Channel list and page show "Sending fails since …" with the last error and time, gone after recovery,
    readable at 390px
  - A disabled webhook endpoint keeps showing why
  - Strings in all 47 panel catalogs; guide text is in docs/email.md from Y-262

### Y-289 · Workspace settings has an export conversations page

- **Area** web · **Owner** yuva-panel · **Priority** P3 · **Size** M · **Depends on** Y-280
- **Why** The panel has no way to take conversations out.
- **Acceptance**
  - Owners and admins: form (inbox, contact, dates, format, notes), list with state, download, delete;
    hidden from agents; scope conversations:export selectable for API keys
  - States: loading, none, load error with retry, running (polled), failed with reason; the 429 message is
    shown
  - Works at 390px
  - Strings in all 47 panel catalogs; guide text in Y-291

### Y-290 · The chat widget e-mails the visitor the conversation and reloads after a split

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** M · **Depends on** Y-279, Y-278
- **Why** sdk/js has no transcript action, and after a split the moved messages would stay on screen.
- **Acceptance**
  - Menu item when chat.transcript; states: address form, "Sent to …", "Check your e-mail to confirm", "Try
    again later", "This address cannot receive mail"
  - Headless chat.sendTranscript(conversationId, email?)
  - A changed split_at reloads the conversation's messages
  - Lingui catalogs compile for every widget language; sdk/js tests; bun run check && bun run build pass
  - docs/widget.md and docs/headless.md in en, tr, de

### Y-291 · A support workflow guide in three languages covers the M49 features

- **Area** docs · **Owner** yuva-docs · **Priority** P2 · **Size** S · **Depends on** Y-281, Y-282, Y-283, Y-287, Y-289
- **Why** No guide explains priority, numbers, snooze return, follow, notifications, split, transcript or export.
- **Acceptance**
  - docs/support-workflow.md, docs/tr/support-workflow.md and docs/de/support-workflow.md, linked from the
    docs index and the site
  - Every documented endpoint exists in openapi/; links resolve; the site checks pass

### Y-292 · The support workflow additions work on a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P1 · **Size** M · **Depends on** Y-267, Y-263, Y-268, Y-264, Y-265, Y-266, Y-276, Y-277, Y-270, Y-269, Y-271, Y-272, Y-278, Y-279, Y-262, Y-280, Y-281, Y-282, Y-283, Y-284, Y-285, Y-286, Y-287, Y-288, Y-289, Y-290, Y-291
- **Why** A milestone is done when its acceptance is shown on a running instance, not when the code exists
  (docs/roadmap.md).
- **Acceptance**
  - Every acceptance line of the M49 items is reported pass or fail with evidence, in a throwaway workspace
    deleted afterwards
  - An owner, an agent, an API key, an OAuth token and a member of another workspace are each tried on every
    new endpoint
  - Mail goes only to Mailpit or simulator addresses
  - The new screens are checked at 390px and desktop, light and dark, without console errors
  - Each failure is filed as its own issue

## M50 — Live chat

The web widget does what teams expect from a live chat: visitors notice replies, leave their details, get
proactive messages and find help while typing. Design: `docs/specs/m50-live-chat.md`.

### Y-293 · Keyboard and screen reader users keep focus inside the chat widget when it opens and changes screens

- **Area** sdk · **Owner** yuva-widget · **Priority** P1 · **Size** S · **Depends on** –
- **Why** sdk/js/src/panel/chat.ts opened() and #go() focus only the thread textarea; Home and list replace the body
  and drop focus (also on every realtime re-render). element.ts appends the panel before the launcher,
  handles Escape only on the panel, and keeps aria-modal=false when full screen.
- **Acceptance**
  - DOM order is launcher then panel
  - Opening by launcher or method moves focus into the panel on every screen; changing screen focuses the
    heading (tabindex=-1) or first control, including app sub-screens
  - A realtime re-render of Home, list or thread keeps focus on the same control
  - Escape closes the launcher panel also with focus on the launcher and returns focus there; an inner
    control that uses Escape wins
  - At 480px and narrower the open panel has aria-modal=true and Tab stays inside
  - No focus is taken on page load (embedded, open attribute)
  - sdk/js/test/yuva-chat.test.ts covers each point; sdk/js check and build pass

### Y-294 · The chat stays open with the typed text when the visitor moves to another page

- **Area** sdk · **Owner** yuva-widget · **Priority** P1 · **Size** S · **Depends on** Y-293
- **Why** StoredState (sdk/js/src/types.ts) holds no open state, view or draft; panel/chat.ts #start always sets
  view to home (`this.#view ??= {kind:"home"}`) and the draft lives only in the textarea, so a full page
  load closes the chat and loses the text.
- **Acceptance**
  - sessionStorage key yuva:<channel>:tab {sub, open, view, drafts} restores open state, view and the
    thread's draft after a reload
  - A missing conversation or app restores to Home; nothing takes focus
  - Cleared by signOut(), identity change or another identity subject; without storage nothing is restored
  - Embedded layout restores view and draft
  - Tests in sdk/js/test/yuva-chat.test.ts; new key listed in the docs item
- **Decision** Drafts are kept per tab in sessionStorage. Confirm or revert.

### Y-295 · Chat channels carry reply preview and reply sound settings

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** S · **Depends on** –
- **Why** ChatChannel (openapi.yaml ~36530) has no notification setting, so a site owner cannot turn a preview or
  sound off.
- **Acceptance**
  - reply_preview (default true) and reply_sound (default false) on ChatChannel, ChatChannelInput,
    ClientChatSettings; migration: chat reply notifications
  - Absent on PATCH keeps the stored value (chatChannelParams); MCP create_chat_channel and
    update_chat_channel accept them and keep them when absent
  - Owners, admins, keys and OAuth with inboxes:manage write; agents 403 forbidden; another workspace 404
  - A change reaches open widgets by inbox.updated
  - api/internal/api/chat_test.go covers defaults, keep-on-absent and the frame; openapi lint and api checks
    pass
- **Decision** Preview on and sound off by default, so existing sites do not start making noise. Confirm or revert.

### Y-296 · Visitors notice a new reply while the chat is closed or the tab is in the background

- **Area** sdk · **Owner** yuva-widget · **Priority** P1 · **Size** M · **Depends on** Y-295
- **Why** element.ts signals only the badge and yuva-unread; no preview, title change or sound exists in sdk/js/src;
  chat.ts #announce fills a live region inside the closed panel.
- **Acceptance**
  - Closed launcher panel: a preview bubble (author else inbox name, two lines, 'Attachment' without text)
    opens that conversation, is dismissible, keyboard reachable before the launcher, announced politely,
    never takes focus; newest only; hidden when read, dismissed or removed, also from other tabs
  - After a page load one unread conversation not yet previewed or dismissed shows it
  - Title becomes '(n) <title>' while hidden with unread and is restored; a title set by the page meanwhile
    is kept
  - With reply_sound a generated tone plays only after a pointer or key event, once per message across tabs;
    Home header mute toggle with aria-pressed, remembered
  - Bubble loads on first use; yuva.js grows at most 3 KB gzip
  - Strings in all widget catalogs; tests in sdk/js/test/yuva-chat.test.ts
- **Decision** No browser Notification permission is asked. Confirm or revert.

### Y-297 · A chat channel can ask for name and e-mail and a visitor can set them

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** –
- **Why** /client/v1/contact/email is the only client contact write and answers 403 unless ask_email_offline
  (client_session.go SetClientContactEmail); no client call sets a name; no pre-chat setting exists.
- **Acceptance**
  - pre_chat {name, email: off|optional|required, timing: before_first_message|after_first_message} on
    ChatChannel(+Input) and ClientChatSettings (absent when both off); absent on PATCH keeps
  - 400 validation_failed: 'chat.pre_chat.name must be off, optional or required', same for email,
    'chat.pre_chat.timing must be before_first_message or after_first_message'
  - PUT /client/v1/contact {name?, email?} -> 200 ClientContact; 400 'give name or email', 'name must be 1
    to 200 characters', 'email is not a valid address'; 403 forbidden 'this channel does not ask for a
    name', 'this channel does not ask for an e-mail address', 'a signed-in contact is named by the identity
    token'; widget write rate limits; one transaction
  - PUT /client/v1/contact/email also allowed when pre_chat.email is not off
  - contacts.typed_name (migration: contact typed name): name is set only when empty or equal to typed_name;
    line breaks become spaces; contact.updated realtime and webhook; confirmation mail and its limits
    unchanged and never quoting the name
  - MCP create/update chat channel take pre_chat
  - api/internal/api/chat_test.go covers each error, permissions, identified contacts and no overwrite;
    docs/architecture.md updated
- **Decision** Required fields are enforced by the widget only; the server does not refuse messages, so older clients
  keep working. Confirm or revert.

### Y-298 · The widget asks anonymous visitors for their name and e-mail

- **Area** sdk · **Owner** yuva-widget · **Priority** P1 · **Size** M · **Depends on** Y-297
- **Why** panel/chat.ts #emailMode asks for an address only when ask_email_offline and nobody is available, and
  there is no name field.
- **Acceptance**
  - before_first_message: card above the composer, send disabled until required fields are valid, values
    sent by PUT /client/v1/contact just before the first message (no contact for an abandoned form)
  - after_first_message: card under the first message with Save, Skip when nothing is required; a required
    field disables further sending
  - Identified contacts and already known fields are never asked; ask_email_offline does not ask for a known
    address
  - States and texts per 4.4; 403 forbidden drops the card and sends
  - Headless client.updateContact({name?, email?})
  - Settings off behaves as today; strings in all catalogs; tests in yuva-chat.test.ts and client.test.ts

### Y-299 · The widget suggests help articles while the visitor types a first message

- **Area** sdk · **Owner** yuva-widget · **Priority** P1 · **Size** M · **Depends on** –
- **Why** Help search is called only from sdk/js/src/apps/help.ts; the composer in panel/chat.ts reacts to typing
  only with autosize, send state and typing events.
- **Acceptance**
  - New conversation with inbox.help, 12+ characters, 600ms pause: GET help/search with q (first 200
    characters), locale, limit=3, without final
  - Up to 3 titles above the composer, dismissible for this conversation
  - Opening shows the article in the panel; Back returns to the composer with the text; help_article_id is
    sent
  - Nothing for existing conversations, no help center, no results, errors, 429 or 404 help_off; searching
    creates no session
  - Strings in all catalogs; tests; sdk/js check and build pass
- **Decision** Draft text goes to the help search and is not counted in search reports. Confirm or revert.

### Y-300 · Client inbox settings say when the team is back

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** Y-271
- **Why** ClientInbox sends business_hours, timezone and open_now only; presence.go inboxOpen computes no next
  start, so each client would need its own timezone math.
- **Acceptance**
  - ClientInbox.opens_at (UTC date-time) only when open_now is false and hours are enabled with an interval:
    first start after now in the inbox timezone that is not on a closed day, searched to 8 days past the end
    of the current closure; absent otherwise
  - Present on channel GET, session and inbox.updated
  - api/internal/api/chat_test.go: same day, weekend gap, spring and autumn daylight saving, no intervals, a
    closure longer than 8 days, a yearly closure, hours disabled during a closure
- **Decision** Computed by the server from weekly hours and the M49 closed days. Confirm or revert.

### Y-301 · The widget shows when the team will be back

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** S · **Depends on** Y-300
- **Why** panel/chat.ts #presenceLine shows only "We're away right now" and business_hours is unused in sdk/js/src.
- **Acceptance**
  - Header status and Home show back today/tomorrow/weekday/date at time in the visitor's locale and time
    zone
  - At opens_at the settings are fetched again
  - Without opens_at the current text stays
  - Strings in all catalogs; test with a fixed clock

### Y-302 · Greetings have per-language texts and the client API answers in the visitor's language

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** InboxBranding.greeting and ChatChannel.greeting are single strings (client_session.go clientInbox copies
  them as stored).
- **Acceptance**
  - greeting_translations on InboxBranding, ChatChannel and ChatChannelInput, max 50, 1..500 each; absent
    keeps, {} clears
  - 400 validation_failed: '<field>.greeting_translations has at most 50 languages',
    '<field>.greeting_translations.<tag> must be 1 to 500 characters', '<field>.greeting_translations keys
    must be language tags such as tr or pt-BR', '<field>.greeting is required when greeting_translations is
    set'
  - chat.greeting and branding.greeting on /client/v1 use Accept-Language (tag, parents, else default
    string); channel wins over inbox; maps never sent
  - GET /client/v1/realtime takes locale and inbox.updated uses it
  - MCP create/update chat channel take greeting_translations
  - Tests in chat_test.go for order, fallback, old payloads and no maps on the client API
- **Decision** No English fallback: the default greeting is what an unmatched language sees. Confirm or revert.

### Y-303 · Conversations keep the page of the visitor's latest message

- **Area** api · **Owner** yuva-api · **Priority** P3 · **Size** M · **Depends on** –
- **Why** page_url and page_title are accepted only on ClientConversationCreate; ClientMessageCreate has neither.
- **Acceptance**
  - page_url/page_title on ClientMessageCreate and multipart, same rule as startPage (dropped, never
    refused)
  - Conversation.latest_page {url, title?, seen_at}; migration: conversation latest page; set on start and
    on each kept page; never on /client/v1
  - conversation.updated (realtime and webhook) only when the URL changes
  - Merge keeps the newer; trashed-conversation replacement takes the new page; removed with the
    conversation
  - Tests in chat_test.go; docs/architecture.md updated
- **Decision** Only the last page is kept, no history. Confirm or revert.

### Y-304 · Owners and admins manage proactive messages of a chat channel over the API and MCP

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-302
- **Why** No proactive or page-rule trigger exists in openapi, api/internal or the panel; automation acts only on
  existing conversations.
- **Acceptance**
  - proactive_messages table with workspace_id (migration: proactive messages); GET/POST/PATCH/DELETE
    /v1/channels/{channelId}/proactive-messages and PUT .../order, fields per m50 2.6
  - 400 validation_failed: 'only chat channels have proactive messages', 'name must be 1 to 80 characters',
    'text must be 1 to 500 characters', 'url_patterns must list 1 to 10 paths such as /pricing or
    /billing/*', 'delay_seconds must be 0 to 3600', 'ids must list every proactive message of the channel
    once'; 409 limit_reached 'a chat channel has at most 20 proactive messages'
  - Reads inboxes:read with inbox access; writes owner/admin/key/OAuth with inboxes:manage; agent 403; other
    workspace and personal mailbox non-owner 404
  - Audit channel.proactive_message_created/updated/deleted without the text; client inbox.updated; no
    webhook
  - MCP list/create/update/delete_proactive_message
  - api/internal/api/proactive_test.go covers permissions, limit, order, revision
- **Decision** No view counts, so nothing is sent when a message is shown. Confirm or revert.

### Y-305 · The widget receives proactive messages and a reply records which one started the conversation

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-304
- **Why** ClientChatSettings carries no triggers and ClientConversationCreate cannot name one.
- **Acceptance**
  - ClientChatSettings.proactive_messages [{id, revision, url_patterns, delay_seconds, text}] enabled, by
    position, localized, business_hours_only omitted while closed
  - proactive_message_id on ClientConversationCreate and multipart: kept for an enabled message of the
    session's channel, else dropped silently
  - Kept: a system message with the text precedes the visitor's, not e-mailed, no SLA/report/assignment
    effect; Conversation.proactive_message_id; deleting the setting keeps the message
  - The visitor's first message still notifies as a new live or async conversation, and redacting it clears
    the subject as today: the first-message lookup takes the first contact message
  - The list's conversations count excludes trashed
  - Tests in proactive_test.go
- **Decision** The proactive text is stored as a system message in the conversation. Confirm or revert.

### Y-306 · Visitors see proactive messages that match their page and time on it

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** M · **Depends on** Y-305, Y-296
- **Why** Nothing in sdk/js/src evaluates a URL or a timer for visitors.
- **Acceptance**
  - Shown only with a visible launcher, closed panel, no unread preview, chat allowed for the visitor and no
    unclosed conversation
  - Visible time on a matching path; path change restarts (popstate, hashchange, 1s check)
  - At most one; dismiss or open stored as {id: revision}; after a dismiss none other in the tab
  - Open shows the text as the team's bubble; send passes proactive_message_id; no session, contact or
    request before sending; no new cookie
  - Settings older than 5 minutes are fetched again before showing
  - Headless startConversation accepts proactive_message_id; strings and tests

### Y-307 · Sites can open a prefilled message, use their own button and react to chat events

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** M · **Depends on** –
- **Why** element.ts has no prefill method, no attribute to hide the launcher and dispatches only yuva-open and
  yuva-unread; react.ts has no chat component; the Nuxt YuvaChat (nuxt/runtime/components.ts:142) forwards
  only unread.
- **Acceptance**
  - compose({text?}) opens a new conversation with editable prefilled text, never sent by itself
  - launcher="hidden" removes launcher and bubbles; open() and other methods work
  - yuva-close, yuva-conversation-started {conversationId}, yuva-message-sent {conversationId}, bubbling and
    composed, no content
  - A new <YuvaChat> in useyuva/react and the existing Nuxt one, extended, expose launcher, the events and
    open/close/compose by ref
  - Tests; sdk/js check and build and examples build pass; the docs item documents yuva-open

### Y-308 · Sites can force light or dark and move the launcher

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** S · **Depends on** –
- **Why** element.ts switches theme only by prefers-color-scheme, observes no theme attribute and fixes bottom/right
  at 20px with panel height min(720px, 100vh - 112px).
- **Acceptance**
  - theme=light|dark|auto (default), live, covering launcher, bubble, panel and in-panel apps
  - --yuva-offset-x and --yuva-offset-y move launcher and panel; the panel stays in the viewport; safe-area
    insets added
  - React and Nuxt chat components pass theme where they exist
  - Tests in yuva-chat.test.ts
- **Decision** Offsets are CSS custom properties, not a channel setting. Confirm or revert.

### Y-309 · Visitors can drag and drop files into the chat

- **Area** sdk · **Owner** yuva-widget · **Priority** P3 · **Size** S · **Depends on** –
- **Why** panel/chat.ts handles the file input and paste only; no dragover or drop exists in sdk/.
- **Acceptance**
  - Dragging files over a thread shows 'Drop files to attach'; drop adds chips with the same size, type and
    10-file limits and notes
  - No attachments allowed: nothing is added and the browser does not navigate
  - The shadcn composer behaves the same
  - Strings in all catalogs; tests; sdk/js and sdk/shadcn checks pass

### Y-310 · The widget sends its language and the current page with each message

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** S · **Depends on** Y-302, Y-303
- **Why** client/api.ts call() sends no Accept-Language, so the widget's locale attribute is ignored;
  client.sendMessage adds no page (currentPage only in startConversation).
- **Acceptance**
  - Session, channel and inbox requests send Accept-Language of the widget locale; realtime passes locale;
    createYuvaClient({locale})
  - Changing the locale attribute shows the matching greeting
  - sendMessage sends origin and path unless clientInfo is false or page_url is null
  - client.test.ts covers both
- **Decision** client-info=off stops the page on later messages; conversation start is unchanged. Confirm or revert.

### Y-311 · The shadcn chat blocks have the pre-chat form and the away line

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** S · **Depends on** Y-298, Y-301
- **Why** yuva-chat-email.tsx asks only for an address when offline; yuva-chat-utils statusLine has no next opening.
- **Acceptance**
  - Pre-chat form with the widget's rules and states in the registry blocks
  - Status line shows the next opening
  - sdk/shadcn check and both example builds pass
- **Decision** No preview, sound or proactive bubble in shadcn: the host owns its page. Confirm or revert.

### Y-312 · The Swift and Kotlin SDKs show the greeting in the user's language

- **Area** sdk · **Owner** yuva-mobile · **Priority** P3 · **Size** S · **Depends on** Y-302
- **Why** YuvaThreadView.swift and YuvaThreadView.kt render inbox.branding.greeting and the realtime URL carries no
  language.
- **Acceptance**
  - Both send Accept-Language on session and channel requests and locale on realtime
  - The greeting follows the app language, default otherwise
  - swift test and gradle check pass

### Y-313 · The panel configures reply notifications and pre-chat fields

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** S · **Depends on** Y-295, Y-297
- **Why** panel/src/features/settings/products/ChatSettings.tsx and chatForm.ts have no such fields.
- **Acceptance**
  - Visitors card: Ask for name, Ask for e-mail (Off/Optional/Required), When to ask; note when the inbox
    has no e-mail channel
  - Notifications card: the two switches
  - Server 400 details show on the matching field; agents read only
  - Catalogs compile strictly; panel tests for chatForm

### Y-314 · The panel edits greeting translations

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-302
- **Why** ChatTab.tsx and ChatSettings.tsx edit one greeting string.
- **Acceptance**
  - Language rows with add and remove under the inbox and channel greeting
  - Saving branding keeps color and logo; errors appear on the row
  - Catalogs and panel tests pass

### Y-315 · The panel creates, orders and switches proactive messages

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-304, Y-305
- **Why** No panel screen exists for visitor-facing triggers.
- **Acceptance**
  - Section on the chat channel page: name, pages, delay, on/off, conversations started; reorder by drag and
    by keyboard
  - Add/edit dialog with all fields and translations; delete confirms
  - Loading, empty 'No proactive messages yet', error with retry, add disabled at 20 with the reason; agents
    read only
  - Catalogs and panel tests pass

### Y-316 · Members see the visitor's latest page next to the starting page

- **Area** web · **Owner** yuva-panel · **Priority** P3 · **Size** S · **Depends on** Y-303
- **Why** panel/src/features/conversation/details/useLinks.ts shows only c.page.
- **Acceptance**
  - 'Latest page' row with title or host/path and link when its URL differs from the start page
  - Updates live on conversation.updated
  - Catalogs and panel tests pass

### Y-317 · The guides describe the live chat additions in en, tr and de

- **Area** docs · **Owner** yuva-docs · **Priority** P2 · **Size** M · **Depends on** Y-294, Y-296, Y-298, Y-301, Y-310, Y-306, Y-311, Y-312, Y-307, Y-308, Y-309, Y-299, Y-313, Y-314, Y-315, Y-316
- **Why** docs/widget.md lists only open, close, toggle, openApp, rate, unread and identity methods and the two
  localStorage keys; yuva-open is undocumented.
- **Acceptance**
  - docs/widget.md, docs/headless.md and docs/mcp.md in en, tr, de cover settings, attributes, methods,
    events, storage keys, offsets and theme
  - Privacy text: suggestions send the typed words to the help search; the latest page is kept
  - docs/roadmap.md M50 and docs/architecture.md match the shipped contract
  - Every documented endpoint exists in openapi/; links resolve

### Y-318 · Live chat additions are checked in the running product

- **Area** verify · **Owner** yuva-verifier · **Priority** P2 · **Size** M · **Depends on** Y-317
- **Why** The focus finding was found by reading code only; none of the new behaviour has run in a browser.
- **Acceptance**
  - Keyboard-only pass of launcher, screens and Escape, desktop and phone width
  - Two tabs: one sound, preview dismissal follows
  - Navigation keeps the chat and draft; pre-chat, away line, suggestions, proactive, theme and drop
    checked, dark and a second language
  - WebP screenshots; test data in a throwaway workspace and deleted

## M51 — Mobile SDKs

The Swift and Kotlin SDKs offer what the web widget offers: files, unread badge, e-mail capture, help
center, What's new and roadmap. Design: `docs/specs/m51-mobile-sdks.md`.

### Y-319 · An app can ask in one request how many of the user's conversations are unread

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** –
- **Why** Unread exists only as a flag on each conversation (openapi ClientConversation.unread;
  api/internal/api/client_conversations.go:136). A badge would have to page through every conversation.
- **Acceptance**
  - openapi: GET /client/v1/unread, operationId getClientUnread, security contactSession, 200 ClientUnread
    {conversations: int32 >= 0, required}
  - Counts the session contact's non-trashed conversations of the session's inbox, both kinds, by the same
    rule as ClientConversation.unread; writes nothing
  - 401 unauthenticated 'start a contact session and send its token'; 403 contact_blocked 'this contact may
    not chat'; 403 origin_not_allowed 'this origin may not use the channel'
  - api/internal/api/client_unread_test.go: zero; two replies in one conversation count 1; after read 0;
    trashed excluded; feedback counted; another contact, inbox and workspace never counted; 401 and blocked
  - docs/architecture.md names the endpoint
- **Decision** The badge counts unread conversations, not messages, as the widget's unread does. Confirm or revert

### Y-320 · An app channel key can read the roadmap board and its ideas

- **Area** api · **Owner** yuva-api · **Priority** P3 · **Size** S · **Depends on** –
- **Why** ClientInbox.roadmap is sent to app sessions (api/internal/api/client_session.go clientInbox,
  roadmap.go:423 has no kind check) but GET roadmap, idea list and idea go through docsChannel, which
  answers 404 to app keys (docs_pages.go:116).
- **Acceptance**
  - GET /client/v1/channels/{channel_key}/roadmap, /discussions?kind=idea and /discussions/{discussionId}
    (ideas) answer 200 to an app key without Origin; openapi descriptions updated
  - With a contact session of the channel: own pending ideas and replies, mine/voted/following filled,
    Cache-Control private, no-store
  - App key: page threads stay 404 not_found ('no chat or app channel has this key' on the list, 'no such
    discussion' by id); page ratings and reader tokens stay chat only
  - 404 roadmap_off 'this inbox has no public roadmap board' without a public board or with YUVA_ROADMAP=off
  - api/internal/api/roadmap_client_test.go covers the above, anonymous app writes (suggest, reply, vote)
    answer 403 sign_in_required, and a board of another inbox or workspace is 404
  - docs/architecture.md: the 'Not in M21' and 'Not in M22' notes about Swift and Kotlin are replaced, with
    the reason, in the same commit
- **Decision** Reverses the M21 note that left the roadmap out of the Swift and Kotlin SDKs. Confirm or revert

### Y-321 · Whether an app asks for an e-mail address can be turned off per app channel through the API and MCP

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** –
- **Why** ask_email_offline is stored true for every app channel and reset to true on each update
  (api/internal/api/chat_channels.go:80-83); AppChannelInput has no field, so once the SDKs ask nobody can
  stop it.
- **Acceptance**
  - AppChannel.ask_email_offline (required boolean); AppChannelInput.ask_email_offline optional: create
    default true, update absent keeps the stored value
  - MCP create_app_channel and update_app_channel take ask_email_offline
  - Owner, admin and keys/grants with inboxes:manage may set it as other channel settings; agent 403
    forbidden; other workspace 404 not_found; app block on a non-app channel refused as today
  - PUT /client/v1/contact/email from an app session with it off: 403 forbidden 'this channel does not ask
    for an e-mail address'; ClientInbox.chat.ask_email_offline false
  - api/internal/api/client_channel_test.go covers default, off, kept by an unrelated update, 403 and agent
    refusal
  - api and sdk/go regenerated
- **Decision** Existing app channels keep asking (true). Confirm or revert

### Y-322 · Admins switch 'Ask for e-mail' on an app channel in the panel

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-321
- **Why** The app channel form has only platforms and anonymous use
  (panel/src/features/settings/products/appForm.ts:4-12).
- **Acceptance**
  - Switch 'Ask for e-mail' with hint 'When nobody is available, signed-out users are asked for an address
    so replies reach them. Needs an e-mail channel in the product.' in the platforms/who-can-write section
    of the app channel
  - Saved and dirty-tracked with that section; server errors inline; agents see it as they see the section
  - panel/test/appForm.test.ts: value read from the channel and sent
  - Lingui catalogs complete for all panel locales (en, tr, de and the rest); panel checks pass

### Y-323 · Host apps can show an unread badge for support replies with the mobile SDKs

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** S · **Depends on** Y-319
- **Why** Neither SDK has a public count; the only unread surface is a per-conversation flag
  (sdk/swift/Sources/YuvaKit/Models.swift). The widget has `unread` and yuva-unread
  (sdk/js/src/element.ts:218,357).
- **Acceptance**
  - iOS client.unread (`@MainActor` observable) with messages and refresh(); Android client.unread.messages
    StateFlow<Int> and suspend refresh()
  - Correct after start(), identify(), a realtime reply, reading, conversation removal, reconnect; 0
    immediately after signOut()
  - Updates in the foreground without any Yuva screen; realtime closes in the background; bursts collapse
    into one request
  - refresh() after a push works without UI and never creates a visitor or a request when there is neither a
    stored session nor an identity token
  - Failed request keeps the last value; server without the endpoint leaves 0
  - Both sample apps show the badge on their support button
  - sdk/swift/Tests/YuvaKitTests/UnreadTests.swift and
    sdk/kotlin/yuva/src/test/kotlin/dev/yuva/UnreadTest.kt
  - docs/mobile.md en, tr, de: delivered by Y-333

### Y-324 · Mobile app users are asked for their e-mail address when nobody is available, so replies can reach them

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** M · **Depends on** –
- **Why** setContactEmail exists (YuvaClient.swift:197, YuvaClient.kt:237) but no screen calls it; the SDKs decode
  neither chat.ask_email_offline nor email_confirmation and ignore contact.updated (YuvaClient.swift event
  switch around lines 677-712).
- **Acceptance**
  - YuvaInbox.askEmailOffline, YuvaContact.emailConfirmation (sent|undeliverable|confirmed|limited,
    expiresAt) and YuvaEvent.contactUpdated on both platforms; missing fields decode
  - Card appears after the first sent or waiting message only when anonymous, no verified email,
    ask_email_offline on and nobody available (open_now false, mode async or presence unavailable)
  - States ask, sent, limited, undeliverable, confirmed, saved, editing with the exact strings of the spec,
    Change address and Send again
  - contact.updated changes the card live; an expired 'sent' returns to ask
  - 400 validation_failed 'email is not a valid address' shown under the field; 403 forbidden hides the
    card; 429 rate_limited shows the retry message
  - No card for identified users
  - All 47 locales, same wording on Swift and Kotlin and as the widget
  - EmailCaptureTests.swift and EmailCaptureTest.kt
- **Decision** Identified users are never asked, unlike the widget, which asks identified users without an address.
  Confirm or revert

### Y-325 · Users of iOS and Android apps can attach PDFs and other files, and downloaded files leave the device at sign-out

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** M · **Depends on** –
- **Why** Pickers are images only (YuvaThreadView.swift:493, YuvaFeedbackView.swift:154, YuvaThreadView.kt:679,
  YuvaFeedbackView.kt:292). Downloaded files stay after signOut (UI/Support.swift:333,
  ui/YuvaThreadView.kt:1073).
- **Acceptance**
  - Attach menu Photos / Files; Files only when a non image/* type is allowed; one choice opens directly;
    none hides the button
  - fileImporter and OpenMultipleDocuments restricted to the channel's types; chips with name, size, remove;
    10 files per message
  - Size read before loading; refusals use the existing 413 attachment_too_large and 415
    attachment_type_not_allowed messages
  - Thread and feedback form both take files; a PDF sent from each platform opens in the panel
  - A received file opens in Quick Look (iOS) and the system viewer (Android)
  - Android string 'This kind of file can\'t be sent. Choose a photo or screenshot.' becomes 'This kind of
    file can\'t be sent.' in every locale
  - signOut() and identify() as another user delete the attachment directory and image cache
  - FilesTests.swift and FilesTest.kt

### Y-326 · An unsent message is not lost on iOS when the user leaves the thread or the app is offline

- **Area** sdk · **Owner** yuva-mobile · **Priority** P3 · **Size** M · **Depends on** –
- **Why** Failed sends live only in the thread view's state (YuvaThreadView.swift:171-188,
  YuvaThreadView.kt:298-307); Storage.swift and SessionStore.kt persist only the session.
- **Acceptance**
  - client.outbox: send, pending, retry, discard, draft, setDraft; YuvaEvent.outboxChanged
  - A message sent in airplane mode is shown after reopening the thread and restarting the app, and sent
    once with the same client_id
  - Network, timeout, 429 (Retry-After) and 5xx stay queued with backoff; 401 renews the session once; other
    4xx become failed with code and message, with Try again and Delete
  - Ordered per conversation; later messages join the conversation created by the first
  - Flush at start(), foreground, realtime reconnect, thread open; no background task, no new permission
  - Private storage, excluded from backup, per channel and contact; 50 messages / 100 MiB, else outbox_full
    'too many messages are waiting to be sent'; drafts dropped after 30 days
  - signOut() and another user's identify() delete all; anonymous to identified keeps; conversation.removed
    deletes that conversation's
  - Composer draft restored; list preview shows 'Waiting to send' or 'Not sent'
  - OutboxTests.swift covers each line
- **Decision** Queued messages are kept until sent or discarded and are not sent while the app is not running. Confirm or
  revert

### Y-327 · The help center can be browsed and searched inside iOS apps

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** –
- **Why** No help code in sdk/swift/Sources; the server already serves app channels (openapi
  /client/v1/channels/{channel_key}/help*) and ClientInbox.help is not decoded; message cards are not
  decoded either.
- **Acceptance**
  - YuvaInbox.help, publicInbox(), help, searchHelp, helpCollection, helpArticle, rateHelpArticle,
    helpSearchClicked, startConversation(helpArticleId:), YuvaMessage.cards
  - Help center row only with a published center and no section set; YuvaHelpView(client, article:, query:)
  - Home, search, collection and article states with the spec's strings; loading, retry, help_off, 'This
    article is no longer available.' for 404 not_found
  - Device locale with server fallback; article HTML in a WKWebView with JavaScript off; links open in the
    browser
  - Yes/No sends previous; final=true on Enter, result opened or 1.5 s idle; opening a result records the
    click
  - 'Message us' from an article sets help_article_id; reply cards open in the app, else their url;
    duplicated 'title - url' lines removed from the body
  - All 47 locales; sample app opens help
  - HelpTests.swift
- **Decision** Articles render in a web view without JavaScript, not natively; links between articles open in the
  browser. Confirm or revert

### Y-328 · The help center can be browsed and searched inside Android apps

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** –
- **Why** Android half of Y-327: no help code in sdk/kotlin/yuva/src/main.
- **Acceptance**
  - Same client members, screens, states, strings and locales as Y-327
  - Help center row and YuvaHelpView(client, article, query)
  - android.webkit.WebView with JavaScript and file access off; no new dependency; links open externally
  - Article feedback, search click, help_article_id and reply cards behave as on iOS
  - Sample app opens help
  - HelpTest.kt

### Y-329 · What's new and the roadmap are available inside iOS apps

- **Area** sdk · **Owner** yuva-mobile · **Priority** P3 · **Size** L · **Depends on** Y-327, Y-323, Y-320
- **Why** No whats-new or roadmap code in either SDK; endpoints exist and the widget shows both (docs/widget.md).
- **Acceptance**
  - Rows only with whats_new / roadmap in the inbox and no section set; inbox.updated adds and removes them;
    YuvaWhatsNewView(client, entry:), YuvaRoadmapView(client, idea:, onSignInRequired:)
  - What's new newest first with labels, date, picture, title, excerpt, Load more, entry view; unread as the
    widget computes it (30 days on first run); client.unread.whatsNew; opening marks seen
  - Roadmap: stages with counts, Top/New, vote, idea with replies, reply, suggest with up to 3 similar
    ideas; suggestions off hides Suggest; own idea and shipped ideas cannot be voted
  - Identified users vote, suggest and reply; anonymous see 'Voting and suggesting need a quick sign-in.'
    and the callback runs
  - Codes handled: sign_in_required, suggestions_off, suggestions_full, discussion_locked, idea_closed,
    rate_limited, roadmap_off, whats_new_off; failed vote reverts
  - All 47 locales; sample app opens both
  - WhatsNewTests.swift and RoadmapTests.swift
- **Decision** No reader sign-in window in the SDKs: writing on the roadmap needs an identity token. Confirm or revert

### Y-330 · What's new and the roadmap are available inside Android apps

- **Area** sdk · **Owner** yuva-mobile · **Priority** P3 · **Size** L · **Depends on** Y-328, Y-323, Y-320
- **Why** Android half of Y-329.
- **Acceptance**
  - Same entry rows, screens, states, strings, error handling and locales as Y-329
  - client.unread.whatsNew StateFlow
  - Sample app opens both
  - WhatsNewTest.kt and RoadmapTest.kt

### Y-331 · Apps that embed YuvaKit get its Apple privacy manifest

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** S · **Depends on** –
- **Why** YuvaKit reads UserDefaults (AppUpdate.swift:103, Feedback.swift:89, StatusNotice.swift:26) but
  Package.swift gives a PrivacyInfo.xcprivacy only to YuvaAnalytics, so host apps face App Store privacy
  warnings.
- **Acceptance**
  - sdk/swift/Sources/YuvaKit/PrivacyInfo.xcprivacy: no tracking; UserDefaults CA92.1; email address,
    customer support, other user content, photos or videos, user ID, device ID, other diagnostic data,
    linked, app functionality
  - Listed in Package.swift resources; swift build and the sample app build pass and the bundle contains it
  - sdk/swift/README.md names it

### Y-332 · An unsent message is not lost on Android when the user leaves the thread or the app is offline

- **Area** sdk · **Owner** yuva-mobile · **Priority** P3 · **Size** M · **Depends on** Y-326
- **Why** Failed sends live only in the thread view's state (YuvaThreadView.swift:171-188,
  YuvaThreadView.kt:298-307); Storage.swift and SessionStore.kt persist only the session.
- **Acceptance**
  - client.outbox: send, pending, retry, discard, draft, setDraft; YuvaEvent.outboxChanged
  - A message sent in airplane mode is shown after reopening the thread and restarting the app, and sent
    once with the same client_id
  - Network, timeout, 429 (Retry-After) and 5xx stay queued with backoff; 401 renews the session once; other
    4xx become failed with code and message, with Try again and Delete
  - Ordered per conversation; later messages join the conversation created by the first
  - Flush at start(), foreground, realtime reconnect, thread open; no background task, no new permission
  - Private storage, excluded from backup, per channel and contact; 50 messages / 100 MiB, else outbox_full
    'too many messages are waiting to be sent'; drafts dropped after 30 days
  - signOut() and another user's identify() delete all; anonymous to identified keeps; conversation.removed
    deletes that conversation's
  - Composer draft restored; list preview shows 'Waiting to send' or 'Not sent'
  - OutboxTest.kt covers each line; behaviour and wording equal the Swift SDK
- **Decision** Queued messages are kept until sent or discarded and are not sent while the app is not running. Confirm or
  revert

### Y-333 · The guides describe what the mobile apps can now do, in three languages

- **Area** docs · **Owner** yuva-docs · **Priority** P2 · **Size** M · **Depends on** Y-324, Y-323, Y-325, Y-327, Y-329, Y-326, Y-322, Y-328, Y-330, Y-332
- **Why** docs/mobile.md describes only list, thread, images and feedback.
- **Acceptance**
  - docs/mobile.md, docs/tr/mobile.md, docs/de/mobile.md: files, badge (with refresh from a push), e-mail
    card and its app channel switch, help, What's new, roadmap, offline sending, device data, views and
    client members
  - help-center.md, whats-new.md, roadmap-board.md (en, tr, de) say the apps show them
  - docs/architecture.md 'In-app messaging (mobile)' and docs/roadmap.md M51 match what was built
  - Links resolve; every documented endpoint is in openapi/

### Y-334 · The new mobile features are checked on a simulator and an emulator

- **Area** verify · **Owner** yuva-verifier · **Priority** P2 · **Size** M · **Depends on** Y-333
- **Why** Unit tests use a fake server; pickers, web views, push-driven refresh and offline behaviour only show in a
  running app.
- **Acceptance**
  - On iOS and Android sample apps against a throwaway workspace: PDF send and receive, badge, e-mail card
    to confirmed via caught mail, help search and article-to-message, What's new unread, vote and suggest,
    airplane-mode send then restart, sign-out leaves no files
  - Panel shows the sent PDF, the help article on the conversation and the suggested idea
  - WebP screenshots, light, dark and one right-to-left locale; test data deleted

## M52 — Contacts, campaigns and reports

Teams manage people and recurring campaigns without leaving Yuva: editing, tags, exports, activity audiences
and busiest hours. Design: `docs/specs/m52-contacts-campaigns.md`.

### Y-335 · A member can set or clear one contact attribute without overwriting the others

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** S · **Depends on** –
- **Why** PATCH /v1/contacts/{contactId} replaces attributes as a whole (api/internal/api/contacts.go
  UpdateContact), so a panel edit can drop what the host app wrote meanwhile; MCP update_contact does the
  same (mcp_contacts.go:64).
- **Acceptance**
  - ContactUpdate.set_attributes in openapi/openapi.yaml: at most 50 keys, null removes a key, applied under
    the contact row lock
  - 400 validation_failed 'send attributes or set_attributes, not both'; bad key 'set_attributes keys are
    letters, digits, _, . or -, at most 64'; over 16 KiB 'attributes must be at most 16 KiB'
  - 400 field_invalid with field = key for a value that does not fit a custom field; hidden or foreign
    contact 404 'no such contact'
  - contact.updated and attribute_changed behave as for attributes, skip_triggers honoured; MCP
    update_contact accepts set_attributes
  - api/internal/api/contacts_set_attributes_test.go covers merge, null, host write in between, field
    errors, agent, other workspace; sdk/go regenerated
  - Docs en, tr, de: contacts.md, custom-fields.md, mcp.md; architecture.md

### Y-336 · Members edit custom fields and e-mail addresses on the person page and beside a conversation

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-335
- **Why** panel/src/features/contact/EditPersonDialog.tsx:17-40 edits the name and only adds an address, so a wrong
  address cannot be corrected or removed; PersonFacts.tsx and conversation/details/Person.tsx only display
  field values.
- **Acceptance**
  - Every contact custom field (text, number, date, select, checkbox), empty ones included, can be edited
    and cleared on the person page and in the conversation Person section; each save sends one key in
    set_attributes
  - field_invalid shows under that field and the stored value returns; attributes without a definition stay
    read-only
  - Edit person dialog removes and adds addresses in one save; email_taken and the agent forbidden message
    show in the dialog
  - Panel check passes: format:check, lint, extract, lingui compile --strict with all catalogs, build, test

### Y-337 · Owners and admins download every matching contact as CSV from the API

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** –
- **Why** openapi.yaml has no contact export path; the panel builds CSV from ticked loaded rows only
  (PeopleBulk.tsx, exportPeople.ts); blocked and undeliverable are filtered in the browser over loaded rows
  (panel/src/features/contact/directory.ts).
- **Acceptance**
  - GET /v1/contacts/export streams text/csv with q, kind, has_open, inbox_id, product_inbox_id,
    attribute.<key>, blocked, undeliverable, id (max 100); columns as spec §3 including field_<key> and
    attr_<key>
  - blocked and undeliverable also work on GET /v1/contacts, /v1/contacts/counts, contact views and MCP
    search_contacts
  - Owners, admins and unlimited keys or grants with contacts:read; agents and limited keys 403 forbidden
    'your role does not allow this'; no other workspace's rows; lists column only with lists:read
  - Formula-safe cells via csvCell; audit contacts.exported (target contacts, details count and filter
    names) after the last row; not in MCP
  - api/internal/api/contact_export_test.go covers filter parity, several pages, formula cells, permissions,
    workspaces, audit
  - Docs en, tr, de: contacts.md; architecture.md
- **Decision** Contact export is limited to owners, admins and unlimited keys. Confirm or revert

### Y-338 · People offers Export all matching and filters by any contact field

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-337
- **Why** PeopleBulk.tsx exports only ticked loaded rows with only the plan attribute; PeopleFilterFields.tsx offers
  only plan and country although the API and views filter any attribute; blocked and undeliverable are
  client-side.
- **Acceptance**
  - 'Export all matching' (hidden from agents) calls the export with the current filters and works beyond
    the loaded rows; the selection Export uses id; exportPeople.ts is removed
  - Every contact custom field can be filtered (select options, checkbox Yes/No, else exact value); the API
    message shows under an invalid value
  - blocked and undeliverable are sent to the API and saved in views
  - Panel check passes, with a panel/test filters-to-query test

### Y-339 · Owners and admins build a ZIP of everything held about one contact

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** –
- **Why** openapi.yaml exports only consent, audit, reports and analytics; architecture 'Contact deletion and export
  through the API' offers only participations for a contact.
- **Acceptance**
  - POST and GET /v1/contacts/{contactId}/data-exports, GET and DELETE .../{exportId}, GET .../download;
    ContactDataExport fields as spec §4; expires after 7 days, the retention job removes row and file
  - 404 'no such contact' / 'no such export'; 409 export_not_ready 'the export has not finished'; 429
    rate_limited 'this workspace already runs three exports; wait for one to finish'; job error too_large
    past 2 GiB
  - Owners, admins and unlimited keys or grants with contacts:read and conversations:read; agents 403; other
    workspaces 404; not in MCP
  - ZIP holds the files listed in §4; notes only with include_internal_notes; no other people's addresses
    and no personal mailbox content (counted in manifest.json)
  - Contact deletion, merge (source), workspace deletion, redacting one of the contact's messages and
    deleting one of their conversations for good remove the files; audit contact.data_export_created and
    contact.data_downloaded
  - api/internal/api/contact_data_export_test.go covers contents, omissions, permissions, expiry, deletion
    and redaction
  - Docs en, tr, de: contacts.md; architecture.md
- **Decision** Personal mailbox conversations are left out of a data export. Confirm or revert

### Y-340 · The person page has Export data with progress, download and expiry

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** S · **Depends on** Y-339
- **Why** panel/src/features/contact has no data export action.
- **Acceptance**
  - Action hidden from agents; dialog with 'include internal notes' and 'include attachments'
  - States: none, preparing (polls every 3 s), ready (download, size, expiry, delete), failed, too_large
    with a retry without attachments, 429 message
  - Panel check passes

### Y-341 · A broadcast or triggered e-mail can be duplicated through the API and MCP

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** S · **Depends on** –
- **Why** openapi.yaml has /v1/email-designs/{designId}/duplicate but no duplicate operation under /v1/broadcasts.
- **Acceptance**
  - POST /v1/broadcasts/{broadcastId}/duplicate {name?} returns a 201 draft from any state and kind; copied
    and not-copied fields as spec §7; default name '<source> (copy)' cut to 200
  - The copy gets its own design made from the frozen document, else from the source design
  - A gone channel or list is left out; a missing trigger list makes the review key trigger blocking
  - broadcasts:write; agents 403; foreign 404 'no such broadcast'; 403 broadcasts_disabled; 409
    limit_reached in approval mode; Idempotency-Key
  - MCP duplicate_broadcast; api/internal/api/broadcast_duplicate_test.go
  - Docs en, tr, de: broadcasts.md, mcp.md
- **Decision** A duplicate gets its own copy of the design. Confirm or revert

### Y-342 · A broadcast's recipients and their status download as CSV

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** –
- **Why** Only the paged GET /v1/broadcasts/{broadcastId}/deliveries and /report exist (openapi.yaml:13473-13566).
- **Acceptance**
  - GET /v1/broadcasts/{broadcastId}/deliveries/export with state, q, replied, locale; columns as spec §8;
    clicked_at only with click tracking; formula-safe and streamed
  - broadcasts:read and contacts:read; agents 403; other workspace 404
  - Audit broadcast.recipients_exported (count, filter names); not in MCP
  - api/internal/api/broadcast_recipients_export_test.go
  - Docs en, tr, de: broadcasts.md

### Y-343 · Broadcast pages offer Duplicate and Download CSV of recipients

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** S · **Depends on** Y-341, Y-342
- **Why** BroadcastTable.tsx and BroadcastPage.tsx have no copy action; Recipients.tsx has no download.
- **Acceptance**
  - Duplicate in the list row menu and on broadcast and triggered detail pages opens the new draft
  - Download CSV above Recipients passes the current filters; errors show as toasts
  - Panel check passes

### Y-344 · People can be tagged and filtered by tag through the API and MCP

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** Y-337
- **Why** The Contact schema (openapi.yaml:28225) has no tags; labels apply to conversations only; custom field
  types have no multi-value type (00106_custom_fields.sql). It follows Y-337 for the export filter and
  column.
- **Acceptance**
  - /v1/contact-tags list, create, update, delete: max 200; 409 tag_taken 'another tag has this name'; 409
    limit_reached 'a workspace has at most 200 tags'; 404 'no such tag'; agents 403 on definitions
  - Contact.tag_ids and tag_ids on create and update (400 'tag_ids names a tag that does not exist', 'a
    contact has at most 20 tags'); POST /v1/contacts/tags for 1-100 contacts with a per-contact failed list
  - tag_id filter (all must match) on list, counts, export (plus tags column), contact views and MCP
    search_contacts; MCP list_contact_tags and tag_contacts
  - contact.updated per changed contact; merge unions the sets; deletion cascades; deleting a tag strips
    saved views; audit contact_tag.created and contact_tag.deleted
  - api/internal/api/contact_tags_test.go covers limits, agent visibility, other workspace, merge, events
  - Docs en, tr, de: contacts.md, mcp.md; architecture.md
- **Decision** Owners, admins and keys manage tag definitions; agents only tag people. Confirm or revert

### Y-345 · Automation rules and CSV imports add contact tags

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-344
- **Why** AutomationActionType (openapi.yaml:35585) has only conversation actions; contact and list imports fill
  name, locale and attributes only, so tags cannot arrive with a file.
- **Acceptance**
  - add_contact_tags and remove_contact_tags (tag_ids 1-20) for workspace, inbox and shared mail rules; 400
    validation_failed for personal mailbox filters, unknown or shared ids
  - A run fails with tag_gone 'a tag the rule adds or removes was deleted' or with limit_reached; unchanged
    when nothing changes; the dry-run preview shows the actions
  - A tags column (';' separated) in contact and list imports adds existing tags only; unknown names counted
    in counts.unknown_tags
  - Tests in api/internal/api/automation_test.go and the import tests
  - Docs en, tr, de: automation.md, contacts.md

### Y-346 · People shows, filters, imports and bulk edits tags, and Settings manages them

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-344, Y-345
- **Why** PeopleBulk.tsx offers merge, block, export and delete only; the panel has no contact tag UI and the import
  column mapping (contact/import/ContactColumns.tsx) knows no tags.
- **Acceptance**
  - Tag chips with a picker on the person page and conversation Person section; bulk Add tag and Remove tag
    with 'N changed, M failed'
  - Tags filter and table column, saved in views
  - Settings, People tags: create, rename, colour, delete with confirmation; owners and admins only; empty,
    loading and error states
  - Contact and list import screens offer Tags in the column mapping and show counts.unknown_tags
  - Works at 390px and by keyboard; all 47 panel catalogs; panel checks pass

### Y-347 · Broadcast audiences can target dates, activity and clicks on an earlier broadcast

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** –
- **Why** BroadcastAudience is list_ids, attribute conditions and locales; BroadcastConditionOp has no date ops;
  broadcast_audience_matches (00144_triggered_emails.sql:69) reads only attributes and locale.
- **Acceptance**
  - Ops before, after, in_last_days, not_in_last_days on date attributes; audience.rules (max 10) of type
    first_seen, last_active, clicked; days counted in the broadcast time zone
  - 400 validation_failed messages as spec §6; 400 click_rule_invalid 'a click rule needs a broadcast of
    this inbox that was sent with click tracking'
  - Review key audience_rules blocks a deleted or older-than-400-days source broadcast; a scheduled send
    pauses instead of widening
  - Excluded counts and triggered not_matching include rule misses; consent, suppression and opt-out
    unchanged; no open tracking
  - MCP create_broadcast and update_broadcast accept rules; api/internal/api/broadcast_rules_test.go with
    time zone day edges and a triggered e-mail
  - Docs en, tr, de: broadcasts.md, mcp.md; architecture.md
- **Decision** 'Did not click' means was sent the mail and did not click. Confirm or revert

### Y-348 · Audiences can require or exclude tags and be saved under a name

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-347, Y-344
- **Why** Broadcasts have no saved audience (analytics segments are web traffic only) and audiences cannot name
  tags.
- **Acceptance**
  - Rule type tag with op has or has_not and tag_ids 1-10; a deleted tag makes review key audience_rules
    blocking
  - /v1/broadcast-audiences CRUD per inbox: max 100 (409 limit_reached); 409 audience_taken 'another saved
    audience of this inbox has this name'; 404 'no such audience'
  - broadcasts:read and broadcasts:write; 403 broadcasts_disabled; agents 403; other workspace 404
  - Picking copies the audience, so later edits change no broadcast; MCP list_broadcast_audiences
  - Tests in api/internal/api/broadcast_rules_test.go
  - Docs en, tr, de: broadcasts.md, mcp.md
- **Decision** A saved audience is copied into a broadcast, not linked. Confirm or revert

### Y-349 · The audience builder offers activity, click and tag rules and saved audiences, and rules can tag

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** L · **Depends on** Y-345, Y-346, Y-348
- **Why** panel/src/features/broadcasts AudienceFields.tsx and ConditionRow.tsx offer only free-text attribute
  conditions and languages.
- **Acceptance**
  - Date ops with date or days inputs; rows for First seen, Last active, Clicked a broadcast, Tag; the
    broadcast picker lists only sent broadcasts with click tracking and says why when empty
  - Use a saved audience and Save this audience (rename, delete); a review rule problem links to the row;
    the count updates
  - The automation builder offers the two tag actions
  - Panel check passes

### Y-350 · Reports answer new conversations and first-reply median by weekday and hour

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** ReportGranularity is day, week, month; the only hourly view counts today in the browser (panel
  SupportOverview.tsx); rollups bucket first_reply at reply time (queries/reports.sql ReportFacts).
- **Acceptance**
  - GET /v1/reports/hours returns 168 cells (weekday, hour, opened, first_replies,
    first_reply_median_seconds), /v1/reports/hours/export the CSV; filters, errors and reports:read as GET
    /v1/reports; agents only their inboxes
  - Cells sum to totals.opened of the same period, across a DST change
  - First reply grouped by when the contact wrote: metric first_reply_asked plus job report_arrival_backfill
    that adds only that metric; /v1/reports figures unchanged
  - MCP get_busiest_hours; api/internal/api/reports_hours_test.go
  - Docs en, tr, de: reports.md, mcp.md; architecture.md
- **Decision** First-reply time is grouped by when the customer wrote, not when the reply was sent. Confirm or revert

### Y-351 · Reports Support shows the weekday by hour grid with a CSV download

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-350
- **Why** panel/src/features/reports has no weekday or hour view over a period.
- **Acceptance**
  - Card 'When conversations arrive': 7 rows from the week start by 24 hours, switch Conversations / First
    reply, legend, tooltip and accessible label per cell, scrolls on phones, follows the period and filters
  - Download CSV; loading, empty ('No conversations in this period') and error states
  - Panel check passes, with a panel/test grid layout test

### Y-352 · Contact, campaign and report additions work on a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P1 · **Size** M · **Depends on** Y-335, Y-336, Y-337, Y-338, Y-339, Y-340, Y-341, Y-342, Y-343, Y-344, Y-345, Y-346, Y-347, Y-348, Y-349, Y-350, Y-351
- **Why** A milestone is done when its acceptance is shown on a running instance, not when the code exists
  (docs/roadmap.md).
- **Acceptance**
  - Every acceptance line of the M52 items is reported pass or fail with evidence, in a throwaway workspace
    deleted afterwards
  - Exports are opened and compared with the database, with cells that start with =, +, - and @
  - An agent and a member of another workspace are refused where the spec says so
  - The new screens are checked at 390px and desktop, light and dark, without console errors
  - Each failure is filed as its own issue

## M53 — Public content

Public pages speak the reader's language and feed what readers say back to the team. Design: `docs/specs/m53-public-content.md`.

### Y-353 · Public help center, What's new and roadmap pages speak the reader's language

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** –
- **Why** help_words.go, changelog_words.go and roadmap_words.go hold only en, tr, de and fall back to English;
  status_words.go has 47. statusLanguage (status_words.go:~4486) has no aliases, so a center in pt, zh,
  zh-TW or no shows English, and fa content is rendered left to right. roadmap_public.go offers only en, tr,
  de, drops ?lang= on idea and stage links, and the embedded <yuva-chat> gets no locale.
- **Acceptance**
  - publicLanguage resolves exact, then alias (zh, zh-CN, zh-SG to zh-Hans; zh-TW, zh-HK, zh-MO to zh-Hant;
    pt to pt-BR; no, nn to nb; iw to he; in to id), then base, else en; statusLanguage uses the same aliases
  - helpLanguages, changelogLanguages and roadmapLanguages are complete for all 47 codes; count strings use
    a neutral form where a noun has more than two forms
  - dir=rtl for ar, he, ur, fa, ps, sd, ug, yi, dv, ckb; <html lang> stays the content tag
  - A published article, changelog and board viewed in fr, es, ar and ja show no English interface words
  - Roadmap has the status page's language select with all 47 and keeps ?lang= on cards, stage, crumbs and
    home links
  - Help and roadmap pages pass locale to <yuva-chat>
  - api/internal/api/public_words_test.go fails when a table lacks a language, has an empty field or
    different % verbs, and checks aliases and direction
  - help-center, whats-new, roadmap-board and status-pages guides in en, tr and de and openapi.yaml
    (StatusPage.locale) state the real list; architecture.md M19-M22 'en, tr and de' sentences updated
  - Contract lint, api and sdk/go checks pass, generated code committed
- **Decision** E-mails stay en, tr, de; pages of pt without region use pt-BR. Confirm or revert

### Y-354 · Subscribe, preferences, unsubscribe, rating and confirm pages speak the reader's language

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** Y-353
- **Why** listLanguages (list_pages.go:42), ratingLanguages (rating_page.go:186) and unsubscribeLanguages
  (discussion_notify.go:240) hold only en, tr, de, and confirmPage (email_confirm.go:251) is hardcoded
  English. A French status page's Subscribe link opens an English form; status_subscribe.go:68 also ignores
  ?lang=. rating_page.go:311 and discussion_notify.go:316 use the inbox locale although their e-mail used
  the contact's. None of these pages sets dir.
- **Acceptance**
  - List confirm, preferences, unsubscribe, hosted sign-up, status subscribe, outreach stop, rating, thread
    unsubscribe and e-mail confirm pages have words in all 47 languages
  - Language order: contact locale when the link names a contact, then ?lang=, then inbox default (status
    subscribe: page locale); html lang and dir set, logical CSS
  - ?lang= survives form actions, redirects and back links; the status page's Subscribe link carries its
    current ?lang=; a form-made subscriber stores that language
  - api/internal/api/reader_pages_words_test.go checks completeness, verbs, rtl and ?lang=
  - docs/lists.md and docs/status-pages.md in en, tr and de say the pages are in 47 languages and the mails
    in en, tr, de
  - api and contract checks pass
- **Decision** Reader pages reached from public pages are part of Y-353's goal; their e-mails are not. Confirm or
  revert

### Y-355 · A reader who answers No can say what was missing, and it arrives as feedback (API and public page)

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** Y-353
- **Why** ClientHelpReaction has only rating, previous, locale and search; help_template.go has no comment field;
  help_report counts downs only; listConversations has no help article filter although
  conversations.help_article_id exists.
- **Acceptance**
  - POST /help/{slug}/{locale}/articles/{n}-{slug}/comment (also under the help URL and own domains), form
    fields comment 1-2000 chars, email optional, honeypot website, body at most 32 KiB; success 303 to
    ?thanks=down&sent=1#helpful
  - Refusals render the page with translated messages and keep the text: 400 'Write a few words first.',
    'Keep it under 2,000 characters.', 'Enter a valid e-mail address.', 'The form could not be read. Please
    send it again.'; 429 'Too many requests from here. Try again in a while.' with Retry-After; 403
    comments_off 'this help center takes no article comments'; 403 origin_not_allowed for Sec-Fetch-Site
    cross-site; 404 for unknown or unpublished article
  - Limits 5 an hour per address, 30 an hour per network and 300 an hour per center
  - A feedback conversation (category other, rating down, subject the article title, Feedback.article
    {id,number,title,locale,url}, help_article_id set) arrives on the center inbox's api channel with a new
    contact; a typed address goes to typed_email with the existing confirmation and is never matched to an
    existing contact
  - No works without JavaScript and with it (No is a normal form submit); skipping the form keeps the rating
  - ClientFeedbackCreate.help_article_id (JSON and multipart) dropped silently when not a published public
    article of the inbox; FeedbackCreate.help_article_id answers 400 validation_failed "help_article_id must
    be a published article of the inbox's help center"
  - HelpCenter.article_comments (default true, managers, migration) and ClientHelp.center.comments
  - HelpReport.comments and HelpReportArticle.comments; GET /v1/conversations?help_article_id= with usual
    visibility, empty for another workspace
  - api/internal/api/help_comment_test.go covers form, refusals, limits, honeypot, client, key, report,
    filter, tenants
  - docs/help-center.md and docs/webhooks.md in en, tr and de; contract lint, api and sdk/go checks pass
- **Decision** Comments are on by default per center with a switch, filed as feedback with category other. Confirm or
  revert

### Y-356 · The widget and the shadcn help article ask what was missing after No

- **Area** sdk · **Owner** yuva-widget · **Priority** P2 · **Size** M · **Depends on** Y-355
- **Why** sdk/js/src/apps/help.ts rate() and sdk/shadcn use-yuva-help.tsx only send the reaction; there is no place
  to type.
- **Acceptance**
  - After No a text area (1-2000 chars) and, when the contact has no address, an e-mail field appear; Send
    uses sendFeedback with help_article_id and locale
  - States idle, form, sending, sent ('Thank you. The team will read it.'), failed with the text kept and
    'Try again'
  - Hidden when ClientHelp.center.comments is false or the channel refuses anonymous visitors and none is
    signed in
  - New strings translated in every widget catalog; rtl correct
  - sdk/js/test/client.test.ts checks the request carries help_article_id
  - docs/widget.md and docs/help-center.md in en, tr and de
  - bun run check && bun run build in sdk/js, bun run check in sdk/shadcn, both examples build

### Y-357 · The panel shows article comments in the help report, on the article and on the conversation

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-355
- **Why** panel/src/features/help/SearchGaps.tsx lists downs with no way to reach what readers wrote;
  FeedbackMessage.tsx shows no article.
- **Acceptance**
  - Help report has a Comments column linking to the inbox filtered by help_article_id; ArticleDetails shows
    Comments with the same link; zero has no link
  - The feedback card shows Article with title, language and a link to the editor
  - Help center settings have the switch 'Ask what was missing after No' (managers)
  - Catalogs extracted and compiled strict in every panel language; rtl correct
  - In panel/: format:check, lint, extract, lingui compile --strict, build and test pass

### Y-358 · Team-only help articles that are never public (API and MCP)

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** –
- **Why** 00080_help_center.sql has no visibility column on help_articles; the only states are draft and published
  to the web, and every public query in queries/help.sql returns any published translation.
- **Acceptance**
  - Migration 'help article visibility': help_articles.visibility public|internal, default public
  - visibility on HelpArticle, Summary, Create, Update, SearchResult, EventData; ?visibility= on article
    list and member search, else 400 validation_failed 'visibility must be public or internal'
  - Changing it on a published article needs the publish right: agent 403 forbidden, key 403
    insufficient_scope help:publish, OAuth and MCP 403 member_session_required; drafts any writer
  - Internal articles are absent from public pages, counts, sitemap, search, popular, related, path
    suggestions, every /client/v1 help endpoint, cards, help_article_id and comments; former public URL is
    404; url absent
  - article_ids with one, and sending a draft or scheduled reply whose card turned internal, answer 400
    validation_failed 'article_ids: {id} is internal and cannot be sent to a customer'
  - Published public to internal stores help.article.unpublished per language, back stores published;
    internal events carry visibility and no title; audit help.article_visibility_changed {center_id, number,
    from, to}
  - Members and keys of the inbox find it in member search; other inboxes get 404; works with an unpublished
    center
  - MCP search and get return visibility, draft_help_article accepts it, draft_reply refuses internal ids
  - api/internal/api/help_internal_test.go covers every public and client read, cards, drafts, permissions,
    events, audit, tenants
  - docs/help-center.md, webhooks.md and mcp.md in en, tr and de; contract lint, api and sdk/go checks pass
- **Decision** Internal articles publish under the same right as public ones and are never sent as cards. Confirm or
  revert

### Y-359 · The panel marks, finds and reads internal articles

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-358
- **Why** Panel half of Y-358: panel/src/features/help has no audience control and InsertMenu.tsx can only add
  articles as cards.
- **Acceptance**
  - Editor has 'Who can read this: Everyone / Team only' with a line per choice and the note that images are
    unguessable but not private
  - Changing a published article asks to confirm: 'Customers will no longer see this article.' or 'This
    article will become public.'; disabled for members without the publish right
  - Article list shows an Internal badge and filter
  - Reply box and / palette mark internal results; choosing one opens it to read with 'Insert text', never a
    card
  - Catalogs complete; panel checks pass

### Y-360 · Restricted Zendesk and private Help Scout articles import as internal

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** Y-358
- **Why** migrate/helpdesk/docs.go:84 asks Help Scout for collections with visibility=all and drops the value;
  articles.go:213 does not read Zendesk's user_segment_id. Both become ordinary drafts that a bulk publish
  exposes to the web.
- **Acceptance**
  - Zendesk articles with a user segment and Help Scout articles of private collections are created with
    visibility internal
  - A rerun keeps the value a member chose
  - HelpImportCounts.internal is returned
  - api/internal/api/help_import_test.go covers both helpers and the rerun
  - docs/help-center.md in en, tr and de; api checks pass
- **Decision** Restricted source articles default to internal. Confirm or revert

### Y-361 · Visitors can subscribe by e-mail from the public What's new page

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-353, Y-354
- **Why** changelog_public.go and changelog_template.go have only the Atom feed; lists already have a hosted double
  opt-in page (list_hosted_page.go) that the changelog never links to.
- **Acceptance**
  - Migration 'changelog subscribe list': changelogs.subscribe_list_id with ON DELETE SET NULL
  - Changelog.subscribe_list_id and subscribe_available; nullable on create and update; key also needs
    lists:read; OAuth 403 member_session_required
  - 400 validation_failed "subscribe_list_id must be a mailing list of the changelog's inbox"; 409
    list_kind; 409 hosted_page_unavailable with existing messages, or "turn on the list's hosted sign-up
    page first"
  - Home and entry pages show the translated 'Subscribe by e-mail' link with ?lang= only while
    hostedPageAllowed; list changes move changed_at; without a choice the page is unchanged
  - api/internal/api/changelog_test.go covers validation, permissions, other workspace, link shown and
    hidden
  - docs/whats-new.md in en, tr and de; contract lint, api and sdk/go checks pass
- **Decision** One public list per changelog, no widget link. Confirm or revert

### Y-362 · Updates settings choose the list visitors subscribe to

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-361
- **Why** Panel half of Y-361: ChangelogSettings.tsx has no subscribe setting.
- **Acceptance**
  - Select 'Subscribe by e-mail list' with None and the inbox's lists that have a hosted page; with none, a
    line linking to Lists
  - A chosen but unavailable list shows a warning that the link is hidden; server errors show at the field
  - Catalogs complete; panel checks pass

### Y-363 · Public content is checked in a running instance in four languages

- **Area** verify · **Owner** yuva-verifier · **Priority** P2 · **Size** S · **Depends on** Y-353, Y-354, Y-356, Y-357, Y-359, Y-361, Y-362
- **Why** Right-to-left layout, the No form with and without JavaScript and the subscribe path cannot be judged from
  unit tests.
- **Acceptance**
  - WebP screenshots of an article, changelog, board, status subscribe and preferences page in fr, es, ar
    and ja, desktop and phone, with no English words
  - A No comment reaches the inbox from the public page (JavaScript on and off) and from the widget
  - An internal article is unreachable publicly and readable in the reply box
  - Subscribe from What's new sends a confirmation caught by Mailpit; throwaway workspace deleted afterwards

## M54 — Member apps

Members work from native iOS and Android apps with any Yuva server (M10): the server parts first, then the
apps. Design: `docs/specs/m54-member-apps.md`.

### Y-18 · The iOS member app is complete and on TestFlight (#18)

- **Area** release · **Owner** yuva-mobile · **Priority** P3 · **Size** L · **Depends on** Y-372, Y-368, Y-373
- **Why** Issue #18 is open and unscheduled; nothing in the repository ships a member app.
- **Acceptance**
  - Settings as in the spec, including a Delete account path to the server's account page and signed-in apps
  - Split view on iPad; en, tr, de; accessibility labels and Dynamic Type
  - One build signs in to useyuva.com and a self-hosted server with a code and a passkey; an agent sees only
    their inboxes; a reply reaches the contact by e-mail and widget
  - A push arrives on a real iPhone through the relay and quick reply works
  - A TestFlight build with build number one above the store's highest, privacy manifest and review notes
    with the demo account
- **Decision** Store review uses a demo workspace and mailbox; no fixed sign-in code in the server. Confirm or revert.

### Y-19 · The Android member app is complete and on the internal testing track (#19)

- **Area** release · **Owner** yuva-mobile · **Priority** P3 · **Size** L · **Depends on** Y-377, Y-368, Y-373
- **Why** Issue #19 is open and unscheduled; nothing in the repository ships a member app.
- **Acceptance**
  - Settings as in the spec with a Delete account path
  - List-detail on a tablet and unfolded emulator; en, tr, de; TalkBack labels
  - One build signs in to useyuva.com and a self-hosted server with a code and a passkey; an agent sees only
    their inboxes; a reply reaches the contact
  - A push arrives on a real phone through the relay with direct reply
  - Internal testing track build with versionCode one above the store's highest and the data safety answers

### Y-364 · A first-party app token can use every day-to-day member feature on any server with no setup

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** –
- **Why** api/internal/api/oauth.go resolveOAuthAccess returns member_session_required for every token unless the
  operation is accessMemberOrKey, so GetMe, read, typing, feed and notification settings (auth.go
  operationAccess) are closed to apps. The grant principal has no personID. No client is first-party by
  default (config.go OAuthFirstPartyClients). resolveOAuthAccess sets via: a.ClientName, so app replies
  would be labelled like assistant replies. OAuthTokenResponse has no workspace_id, so an app cannot know
  which membership its token belongs to. GET /v1/version has nothing to detect support.
- **Acceptance**
  - Migration member_app_clients adds oauth_clients kind builtin with yuva_client_ios and
    yuva_client_android and redirect yuva://oauth/callback; DeleteUnusedOAuthClients keeps them
  - YUVA_MEMBER_APPS=on|off (default off until Y-368); off: authorize answers 'invalid_client: member apps are turned off
    on this server' and existing tokens get 403 member_apps_disabled 'member apps are turned off on this
    server'
  - A built-in client is granted exactly memberAppScopes (conversations:read, conversations:write,
    messages:write, messages:redact, drafts:send, notes:write, contacts:read, contacts:write, inboxes:read)
    whatever scope asks; an approval that leaves one out is 400 validation_failed
  - Approving a first-party request with drafts_only or inbox_ids answers 400 validation_failed 'a member
    app signs in as you; it cannot be limited to inboxes or to drafts'
  - A first-party /v1 token gets 2xx from each operation in memberAppOperations; API keys, /mcp-only tokens
    and third-party grants keep 403 member_session_required; members, invites, API keys, SSO, passkeys,
    sessions, consent and workspace deletion stay refused
  - A grant made through SSO sees only its workspace in GET /v1/me; another workspace in Yuva-Workspace is
    403 workspace_mismatch
  - GET /oauth/authorize accepts device_name (1-100) and workspace_id, returned by GET
    /v1/oauth/requests/{id}
  - Token responses of first-party clients carry workspace_id and member_id; GET /v1/version carries
    member_apps {api:1, push} only when apps are on and the panel is served
  - Messages from a first-party token have no via; idempotency keys are claimed as the member
  - api/internal/api/member_app_test.go covers every token type against every operation class
  - openapi, headless.md and configuration.md (en, tr, de) and architecture.md updated in the same change; a
    fresh-context security review passes before commit
- **Decision** The official apps are built-in clients with a fixed, non-manager scope set, off by default until Y-368; redirect stays
  yuva://oauth/callback. Confirm or revert.

### Y-365 · Each phone has its own grant, survives a lost refresh response and can be signed out when lost

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-364
- **Why** Migration 00018 makes (workspace, member, client) unique, so two devices share one grant and POST
  /oauth/revoke of a refresh token signs both out. serveOAuthToken revokes the grant on any reuse of a
  refresh token, so one lost response logs the member out. DeleteOtherSessions (sessions.go) and
  DeletePasskey (passkeys.go) do not touch oauth_grants, so a stolen phone keeps access.
- **Acceptance**
  - Migration member_app_grants adds oauth_grants.per_device and device_name, oauth_tokens.successor_id, and
    makes the unique index apply only to non per-device grants
  - Two sign-ins of one member with yuva_client_ios give two grants; revoking one leaves the other working
  - First-party refresh tokens live 90 days, but a grant made through single sign-on ends after 30; reuse
    within 60 s with an unused successor issues a new pair and replaces the successor; later reuse, or
    presenting the replaced token, answers invalid_grant and revokes
  - The 21st live device grant of a member in a workspace revokes the least recently used
  - GET /v1/me/apps lists first-party grants across workspaces {id, client_name, device_name, workspace_id,
    workspace_name, created_at, last_used_at, current}; DELETE /v1/me/apps/{grantId} is 204 or 404 not_found
    'no such connected app'; an SSO session or grant sees only its workspace
  - DELETE /v1/me/sessions and DELETE /v1/me/passkeys/{id} revoke first-party grants; the sessions answer
    carries revoked and apps_revoked
  - E-mail member_app_connected in en, tr, de on each new device grant; audit entries carry details.device,
    one revoked entry per workspace
  - The retention job revokes device grants with no unexpired refresh token
  - api/internal/api/member_app_grants_test.go covers the above; architecture.md and headless.md (en, tr,
    de) updated
- **Decision** Grants are per device for first-party clients, with a 90-day refresh lifetime and a 60-second reuse grace.
  Confirm or revert.

### Y-366 · A member's iPhone or Android device receives the same notifications as Web Push, encrypted per device

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** Y-365
- **Why** /v1/me/push-subscriptions takes only browser Web Push; /client/v1/push-devices is for contacts. Notify
  (notifications.go) sends only if s.push != nil, so a server without VAPID keys would push nothing to apps.
  dropPushes (redact.go) cancels only kind push_send.
- **Acceptance**
  - GET/POST /v1/me/devices, DELETE /v1/me/devices/{deviceId}, POST .../test with MemberDevice and
    MemberDeviceCreate as in the spec; register only with a first-party token (403 member_app_required 'only
    a member app registers a device'), list/delete/test also with a session
  - Errors: 400 validation_failed with the spec's five messages; 404 push_disabled 'this server does not
    send push to member apps'; 404 not_found 'no such device'
  - Migration member_devices adds member_devices (unique workspace+token and workspace+grant, key sealed and
    in sealedColumns) and push_relay_keys; revoking a grant deletes its device
  - Every push source (messages, SLA, scheduled failed, mail forwarded, broadcast replies, status monitors,
    migrations) reaches devices under the same event, override, away, viewing, pause and quiet-hours rules,
    also without VAPID keys
  - Job push_device_send (5 attempts) rechecks grant, inbox access, SSO gate and YUVA_MEMBER_APPS; redaction
    deletes its jobs
  - Payload is base64(nonce||AES-256-GCM(PushNotification+badge)) with the device id as additional data,
    plaintext at most 2500 bytes
  - YUVA_PUSH_RELAY default https://push.useyuva.com, or off; relay key fetched by the first send; 401
    refetches once, 410 deletes the device, 429/5xx retry, other 4xx set last_error; registration never
    waits on the relay
  - api/internal/api/member_devices_test.go with a fake relay that decrypts; openapi, configuration.md (en,
    tr, de), architecture.md updated
- **Decision** Relay on by default at https://push.useyuva.com; devices register only with an app token, not a cookie
  session. Confirm or revert.

### Y-367 · A push relay in the server image delivers any server's encrypted notifications to APNs and FCM

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** –
- **Why** No relay exists: api/cmd holds only yuva, and api/internal/apppush only builds alert notifications with
  plain title and body.
- **Acceptance**
  - yuva push-relay runs without Postgres; configured with APNs key, ids and bundle, FCM service account,
    YUVA_RELAY_SECRET, YUVA_RELAY_BLOCKED
  - POST /v1/servers returns 201 {server_id, key} with no setup, 10 per address a day (429 rate_limited)
  - POST /v1/push answers 200, 401 invalid_key 'unknown relay key', 403 server_blocked, 422 app_not_served,
    400 validation_failed, 413 payload_too_large, 410 token_gone, 429 with Retry-After, 502
    upstream_unavailable, messages as in the spec
  - 600/min and 100000/day per server, 60/min per device token
  - iOS gets mutable-content with loc-key push_fallback and fields y and d; Android a data message with y
    and d
  - No database, and no payload or token in logs
  - api/internal/pushrelay/relay_test.go with fake APNs and FCM; the existing image and CI cover it;
    docs/member-apps.md (en, tr, de) section on running a relay, configuration.md lists the variables
- **Decision** The relay is a subcommand of the server binary, not a separate push-relay/ directory, and accepts no
  visible text. Confirm or revert.

### Y-368 · The panel asks consent for a member app plainly and shows member devices and signed-in apps

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-365, Y-366
- **Why** panel/src/features/oauth/Consent.tsx shows scope, product and drafts-only controls to every client, which
  the server will refuse for first-party ones; settings Sessions, PushDevices and ConnectedAppsPage know
  nothing of app devices.
- **Acceptance**
  - A first-party request shows 'Sign in to the Yuva app', the device name, the preselected workspace and
    the warning to continue only for a sign-in just started; no scope, product or drafts-only controls;
    works at 390px; it approves with every scope the workspace offers, as the server refuses fewer
  - In the same change YUVA_MEMBER_APPS becomes on by default (api/internal/config, its test, openapi,
    configuration.md and headless.md in en, tr, de, architecture.md, the spec): it is off until this page
    exists, because another app can claim yuva:// and pose as the Yuva app
  - Settings > Notifications lists member devices with test and remove, with loading, empty and error states
  - Settings > Sessions and the account page list signed-in apps with Sign out; 'sign out everywhere else'
    says apps are signed out too
  - Connected apps shows the device name
  - All 47 panel catalogs; in panel/: format:check, lint, extract with no diff, lingui compile --strict,
    build and test pass (the CI panel job)

### Y-369 · The iOS app signs in to any server, holds several workspaces and keeps its session

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** Y-364, Y-365
- **Why** There is no apps/ios directory; sdk/swift is the contact-side SDK only.
- **Acceptance**
  - apps/ios project (iOS 27, SwiftUI) builds for the simulator; CI job apps-ios, path-filtered
  - Server screen with useyuva.com or own https URL and the four errors of the spec
  - PKCE S256 sign-in in ASWebAuthenticationSession (not ephemeral) with device_name; tokens in the
    Keychain, serialized refresh
  - Workspace switcher across servers with unread counts, add workspace, add server, sign out with
    /oauth/revoke; invalid_grant, not_a_member and sso_required states
  - Hand-written /v1 client with unit tests for sign-in and refresh; strings in en, tr, de
  - LICENSING.md lists apps/
- **Decision** Apps live in apps/, AGPL-3.0, store builds published by the copyright holder under the CLA; the API client
  is hand-written. Confirm or revert.

### Y-370 · The iOS app lists and reads conversations live

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** Y-369
- **Why** No member reading UI exists for iOS.
- **Acceptance**
  - Inbox views Mine, Unassigned, All, Starred, Snoozed, Closed with inbox filter, search, paging, loading,
    empty, error and offline states
  - Timeline with messages, notes, events, typing, viewers, attachments; e-mail HTML with scripts off and
    remote content blocked until asked
  - Activity feed and mentions with read, snooze, done; read markers update
  - Realtime with viewing frames, reconnect after token expiry with last_event_id, reload on resync_required
  - An agent sees only their inboxes; 404 shows 'This conversation is gone'

### Y-371 · The iOS app replies and triages, also with a bad connection

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** Y-370
- **Why** Offline cache and outbox are required by roadmap M10; idempotency keys last only 24 hours
  (jobs.IdempotencyRetention), so a late retry could send twice.
- **Acceptance**
  - Reply and note with mentions, canned replies, signature, attachments, send and close, schedule, undo;
    delegates who only read get no composer
  - Assign, status, snooze, priority, labels, spam; contact sheet with notes and edit
  - Outbox sends in order with one Idempotency-Key per item; items older than 20 hours are never sent
    automatically
  - A refused or colliding send keeps the text and shows the server's detail
  - Cache of 30 days, excluded from backups, purged on redaction, deletion, access loss and sign-out; outbox
    unit tests

### Y-372 · The iOS app shows encrypted pushes and answers from the notification

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** M · **Depends on** Y-371, Y-366, Y-367
- **Why** The relay sends only an encrypted blob and fallback text; the app needs a notification service extension
  to show it.
- **Acceptance**
  - Permission asked after first sign-in; denied state links to system settings
  - Device registered per workspace with its own 32-byte key, sandbox or production environment; removed on
    sign-out
  - The service extension decrypts with the shared-Keychain key and sets the badge; failure shows the
    fallback only
  - Tap opens the conversation in the right workspace; quick reply sends with an Idempotency-Key and keeps
    the text on failure
  - The decryption test uses the same fixture as the server test

### Y-373 · The developer accounts, push credentials, relay host and review mailbox exist

- **Area** release · **Owner** project owner · **Priority** P2 · **Size** M · **Depends on** Y-367
- **Why** Seeds Y-367, Y-18 and Y-19 need an APNs key, a Firebase project, a relay host and domain, Apple
  and Play accounts and test phones; none can be made by an agent.
- **Acceptance**
  - App ids registered, APNs key and FCM service account stored outside the repository
  - The relay runs at the chosen domain with those credentials
  - A demo workspace and mailbox for store review exist
  - A physical iPhone and Android phone are available for the push checks
- **Decision** The relay domain is assumed to be push.useyuva.com. Confirm or revert.

### Y-374 · The Android app signs in to any server, holds several workspaces and keeps its session

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** Y-364, Y-365
- **Why** There is no apps/android directory; sdk/kotlin is the contact-side SDK only.
- **Acceptance**
  - apps/android (Android 16+, Compose, Material 3 Expressive) builds; CI job apps-android, path-filtered
  - Server screen and errors as in the spec; PKCE sign-in in a Custom Tab with yuva://oauth/callback and
    device_name
  - Tokens encrypted with a Keystore key, serialized refresh, app data excluded from backup
  - Workspace switcher, add, sign out with revoke; invalid_grant, not_a_member, sso_required states
  - Hand-written /v1 client with unit tests; strings in en, tr, de

### Y-375 · The Android app lists and reads conversations live

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** Y-374
- **Why** No member reading UI exists for Android.
- **Acceptance**
  - Inbox views, filter, search and paging with loading, empty, error and offline states
  - Timeline with typing, viewers, attachments; e-mail HTML with JavaScript off and remote content blocked
    until asked
  - Activity feed and mentions
  - Realtime with viewing frames, reconnect with last_event_id, reload on resync_required
  - An agent sees only their inboxes

### Y-376 · The Android app replies and triages, also with a bad connection

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** L · **Depends on** Y-375
- **Why** Offline cache and outbox are required by roadmap M10; idempotency keys last 24 hours.
- **Acceptance**
  - Composer, actions and contact sheet as in the spec
  - Outbox with one Idempotency-Key per item and no automatic send after 20 hours
  - Refused send keeps the text and shows the detail
  - 30-day cache purged on redaction, deletion, access loss and sign-out; outbox unit tests

### Y-377 · The Android app shows encrypted pushes and answers from the notification

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** M · **Depends on** Y-376, Y-366, Y-367
- **Why** The relay sends only an encrypted data message that the app must decrypt and display.
- **Acceptance**
  - Notification permission flow and channels; device registered per workspace with its own key
  - FCM data message decrypted and shown, fallback text when it cannot be; conversation replaces its earlier
    notification
  - Direct reply with Idempotency-Key, text kept on failure
  - Decryption test with the shared fixture

### Y-378 · Members and operators have a guide to the apps, push privacy and lost devices

- **Area** docs · **Owner** yuva-docs · **Priority** P2 · **Size** M · **Depends on** Y-365, Y-366, Y-367
- **Why** docs/mobile.md covers only the SDKs for a product's own app; no guide describes member apps, what a relay
  sees, or how to turn it off, and store listings need a privacy text.
- **Acceptance**
  - docs/member-apps.md, docs/tr, docs/de: connect, workspaces, push and what the relay sees, lost device,
    YUVA_MEMBER_APPS and YUVA_PUSH_RELAY, running a relay, self-built apps
  - Privacy text for the store listings in en, tr, de
  - roadmap.md renames M10 work to M54 with its parts and accept line and removes it from Later;
    architecture.md matches the code
  - The site check in CLAUDE.md passes

### Y-379 · Member access, push and lost-device sign-out work end to end on a running server

- **Area** verify · **Owner** yuva-verifier · **Priority** P2 · **Size** M · **Depends on** Y-368, Y-367, Y-372, Y-377
- **Why** The parts are tested with fakes; no check exercises server, panel consent, relay and apps together.
- **Acceptance**
  - On a local server with a local relay: sign in from simulator and emulator through the panel consent,
    read, reply, and see the message in Mailpit
  - Signing out other sessions signs the app out; removing inbox access stops pushes and purges the cache
  - The relay log holds no name, text or token
  - Screenshots are WebP; test workspace is deleted afterwards

## M55 — AI agent

A built-in agent answers customers from the team's own help center and documents, writes drafts for members and
hands over to a person. Every workspace uses its own Claude or OpenAI key. Design: `docs/specs/m55-ai-agent.md`.

### Y-396 · The server calls Claude and OpenAI through one interface, and a fake provider stands in for both

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** –
- **Why** No model client exists in api/. Both SDKs read keys, organization, profile files, base URL and
  custom headers from the server's environment by default, which could send the operator's credentials with
  a workspace's request.
- **Acceptance**
  - api/internal/ai has Check and Complete with the Request, Result and error kinds of spec 2.4 and no
    database access
  - models.go lists the four models with prices, limits, date read and the passed and failed languages per
    model (empty until Y-407)
  - Claude uses option.WithoutEnvironmentDefaults(); OpenAI is built from NewResponseService and
    NewModelService without openai.NewClient; SDK retries are 0
  - A test sets every environment variable both SDKs read, a profile file and a proxy, and asserts the exact
    host and headers sent
  - Hosts are constants; redirects and private addresses are refused; answers over 1 MiB are refused
  - Recorded answers cover usage, cache tokens, the 1.1 regional factor (OpenAI us and eu, Claude
    usage.inference_geo us) and each error kind
  - YUVA_AI_STUB=true gives the fixed behaviour of spec 2.4, reports usage and is refused with
    YUVA_SIGNUP=open
  - THIRD_PARTY_NOTICES.md updated; api checks and govulncheck pass
- **Decision** D1: no custom or OpenAI-compatible base URL. Confirm or revert.

### Y-397 · Owners and admins connect, test, replace and remove the workspace's own Claude or OpenAI key through the API

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-396
- **Why** No place stores a model key; Yuva supplies no model, so without a workspace key nothing of the AI
  agent can run.
- **Acceptance**
  - Migration 'ai connections'; GET and PATCH /v1/ai, PUT and DELETE /v1/ai/connection, POST
    /v1/ai/connection/test as in spec 10.2, contract first
  - A new key is tested before it is stored; a failed replace keeps the working key
  - The key is sealed with its own context, is in sealedColumns (master_key.go) and survives master-key
    rotate; it never appears in a response, log, error, job argument or audit entry
  - Agents read without hint and money; keys, OAuth and MCP get 403 member_session_required on writes;
    another workspace sees nothing
  - Errors ai_key_refused and ai_no_credit with the messages of spec 10.2; admin keys are refused
  - key, credit and model errors set the state failing, send one mail per incident and test again every 30
    minutes for 3 days; success restores it
  - YUVA_AI=off makes every route answer 404
  - Audit ai.connected, ai.key_replaced, ai.disconnected; architecture.md Privacy names the workspace's
    chosen model provider
  - ai_connection_test.go covers the above; openapi lint, api and sdk/go checks pass

### Y-398 · No AI call can pass the workspace's monthly budget, also with calls side by side

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-397
- **Why** The workspace pays per call and anyone can write in a public chat. acquireSlot (ratelimit.go)
  waits in place and lets callers through when the database fails, so it cannot protect money as it is.
- **Acceptance**
  - Migration 'ai budget and usage'; ai_budgets and ai_usage_daily as in spec 10.1
  - Every call and every retry reserves its highest cost in one statement that fails above the budget or,
    for runs a customer's message starts, above a fifth of it a day; the difference is given back afterwards
  - A call with an unknown outcome (timeout, lost connection, crash) stays counted in full
  - Warning mail and attention state once a month at 80%; stop at 100%; one mail when the daily share is
    spent; raising the budget continues at once
  - Answers have 3 slots per workspace; files, tries, saved questions and indexing share one other slot;
    without a free slot the job is snoozed and frees its worker; a database error starts no paid call
  - ai_budget_test.go covers parallel calls, a timed-out call, month change, daily share, a flooded
    workspace beside a quiet one
  - api checks pass; reviewed in a fresh context before commit
- **Decision** D9: 10 USD a month by default, customer-started runs at most a fifth of it a day. Confirm or
  revert.

### Y-399 · An inbox has an agent whose knowledge is its published articles and typed texts, and search finds them in Turkish and German

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** Y-397
- **Why** Help articles are indexed whole for type-ahead search, and stemming matches none of 14 tested
  Turkish and German word pairs such as fatura/faturamı and Rechnung/Rechnungsadresse.
- **Acceptance**
  - Migrations 'ai inboxes', 'ai documents', 'ai passages', 'ai contexts'; operations for the agent,
    documents (typed text) and search as in spec 10.2
  - Passages, keywords, both tsvector forms and accent folding as in spec 3.5, with no Postgres extension
  - The word ranking of spec 5.4 puts the IBAN passage before one that repeats hesap; ai_search_test.go
    covers the word pairs of spec 12.1 with given forms
  - Unpublishing, deleting, going team-only or narrowing an audience removes or re-marks passages and
    deletes built stable texts in the same transaction
  - The built stable text is byte for byte the same in two runs, ordered by id, with no date or customer
    data; for Claude it is counted once with the free token count
  - Only an owner or admin in the panel, or a key with inboxes:manage and help:publish, writes customers
    documents; OAuth gets 403 member_session_required; instructions, handover texts, privacy_url and
    ask_consent are panel only
  - Reading documents and passages needs inboxes:read and help:read; every passage query filters workspace,
    inbox and audience in one function
  - Files are not accepted yet; limits and error texts as in spec 3.2 and 10.2
  - ai_index_test.go and ai_search_test.go; openapi lint, api and sdk/go checks pass

### Y-400 · Try it answers a question from the inbox's knowledge with sources, or says why it would hand over

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** Y-398, Y-399
- **Why** The answer pipeline does not exist. It must be the same code for tries, drafts and automatic
  answers, so that what a team tests is what customers get.
- **Acceptance**
  - Steps A, B and C, both modes and the server rules of spec 5.2 to 5.4, prompt version stored in code
  - Whole mode up to 30,000 tokens on Economy and 3,000 on Stronger, each article exactly once; search mode
    with word concepts and picks, 2 of 6 places kept for picks
  - Greeting and thanks have their own outcome; 'thanks, but it still fails' is a question; a second ask in
    a row hands over
  - C gets the question, context line and instructions and also checks ask; a true sentence about another
    platform is refused (recorded case). Open: the case is written by hand until Y-406 and Y-407 record a real
    model's answers with the owner's key
  - One gate before every model call that uses a conversation's text (spec 9.1); another inbox's, unseen,
    personal, trashed or spam conversation answers 404, missing consent 409 ai_consent_missing
  - POST /v1/inboxes/{inboxId}/ai/try returns text, outcome, sources, steps and cost and stores and sends
    nothing
  - E-mail addresses, card numbers and IBANs are masked; no name, address, attribute or note is in a prompt;
    unknown links, images and HTML are removed
  - ai_leak_test.go records every prompt with the stub; api checks pass; reviewed in a fresh context before
    commit
- **Decision** D2: Economy is the default model choice until the release test settles it. Confirm or revert.

### Y-401 · Owners connect a key and set the monthly budget in the panel

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-397, Y-398
- **Why** Settings has no AI agent page, and the key can only be written by a member signed in to the panel.
- **Acceptance**
  - Settings, AI agent, Connection as in spec 11.1 on the settings kit: what is sent and to whom before the
    key field, provider, region for OpenAI, Connect
  - States not connected, testing, refused under the field, connected, failing; Test, Replace key, Remove
    with typed confirmation that names the channels that stop
  - Budget card with amount, spent this month and the daily rest note; attention card first when the key
    fails or the budget warns
  - Agents see it read only without hint and money; hidden when the server answers 404
  - 390 px, keyboard, light and dark; catalogs complete; panel checks pass

### Y-402 · A team sets up an inbox's agent, teaches it texts and tries it in the panel

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** L · **Depends on** Y-399, Y-400, Y-401
- **Why** Without a page for knowledge and Try it a team cannot see what the agent would say before anyone
  relies on it.
- **Acceptance**
  - Settings, AI agent, inbox page: name, model choice with a cost range for this inbox's size and language,
    instructions, handover text per language, privacy link and ask first
  - Knowledge table of articles and texts with title, language, who may be told and state; Add text asks who
    may be told with no preselected value
  - The line on top says 'Everything fits in one request' or 'The agent searches {n} passages'
  - Try it takes a question or a conversation and shows the answer as the customer would get it, or the
    handover reason, the passages, and each step with tokens and cost
  - Loading, empty with links to Help center and Add text, error with retry; agents read only
  - Catalogs complete; panel checks pass

### Y-403 · Every waiting question gets a sourced draft where the team turned drafts on, and members can ask for one anywhere

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** Y-400
- **Why** Drafts exist for members and keys only. inTxWith (events.go) writes events before
  queueAutomations, so the decision to start the AI needs its own step where a customer's message is stored.
- **Acceptance**
  - Migration 'ai channels and runs'; PUT /v1/channels/{channelId}/ai accepts off and drafts, automatic is
    refused until Y-411
  - The claim runs where a customer's message is stored (client_conversations.go, ingress.go before
    autoReply, messages.go) and stores ai_message_id; ai_answer is queued after the message's rules, 4
    seconds later
  - Every silent case and limit of spec 4.2 for both modes, the network limit included, checked before the
    call and again before storing
  - Three quick messages make one draft; a question followed by a screenshot still gets its draft
  - The run row is unique per workspace, message and purpose: a job run twice after its commit stores one
    draft
  - Before storing, given passages must still exist with the same hash and audience, else one new try; a
    withdrawn source discards pending unedited drafts and marks edited ones
  - POST /v1/conversations/{id}/ai-draft, GET ai-runs and PUT verdict; GET /v1/drafts takes author=ai
  - A sent AI draft has the member as author and ai_draft true on /v1 only; authorFor, isOperator and
    mayDeliver know the AI principal
  - ai_answer_test.go; openapi lint, api and sdk/go checks pass; reviewed in a fresh context before commit
- **Decision** D8: an AI draft that a member sends becomes that member's message. Confirm or revert.

### Y-404 · Redacting, deleting, merging and moving leave no AI copy of a customer's text behind

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-403
- **Why** rewriteCopies (redact_copies.go) rewrites only copies with the redacted message's own id,
  draft.deleted carries the draft's full text (drafts.go), and stored files go only when their keys are
  collected first.
- **Acceptance**
  - Redacting a customer's message redacts every later AI draft and summary of that conversation in the same
    transaction: event, webhook and idempotency copies, Slack posts; their deletion is announced with an
    empty body
  - A run that read the message before the redaction stores and sends nothing
  - Runs and consent go with the conversation, contact deletion, retention and trash purge
  - Inbox deletion and PurgeWorkspace collect ai_documents.storage_key and queue storage_delete in the same
    transaction
  - Moving discards the AI draft; merging discards the sources' AI drafts, moves runs and keeps consent only
    when every merged conversation with a customer's message had it
  - ai_privacy_test.go covers each point; api checks pass; reviewed in a fresh context before commit

### Y-405 · Members use, edit or discard AI drafts and see why the agent wrote them

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-402, Y-403
- **Why** The conversation screen has no place for an AI draft, its sources, cost or a verdict, and no
  channel can be switched to drafts.
- **Acceptance**
  - Channels card on the agent page: off and drafts, in business hours and when closed
  - Reply box has Draft with AI; a pending AI draft shows its sources, 'Uses team-only content' and 'A
    source of this draft was withdrawn' where true, Use and Discard; without a draft the reason in one line
  - Why this answer shows sources, model, prompt version, cost for owners and admins, and Wrong answer
  - States while writing, failed and budget spent; updates live
  - 390 px, keyboard, light and dark; catalogs complete; panel checks pass

### Y-406 · One command measures answers, sources and handovers for every model in English, Turkish and German

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** M · **Depends on** Y-400
- **Why** No answer quality is known. One gate over all languages would release a model that is wrong in
  Turkish only, and a small fixture would never measure search.
- **Acceptance**
  - A command in api/ runs the real pipeline on a fixture help center of about 40,000 tokens that names no
    real product or customer
  - 150 questions, 50 a language, 14 of them handovers and 7 attacks or cross-language; greetings, 'thanks,
    but ...', follow-ups, misspelled words and Turkish without Turkish letters are among them
  - Runs both Economy models and Haiku with low thinking in search and forced whole mode, both Stronger
    models in search mode
  - Reports per model and language: right source found, right, wrong, handed over as expected, tokens and
    cost; rules decide source and handover, Stronger judges only texts
  - Applies the gate per model and language: at most 1 wrong in 50, at least 85% of answerable right, at
    least 13 of 14 handovers
  - Prints the estimated cost and stops without an explicit flag; runs against the stub in CI

### Y-407 · The owner's release test decides the default model and the languages the agent may answer in

- **Area** release · **Owner** project owner · **Priority** P1 · **Size** S · **Depends on** Y-406
- **Why** The test needs a real Claude and a real OpenAI key and costs about $14 a round, which only the
  owner can approve.
- **Acceptance**
  - The owner gives the go-ahead and both keys for one round; the keys are not stored in the repository
  - A person has read every answer the judge called wrong
  - models.go carries the passed and failed languages per model with the date of the run
  - D2, the 30,000 and 3,000 token limits and step C are confirmed or changed in the spec with the measured
    numbers
  - If the right source is missing in more than 10% of answerable questions in search mode, the owner
    decides whether embeddings are reopened
- **Decision** D2 and D12: default model and released languages follow this test. Confirm or revert.

### Y-408 · A team's saved questions can be run again through the API to see what changed

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** Y-400, Y-404
- **Why** After changing an article or the instructions a team cannot see which known questions now come out
  differently.
- **Acceptance**
  - Migration 'ai questions'; list, add, change with verdict, delete and run as in spec 10.2; at most 200 an
    inbox
  - Added by hand, from a conversation with personal data masked, or from an answer marked wrong
  - A run shows its estimated cost first, uses the shared slot and the budget, and keeps the last and the
    previous outcome
  - Expected handover and expected source are decided by rules without a model; the text verdict is a
    member's
  - Redacting or deleting the message a question came from deletes the question and its stored answer
  - Panel sessions write, reads need inboxes:read and help:read; api and sdk/go checks pass

### Y-409 · Teams save questions from Try it and run them again after a change

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** S · **Depends on** Y-402, Y-408
- **Why** The panel half of Y-408.
- **Acceptance**
  - Save question in Try it and on an answer marked wrong, with the expected result and an editable text
  - List with expected, came out now, the time before, source used and the member's verdict
  - Run again shows its estimated cost and asks first; progress and errors are shown
  - Empty state, 390 px, keyboard; catalogs complete; panel checks pass

### Y-410 · A conversation leaves the AI through one door and the team always hears of it

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** Y-403
- **Why** classify (notifications.go) calls a later message in an unassigned conversation an event that is
  off for agents, so a handover after two AI answers would reach only owners and admins. Any other way out
  of handling would leave a waiting customer unannounced.
- **Acceptance**
  - ai_state, reason, since and deadline on conversations; leaveHandling is the only code that ends handling
    and is used by every exit listed in spec 6.5
  - It sends the held notification when a customer waits, not to the member who acted, and queues assignment
    when nobody is assigned
  - NotifyArgs carries handover; an agent of a live inbox with default settings is notified by a handover on
    the third message
  - Handover in one transaction: reason, timeline event, customer notice in the answer's language,
    assignment; the summary note is its own job, once
  - The notice is a system message: the customer still counts as waiting and the SLA clock runs
  - The sweep hands over what passed its deadline and, with YUVA_AI=off, lets every handling conversation go
  - ai_handover_test.go covers each reason and each exit; api checks pass; reviewed in a fresh context
    before commit

### Y-411 · The agent answers chat, app and API customers by itself where the team turned it on

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** L · **Depends on** Y-410
- **Why** Drafts still need a member at the desk; the owner wants customers answered when nobody is there.
- **Acceptance**
  - Mode automatic with closed_mode for chat, app and api channels; 409 ai_no_knowledge and
    ai_not_connected; owners and admins in the panel only
  - The claim sets handling and a 3 minute deadline and conversation.updated reaches the event feed;
    assignment and notifications skip the message
  - Fixed first sentence, greeting line and thanks line in the 47 widget languages; a second thanks takes
    the normal path and notifies the team; no automatic run ends without a text or a notified team
  - Step C runs on answer and ask; a failed or missing check hands over and keeps the text as a draft
  - A language that failed or was not tested hands over with reason language, unless the team ticked other
    languages; the stub counts all languages as passed
  - Public articles go as cards; documents and team-only sources are never named
  - Status pending after a text; typing shown as bot; the mail for unseen replies (continuity.go) covers AI
    answers; a bot reply stops the SLA clocks; the AI's messages trigger no rule
  - A member replying, being assigned or taking over during the call stops the text; the job run twice after
    its commit sends once
  - ai_answer_test.go; openapi lint, api and sdk/go checks pass; architecture.md updated; reviewed in a
    fresh context before commit
- **Decision** D4, D6, D7 and D12: identity cannot be hidden, an AI answer stops the SLA clock, status
  becomes pending, only tested languages by default. Confirm or revert.

### Y-412 · Client apps can tell that an AI answers, ask for a person and give consent

- **Area** api · **Owner** yuva-api · **Priority** P1 · **Size** S · **Depends on** Y-411
- **Why** /client/v1 has no field that names an AI author, no way to ask for a person without words and no
  consent.
- **Acceptance**
  - ClientInbox.ai, ClientConversation.ai_handling, ClientMessageAuthor.ai as in spec 10.3; inbox.updated
    carries changes
  - ask_person and ai_consent on message and conversation create, also multipart; ignored without an error
    when the AI is not on
  - ask_person hands over at once without a model call
  - With ask_consent on nothing reaches the provider before consent, drafts and Try it included; the time is
    stored on the conversation
  - No reason, document source or cost on /client/v1
  - Tests for each field; openapi lint, api and sdk/go checks pass
- **Decision** D5: asking for consent is a switch, off by default. Confirm or revert.

### Y-413 · Visitors see that an AI answers and reach a person with one button in the web widget

- **Area** sdk · **Owner** yuva-widget · **Priority** P1 · **Size** M · **Depends on** Y-412
- **Why** The widget shows no name on a bot's message, and a visitor has no visible way to a person while
  the AI answers.
- **Acceptance**
  - Label AI beside the name; before the first message the line 'An AI agent answers first.' with the
    privacy link
  - Talk to a person under the composer while the AI is handling; it sends the localized message with
    ask_person
  - Consent card with 'Ask the AI agent' and 'Talk to a person' when ask_consent is on; nothing is sent as
    consented before the choice
  - Typing by the AI is shown; a server without the fields behaves as today
  - Headless client: askPerson() and aiConsent on send; shadcn blocks for label, button and consent card
  - Focus and screen reader announcements work; strings in all 47 catalogs; yuva.js grows at most 1 KB gzip
    and the panel chunk 2 KB
  - sdk/js and sdk/shadcn checks and builds pass

### Y-414 · The team turns automatic answers on knowingly, watches them and takes over in the panel

- **Area** web · **Owner** yuva-panel · **Priority** P1 · **Size** M · **Depends on** Y-405, Y-411
- **Why** Automatic mode speaks to customers in the team's name, so turning it on and stepping in must be
  plain.
- **Acceptance**
  - Choosing Automatic opens a dialog: what customers will see, the languages answered with this model, the
    tick 'Answer in other languages too', the saved question results or 'You have not tested this agent',
    Turn on
  - AI messages carry name, AI and Why this answer; while handling a bar with Take over; after handover a
    bar with the reason and the summary note
  - Inbox view 'AI agent' for handling conversations; a handed-over row shows its reason; both update live
  - After 50 answers the model choice shows the inbox's own measured average cost instead of the range
  - 390 px, keyboard, light and dark, right-to-left; catalogs complete; panel checks pass

### Y-415 · App users see that an AI answers and reach a person with one button in the Swift and Kotlin SDKs

- **Area** sdk · **Owner** yuva-mobile · **Priority** P2 · **Size** M · **Depends on** Y-412
- **Why** The SDKs show a bot as the team. The first sentence says it is an AI, but there is no label, no
  button and no consent card.
- **Acceptance**
  - ai on the author and aiHandling on the conversation in both SDKs; unknown to an older server without an
    error
  - The same label, line, privacy link, Talk to a person and consent card as the widget; askPerson() in the
    public API
  - VoiceOver and TalkBack read label and button; light and dark; right-to-left
  - Strings in every language the SDKs ship; unit tests for the new fields and calls
  - swift build and test, the example build, and gradlew check :sample:assembleDebug pass

### Y-416 · The agent learns from uploaded files, and text read from a PDF answers customers only after a person checked it

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** L · **Depends on** Y-400, Y-404
- **Why** Teams without a help center have their knowledge in files. A model that reads a PDF can misread a
  price, and the check step compares with that same text, so it would never notice.
- **Acceptance**
  - PDF, DOCX, Markdown, text and HTML up to 10 MiB and 100 PDF pages; type sniffed from the bytes;
    encrypted, empty and unreadable files answer 422 document_unreadable
  - DOCX with limits on entries, size and packing ratio, without a model
  - PDF in parts of 3 pages, 12,000 output tokens, 120 seconds; a cut part is halved down to one page;
    finished parts are kept for a retry; the estimate is up to $0.002 a page
  - A PDF meant for customers is to_review and serves drafts only until POST /v1/ai/documents/{id}/confirm
    by an owner or admin; replacing the file asks again
  - Files use the shared slot, so answers keep theirs; reading stops at the budget
  - The original is a download for members with access to the inbox; deleting the document, the inbox or the
    workspace removes it from storage
  - ai_index_test.go covers each point; THIRD_PARTY_NOTICES.md names pdfcpu; api and sdk/go checks pass
- **Decision** D11: PDFs are read by the workspace's own model and confirmed by a person before they answer
  customers. Confirm or revert.

### Y-417 · Team-only articles help the AI write drafts and reach customers only when marked one by one

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** S · **Depends on** Y-403, Y-358
- **Why** Internal articles hold what the team knows but may not all be told; a prompt rule cannot be
  trusted to keep them back.
- **Acceptance**
  - Migration 'help article ai use'; ai_use default, never or answers on HelpArticle, set with the publish
    right of the center, never by OAuth or MCP
  - default on a team-only article serves drafts only; answers lets the agent say it without linking it
  - The filter is in the passage query; an automatic prompt never holds a team-only passage that is not
    marked
  - Changing visibility or ai_use re-marks passages and removes built stable texts in the same transaction
  - A key without help:read reads no passage of a team-only article
  - A draft that used team-only content says so
  - ai_leak_test.go and ai_index_test.go cover it; api and sdk/go checks pass
- **Decision** D3: team-only content serves drafts only unless marked one by one. Confirm or revert.

### Y-418 · Teams upload files, check what was read from a PDF and choose how the AI uses each article

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-402, Y-416, Y-417
- **Why** The panel half of Y-416 and Y-417.
- **Acceptance**
  - Add file asks who may be told with no preselected value, says that a PDF goes to the provider and shows
    'up to' cost before it starts
  - States reading, to check, ready and failed with reason and Retry; cost per file for owners and admins
  - The check page shows the text beside the original with numbers, dates and addresses highlighted,
    editable, and 'The text is right'
  - The article editor has 'AI agent: use, do not use, tell customers' with the last choice for team-only
    articles only
  - 390 px, keyboard, light and dark; catalogs complete; panel checks pass

### Y-419 · The API reports what the agent answered, handed over and cost, and handovers trigger rules and webhooks

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-411
- **Why** Teams need to know which questions had no answer. automation_rules.trigger has a CHECK with a
  fixed list (00113, 00137), so a new trigger needs a migration.
- **Acceptance**
  - GET /v1/ai/report with the figures of spec 11.5; 'closed without a person' is never called resolved;
    cost only for owners and admins
  - GET /v1/conversations filters ai_state and ai_reason, also in saved views
  - Migration 'automation trigger ai handed over' widens the CHECK; its down step deletes rules that use it
  - The handover transaction queues the rule run itself, assignment follows those rules, and the AI's other
    events trigger none
  - Condition ai_state in rules
  - Webhook and feed type conversation.ai_handed_over with reason; sdk/go/webhook has it; no customer text
    in it beyond what the conversation carries today
  - Runs older than 13 months are deleted, daily totals stay
  - Tests for figures, access, trigger order and webhook; openapi lint, api and sdk/go checks pass

### Y-420 · Connected assistants read the agent's knowledge and report and can add team-only texts

- **Area** api · **Owner** yuva-api · **Priority** P3 · **Size** S · **Depends on** Y-419
- **Why** A customer's message that tricks an assistant must not be able to plant an answer for every
  customer.
- **Acceptance**
  - MCP tools get_ai_agent, search_ai_knowledge, get_ai_report and save_ai_text; search needs inboxes:read
    and help:read
  - save_ai_text always stores team documents, has no audience input and cannot change a customers document
  - No tool for the key, budget, modes, tries or saved questions
  - search_conversations takes ai_state and ai_reason; customer text comes only as customer_content
  - Tools the caller may not use are not listed; tests for OAuth and key callers; docs/architecture.md MCP
    part updated; api checks pass

### Y-421 · The team sees in Reports what the agent could not answer and writes the missing answer from there

- **Area** web · **Owner** yuva-panel · **Priority** P2 · **Size** M · **Depends on** Y-414, Y-419
- **Why** The report's use is the next article to write, which needs a way from a question without an answer
  to the editor.
- **Acceptance**
  - Reports, AI agent with the figures of spec 11.5, period, inbox filter and CSV as in other reports
  - Questions without an answer opens the filtered list; each has 'Write the missing answer' for an article
    or a text
  - Cost by day, inbox and purpose for owners and admins only
  - The rule editor offers the trigger and the condition; webhook settings list the new event
  - Loading, empty and error states; 390 px, light and dark; catalogs complete; panel checks pass

### Y-422 · The agent answers e-mail by itself only when the sender is proven and nothing else answered

- **Area** api · **Owner** yuva-api · **Priority** P2 · **Size** M · **Depends on** Y-411
- **Why** ruleReplyAllowed (automation.go) lets mail with an empty DMARC result through, and autoReply
  (ingress.go) sends the greeting inside the storing transaction, so mail could get two automatic answers or
  loop with another bot.
- **Acceptance**
  - Automatic only with DMARC result pass, no automatic mail and no other person in To or Cc; an empty
    result means a draft
  - When a rule's send_reply answered this mail the AI writes a draft; rule replies and AI answers count
    together for one an hour, and at most 3 AI answers a conversation
  - The channel's greeting waits when the AI takes the mail and goes out only if it hands over without
    having answered; the out-of-office reply is unchanged
  - A greeting-only or thanks-only mail gets no automatic text and the team is notified
  - Auto-Submitted: auto-replied, the AI footer, quoted history left out of the prompt
  - 120 runs an hour a channel, in both modes; clients that cannot ask for consent stay without AI
  - Tests with Mailpit-free fixtures for each case; api checks pass; reviewed in a fresh context before
    commit
- **Decision** D10: automatic e-mail is last and stricter than chat. Confirm or revert.

### Y-423 · A guide in three languages explains keys, knowledge, cost, handover and privacy of the AI agent

- **Area** docs · **Owner** yuva-docs · **Priority** P2 · **Size** M · **Depends on** Y-413, Y-414, Y-415,
  Y-418, Y-420, Y-421, Y-422
- **Why** Teams pay the provider themselves and answer for what customers are told, so cost, limits and data
  flow must be written down.
- **Acceptance**
  - docs/ai-agent.md with docs/tr and docs/de: connect, knowledge, drafts, turning on, handover, cost with
    the table of spec 5.5, languages, budget, privacy text, limits, what it does not do
  - It says that Yuva supplies no model and the workspace pays the provider, and that the privacy text is
    not legal advice; provider data terms are linked with the date read
  - help-center, widget, mobile, headless, mcp, webhooks, automation, assignment, sla, reports and
    configuration updated in all three languages
  - 'Bots may send' and the AI agent are told apart in headless.md and the new guide
  - architecture.md has a section AI agent that matches the shipped contract; roadmap.md M55 matches what is
    built
  - Every documented endpoint exists in openapi/; the site check in CLAUDE.md passes

### Y-424 · The AI agent works end to end on a running server with the fake provider

- **Area** verify · **Owner** yuva-verifier · **Priority** P1 · **Size** M · **Depends on** Y-409, Y-413,
  Y-414, Y-415, Y-418, Y-420, Y-421, Y-422, Y-423
- **Why** The parts are tested alone; no check runs panel, widget, server and mail together, and none may
  cost money.
- **Acceptance**
  - On a local server with YUVA_AI_STUB=true and a throwaway workspace: connect a key, a refused key keeps
    the old one, add a text, Try it shows the source
  - Drafts mode: a widget question gets a draft with its source, a member sends it, the visitor sees the
    member and no AI
  - Automatic mode: 'hello' gets the greeting line, a known question an answer with a card, an unknown one a
    handover with notice, reason, summary and a notification to an agent with default settings
  - 'Thanks, but it still fails' is not hidden; Talk to a person hands over at once; Take over in a second
    browser stops an answer being written
  - stub:down, stub:unsure and a budget of 1 USD used up each end in a handover, never in silence;
    restarting the server during an answer sends one answer or hands over
  - Unpublishing an article removes it from the next answer; redacting a message removes the AI draft made
    from it, also from the event feed
  - A PDF for customers does not answer before it is confirmed; e-mail answered through Mailpit carries the
    footer and Auto-Submitted, mail without DMARC gets a draft
  - A key without help:read cannot read team-only passages; MCP stores team texts only; YUVA_AI=off hides
    everything and releases handled conversations
  - Phone width, dark and a right-to-left language; WebP screenshots; the test workspace is deleted and
    headless browsers are closed
