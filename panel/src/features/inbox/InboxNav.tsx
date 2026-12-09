import { Trans, useLingui } from "@lingui/react/macro"
import {
  AlarmClockIcon,
  AtSignIcon,
  CalendarClockIcon,
  FileTextIcon,
  InboxIcon,
  ListFilterIcon,
  MailIcon,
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
import { STATUS_VIEWS, type InboxAddress, type InboxView } from "@/features/inbox/address"
import { useCounts, useDrafts, useMentions } from "@/features/inbox/queries"
import { useViewNames } from "@/features/inbox/viewNames"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useHome } from "@/features/overview/queries"
import { useProducts } from "@/lib/products"

const ICONS: Partial<Record<InboxView, React.ReactNode>> = {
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
  const { saved, assignee, view, product } = address
  if (saved) return saved.id
  if (assignee === "me") return "mine"
  if (product && (STATUS_VIEWS as readonly string[]).includes(view)) return `product:${product}`
  return (STATUS_VIEWS as readonly string[]).includes(view) ? "todo" : view
}

export function useInboxNavGroups(address: InboxAddress, views: ViewActions, keepProduct = false) {
  const { t, i18n } = useLingui()
  const names = useViewNames()
  const counts = useCounts(undefined, null).data
  const home = useHome().data
  const products = useProducts() ?? []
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
  return { main, productGroup, saved, mail }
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
  const { main, productGroup, saved, mail } = useInboxNavGroups(address, views)
  const current = useInboxNavKey(address)
  const top = [main, productGroup, saved].filter((g): g is SideNavGroup => !!g)
  return (
    <div className="flex min-h-full flex-col gap-3">
      <SideNav label={t`Inbox`} groups={top} current={current} sticky={false} />
      <Button
        variant="ghost"
        size="sm"
        className="-mt-2 justify-start px-2 font-normal text-muted-foreground"
        onClick={views.add}
      >
        <PlusIcon data-icon="inline-start" />
        <Trans>Save as view</Trans>
      </Button>
      <div className="border-t pt-3">
        <SideNav label={t`Mail`} groups={[mail]} current={current} sticky={false} />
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
