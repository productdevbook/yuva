# New panel API plan: analytics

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


Area `analytics`. Read: `docs/architecture.md` "Analytics (M15)", `openapi/openapi.yaml`
(`getAnalyticsRealtime`, `getAnalyticsFunnelReport`, `getHelpReport`, `listHelpCenters`),
`api/internal/analytics/{realtime,funnel}.go`, `api/internal/api/{analytics_query,analytics_goals,analytics_shares,mcp_analytics}.go`.
Boards: `AnalyticsLive.png`, `Funnel.png`.

## Gaps

| Gap | Verdict | Reason / design | Package | Size |
|---|---|---|---|---|
| Live: open chats in the realtime answer | build | `open_chats`: a count of the property's linked inbox, from conversations (never from visitors). Optional; absent without an inbox and on share links. | A | M (with goals) |
| Live: goals in the last 30 minutes | build | `goal_conversions` and `goals[]` from the window's raw events, evaluated with each goal's own condition. Aggregates only. | A | (in A) |
| Funnels: change against the previous period | build | `compare=previous` query param; answer gets `previous` (same-length range just before, same step shape). | B | M |
| Funnels: breakdown by device | build | `breakdown=device` query param; answer gets `devices[]`, rates against each device's own first step. | B | (in B) |
| Product page: help-center search gaps per product | exists, not analytics | Help area. A product has one help center (`listHelpCenters?inbox_id=`), and `getHelpReport` (`/v1/help-centers/{id}/report`, `help:read`, `days` 7/30/90) already returns `searches`, `no_result_searches` and `no_result_queries` (at most 50, most frequent first, locale included). The product page makes two calls; no new endpoint. Folding it into `Inbox`/`Home` would copy help data into an unrelated resource. The panel agent should call these two. The rest of that gap line (description, hours, languages, response time) is for the people/settings planners. | none | - |

Nothing here contradicts `architecture.md`: no new collection, no new table of visitor data, no join of browsing to a
person. Both additions are aggregate counts read from tables the analytics module already reads.

## Privacy review (binding for both packages)

- Live `open_chats` is `count(*)` of open chat conversations of the property's inbox. It is not joined to any visitor,
  visit, page or country. A host that wants to know "is this visitor the one chatting" cannot get that here; the
  page-to-conversation link stays the aggregate `support_rate` by path (M15.4).
- Live goals count completions and distinct visitor hashes inside 30 minutes, returned as numbers only. The hashes
  never leave the store function (as in `Realtime` today).
- Funnel device breakdown is a coarse class (`desktop`, `mobile`, `tablet`, `other`) taken from the visit the
  visitor's best progress happened in. `analytics_visits.device` already exists, so no new data is collected, no
  new fingerprinting surface. `consented_visitors` stays out of `devices` (persistent ids cross visits and devices;
  attributing them would need a person-level key).
- Public share links (`/client/v1/analytics-shares/{token}/realtime`) never carry `open_chats` (support data); they
  carry goal numbers only when the link includes the `goals` view, matching how `goals` data is gated today.
- Children's properties (`audience: children`): both additions are counts with no props, no location finer than
  today's, so no change. Funnel device class is not personal data.
- DNT/GPC/consent paths untouched; nothing new is collected.

## Package A: Live (open chats and goals)

Size M. Contract first. Order: independent of B.

### Contract (`openapi/openapi.yaml`, schemas `AnalyticsRealtime`, new `AnalyticsRealtimeGoal`; path description of `getAnalyticsRealtime`)

`AnalyticsRealtime` keeps its required list unchanged and gains optional fields:

- `open_chats`: integer int64. Open live chat conversations of the property's linked inbox right now (status `open`,
  channel kind `chat`, kind `conversation`, not spam, not trashed, not a private draft), counted as the inbox counts
  them. Not limited to 30 minutes: a chat nobody has answered yet is still open work. Absent when the property has no
  inbox and on share links.
- `goal_conversions`: integer int64. Goal completions (events, not visitors) in the last 30 minutes, all goals added up.
- `goals`: array of `AnalyticsRealtimeGoal`, the (at most 10) goals completed at least once in the window, most
  completions first, then by name. Absent when the property has no goals; `[]` when none was completed.

`AnalyticsRealtimeGoal`: `goal_id` (uuid), `name`, `conversions` (int64), `visitors` (int64, distinct visitors who
completed it). All required.

No new path, scope or role: `GET /v1/analytics/properties/{propertyId}/realtime`, `analytics:read`, `visibleProperty`
decides who sees the property, and a member who sees the property sees its inbox, so `open_chats` leaks nothing the caller
could not read through `GET /v1/conversations/counts`. Cache stays 10 seconds. Add to the description: the goals of the
window are best-effort; when counting them exceeds the query limit the fields are left out and the rest answers.

Share link: `getSharedAnalyticsRealtime` keeps the same schema; the server leaves out `open_chats` always and the goal fields
unless the link has the `goals` view (description updated).

### MCP (`api/internal/api/mcp_analytics.go`, tool `analytics_realtime`)

`mcpRealtime` gains `open_chats` (omitempty pointer) and `goal_conversions`, `goals[]` (`goal_id`, `conversions`, `visitors`;
goal names are the workspace's own configuration, not visitor data, so they go beside the counts, not in
`customer_content`). Update the tool description. Same scope (`analytics:read`).

### Data

- Migration `000NN_open_chats_index.sql` (goose, `NO TRANSACTION`, like `00149`):
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS conversations_open_chat_idx ON conversations (workspace_id, inbox_id) WHERE status = 'open' AND channel_kind = 'chat' AND kind = 'conversation' AND NOT spam AND trashed_at IS NULL AND draft_of IS NULL;`
  Down drops it. The count then is an index-only scan whatever the inbox's history. No new table, no column.
- sqlc query `CountOpenChatConversations :one` in `api/internal/store/queries/analytics.sql`
  (`WHERE workspace_id = @workspace_id AND inbox_id = @inbox_id AND` the same predicate as the index); regenerate.
- `analytics.Realtime(ctx, ws, property, loc, now, goals []Goal)`: after the existing event read, in the same read-only
  transaction, one more statement over the window's rows (join to `analytics_visits` on the primary key, `NOT v.bot`)
  returns per goal `count(*) FILTER (WHERE cond_i)` and `count(DISTINCT e.visitor) FILTER (WHERE cond_i)` using
  `Goal.cond` with a `newScope` so goal matching is exactly the rollups' and the funnel's. Run with its own
  `statement_timeout`; a timeout or error on this statement leaves `Goals` unset, it does not fail the answer.
  `Realtime` struct gains `Goals []RealtimeGoal`, `GoalConversions int64`.
- Handler (`analyticsRealtime`): load the property's goals with `ListAnalyticsGoals` (property is already in hand); the
  cached value holds traffic and goals. `open_chats` is added after the cache, in `GetAnalyticsRealtime` only, with its
  own 10-second entry keyed `property|open_chats` in `answers`, so the shared-link path (which calls the same helper)
  cannot pick it up. `GetSharedAnalyticsRealtime` drops goal fields when `!shareHas(sh, AnalyticsShareGoals)`.
- No job, no realtime event, no webhook, no audit entry (reads).

### Where it stops scaling

Cost is events in the window times goals (at most 100, cheap `kind`/`name` tests first; pageview goals run the path
matcher on page views only). Measured at about 140k events per 30 minutes (100M events a month) in the package's
benchmark; above what finishes inside `QueryTimeout` the goal fields drop out and a later column store (the `Store`
interface) is the way out. Cached 10 s per property, so viewers do not multiply it.

### Files

`openapi/openapi.yaml` (AnalyticsRealtime, getAnalyticsRealtime and getSharedAnalyticsRealtime descriptions),
`api/internal/analytics/realtime.go`, `api/internal/api/analytics_query.go`, `api/internal/api/analytics_shares.go`,
`api/internal/api/mcp_analytics.go` (tool `analytics_realtime` only), `api/internal/store/queries/analytics.sql`,
`api/internal/store/migrations/000NN_open_chats_index.sql`, generated `api/internal/oas`, `api/internal/store`, `sdk/go/client`,
`sdk/js/src/schema.gen.ts`, `web/src/lib/schema.gen.ts`, `panel/src/lib/schema.gen.ts` (regenerate only), `docs/analytics.md`
(+ `docs/de/`, `docs/tr/`: realtime paragraph, share-link note), `docs/mcp.md` row if the tool text changes.

### Tests (`api/internal/api/analytics_test.go` style, `analytics_shares_test.go`, `analytics_query_test.go`)

- Realtime with events: a pageview goal and an event goal with a prop value completed inside and outside the 30-minute
  window; bot visits left out; `conversions` vs `visitors` differ when one visitor completes twice; ordering and the
  10-goal cap; no goals gives no `goals` field.
- Open chats: counts only open + chat channel + conversation kind; excludes email conversations, closed, snoozed, spam,
  trashed, feedback, drafts; other inbox of the same workspace and another workspace not counted; property without an inbox
  has no field; an agent without access to the inbox gets `404` as before.
- Share link: realtime answer has no `open_chats` ever and no goal fields without the `goals` view, has them with it.
- Cache: a closed chat shows within 10 s; the share path does not return a cached `open_chats`.
- MCP `analytics_realtime` output carries the new fields.
- Migration up/down; `redocly lint`.

## Package B: Funnel report (compare and device)

Size M. Contract first. Independent of A (different openapi sections; `mcp_analytics.go` differs by tool).

### Contract (`getAnalyticsFunnelReport`, `AnalyticsFunnelReport`; new `AnalyticsFunnelPrevious`, `AnalyticsFunnelDevice`, `AnalyticsFunnelDeviceStep`)

Query parameters (both optional, additive):

- `compare`: enum `[previous]` (`x-enum-varnames: [AnalyticsFunnelComparePrevious]`). The range of the same length just
  before `from` (the server's existing `comparisonRange`). The answer gets `previous`.
- `breakdown`: enum `[device]` (`AnalyticsFunnelBreakdownDevice`). The answer gets `devices`.

`AnalyticsFunnelReport` gains optional:

- `previous`: `{from, to, steps}` with `steps` as `AnalyticsFunnelStep` (same goal ids, in order). The caller subtracts
  `conversion_rate` of the last step for "0.1 points down". Absent when `compare` was not asked, and also when the previous
  range starts before `raw_window_from` (funnels read raw rows only, 90 days: a 28-day period compares, a 90-day one
  never does); the report does not fail for that, so the panel shows the current numbers alone.
- `devices`: array of `AnalyticsFunnelDevice`, only devices whose first step has visitors, the most first-step visitors
  first: `{device: desktop|mobile|tablet|other, steps: AnalyticsFunnelDeviceStep[]}`. `AnalyticsFunnelDeviceStep`:
  `goal_id`, `visitors`, `visits`, `dropoff`, `conversion_rate` and `step_rate` (percent of that device's first step and
  of the step before). Per step the devices' `visitors` add up to the report's `steps[i].visitors`. `other` is a visit
  without a parsed device (apps, servers, unknown user agents). `consented_visitors` is not broken down.

Errors, scopes and limits unchanged (`analytics:read`, `422 needs_raw_window`, `422 range_too_large` for the current range;
the previous range has the same length so it passes the same limit). Invalid enum values are `400`.

### MCP (`funnel_report`)

Inputs `compare` (`"previous"`) and `by_device` (bool). Output adds `previous` (from, to, steps with visitors, step_rate,
conversion_rate) and `devices[]`. Device names are Yuva's own labels, not `customer_content`. Update description and scope
text (still `analytics:read`).

### Data

No table, column or migration; `analytics_visits.device` (smallint 1 desktop, 2 mobile, 3 tablet, 0 unknown) exists and
`deviceNames` in `aggregate.go` maps it.

- `analytics.Funnel` gets an options argument (`ByDevice bool`) and returns `FunnelResult{Steps []FunnelStep, Devices map[int16][]FunnelStep}`; without
  `ByDevice` the SQL and memory profile are as today.
- With `ByDevice`, `funnelChunk`'s events query joins `analytics_visits v` on `(property_id, day, visit)` (primary key,
  partition-pruned by `day`) and selects `v.device::int8` as a fifth bare integer (the raw-value length check becomes
  five; bots still come from the existing map, or `NOT v.bot` in the join). `funnelEvent` gains `device`.
- `followDay` attributes a visitor-day's progress (steps `0..best-1`) to the device of the visit where the best progress
  was first reached; the visit-level counts use each visit's own device. This keeps the per-device sums equal to the
  totals even for a persistent id seen on two devices on one day. Workers add into a per-device map under the existing mutex.
- Handler: factor the count into `funnelCounts(ctx, prop, f, steps, from, to, byDevice)` with the existing answer cache
  (key gains `|device` only when asked, so a plain request for the previous range shares its entry), one query slot held for
  the whole request. Compare runs the second scan only if `from.AddDate(...) >= rawFrom`. The two scans are sequential in
  one slot (a busy property's 31-day limit applies to each; the risk is noted below).
- No job, realtime event, webhook or audit entry.

### Where it stops scaling

Funnels already scan raw events inside the raw window with a 10M-event chunk bound. Compare doubles the work (cached 10
minutes per range, and the previous range is then free for the next request), device adds a primary-key join per step
event. Both are measured with the existing funnel benchmark at 10M events in the range before the package is accepted; if
the join costs more than 30 percent, read devices in a separate `(day, visit, device)` query for visits that have step events
only. Beyond roughly the 31-day busy limit the answer is the column-store question already recorded for M15.

### Files

`openapi/openapi.yaml` (getAnalyticsFunnelReport, AnalyticsFunnelReport and the three new schemas),
`api/internal/analytics/funnel.go`, `api/internal/api/analytics_goals.go` (`GetAnalyticsFunnelReport`),
`api/internal/api/mcp_analytics.go` (tool `funnel_report` only), generated `api/internal/oas`, `sdk/go/client`,
`sdk/js/src/schema.gen.ts`, `web/src/lib/schema.gen.ts`, `panel/src/lib/schema.gen.ts` (regenerate only),
`docs/analytics-events.md` and `docs/analytics.md` (funnel paragraphs; `docs/de/`, `docs/tr/` the same commit), `docs/mcp.md` if text changes.

### Tests (`api/internal/api/analytics_events_test.go` beside `TestAnalyticsFunnelFollowsVisits`, `api/internal/analytics/analytics_test.go`)

- `compare=previous`: previous covers the equal-length range before; its steps equal a plain request for that range;
  a range whose previous starts before the raw window answers without `previous`; custom `from`/`to` and `month`.
- `breakdown=device`: events on desktop, mobile and tablet visits; per-step device sums equal totals; first step is 100
  percent per device; `other` for device 0; devices with no first-step visitors omitted; a persistent id on two
  devices the same day counts once, on the best visit's device; bots left out; no `consented_visitors` in devices.
- Both together; cache entries do not mix with plain requests; plain request unchanged (golden answer from the current test).
- A workspace boundary test: another workspace's funnel with the same property id shape is `404`; agent without the property's
  inbox gets `404`.
- MCP `funnel_report` with `compare` and `by_device`.
- Benchmark at 10M events as above; `redocly lint`.

## Order and overlap

A and B can run in parallel. Shared files: `openapi/openapi.yaml` (different sections), `api/internal/api/mcp_analytics.go`
(different tools), generated outputs (regenerate after both; whoever lands second regenerates). Only A has a migration.
The panel work that uses these fields (Live cards, funnel change line and device card) follows the contract merge; the
panel already shows both as "Öneri" until then.

## Proposed `docs/architecture.md` text (Analytics, after the M15.4 bullet)

- **Live and funnel additions (M45).** The realtime answer carries `open_chats` (open chat conversations of the
  property's linked inbox, a plain count with no link to any visitor; never on share links) and the goal completions of the
  last 30 minutes (`goal_conversions`, `goals`; best-effort, on share links only with the `goals` view). The funnel report
  takes `compare=previous` (the equal range just before, only inside the raw window) and `breakdown=device` (desktop,
  mobile, tablet, other; a visitor's progress counts on the device of the visit where it was best, so devices add up to
  the totals; consented visitors are not broken down). No new analytics table; `conversations_open_chat_idx` serves the
  chat count. Help-center search gaps per product are `GET /v1/help-centers/{id}/report` of the product's center, not an
  analytics resource.

## Proposed `docs/roadmap.md` text (under M45)

- API: realtime `open_chats` and goal completions; funnel report `compare` and `breakdown=device` (yuva-analytics plan).

## Issue bodies

### Realtime: open chats and goal completions

Add `open_chats`, `goal_conversions` and `goals` to `GET /v1/analytics/properties/{id}/realtime` (optional fields), the
`analytics_realtime` MCP tool and the share-link variant (no `open_chats`; goals only with the `goals` view). `open_chats`
counts open chat conversations of the property's inbox via a new partial index (`conversations_open_chat_idx`); goals are
evaluated on the window's raw events with the goals' own conditions, best-effort under the query timeout. Aggregates only,
nothing joins a visitor to a conversation. Contract first, then store, handler, MCP, docs (en, tr, de), tests as in the plan.
Check: `api/` and `sdk/go` commands from CLAUDE.md, redocly lint.

### Funnel report: previous period and device breakdown

Add `compare=previous` and `breakdown=device` to `GET .../funnels/{id}/report`: optional `previous` (same-length range before,
omitted outside the raw window) and `devices` (per-device steps whose sums equal the totals; rates against each device's first
step). A device-aware scan joins `analytics_visits` only when asked; answers cached per range. MCP `funnel_report` gets
`compare` and `by_device`. No migration. Tests and the 10M-event benchmark as in the plan.

## Open decisions for the owner

1. `open_chats` counts every open chat conversation, however old. Alternative: only chats active in the last 30
   minutes. The board label ("Open live chat") reads as the first; recommendation: first, it matches inbox counts.
2. Funnel `compare` for ranges whose previous period leaves the raw window: omit silently (planned) or answer `422`.
3. Whether a busy property (more than 10M events in 30 days, 31-day funnel limit) may use `compare` at all (planned: yes,
   cached, sequential); refuse it there if the benchmark shows it costs too much.

## Risks

- Goal evaluation in realtime is O(events x goals) every 10 s per viewed property; guarded by the query timeout and dropping the
  fields, but a busy property with many pageview goals may show no goal numbers until measured.
- The funnel device join may slow the scan; fallback query described in package B.
- `open_chats` on an inbox with a very large conversation table depends on the partial index being built; `CREATE INDEX
  CONCURRENTLY` on a big `conversations` table takes time on deploy.
- A share link must never reuse the cached object that has `open_chats`; the plan keeps it out of the shared cache entry, a test pins it.
- The new panel's Live "Son olay" and "Bugunku ziyaretciler" are not in these gaps; they depend on existing fields.
