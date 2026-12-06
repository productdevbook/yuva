import { useLingui } from "@lingui/react/macro"
import {
  AlarmClockIcon,
  AtSignIcon,
  FileTextIcon,
  InboxIcon,
  MailIcon,
  SendIcon,
  ShieldAlertIcon,
  SparklesIcon,
  StarIcon,
  Trash2Icon,
  UserRoundIcon,
  CalendarClockIcon,
  ListFilterIcon,
} from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import { SideNav, type SideNavGroup } from "@/components/SideNav"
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

export function InboxNav({ address, views }: { address: InboxAddress; views: ViewActions }) {
  const { t, i18n } = useLingui()
  const names = useViewNames()
  const counts = useCounts(undefined, null).data
  const home = useHome().data
  const products = useProducts() ?? []
  const mentions = Number(useMentions().data?.pages[0]?.unseen ?? 0)
  const suggested = Number(useDrafts({}).data?.pages[0]?.total ?? 0)
  const number = (n: number | undefined) => (n ? new Intl.NumberFormat(i18n.locale).format(n) : undefined)
  const go = (change: Record<string, string | undefined>) => address.href({ ...CLEAR, ...change })
  const item = (view: InboxView, count?: number) => ({
    key: view,
    to: go({ view }),
    label: names[view],
    icon: ICONS[view],
    count: number(count),
  })
  const groups: SideNavGroup[] = [
    {
      items: [
        { key: "todo", to: go({}), label: names.todo, icon: <InboxIcon />, count: number(counts?.all) },
        { key: "mine", to: go({ assignee: "me" }), label: t`Assigned to you`, icon: <UserRoundIcon /> },
        item("mentions", mentions),
        item("snoozed", counts?.snoozed),
        item("all"),
      ],
    },
  ]
  if (products.length > 1)
    groups.push({
      label: t`Products`,
      items: products.map((p) => ({
        key: `product:${p.id}`,
        to: go({ product: p.id }),
        label: p.inbox.name,
        icon: <ProductMark inbox={p.inbox} size="sm" />,
        count: number(home?.products.find((x) => x.inbox_id === p.id)?.waiting),
      })),
    })
  groups.push({
    label: t`Mail`,
    items: [
      item("starred"),
      item("sent"),
      item("drafts"),
      item("scheduled"),
      item("suggested", suggested),
      item("spam", counts?.spam),
      item("trash", counts?.trash),
    ],
  })
  if (views.list.length > 0)
    groups.push({
      label: t`Saved views`,
      items: views.list.map((v) => ({
        key: v.id,
        to: go({ view: v.id }),
        label: v.name,
        icon: <ListFilterIcon />,
      })),
    })
  return <SideNav label={t`Inbox`} groups={groups} current={useInboxNavKey(address)} sticky={false} />
}
