import { Trans, useLingui } from "@lingui/react/macro"
import { useParams } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { Skeleton } from "@/components/ui/skeleton"
import { useHome } from "@/features/overview/queries"
import { Sections } from "@/features/overview/Sections"
import { Todo } from "@/features/overview/Todo"
import { ProductAbout } from "@/features/product/ProductAbout"
import { ProductParts } from "@/features/product/ProductParts"
import { useVisitorsOf } from "@/features/product/queries"
import { productOf, useProducts, type Product } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

function Content({ product, products }: { product: Product; products: Product[] }) {
  const { id } = product
  const home = useHome(id, 7)
  const visitors = useVisitorsOf(id)
  const domain = visitors.property?.domains[0]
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
        <LinkButton variant="outline" to={`/inbox?product=${id}`}>
          <Trans>Open inbox</Trans>
        </LinkButton>
      }
      aside={
        <>
          <ProductAbout inbox={product.inbox} domain={domain} />
          <Side title={<Trans>Parts</Trans>}>
            <ProductParts id={id} home={home.data} visitors={visitors} />
          </Side>
        </>
      }
    >
      <ErrorAlert error={!home.data && home.error} onRetry={() => void home.refetch()} />
      {home.data ? (
        <>
          <Todo home={home.data} products={products} productId={id} />
          <Sections home={home.data} products={products} productId={id} />
        </>
      ) : (
        home.isPending && <Skeleton className="h-64 w-full" />
      )}
    </Page>
  )
}

export function ProductPage() {
  const { t } = useLingui()
  const { productId = "" } = useParams()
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
        <Skeleton className="h-64 w-full" />
      )}
    </Page>
  )
}
