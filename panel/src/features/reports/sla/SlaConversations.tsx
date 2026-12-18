import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon, CheckIcon, ClockAlertIcon } from "lucide-react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { Card } from "@/features/reports/Card"
import { addDays } from "@/features/reports/data"
import type { ReportPeriod } from "@/features/reports/period"
import { useNow } from "@/hooks/use-now"
import { api, unwrap, type ConversationListItem, type ConversationSlaTarget } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useEnumText } from "@/lib/enums"
import { formatShort, formatSpan } from "@/lib/format"
import { memberName, useInboxes, useMemberMap, useSlaPolicies } from "@/lib/workspace"

const SHOWN = 7
const PAGES = 10

type SlaTarget = ConversationSlaTarget["target"]

type Late = { c: ConversationListItem; target: SlaTarget; at?: string; met?: string; answered: boolean }

export function breachRange(period: ReportPeriod) {
  return {
    sla_breached_after: new Date(`${period.range.from}T00:00:00`).toISOString(),
    sla_breached_before: new Date(`${addDays(period.range.to, 1)}T00:00:00`).toISOString(),
  }
}

function useLate(period: ReportPeriod) {
  const { workspaceId: ws } = useSession()
  const range = breachRange(period)
  const product = period.product || undefined
  const list = useQuery({
    queryKey: [...keys.stats(ws), "breached", range, product],
    queryFn: async () => {
      const items: ConversationListItem[] = []
      let cursor: string | undefined
      for (let i = 0; i < PAGES; i++) {
        const page = await unwrap(
          api.GET("/v1/conversations", {
            params: { query: { ...range, product_inbox_id: product, cursor, limit: 100 } },
          })
        )
        items.push(...page.items)
        cursor = page.next_cursor
        if (!cursor) return { items, complete: true }
      }
      return { items, complete: false }
    },
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    enabled: period.valid,
  })
  const { sla_breached_after: since, sla_breached_before: until } = range
  const items: Late[] = (list.data?.items ?? []).map((c) => {
    const hit = c.sla?.targets.find((x) => x.breached_at && x.breached_at >= since && x.breached_at < until)
    if (hit) return { c, target: hit.target, at: hit.breached_at, met: hit.met_at, answered: !!hit.met_at }
    return { c, target: "next_reply", answered: true }
  })
  items.sort((a, b) => Number(a.answered) - Number(b.answered) || (b.at ?? since).localeCompare(a.at ?? since))
  return { items, loading: list.isPending, complete: list.data?.complete ?? true }
}

function Row({ late, now }: { late: Late; now: number }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const policies = useSlaPolicies().data ?? []
  const { c, target, at, met, answered } = late
  const product = inboxes.find((i) => i.id === c.inbox_id)?.name
  const policy = policies.find((p) => p.id === c.sla?.policy_id)?.name
  const who = c.assignee_id ? members.get(c.assignee_id) : undefined
  const targets: Record<SlaTarget, string> = {
    first_reply: t`First reply`,
    next_reply: t`Next reply`,
    resolution: t`Resolution`,
  }
  const by = at && formatSpan(Math.max(60, ((met ? Date.parse(met) : now) - Date.parse(at)) / 1000), i18n.locale)
  return (
    <li className="border-t">
      <Link
        to={`/inbox/${c.id}`}
        className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted sm:px-[18px] md:grid-cols-[1rem_minmax(0,1fr)_10rem_10rem_1.75rem_5rem]"
      >
        {answered ? (
          <CheckIcon aria-label={t`Answered late`} className="size-4 text-muted-foreground" />
        ) : (
          <ClockAlertIcon aria-label={t`Still late`} className="size-4 text-late" />
        )}
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium" dir="auto">
            {c.subject || t`No subject`}
          </span>
          <span className="truncate text-[13px] text-muted-foreground">
            {[c.contact.name || c.contact.email, product, c.channel_kind && text.channel[c.channel_kind]]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <span className="flex flex-col text-[13px] max-md:hidden">
          <span className="truncate">{policy}</span>
          <span className="truncate text-muted-foreground">{targets[target]}</span>
        </span>
        <span className={answered ? "text-[13px]" : "text-[13px] font-medium text-late"}>
          {!by ? <Trans>answered late</Trans> : met ? <Trans>answered {by} late</Trans> : <Trans>{by} over</Trans>}
        </span>
        <span className="max-md:hidden">{who && <PersonAvatar name={memberName(who)} size="sm" />}</span>
        <span className="text-end text-[13px] text-muted-foreground max-md:hidden">
          {at ? formatShort(at, i18n.locale) : "—"}
        </span>
      </Link>
    </li>
  )
}

export function SlaConversations({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const now = useNow(60_000)
  const { items, loading, complete } = useLate(period)
  const inbox = `/inbox?${new URLSearchParams({ view: "all", ...breachRange(period), ...(period.product ? { product: period.product } : {}) }).toString()}`
  const [show, setShow] = useState<"all" | "late" | "met">("all")
  const [q, setQ] = useState("")
  const [all, setAll] = useState(false)
  const number = new Intl.NumberFormat(i18n.locale)
  const late = items.filter((x) => !x.answered).length
  const needle = q.trim().toLocaleLowerCase(i18n.locale)
  const shown = items
    .filter((x) => show === "all" || (show === "late" ? !x.answered : x.answered))
    .filter(
      (x) =>
        !needle ||
        [x.c.subject, x.c.contact.name, x.c.contact.email].some((s) =>
          s?.toLocaleLowerCase(i18n.locale).includes(needle)
        )
    )
  const visible = all ? shown : shown.slice(0, SHOWN)
  return (
    <Card
      title={<Trans>Conversations over target</Trans>}
      note={!loading && `${number.format(items.length)}${complete ? "" : "+"}`}
      actions={
        <LinkButton variant="link" size="sm" className="text-primary" to={inbox}>
          <Trans>Open in the inbox</Trans>
          <ArrowRightIcon data-icon="inline-end" />
        </LinkButton>
      }
      footer={
        shown.length > SHOWN && (
          <>
            <span className="flex-1">
              {all ? (
                <Trans>The newest and those still running late are on top.</Trans>
              ) : (
                <Trans>
                  {number.format(SHOWN)} of {number.format(shown.length)}; the newest and those still running late are
                  on top.
                </Trans>
              )}
            </span>
            <Button variant="outline" size="sm" className="bg-background" onClick={() => setAll(!all)}>
              {all ? <Trans>Show fewer</Trans> : <Trans>Show all</Trans>}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-[18px]">
        <Choices
          size="sm"
          label={t`Show`}
          value={show}
          onChange={setShow}
          options={[
            ["all", t`All ${number.format(items.length)}`],
            ["late", t`Still late ${number.format(late)}`],
            ["met", t`Answered late ${number.format(items.length - late)}`],
          ]}
        />
        <SearchField label={t`Search subject or person`} value={q} onChange={setQ} />
      </div>
      {loading ? (
        <div className="px-4 pb-4">
          <RowSkeletons count={3} />
        </div>
      ) : visible.length === 0 ? (
        <p className="border-t px-4 py-8 text-center text-sm text-muted-foreground">
          <Trans>No conversation went over a target in this period.</Trans>
        </p>
      ) : (
        <ul aria-label={t`Conversations over target`}>
          {visible.map((x) => (
            <Row key={x.c.id} late={x} now={now} />
          ))}
        </ul>
      )}
    </Card>
  )
}
