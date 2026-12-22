# Reports

Reports count your team's work: conversations opened, closed and reopened, replies, how fast you
answer and resolve, whether you met your [SLA](sla.md) targets, and how customers rated you. Ask for any
range of up to 13 months, by day, week or month, broken down by inbox, channel, label, team or member,
and download it as CSV. The panel's Reports section has a Trends tab for this; the Overview, Ratings and Team tabs show today, the last 7 days and the last 30 days. The API and the MCP server, described below, give the same figures to your own tools.

## The Trends tab

Open Reports › Trends. Pick a period (a preset of up to 12 months, or custom dates up to 13 months), day, week or month, and break the figures down by inbox, channel, label, team or member. Filters narrow the report to one inbox, channel, label, team or member, or to one origin. KPI tiles show each figure with a comparison to the previous period, charts show volume and response times, and a sortable table lists the groups. A "data up to" note says how far the counts reach. **Export CSV** downloads what you see.

## 1. What is counted

| Figure | Counts |
|---|---|
| `opened` | Conversations started in the period. Spam is left out. |
| `closed` | Every close, including a conversation closed more than once. |
| `reopened` | A change from closed to any other status. |
| `replies` | Replies sent by members, including a bot's draft that a member sent. |
| `first_replies` | Conversations whose first member reply falls in the period, with the median and p90 time in seconds (`first_reply_median_seconds`, `first_reply_p90_seconds`). |
| `resolutions` | Closes that follow a message from the customer, with the median and p90 time in seconds. The clock starts at the first customer message after the previous close. |
| `sla` | Targets met and breached, for `first_reply`, `next_reply` and `resolution`. |
| `ratings` | `good` and `bad`, counted on the day the customer rated. Feedback is never rated. |

The [AI agent](ai-agent.md) has its own report, Reports › AI agent; its answers do not count here.

Replies that bots, [automation rules](automation.md) and automatic replies send are never counted, neither
as replies nor as a first reply. Trashed conversations and imported history are left out. A median or p90
with nothing to measure is absent.

Medians and p90 are within 2.5% of the exact value. Today's figures agree with the panel's overview.

## 2. Time zones and periods

`from` and `to` are local days in `timezone` (an IANA name such as `Europe/Istanbul`; `UTC` by default),
and `to` is included. They may be at most 13 months apart. Days after today are empty. A week runs
Monday to Sunday unless you pass `week_start` (`monday`, `sunday` or `saturday`); weeks are calendar
weeks in your time zone, so a week with a daylight saving change is an hour longer or shorter. A week
or month cut by `from` starts there. The report lists every period, including empty ones.

## 3. Grouping and filters

`group_by` breaks every figure down by `inbox`, `channel`, `label`, `team`, `member` or `sla_policy`. Each
group has its own totals and series. Figures with no team, member or channel go to a group without a `key`. A
conversation counts under each of its labels and not at all in a `label` grouping if it has none.

Give two keys, for example `group_by=inbox,member`, to break every figure down by both. Each group then has
`key` for the first and `key2` for the second, and the groups of one `key` add up to that key's group in a
report by the first key alone. A report has at most 500 groups: more answers `400 too_many_groups`, so
narrow it with a filter or a shorter period.

`sla_policy` groups carry only the `sla` figures, per [policy](sla.md) at the time of the outcome, and need
`sla` among the metrics. Outcomes of a deleted policy, and outcomes counted before policies were kept and
not rebuilt since (older than 31 days at the upgrade), go to the group without a `key`.

A figure belongs to the member who did it: the author of a reply, who closed or reopened, who sent the
first reply, who closed for a resolution. Opened conversations and ratings belong to the assignee, and SLA
outcomes to the assignee and team the conversation had at the outcome.

`inbox_id`, `channel_kind` (`email`, `chat`, `app` or `api`), `label_id`, `team_id` and `member_id` narrow
the report to one of each. `metrics` limits it to some of `opened`, `closed`, `reopened`, `replies`,
`first_reply`, `resolution`, `sla` and `ratings`; without it you get all of them.

Labels and the team are those a conversation had when its period was last counted.

### Origin

`origin` splits the figures by where a conversation came from. `outbound` is a conversation that answers
mail you sent: a reply to a broadcast or a triggered e-mail, or designed outreach. `support` is every
other conversation. `origin=support` gives the support figures alone, without replies to mail you sent;
`origin=outbound` gives only those replies. Without `origin` both are counted, as before. On the Reports
page, **Origin** offers the same choice.

A conversation counts with the origin it had when its period was last counted. Periods counted before
origins were kept and not rebuilt since (older than 31 days at the upgrade) count every conversation as
`support`.

### Busiest hours

`GET /v1/reports/hours` shows when customers write, for planning who works when: 168 cells, one per weekday
and local hour, each with the conversations opened and how long the people who wrote in that hour waited for
a first reply. It takes `from`, `to`, `timezone` and the filters above, `product_inbox_id` and `origin`
included, but no `granularity`, `metrics`, `group_by` or `week_start`.

- `opened` in the cells adds up to `opened` in the report of the same period. When clocks go back, the hour that
  comes twice counts in one cell; the hour skipped when they go forward stays empty on that day.
- `first_replies` and `first_reply_median_seconds` count at the hour the customer first wrote. The report counts a
  first reply when it was sent, so the two differ: a message on Sunday night answered on Monday morning is in
  Sunday's cell here and in Monday's figures there.
- A reply sent on a later day is added by the nightly count, up to 31 days after the customer wrote.

In the panel, Reports › Support shows these cells as **When conversations arrive**, for the period and the filters of
the page: one row per weekday from your workspace's first day of the week, one column per hour. Stronger cells have
a higher value; switch between **Conversations** and **First reply**, the median wait. Point at a cell, tap it or
move with the arrow keys to read its value. **Download CSV** saves the same cells.

### Targets

A target is a goal for one figure, shown next to the number it measures. Set the workspace's targets, and
give an inbox its own: in that inbox's reports its target replaces the workspace's target for the same
metric. There are six metrics, at most one target each.

| Metric | Value |
|---|---|
| `first_reply_median`, `first_reply_p90`, `resolution_median`, `resolution_p90` | Seconds. |
| `sla_met_share`, `good_rating_share` | Per mille, 1 to 1000: `950` is 95%. |

`GET /v1/report-targets` lists the workspace's targets and those of the inboxes the caller sees, the
workspace's first (`reports:read`). `PUT /v1/report-targets` replaces the targets of one scope: send
`inbox_id` for an inbox, or leave it out for the workspace, and `targets` as a list of `metric` and
`value` (at most 6). A metric you leave out loses its target; one that stays keeps its id. The answer is
the full list. Owners and admins may do this, and keys with `workspace:manage` that are not limited to
inboxes; agents get `403 forbidden`. A repeated metric, a value below 1 or a share above 1000 answers
`400 validation_failed`, and an inbox of another workspace `404`. A report carries the targets that apply
to it as `targets`, for the `inbox_id` or `product_inbox_id` it asked for.

## 4. Who sees what

A report covers the inboxes the caller can see. Owners and admins see every inbox, agents only the
inboxes they or their teams have access to, and an API key limited to inboxes only those. Asking for an
inbox the caller cannot see answers `404`.

## 5. How fresh the numbers are

Yuva keeps counts per quarter hour, so a local day is exact in every time zone. Today is counted again
every few minutes, and the last 31 days are counted again every night, which picks up label and team
changes. Anything newer than the last count is added live, so today's totals are current. On a server that
has just been upgraded, the history is counted in the background: `built_until` in the answer says how
far the counts reach, and later periods are empty until they catch up. After an upgrade from a version without
[busiest hours](#busiest-hours), their first replies are filled in the background, the newest days first, from
the conversations still there; periods whose conversations are gone keep `opened` but show no first replies.

The counts hold numbers and ids only: no message text, no customer names or addresses. They are deleted
with the workspace. [Retention](operations.md#retention) does not delete them: periods whose conversations were
removed by retention keep their counts.

## 6. API

Use an [API key](headless.md#scopes) or an OAuth connection with the `reports:read` scope. Every member
may hold it; keys made without named scopes have it, older keys do not.

```sh
curl -G https://support.example.com/v1/reports \
  -H "Authorization: Bearer $YUVA_API_KEY" \
  -d from=2026-09-01 -d to=2026-09-30 -d timezone=Europe/Istanbul \
  -d granularity=week -d group_by=inbox -d metrics=opened,closed,first_reply
```

The answer has `totals`, a `series` with one entry per period and, with `group_by`, `groups` each with
their own `totals` and `series`, plus `built_until`. Inboxes, labels, teams and members appear as ids;
read their names from their own endpoints.

`GET /v1/reports/export` takes the same parameters and returns a CSV file: a header row, then one row per
period, or per group and period with `group_by`. Columns are `period` (the period's first day), with
`group_by` also `group_id` and `group_name` (and `group2_id` and `group2_name` with a second key), then `opened`, `closed`, `reopened`, `replies`,
`first_replies`, `first_reply_median_seconds`, `first_reply_p90_seconds`, `resolutions`,
`resolution_median_seconds`, `resolution_p90_seconds`, `sla_first_reply_met`, `sla_first_reply_breached`,
`sla_next_reply_met`, `sla_next_reply_breached`, `sla_resolution_met`, `sla_resolution_breached`,
`ratings_good` and `ratings_bad`, limited to the metrics you chose. A time with nothing to measure is an
empty cell. Cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return get a leading `'` so a
spreadsheet does not run them.

`GET /v1/reports/hours` answers with `opened` and `cells`, each with `weekday` (1 is Monday, 7 is Sunday), `hour`
(0 to 23), `opened`, `first_replies` and `first_reply_median_seconds`, which is absent when nobody was answered.
`GET /v1/reports/hours/export` gives the same cells as CSV: 168 rows with `weekday` (`monday` to `sunday`), `hour`,
`opened`, `first_replies` and `first_reply_median_seconds`.

| Parameter | |
|---|---|
| `from`, `to` | Required. First and last local day. |
| `timezone` | IANA name; `UTC` by default. |
| `granularity` | `day` (default), `week` or `month`. |
| `metrics` | Repeat or comma-separate; all by default. |
| `group_by` | One or two of `inbox`, `channel`, `label`, `team`, `member` and `sla_policy`, comma-separated. |
| `week_start` | `monday` (default), `sunday` or `saturday`, with `granularity=week`. |
| `inbox_id`, `channel_kind`, `label_id`, `team_id`, `member_id` | Filters. |
| `origin` | `support` or `outbound`; both when absent. See [Origin](#origin). |

## 7. Summary e-mail

Every member can get the figures by e-mail: Settings › Notifications offers a weekly or a monthly
summary. It arrives on the first day of the week (weekly: the last 7 finished days; the workspace's `week_start`, Monday by
default) or on the 1st (monthly: the last month) at 08:00 in your own [time zone](account.md#time-zone-and-availability),
or else the workspace's [time zone](operations.md#workspace-settings), or UTC when neither is set, once per period. It holds the totals (opened, closed, replies, median first reply and resolution, SLA met),
each figure against its target, one row per inbox and links to the panel, and nothing from conversations.
It covers the inboxes you can see when it is sent; choose some of them (up to 100) to narrow it.

| Call | Does |
|---|---|
| `GET /v1/me/report-subscription` | Your choice: `cadence` (`none`, `weekly` or `monthly`), `inbox_ids` (empty for every inbox you see) and `last_sent_at`. |
| `PUT /v1/me/report-subscription` | Sets `cadence` and optionally `inbox_ids`; an inbox you cannot see answers `404`. `none` stops the mail. The first mail is about the next full period. |
| `POST /v1/me/report-subscription/send` | Mails you the summary now, as it would look. `202`; 5 an hour, then `429`. |

These need a signed-in member: keys and OAuth connections get `403 member_session_required`.

## 8. The Home page

`GET /v1/home` gives the panel's Home page in one request, for a signed-in member and only what they may
see: open, unassigned and waiting conversations per inbox and how many of them are past their SLA due
time, the conversations closed in the period and how many of those you closed, SLA targets met and missed
against the previous period, and one entry per product with its open load. `days` is 7, 14 or 30;
`inbox_id` or `product_inbox_id` narrows it. It carries the `targets` of that scope as well.

## 9. MCP

With the `reports:read` scope an [assistant](mcp.md) can call `get_report`, which takes the same
parameters (`from` and `to` as `YYYY-MM-DD`) and answers with the same figures. `group_by` takes one key or
two, separated by a comma, and `week_start` is there too; the answer has `key2`, `week_start` and `targets`. Ask, for example: "How
fast did we answer by inbox last month, and who closed the most?"

`get_busiest_hours` answers with the cells of `GET /v1/reports/hours` and takes the same filters as `get_report`:
"Which hours of the week are the busiest, and when do people wait longest?"
