import { useLingui } from "@lingui/react/macro"
import { useRoute } from "@hamur/adapter-react"

import { pageAt, scoped, usePlaces } from "@/app/places"
import { SideNav, type SideNavItem } from "@/components/SideNav"
import {
  isPublished,
  PUBLIC_ROOT,
  publicKey,
  usePublicPages,
  waitingCount,
  type PublicItem,
  type PublicKind,
} from "@/features/public/usePublicPages"
import { useProduct } from "@/lib/products"

export const SUMMARY = "/public"

export function pageName(item: PublicItem) {
  return item.kind === "docs"
    ? (item.page.channel_name ?? item.page.origin.replace(/^https?:\/\//, ""))
    : item.page.name
}

function Dot() {
  return <span aria-hidden className="m-1 size-2 rounded-full bg-warn" />
}

export function PublicNav() {
  const { t } = useLingui()
  const { path: pathname } = useRoute()
  const product = useProduct().id
  const pages = usePlaces().find((p) => p.key === "public")?.pages ?? []
  const { items } = usePublicPages()
  const kindOf = Object.fromEntries(Object.entries(PUBLIC_ROOT).map(([k, v]) => [v, k as PublicKind]))
  const count = (kind: PublicKind) =>
    items.filter((i) => i.kind === kind).reduce((n, i) => n + Math.max(0, waitingCount(i)), 0)
  const hidden = items.filter((i) => !isPublished(i))
  const current = pageAt(pages, pathname)?.to ?? null
  const main: SideNavItem[] = pages.map((p) => ({
    key: p.to,
    to: scoped(p.to, product),
    label: p.label,
    icon: p.icon && <p.icon />,
    count: kindOf[p.to] ? count(kindOf[p.to]) : undefined,
  }))
  return (
    <SideNav
      label={t`Public pages`}
      current={current}
      groups={[
        { items: main },
        ...(hidden.length > 0
          ? [
              {
                label: t`Not published`,
                items: hidden.map((i) => ({
                  key: publicKey(i),
                  to: scoped(PUBLIC_ROOT[i.kind], i.page.inbox_id),
                  label: pageName(i),
                  icon: <Dot />,
                })),
              },
            ]
          : []),
      ]}
    />
  )
}
