# New panel API plan: migration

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


Area: migrations (`yuva-migration`). Board: `MigrationRun` (Copy step, `/migrations/:id/copy`).
Both gaps keep the source read-only: they read Yuva's own work rows and send mail from Yuva's server
mailer; nothing new talks to the source mailbox or help desk.

## Gaps

| Gap | Verdict | Reason or design summary | Package | Size |
|---|---|---|---|---|
| Periods ready: copied per month (`MigrationCounts.months`) | build | Not in the contract (`MigrationCounts` has totals only, `MigrationProgress` per folder only). Allowed: the copy already goes newest thread first by `migration_threads.last_at`, so months fill from the newest back. `MigrationCounts.months[]` (`month` `YYYY-MM` UTC, `conversations`, `done`, `failed`), recounted from `migration_threads` with the other counts, stored in `migrations.counts`, carried by `Migration` and `migration.progress`. No new table. MCP `get_migration` gets `ready_since`. | MIG-1 | S |
| E-mail me when done (`MigrationOptions.notify`) | build, changed shape | Not in the contract. Not as `MigrationOptions.notify`: options can be changed only up to `ready` and any change sends a ready migration back to a new dry run (architecture "Engine": "any change to a ready migration's options sends it back for a new dry run"; `update` is not an action while `copying`), and the board's "e-mail me" is per person while options are shared. Instead a per-member choice: `PUT /v1/migrations/{id}/notify` (member session), `Migration.notify_member_ids`, on by default for the member who creates and the member who starts it. A River job on `copying → syncing/completed` and on entering `needs_attention` mails those members through the server mailer (en, tr, de), counts and a link only, never imported subjects or addresses. | MIG-2 | M |
| Panel: timeline and checkbox on the Copy step | build | Reads `counts.months`, `notify_member_ids`; calls `PUT …/notify`; drops the two "Öneri" badges. | MIG-3 | S |
| Guides | build | `docs/migrate.md` step 6 and API table, `docs/tr/`, `docs/de/`. | MIG-4 | S |

Order: MIG-1 and MIG-2 (one `yuva-api` agent, MIG-1 first: both touch the migrations part of
`openapi.yaml` and `queries/migrations.sql`), then MIG-3 (`yuva-panel`) and MIG-4 (`yuva-docs`) in
parallel.

## MIG-1 Periods ready (`yuva-api`, S)

### Contract (`openapi/openapi.yaml`, components: `MigrationCounts`, new `MigrationMonth`)

`MigrationCounts` gains an optional property (not in `required`, so stored counts from before stay
valid):

```yaml
        months:
          type: array
          description: |
            The conversations to import (help desks: tickets) by the calendar month (UTC) of their
            newest message, newest month first; months with none are left out. The copy goes newest
            first, so months fill from the newest back. Recounted with the other counts, at most
            every 30 seconds while copying and whenever the copy starts, pauses, stops or ends;
            absent until a dry run planned the copy.
          items:
            $ref: "#/components/schemas/MigrationMonth"
```

```yaml
    MigrationMonth:
      type: object
      description: |
        A month is ready when `done` equals `conversations` and `failed` is 0: every conversation
        whose newest message falls in it is in Yuva.
      required: [month, conversations, done, failed]
      properties:
        month:
          type: string
          pattern: "^[0-9]{4}-[0-9]{2}$"
          examples: ["2025-11"]
        conversations:
          type: integer
          format: int64
          description: Conversations to import whose newest message falls in the month.
        done:
          type: integer
          format: int64
          description: Of those, the ones whose every message was handled (imported, already in Yuva, skipped or failed).
        failed:
          type: integer
          format: int64
          description: Of those, the ones with a failed message; "Retry failed items" plans them again.
```

`Migration.counts` and `MigrationProgress.counts` (the `migration.progress` signal) carry it with no
other change. No new path, scope or role: whoever reads a migration today reads its months.

### Data

No migration file and no new table. The months are computed from `migration_threads`
(`workspace_id`, `migration_id`, `last_at`, `items`, `done`) and the failed items, and stored inside
`migrations.counts` (jsonb) with the totals, so they outlive the 30-day sweep of the work rows and
are read for free by `GET`.

New query in `api/internal/store/queries/migrations.sql`:

```sql
-- name: MigrationMonthCounts :many
SELECT to_char(date_trunc('month', t.last_at AT TIME ZONE 'UTC'), 'YYYY-MM')::text AS month,
    count(*)::bigint AS conversations,
    count(*) FILTER (WHERE t.done >= t.items)::bigint AS done,
    count(f.thread_key)::bigint AS failed
FROM migration_threads t
LEFT JOIN (SELECT DISTINCT thread_key FROM migration_items
           WHERE workspace_id = @workspace_id AND migration_id = @migration_id AND state = 'failed') f
    ON f.thread_key = t.thread_key
WHERE t.workspace_id = @workspace_id AND t.migration_id = @migration_id
GROUP BY 1
ORDER BY 1 DESC;
```

The failed lookup uses `migration_items_state_idx`; the thread scan uses the primary key prefix.
No new index: the query runs at most every 30 seconds per running migration, next to the existing
`MigrationCopyCounts` that already groups every item every 2 seconds.

### Code

- `api/internal/api/migration_engine.go`: `refreshMigrationCounts` gains a `months bool` argument.
  With `true` it runs `MigrationMonthCounts` and sets `total.Months`; with `false` it copies
  `Months` from the counts stored on `m`, so a recount without months never drops them. `flush`
  passes `force || time.Since(r.lastMonths) >= 30*time.Second` (new field `lastMonths` on
  `migrationRun`); every other caller (`migration_actions.go` retry and the action paths,
  `migration_copy.go`, `migration_helpdesk_copy.go`, `migration_sync.go`) passes `true`.
- `api/internal/api/mcp_migrations.go`: `mcpMigrationCounts` gains `ready_since` (`YYYY-MM`,
  omitted when empty): the oldest month such that it and every newer month in `months` are ready
  (pure helper `monthsReadySince([]oas.MigrationMonth) string`). The full list is not put in the
  tool answer (a mailbox of 20 years is 240 rows). Tool descriptions unchanged except
  `get_migration`'s one line: "`counts.ready_since`: every conversation from that month on is in
  Yuva."
- Regenerate (`go generate ./...` in `api/` and `sdk/go/`).

### Tests

- `migrations_test.go` (Postgres): a migration with threads at `2025-10-31T23:30Z`,
  `2025-11-01T00:00Z` and two in `2026-01`, one done, one with a failed item; after
  `refreshMigrationCounts(…, true)` `counts.months` is `2026-01, 2025-11, 2025-10` (no `2025-12`),
  with the expected `conversations`, `done`, `failed`; `GET /v1/migrations/{id}` returns the same.
  A second call with `false` after deleting a thread row still returns the stored months.
  After `POST …/retry` the failed thread counts neither `done` nor `failed`.
- `migration_dovecot_test.go` (fixture): after the copy ends, the sum of `months[].conversations`
  equals the migration's `migration_threads` rows and every month is ready (not `estimate.conversations`, which leaves out threads that continue a conversation the channel has); the fixture mailbox is still
  byte-identical (the existing assertion stays in the same test).
- `mcp_migrations` unit test for `monthsReadySince`: all ready, a gap in the middle (answer is the
  month after the gap), newest month not ready (empty), empty list.

### Files

`openapi/openapi.yaml` (`MigrationCounts`, new `MigrationMonth` next to it),
`api/internal/store/queries/migrations.sql`, generated `store` and `oas` code,
`api/internal/api/migration_engine.go`, the callers listed above, `api/internal/api/mcp_migrations.go`,
`api/internal/api/migrations_test.go`, `api/internal/api/migration_dovecot_test.go`, `sdk/go` generated.
Check: the `openapi/` and `api/`, `sdk/go` rows of the root CLAUDE.md.

## MIG-2 E-mail me when done (`yuva-api`, M; after MIG-1)

### Why not `MigrationOptions.notify`

The board puts the checkbox on the running copy and words it for the viewer ("e-mail me"). Options
are shared by every manager, are writable only up to `ready` (`update` is not an action while
`copying`), and any change to a ready migration's options sends it back for a new dry run
(`docs/architecture.md`, Moving to Yuva, Engine). A mail choice must not replan a copy, so it is a
per-member setting of its own, like the analytics report subscription.

### Contract

New path after `/v1/migrations/{migrationId}/finish`:

```yaml
  /v1/migrations/{migrationId}/notify:
    put:
      operationId: setMigrationNotify
      summary: E-mail me when the copy ends or needs attention
      description: |
        Whether the calling member gets an e-mail when the copy ends (`copying` becomes `syncing`,
        or `completed` for an export file) and each time the migration stops in `needs_attention`
        (at most one such mail an hour). On by default for the member who created the migration
        and the member who started it, until they choose. The mail goes to the member's sign-in
        address in their language and holds the mailbox address, the counts and a link to the
        migration, never a subject or an address from the imported mail.

        `409 migration_state` once the migration is `completed`, `cancelled`, `removing` or
        `removed`. `422 notify_address_is_source` when the member's address is the migration's
        `source_address` (the mail would land in the mailbox being copied).

        Owners and admins, with a member session only (`403 member_session_required` for API keys
        and OAuth tokens).
      tags: [migrations]
      parameters:
        - $ref: "#/components/parameters/WorkspaceHeader"
        - $ref: "#/components/parameters/MigrationId"
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/MigrationNotify"
      responses:
        "200":
          description: The migration.
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Migration"
        "400": { $ref: "#/components/responses/Problem" }
        "401": { $ref: "#/components/responses/Problem" }
        "403": { $ref: "#/components/responses/Problem" }
        "404": { $ref: "#/components/responses/Problem" }
        "409": { $ref: "#/components/responses/Problem" }
        "422": { $ref: "#/components/responses/Problem" }
```

(written out in the file's long response style, as the neighbouring paths are)

```yaml
    MigrationNotify:
      type: object
      required: [notify]
      properties:
        notify:
          type: boolean
```

`Migration` gains (not required):

```yaml
        notify_member_ids:
          type: array
          maxItems: 200
          description: |
            The members who get an e-mail when the copy ends or needs attention
            (`PUT /v1/migrations/{migrationId}/notify`); members who are no longer owners or
            admins are left out.
          items:
            type: string
            format: uuid
```

`MigrationAction` is unchanged (the setting is personal, not a migration action). No MCP tool: per
member mail settings follow the member-session rule (analytics subscriptions, mentions, the feed),
and an assistant cannot choose mail for a person. `get_migration` and the MCP `Migration` output do
not carry `notify_member_ids`.

### Data (migration `000NN_migration_notify.sql`)

```sql
-- +goose Up
CREATE TABLE migration_notify (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    migration_id uuid NOT NULL,
    member_id    uuid NOT NULL,
    notify       boolean NOT NULL,
    mailed_at    timestamptz,
    updated_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, migration_id, member_id),
    FOREIGN KEY (workspace_id, migration_id) REFERENCES migrations (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, member_id) REFERENCES members (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX migration_notify_member_idx ON migration_notify (workspace_id, member_id);

-- +goose Down
DROP TABLE migration_notify;
```

A row with `notify = false` is a member who chose "off", so a later start does not turn it back on.
`mailed_at` is the last `needs_attention` mail to the member, for the one-an-hour rule. Rows go with
the migration, the member and the workspace. Queries in `queries/migrations.sql`, every one filtered
by `workspace_id`:

- `DefaultMigrationNotify`: `INSERT … (notify = true) ON CONFLICT DO NOTHING` (create and start).
- `SetMigrationNotify`: upsert of `notify`, `updated_at`.
- `ListMigrationNotifyMemberIDs`: member ids with `notify` and role `owner` or `admin`, by
  `updated_at, member_id`.
- `ListMigrationNotifyRecipients`: the same joined to `people` for `email` and `locale`, with
  `mailed_at`.
- `SetMigrationNotifyMailed`: sets `mailed_at` for one member.

### Behaviour

- `CreateMigration` and `StartMigration` (`migrations.go`, `migration_actions.go`), in their
  transaction, run `DefaultMigrationNotify` for the calling member when the principal is a member
  session. Keys and tokens add nobody.
- `SetMigrationNotify` handler (new, `migrations.go` next to finish): member session, role owner
  or admin, migration in the workspace; state check; compares the member's sign-in address
  (lowercased) with `source_address`; upserts; answers the migration. No audit row and no
  `migration.updated` (a personal choice, not a change of the migration); the caller gets the new
  body.
- `oneMigration` fills `NotifyMemberIds` from `ListMigrationNotifyMemberIDs`.
- `migrationChanged` (`migrations.go`) queues, in the transaction that changes the state,
  `events.job(MigrationNotifyArgs{WorkspaceID, MigrationID, Kind, At: m.UpdatedAt},
  &river.InsertOpts{MaxAttempts: 3})` when `previous` is `copying` and the new state is `syncing`
  or `completed` (`Kind: "copied"`), or the new state is `needs_attention` and `previous` is not
  (`Kind: "attention"`). Default queue, not `migrations`, so a server with no migration workers
  still mails. Unique by args, so a replayed transition mails once.
- `MigrationNotifyArgs` worker (new `api/internal/api/migration_notify.go`): loads the migration and
  `ListMigrationNotifyRecipients`; skips everyone when the state moved on from the one the job
  was queued for (a `needs_attention` already resumed is not mailed); for `attention` skips members
  with `mailed_at` in the last hour; skips a recipient whose address is the `source_address` or
  the target channel's address; renders `migration_copied` or `migration_attention` with
  `mail.Render(name, locale, data)` and sends through `s.mailer` like `analytics_alert`; sets
  `mailed_at` for `attention` mails. Data: `Mailbox` (source address), `Inbox` (inbox name),
  `Imported`, `Duplicate`, `Skipped`, `Failed` (formatted with `reportNumber`), `Reason` (one of
  `reconnect`, `sign_in`, `imap_off`, `unreachable`, `refused`, `other`, mapped from `detail.code` of the newest `needs_attention` row in `migration_audit`,
  so tr and de get their own sentence instead of the English `state_reason`), `URL`
  (`/migrations/{id}` in the panel with the workspace, as `mcp_migrations.go` builds it) and
  `SettingsURL` (the same page, where the checkbox is).
- Templates `api/internal/mail/templates/{en,tr,de}/migration_copied.{html,txt}` and
  `migration_attention.{html,txt}`: subject "Copy of {Mailbox} finished" / "Import of {Mailbox}
  needs you"; body: the counts, the next step (switch delivery; or what the reason asks), the
  button, and "You get this because you chose to be told about this import" with the settings
  link. Plain mail: no images, nothing that tracks opening or clicks. The tr and de texts are
  written by the agent and listed for the owner's review in its report.

### Tests

- `migrations_test.go` (Postgres):
  - create from a member session → `notify_member_ids` is that member; create with an API key →
    empty; start by a second admin → both; a member who set `false` and then starts stays out.
  - `PUT …/notify`: API key and OAuth token → `403 member_session_required`; agent → `403`;
    `completed` → `409 migration_state`; member address equal to `source_address` →
    `422 notify_address_is_source`; another workspace's migration → `404`.
  - a member demoted to agent drops out of `notify_member_ids` and gets no mail.
- `migration_dovecot_test.go` (fixture copy): with the `outbox` test mailer, the end of the copy
  sends exactly one `migration_copied` mail to each member who has it on and none to one who
  turned it off; the mail names the counts and contains no subject or sender address of the
  fixture's messages; the mailbox stays byte-identical.
- `migration_engine` path: a forced `needs_attention` (revoked password on the fixture) mails
  once; a second stop within the hour mails nobody; a stop resumed before the job ran mails nobody.
- `internal/mail`: both names in `htmlMails`, samples in `mail_test.go`, golden files for en, tr,
  de (`go test ./internal/mail -update`, then reviewed).

### Files

`openapi/openapi.yaml` (path after `/finish`, `MigrationNotify`, `Migration.notify_member_ids`),
`api/internal/store/migrations/000NN_migration_notify.sql`, `api/internal/store/queries/migrations.sql`,
generated code, `api/internal/api/migrations.go`, `migration_actions.go`, new `migration_notify.go`
(args, worker, registration where the other migration workers register),
`api/internal/mail/templates/{en,tr,de}/migration_{copied,attention}.{html,txt}`,
`api/internal/mail/mail_test.go`, `api/internal/mail/testdata/golden/migration_*`, the tests above,
`sdk/go` generated. Check: the `openapi/` and `api/`, `sdk/go` rows of the root CLAUDE.md. Review in
a fresh context before commit (it sends mail and touches the migration state path).

## MIG-3 Panel: Copy step (`yuva-panel`, S; after MIG-1 and MIG-2 are on the branch)

- `npm run generate` in `panel/` (types from `openapi.yaml`).
- New `panel/src/features/migrations/PeriodsReady.tsx` in `CopyStep.tsx` under the folders: one
  cell per month from the current UTC month back to `options.since` (else `estimate.oldest_at`),
  newest left, filled from `counts.months` (a missing month is empty, never "not ready"): ready
  (`done == conversations && failed == 0`) green, partly done hatched, untouched grey, with failures
  red-edged; the sentence "Every conversation since {month} is in Yuva" from the oldest month of
  the unbroken ready run that starts at the current month (months after it are ignored); the label under it names the month being
  copied (the newest month that is not ready). Live from `migration.progress` (counts carry the
  months). Shown in `copying`, `paused`, `needs_attention`; hidden without `months`. Months and
  years through `Intl.DateTimeFormat` in the panel language.
- New `NotifyMe.tsx` in the side column (where "Haber verme" is): a checkbox bound to "the signed-in
  member's id is in `notify_member_ids`", calling `PUT /v1/migrations/{id}/notify` with the
  existing mutation helper in `queries.ts` (optimistic, rolled back on error). Hidden once the
  migration is `completed`, `cancelled`, `removing` or `removed`; `422 notify_address_is_source`
  shows "Your address is the mailbox being copied; the mail would land there." Text: "E-mail me when
  the copy ends or needs attention".
- Remove both "Öneri" badges of the board; Lingui extract and `compile --strict` for every locale
  the panel ships (new strings in the catalogs).
- Files: `panel/src/features/migrations/{CopyStep,PeriodsReady,NotifyMe,MigrationPage,queries,text}.ts(x)`,
  `panel/src/lib/schema.gen.ts`, `panel/src/locales/*`. Check: `panel/`'s check (format, lint,
  extract, `lingui compile --strict`, build, test). The running-page check goes to `device-tester`
  with the dev seed: a copying migration with months, the checkbox on and off.

## MIG-4 Guides (`yuva-docs`, S; after MIG-2's contract)

- `docs/migrate.md`, step 6 "Copy": add "The months bar shows which periods are already complete in
  Yuva, newest first. Tick "E-mail me when the copy ends or needs attention" to get a mail at your
  sign-in address; it is on for whoever created or started the import, and each owner or admin
  chooses for themselves."
- API table: `| PUT /v1/migrations/{migrationId}/notify | E-mail me when the copy ends or needs attention (member session). |`
- The same in `docs/tr/migrate.md` and `docs/de/migrate.md` in the same commit.
- Check: links resolve; every documented endpoint exists in `openapi/`.

## Proposed text for `docs/architecture.md`

In "Moving to Yuva (M14)", at the end of the **Engine** bullet (after "…never webhooks."):

> The counts also hold `months`: the planned threads by the UTC month of their newest message, with
> how many are done and how many have a failed message, recounted from `migration_threads` at most
> every 30 seconds while copying and on every start, pause, stop and end, and kept in
> `migrations.counts` so they outlive the work rows. The copy goes newest first, so the months fill
> from the newest back and the panel can say since when every conversation is in Yuva.

New bullet after **Who**:

> - **Telling the team.** A member chooses to get an e-mail when the copy ends (`copying` becomes
>   `syncing`, or `completed` for an export file) and when the migration stops in `needs_attention`
>   (at most one an hour per member): `PUT /v1/migrations/{id}/notify`, kept in `migration_notify`
>   per member, not in the options, because options replan a ready copy and are shared by every
>   manager. It is on for the member who creates and the member who starts a migration until they
>   choose; keys and tokens add nobody and cannot set it (`403 member_session_required`), so there is
>   no MCP tool. A River job queued in the transaction that changes the state mails the owners and
>   admins who have it on, through the server mailer in their language, with the mailbox address,
>   the counts and a link, never a subject or an address from the imported mail, and never to the
>   mailbox being copied.

## Proposed text for `docs/roadmap.md`

Under "M45 — New panel", after M45.6:

> - **M45.7** API for the boards, migrations: copied conversations per month (`MigrationCounts.months`,
>   MCP `ready_since`) and "e-mail me when the copy ends or needs attention"
>   (`PUT /v1/migrations/{id}/notify`, `Migration.notify_member_ids`, mails `migration_copied` and
>   `migration_attention`); the Copy step's months bar and checkbox; guides en, tr, de.

(The orchestrator renumbers if the other areas' gaps share one M45 item.)

## Issue body (one for this area)

> **Migrations: periods ready and e-mail me when done (M45 boards)**
>
> The MigrationRun board shows which months are already in Yuva and offers "e-mail me when the copy
> ends or needs attention". Plan: `plan/migration.md` (packages MIG-1 to MIG-4).
>
> - [ ] MIG-1 `MigrationCounts.months` and MCP `ready_since` (yuva-api)
> - [ ] MIG-2 `PUT /v1/migrations/{id}/notify`, `migration_notify`, `migration_copied` /
>       `migration_attention` mails (yuva-api; fresh-context review before commit)
> - [ ] MIG-3 Copy step: months bar and checkbox (yuva-panel)
> - [ ] MIG-4 `docs/migrate.md` en, tr, de (yuva-docs)
>
> Read-only toward the source is unchanged: nothing here connects to the source; the Dovecot test
> still proves the mailbox byte-identical after a copy.

## Open decisions for the owner

- None blocking. Taken in the plan and reversible: the mail is on by default for whoever creates or
  starts a migration (the board shows the box ticked); months are UTC calendar months (a workspace
  has no time zone; usage months are UTC too).

## Risks

- Months recount cost on very large mailboxes (hundreds of thousands of threads): bounded to one
  grouped scan every 30 seconds per running migration; if it shows in the database, keep counters
  per month instead (more code paths change `done`).
- Months follow the newest message's date as the source reports it; a message with a wrong date
  (1970, 2099) adds a stray month at either end of the bar. The panel draws only from `since` (or
  the oldest planned message) to now, so a future month never shows.
- Mail to a member whose sign-in address is forwarded into the copied mailbox would be imported as
  a conversation; only the exact `source_address` and channel address are caught.
- tr and de mail text is written by the agent; the owner should read the golden files once.
