import { Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon, CircleCheckIcon, InboxIcon, Settings2Icon } from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import { SideNav, type SideNavGroup } from "@/components/SideNav"
import type { FeedAddress } from "@/features/notifications/feedAddress"
import { REASON_EVENTS, REASON_ICONS, REASONS, useReasonNames } from "@/features/notifications/feedText"
import type { components } from "@/lib/schema.gen"
import { productOf, type Product } from "@/lib/products"

const OPTIONAL = new Set(["approvals", "discussions"])

export function FeedNav({
  address,
  counts,
  products,
}: {
  address: FeedAddress
  counts: components["schemas"]["FeedCounts"] | undefined
  products: Product[]
}) {
  const { t } = useLingui()
  const reasons = useReasonNames()
  const byEvent = new Map(counts?.events.map((e) => [e.event, e.unread]))
  const byProduct = new Map<string, number>()
  for (const i of counts?.inboxes ?? []) {
    const id = productOf(products, i.id)?.id
    if (id) byProduct.set(id, (byProduct.get(id) ?? 0) + i.unread)
  }
  const current = address.product ? `p:${address.product}` : address.show !== "all" ? address.show : address.state
  const inbox = { state: "inbox" as const, unread: address.unread }
  const groups: SideNavGroup[] = [
    {
      items: [
        {
          key: "inbox",
          to: address.at({ ...inbox, show: "all", product: "" }),
          label: t`Inbox`,
          icon: <InboxIcon />,
          count: counts?.unread || undefined,
        },
        {
          key: "snoozed",
          to: address.at({ state: "snoozed", show: "all", product: "" }),
          label: t`Snoozed`,
          icon: <AlarmClockIcon />,
          count: counts?.snoozed || undefined,
        },
        {
          key: "done",
          to: address.at({ state: "done", show: "all", product: "" }),
          label: t`Done`,
          icon: <CircleCheckIcon />,
        },
      ],
      note: <Trans>Done and snoozed leave your inbox; nothing is lost.</Trans>,
    },
    {
      label: t`Reason`,
      items: REASONS.flatMap((r) => {
        const Icon = REASON_ICONS[r]
        const count = REASON_EVENTS[r].reduce((n, e) => n + (byEvent.get(e) ?? 0), 0)
        if (OPTIONAL.has(r) && !count && address.show !== r) return []
        return [
          {
            key: r,
            to: address.at({ ...inbox, show: r, product: "" }),
            label: reasons[r],
            icon: <Icon />,
            count: count || undefined,
          },
        ]
      }),
    },
    ...(products.length > 1
      ? [
          {
            label: t`Products`,
            items: products.map((p) => ({
              key: `p:${p.id}`,
              to: address.at({ ...inbox, show: "all", product: p.id }),
              label: p.inbox.name,
              icon: <ProductMark inbox={p.inbox} size="xs" />,
              count: byProduct.get(p.id) || undefined,
            })),
          },
        ]
      : []),
    {
      items: [
        {
          key: "settings",
          to: "/settings/notifications",
          label: t`Notification settings`,
          icon: <Settings2Icon />,
        },
      ],
    },
  ]
  return <SideNav label={t`Notifications`} current={current} groups={groups} />
}
