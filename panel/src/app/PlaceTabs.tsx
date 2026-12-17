import { useLingui } from "@lingui/react/macro"
import { useRoute } from "@hamur/adapter-react"

import { pageAt, placeAt, scoped, usePlaces } from "@/app/places"
import { SideNav } from "@/components/SideNav"
import { useProduct } from "@/lib/products"

export function usePlacePage() {
  const { path: pathname } = useRoute()
  const place = placeAt(usePlaces(), pathname)
  return { place, page: place && pageAt(place.pages, pathname) }
}

export function PlaceTabs() {
  const { t } = useLingui()
  const { place, page } = usePlacePage()
  const product = useProduct().id
  if (!place || place.pages.length < 2) return null
  return (
    <SideNav
      label={t`${place.label} pages`}
      current={page?.to ?? null}
      groups={[
        {
          items: place.pages.map((p) => ({
            key: p.to,
            to: scoped(p.to, product),
            label: p.label,
            icon: p.icon && <p.icon />,
          })),
        },
      ]}
    />
  )
}
