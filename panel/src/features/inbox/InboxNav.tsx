import { Trans, useLingui } from "@lingui/react/macro"
import {
  AlarmClockIcon,
  AtSignIcon,
  BotIcon,
  CalendarClockIcon,
  FileTextIcon,
  InboxIcon,
  ListFilterIcon,
  MailIcon,
  MailsIcon,
  PanelLeftIcon,
  PlusIcon,
  SendIcon,
  ShieldAlertIcon,
  SparklesIcon,
  StarIcon,
  Trash2Icon,
  UserRoundIcon,
} from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import { SideNav, type SideNavGroup } from "@/components/SideNav"
import { Button } from "@/components/ui/button"
import { STATUS_VIEWS, toAutomatic, type InboxAddress, type InboxView } from "@/features/inbox/address"
import { useCounts, useDrafts, useMentions } from "@/features/inbox/queries"
import { useViewNames } from "@/features/inbox/viewNames"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useAi } from "@/features/settings/ai/queries"
import { useHome } from "@/features/overview/queries"
import { useProducts } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

const ICONS: Partial<Record<InboxView, React.ReactNode>> = {
  ai: <BotIcon />,
  mentions: <AtSignIcon />,
  snoozed: <AlarmClockIcon />,
  all: <MailIcon />,
  starred: <StarIcon />,
  sent: <SendIcon />,
  drafts: <FileTextIcon />,
  scheduled: <CalendarClockIcon />,
  suggested: <SparklesIcon />,
  spam: <ShieldAlertIcon />,
  trash: <Trash2Icon />,
}

const CLEAR = { view: undefined, assignee: undefined, product: undefined, q: undefined }

export function useInboxNavKey(address: InboxAddress) {
  const { saved, assignee, view, product, inbox } = address
  if (saved) return saved.id
  if (assignee === "me") return "mine"
  if (inbox) return `automatic:${inbox}`
  if (product && (STATUS_VIEWS as readonly string[]).includes(view)) return `product:${product}`
  return (STATUS_VIEWS as readonly string[]).includes(view) ? "todo" : view
}

export function useAiView({ view }: InboxAddress) {
  const connected = !!useAi().data?.connection
  return connected || view === "ai"
}

export function useInboxNavGroups(address: InboxAddress, views: ViewActions, keepProduct = false) {
  const { t, i18n } = useLingui()
  const names = useViewNames()
  const ai = useAiView(address)
  const counts = useCounts(undefined, null).data
  const home = useHome().data
  const products = useProducts() ?? []
  const inboxes = useInboxes().data ?? []
  const mentions = Number(useMentions().data?.pages[0]?.unseen ?? 0)
  const suggested = Number(useDrafts({}).data?.pages[0]?.total ?? 0)
  const number = (n: number | undefined) => (n ? new Intl.NumberFormat(i18n.locale).format(n) : undefined)
  const go = (change: Record<string, string | undefined>) =>
    address.href({ ...CLEAR, ...(keepProduct ? { product: address.product || undefined } : {}), ...change })
  const item = (view: InboxView, count?: number) => ({
    key: view,
    to: go({ view }),
    label: names[view],
    icon: ICONS[view],
    count: number(count),
  })
  const main: SideNavGroup = {
    items: [
      { key: "todo", to: go({}), label: names.todo, icon: <InboxIcon />, count: number(counts?.all) },
      {
        key: "mine",
        to: go({ assignee: "me" }),
        label: t`Assigned to you`,
        icon: <UserRoundIcon />,
        count: number(counts?.mine),
      },
      item("mentions", mentions),
      item("suggested", suggested),
      ...(ai ? [item("ai")] : []),
      item("snoozed", counts?.snoozed),
      item("all"),
    ],
  }
  const productGroup: SideNavGroup | null =
    products.length > 1
      ? {
          label: t`Products`,
          items: products.map((p) => ({
            key: `product:${p.id}`,
            to: go({ product: p.id }),
            label: p.inbox.name,
            icon: <ProductMark inbox={p.inbox} size="sm" />,
            count: number(home?.products.find((x) => x.inbox_id === p.id)?.waiting),
          })),
        }
      : null
  const automaticIn = new Map(counts?.automatic_inboxes.map((x) => [x.id, x.count]))
  const automaticInboxes = (keepProduct && address.scope ? address.scope.inboxes : inboxes).filter(
    (i) => i.purpose === "mail" && (automaticIn.has(i.id) || i.id === address.inbox)
  )
  const automatic: SideNavGroup | null =
    automaticInboxes.length > 0
      ? {
          label: names.automatic,
          items: automaticInboxes.map((i) => ({
            key: `automatic:${i.id}`,
            to: go(toAutomatic(i.id)),
            label: i.name,
            icon: <MailsIcon />,
            count: number(automaticIn.get(i.id)),
          })),
        }
      : null
  const saved: SideNavGroup | null =
    views.list.length > 0
      ? {
          label: t`Saved views`,
          items: views.list.map((v) => ({
            key: v.id,
            to: go({ view: v.id }),
            label: v.name,
            icon: <ListFilterIcon />,
          })),
        }
      : null
  const mail: SideNavGroup = {
    label: t`Mail`,
    items: [
      item("starred"),
      item("sent"),
      item("drafts"),
      item("scheduled"),
      item("spam", counts?.spam),
      item("trash", counts?.trash),
    ],
  }
  return { main, productGroup, automatic, saved, mail }
}

export function InboxNav({
  address,
  views,
  onCollapse,
}: {
  address: InboxAddress
  views: ViewActions
  onCollapse: () => void
}) {
  const { t } = useLingui()
  const { main, productGroup, automatic, saved, mail } = useInboxNavGroups(address, views)
  const current = useInboxNavKey(address)
  const top = [main, productGroup, automatic, saved].filter((g): g is SideNavGroup => !!g)
  return (
    <div className="flex min-h-full flex-col gap-3">
      <SideNav label={t`Inbox`} groups={top} current={current} />
      {views.add && (
        <Button
          variant="ghost"
          size="sm"
          className="-mt-2 justify-start px-2 font-normal text-muted-foreground"
          onClick={views.add}
        >
          <PlusIcon data-icon="inline-start" />
          <Trans>Save as view</Trans>
        </Button>
      )}
      <div className="border-t pt-3">
        <SideNav label={t`Mail`} groups={[mail]} current={current} />
      </div>
      <div className="mt-auto border-t pt-3">
        <Button variant="ghost" size="sm" className="w-full justify-start px-2 font-normal" onClick={onCollapse}>
          <PanelLeftIcon data-icon="inline-start" className="text-muted-foreground" />
          <Trans>Collapse the side menu</Trans>
        </Button>
      </div>
    </div>
  )
}
