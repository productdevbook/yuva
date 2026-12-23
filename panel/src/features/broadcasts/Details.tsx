import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { useConditionText, useRuleNames } from "@/features/broadcasts/audience"
import { useClickSources } from "@/features/broadcasts/broadcastQueries"
import { listLink, useInboxChannels } from "@/features/broadcasts/listQueries"
import { usePaceSummary } from "@/features/broadcasts/pace"
import { addressOf } from "@/features/broadcasts/sender"
import { useListNames, useTriggerSentence } from "@/features/broadcasts/trigger"
import { useScoped } from "@/features/broadcasts/useScoped"
import { designLink, useDesign } from "@/features/designs/designQueries"
import type { Broadcast, BroadcastAudienceRule } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useContactTags, useMemberMap } from "@/lib/workspace"
import { wallClock, zoneCity, zonedDateTime, zoneLabel } from "@/lib/zones"

type Row = [label: string, value: React.ReactNode]

function useTriggerRows(b: Broadcast, stamp: (iso: string) => string): Row[] {
  const { t } = useLingui()
  const members = useMemberMap()
  const sentence = useTriggerSentence(b)
  if (b.kind !== "triggered") return []
  const days = b.trigger?.backfill_days ?? 0
  const by = b.service_confirmed?.by ? members.get(b.service_confirmed.by) : undefined
  const rows: Row[] = [
    [t`Starts when`, sentence],
    [
      t`Why they get it`,
      b.trigger?.basis === "service" ? t`Service mail, about using the product` : t`Marketing, to list subscribers`,
    ],
  ]
  if (days > 0 && !b.started_at)
    rows.push([
      t`Also sent to`,
      b.trigger?.event === "subscribed"
        ? plural(days, {
            one: "people who confirmed a subscription during the last # day",
            other: "people who confirmed a subscription during the last # days",
          })
        : plural(days, {
            one: "people who signed in during the last # day",
            other: "people who signed in during the last # days",
          }),
    ])
  if (b.service_confirmed)
    rows.push([
      t`Confirmed by`,
      `${by ? memberName(by) : t`An API key or assistant`} · ${stamp(b.service_confirmed.at)}`,
    ])
  return rows
}

export function useRuleText(inboxId: string, rules: BroadcastAudienceRule[]) {
  const { t } = useLingui()
  const names = useRuleNames()
  const tags = useContactTags(rules.some((r) => r.type === "tag")).data
  const sources = useClickSources(
    inboxId,
    rules.some((r) => r.type === "clicked")
  ).data
  const nameOf = (from: { id: string; name: string }[] | undefined, id: string) =>
    from ? (from.find((x) => x.id === id)?.name ?? t`Unknown`) : "…"
  return (r: BroadcastAudienceRule) => {
    const type = names.type[r.type]
    const op = names.op[r.op]
    if (r.type === "tag") return `${type} ${op} ${(r.tag_ids ?? []).map((id) => nameOf(tags, id)).join(", ")}`
    if (r.type === "clicked") return `${nameOf(sources, r.broadcast_id ?? "")}: ${op}`
    return op.includes("…") ? `${type} ${op.replace("…", r.value ?? "")}` : `${type} ${op} ${r.value}`
  }
}

export type DetailKey = "lists" | "from" | "pace" | "hours" | "started" | "finished" | "created" | "scheduled" | "test"

export function useDetails(b: Broadcast) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const members = useMemberMap()
  const language = useLanguageName()
  const condition = useConditionText()
  const rule = useRuleText(b.inbox_id, b.audience.rules)
  const listName = useListNames(b.inbox_id)
  const at = useScoped()
  const pace = usePaceSummary()(b.pace)
  const channel = useInboxChannels(b.inbox_id).data?.find((c) => c.id === b.channel_id)
  const design = useDesign(b.design_id ?? "").data
  const stamp = (iso: string) =>
    `${zonedDateTime(iso, b.timezone, i18n.locale)} ${zoneLabel(b.timezone, new Date(iso), i18n.locale)}`
  const person = (id?: string | null) => {
    const m = id ? members.get(id) : undefined
    return m && memberName(m)
  }
  const { audience: a, send_window: hours } = b
  const trigger = useTriggerRows(b, stamp)
  const rows: [string, React.ReactNode | undefined | false, DetailKey?][] = [
    ...trigger,
    [t`Subject`, b.subject],
    [t`Preview text`, b.preheader],
    [
      t`Design`,
      design &&
        (canManage ? (
          <Link key="d" to={at(designLink(design.id))} className="underline underline-offset-4">
            {design.name}
          </Link>
        ) : (
          design.name
        )),
    ],
    [t`Sends from`, channel && [channel.name, addressOf(channel)].filter(Boolean).join(" · "), "from"],
    [
      t`Lists`,
      a.list_ids.length > 0 && (
        <span key="l" className="flex flex-col">
          {a.list_ids.map((id) => (
            <Link key={id} to={at(listLink(id))} className="underline underline-offset-4">
              {listName(id)}
            </Link>
          ))}
        </span>
      ),
      "lists",
    ],
    [t`Conditions`, a.conditions.map(condition).join(" · ")],
    [t`Activity rules`, a.rules.map(rule).join(" · ")],
    [t`Languages`, a.locales.map(language).join(", ")],
    [t`Sending pace`, pace, "pace"],
    [
      t`Sending hours`,
      hours
        ? `${wallClock(hours.start, i18n.locale)}–${wallClock(hours.end, i18n.locale)} ${zoneCity(b.timezone)}`
        : t`Any time`,
      "hours",
    ],
    [t`Click counting`, b.click_tracking ? t`On` : t`Off`],
    [t`Campaign in links`, b.utm ? b.utm_campaign : t`Off`],
    [t`Created by`, person(b.created_by), "created"],
    [t`Scheduled by`, person(b.scheduled_by) ?? (b.scheduled_by_api_key && t`An API key or assistant`), "scheduled"],
    [t`Last test`, b.last_test_at && formatRelative(b.last_test_at, i18n.locale), "test"],
    [t`Started`, b.started_at && stamp(b.started_at), "started"],
    [t`Finished`, b.finished_at && stamp(b.finished_at), "finished"],
  ]
  return rows.filter((r): r is [string, React.ReactNode, DetailKey?] => !!r[1])
}

export function Details({ b, without = [] }: { b: Broadcast; without?: DetailKey[] }) {
  const rows = useDetails(b).filter(([, , key]) => !key || !without.includes(key))
  return (
    <div className="max-w-2xl">
      <Facts rows={rows.map(([label, value]): Row => [label, value])} />
    </div>
  )
}
