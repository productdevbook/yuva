import { Trans, useLingui } from "@lingui/react/macro"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { SetupProgress, Upcoming } from "@/features/overview/Aside"
import { productRows, type Home } from "@/features/overview/data"
import { Loading } from "@/features/overview/Loading"
import { ProductList } from "@/features/overview/ProductList"
import { useHome } from "@/features/overview/queries"
import { Sections } from "@/features/overview/Sections"
import { Todo } from "@/features/overview/Todo"
import { useProducts, type Product } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { useInboxes } from "@/lib/workspace"

function parts(home: Home, products: Product[]): { main: React.ReactNode; aside?: React.ReactNode } {
  if (products.length === 0 && !home.setup)
    return {
      main: (
        <EmptyPage
          title={<Trans>No inbox is open to you yet</Trans>}
          text={<Trans>An owner or admin of the workspace can give you access.</Trans>}
        />
      ),
    }
  const rows = productRows(home, products)
  const steps = home.setup?.items.some((s) => !s.done) ? home.setup.items : undefined
  return {
    main: (
      <>
        <Todo home={home} products={products} />
        <Sections home={home} products={products} productId="" />
      </>
    ),
    aside: (
      <>
        {rows.length > 1 && <ProductList rows={rows} />}
        {steps && <SetupProgress steps={steps} />}
        <Upcoming items={home.upcoming} />
      </>
    ),
  }
}

export function OverviewPage() {
  const { t, i18n } = useLingui()
  const home = useHome()
  const inboxes = useInboxes()
  const products = useProducts()
  const today = new Intl.DateTimeFormat(i18n.locale, { weekday: "long", day: "numeric", month: "long" })
  const now = useMinute()
  const error = (!home.data && home.error) || (!products && inboxes.error)
  const loaded = home.data && products ? parts(home.data, products) : undefined
  return (
    <Page title={t`Overview`} note={today.format(now)} aside={loaded?.aside}>
      {loaded ? (
        loaded.main
      ) : error ? (
        <ErrorAlert
          error={error}
          onRetry={() => {
            if (home.error) void home.refetch()
            if (inboxes.error) void inboxes.refetch()
          }}
        />
      ) : (
        <Loading />
      )}
    </Page>
  )
}
