import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useCallback, useState } from "react"
import { Link, useNavigate, type To } from "react-router"

import { useShell } from "@/app/shell"
import { Notice } from "@/components/common"
import { DetailLayout, DetailHead } from "@/components/common/DetailLayout"
import { PropertiesPanel, useDetailsPanel } from "@/components/common/PropertiesPanel"
import { PreviewBar } from "@/components/common/PreviewBar"
import { BackButton, Crumbs, PageHeader } from "@/components/shell/PageHeader"
import { FINISHED, isActive, useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { senderState, StateBadge } from "@/features/broadcasts/BroadcastParts"
import { useInboxChannels, useLists } from "@/features/broadcasts/queries"
import { useDesigns } from "@/features/designs/queries"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { channelLink, useDeliverability } from "@/features/settings/channels/email/deliverability"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import type { Broadcast, DeliverabilityCheck } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export type BroadcastView = "all" | "drafts" | "scheduled" | "sent"
type BroadcastsPlace = BroadcastView | "triggered" | "lists" | "designs"

export const VIEWS: BroadcastView[] = ["all", "drafts", "scheduled", "sent"]

export function inView(v: BroadcastView, b: Broadcast) {
  if (v === "sent") return FINISHED.includes(b.state)
  if (v === "scheduled") return b.state === "scheduled"
  if (v === "drafts") return b.state === "draft"
  return true
}

export function viewLink(v: BroadcastView) {
  return v === "all" ? "/broadcasts" : `/broadcasts?tab=${v}`
}

let remembered: { view: BroadcastView; y: number } = { view: "all", y: 0 }

export function rememberList(view: BroadcastView, y = 0) {
  remembered = { view, y }
}

export function rememberedList() {
  return remembered
}

export function useViewNames(): Record<BroadcastsPlace, string> {
  const { t } = useLingui()
  return {
    all: t({ message: "All broadcasts", context: "broadcasts place" }),
    drafts: t({ message: "Drafts and approvals", context: "broadcasts place" }),
    scheduled: t({ message: "Scheduled", context: "broadcasts place" }),
    sent: t({ message: "Sent", context: "broadcasts place" }),
    triggered: t({ message: "Triggered", context: "broadcasts place" }),
    lists: t({ message: "Subscribers", context: "broadcasts place" }),
    designs: t({ message: "Designs", context: "broadcasts place" }),
  }
}

export function viewOf(b: Broadcast): BroadcastsPlace {
  if (b.kind === "triggered") return "triggered"
  const back = remembered.view
  if (back === "all" || inView(back, b)) return back
  if (b.state === "draft") return "drafts"
  if (b.state === "scheduled") return "scheduled"
  if (FINISHED.includes(b.state) || isActive(b)) return "sent"
  return "all"
}

export function backOf(place: BroadcastsPlace, views: Record<BroadcastsPlace, string>) {
  if (place === "triggered") return { to: "/broadcasts/triggered", label: views.triggered }
  if (place === "lists") return { to: "/broadcasts/lists", label: views.lists }
  if (place === "designs") return { to: "/broadcasts/designs", label: views.designs }
  return { to: viewLink(place), label: views[place] }
}

type Paged = { data?: { pages: { items: unknown[] }[] }; hasNextPage: boolean }

const sized = (q: Paged) =>
  q.data && !q.hasNextPage ? q.data.pages.reduce((n, p) => n + p.items.length, 0) : undefined

export function useBroadcastCounts(): Record<BroadcastsPlace, number | undefined> {
  const { canManage } = useSession()
  const [inboxId] = useInboxFilter()
  const once = useBroadcasts(inboxId, undefined, "once")
  const triggered = useBroadcasts(inboxId, undefined, "triggered")
  const lists = useLists(inboxId, false)
  const designs = useDesigns(inboxId, "", false, canManage)
  const all = once.data && !once.hasNextPage ? once.data.pages.flatMap((p) => p.items) : undefined
  const of = (v: BroadcastView) => all?.filter((b) => inView(v, b)).length
  return {
    all: of("all"),
    drafts: of("drafts"),
    scheduled: of("scheduled"),
    sent: of("sent"),
    triggered: sized(triggered),
    lists:
      lists.data && !lists.hasNextPage
        ? lists.data.pages.flatMap((p) => p.items).reduce((n, l) => n + l.counts.subscribed, 0)
        : undefined,
    designs: canManage ? sized(designs) : undefined,
  }
}

export function SenderLine({ inboxId, channelId }: { inboxId?: string; channelId?: string }) {
  const channels = useInboxChannels(inboxId ?? "").data
  const channel =
    channels?.find((c) => c.id === channelId) ?? channels?.find((c) => c.kind === "email" && senderState(c) === "ready")
  const check = useDeliverability(channel?.email?.smtp ? channel.id : undefined).data
  if (!inboxId || !channel?.email) return null
  const address = channel.email.from_address || channel.email.address
  const ok = !!check && senderOk(check)
  return (
    <Notice
      size="sm"
      icon={MailIcon}
      tone={check && !ok ? "warning" : "info"}
      className="mx-4 mt-3 phone:mx-3"
      data-testid="broadcasts-sender"
    >
      <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-1.5">
        <Trans>
          Sending from{" "}
          <span className="font-medium text-foreground" dir="ltr">
            {address}
          </span>
        </Trans>
        <span aria-hidden>·</span>
        {check === undefined ? null : ok ? (
          <span>
            <Trans>SPF, DKIM and DMARC pass</Trans>
          </span>
        ) : (
          <Link
            to={channelLink(inboxId, channel.id, "deliverability")}
            className="text-warn underline-offset-4 hover:underline"
            data-testid="broadcasts-sender-check"
          >
            {check ? <Trans>SPF, DKIM or DMARC needs a look</Trans> : <Trans>Check SPF, DKIM and DMARC</Trans>}
          </Link>
        )}
      </p>
    </Notice>
  )
}

function senderOk(c: DeliverabilityCheck) {
  return c.state === "received" && c.spf.status === "pass" && c.dkim.status === "pass" && c.dmarc.status === "pass"
}

const PANEL_KEY = "broadcast-panel"

function useStoredPanel() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(PANEL_KEY) !== "closed"
    } catch {
      return true
    }
  })
  const set = useCallback((v: boolean) => {
    setOpen(v)
    try {
      localStorage.setItem(PANEL_KEY, v ? "open" : "closed")
    } catch {
      return
    }
  }, [])
  return [open, set] as const
}

export function DetailFrame({
  testId,
  back,
  title,
  heading,
  actions,
  aside,
  tabs,
  children,
}: {
  testId: string
  back: { to: To & string; label: string }
  title: string
  heading: React.ReactNode
  actions?: React.ReactNode
  aside?: React.ReactNode
  tabs?: React.ReactNode
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { openShortcuts } = useShell()
  const phone = useIsPhone()
  const { wide, open, set: setOpen } = useDetailsPanel(undefined, useStoredPanel(), "panes")
  useHotkeys({ Escape: () => navigate(back.to) })
  return (
    <DetailLayout
      header={
        <>
          {phone ? (
            <PageHeader
              crumbs={[{ label: back.label, to: back.to, testId: "top-back" }, { label: title }]}
              actions={actions}
              testId="detail-header"
            />
          ) : (
            <PreviewBar
              pager={
                <div className="flex min-w-0 shrink items-center gap-1 ps-1.5">
                  <BackButton back={{ label: back.label, to: back.to, standalone: true }} />
                  <Crumbs crumbs={[{ label: back.label, to: back.to, testId: "top-back" }, { label: title }]} />
                </div>
              }
              onShortcuts={openShortcuts}
              details={aside ? { open, onToggle: () => setOpen(!open) } : undefined}
              testId="detail-header"
            >
              <div className="flex shrink-0 items-center gap-1.5 pe-1">{actions}</div>
            </PreviewBar>
          )}
          {tabs}
        </>
      }
      panel={
        aside && (
          <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
            {aside}
          </PropertiesPanel>
        )
      }
      panelOpen={phone || open}
      onPanelOpenChange={phone ? undefined : setOpen}
      panelLabel={t`Details`}
      sheet={!phone && !wide}
      testId={testId}
    >
      {heading}
      {children}
    </DetailLayout>
  )
}

export function DetailHeading({ b, sub }: { b: Broadcast; sub?: React.ReactNode }) {
  const inbox = (useInboxes().data ?? []).find((i) => i.id === b.inbox_id)
  return (
    <DetailHead
      meta={<StateBadge state={b.state} kind={b.kind} />}
      product={inbox && { name: inbox.name, color: inbox.branding.color }}
      title={b.name}
      testId="broadcast-name-heading"
    >
      {(sub ?? b.subject) && (
        <p className="m-0 text-body text-muted-foreground" dir="auto">
          {sub ?? b.subject}
        </p>
      )}
    </DetailHead>
  )
}

export function useClosedGroups() {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) =>
    setClosed((cur) => {
      const next = new Set(cur)
      if (!next.delete(key)) next.add(key)
      return next
    })
  return [closed, toggle] as const
}

export function withParam(params: URLSearchParams, pathname: string, key: string, value: string) {
  const next = new URLSearchParams(params)
  if (value) next.set(key, value)
  else next.delete(key)
  const search = next.toString()
  return { pathname, search: search ? `?${search}` : "" }
}
