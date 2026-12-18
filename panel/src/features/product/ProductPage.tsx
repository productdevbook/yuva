import { Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon, UsersIcon } from "lucide-react"
import { useRoute } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { Skeleton } from "@/components/ui/skeleton"
import { Upcoming } from "@/features/overview/Aside"
import { useHome } from "@/features/overview/queries"
import { Sections } from "@/features/overview/Sections"
import { Todo } from "@/features/overview/Todo"
import { ProductAbout } from "@/features/product/ProductAbout"
import { ProductHelp } from "@/features/product/ProductHelp"
import { ProductParts } from "@/features/product/ProductParts"
import { ProductTeam } from "@/features/product/ProductTeam"
import { useVisitorsOf } from "@/features/product/queries"
import { productOf, useProducts, type Product } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

function Loading() {
  const { t } = useLingui()
  return (
    <div role="status" aria-label={t`Loading`} className="flex flex-col gap-6">
      <Skeleton className="h-36 rounded-lg" />
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-40 rounded-lg" />
        ))}
      </div>
    </div>
  )
}

function Content({ product, products }: { product: Product; products: Product[] }) {
  const { id } = product
  const home = useHome(id, 7)
  const visitors = useVisitorsOf(id)
  const domain = visitors.property?.domains[0]
  const open = home.data?.inbox.open ?? 0
  return (
    <Page
      title={
        <span className="flex items-center gap-3">
          <ProductMark inbox={product.inbox} size="lg" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{product.inbox.name}</span>
            {domain && (
              <span className="truncate text-sm font-normal tracking-normal text-muted-foreground">{domain}</span>
            )}
          </span>
        </span>
      }
      actions={
        <>
          <LinkButton variant="outline" to={`/contacts?product=${id}`} className="max-sm:hidden">
            <UsersIcon data-icon="inline-start" />
            <Trans>People</Trans>
          </LinkButton>
          <LinkButton variant="outline" to={`/inbox?product=${id}`}>
            <InboxIcon data-icon="inline-start" />
            <Trans>Open inbox</Trans>
            {open > 0 && <span className="rounded-full bg-foreground/5 px-1.5 text-xs tabular-nums">{open}</span>}
          </LinkButton>
        </>
      }
      aside={
        <>
          <ProductAbout inbox={product.inbox} domain={domain} />
          <Side title={<Trans>Parts</Trans>}>
            <ProductParts id={id} home={home.data} visitors={visitors} />
          </Side>
          {home.data && <ProductTeam home={home.data} />}
          {home.data && <Upcoming items={home.data.upcoming} />}
        </>
      }
    >
      <ErrorAlert error={!home.data && home.error} onRetry={() => void home.refetch()} />
      {home.data ? (
        <>
          <Todo home={home.data} products={products} productId={id} />
          <Sections home={home.data} products={products} productId={id} />
          <ProductHelp productId={id} />
        </>
      ) : (
        home.isPending && <Loading />
      )}
    </Page>
  )
}

export function ProductPage() {
  const { t } = useLingui()
  const { productId } = useRoute("products-productId").params
  const products = useProducts()
  const inboxes = useInboxes()
  const product = productOf(products, productId)
  if (product && products) return <Content key={product.id} product={product} products={products} />
  return (
    <Page title={t`Product`}>
      {products ? (
        <EmptyPage title={<Trans>There is no such product, or it is not open to you</Trans>} />
      ) : inboxes.error ? (
        <ErrorAlert error={inboxes.error} onRetry={() => void inboxes.refetch()} />
      ) : (
        <Loading />
      )}
    </Page>
  )
}
