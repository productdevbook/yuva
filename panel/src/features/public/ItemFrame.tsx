import { scoped } from "@/app/places"
import { Page } from "@/components/Page"
import { useProduct } from "@/lib/products"

export function ItemFrame({
  place,
  title,
  badges,
  meta,
  actions,
  aside,
  scroller,
  children,
}: {
  place: { to: string; label: string }
  title: string
  badges?: React.ReactNode
  meta?: React.ReactNode
  actions?: React.ReactNode
  aside?: React.ReactNode
  scroller?: React.Ref<HTMLDivElement>
  children: React.ReactNode
}) {
  const product = useProduct().id
  return (
    <Page
      title={title}
      crumbs={{ trail: [{ label: place.label, to: scoped(place.to, product) }], name: title, badges }}
      meta={meta}
      actions={actions}
      aside={aside}
      scroller={scroller}
    >
      {children}
    </Page>
  )
}
