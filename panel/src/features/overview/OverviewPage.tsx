import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { SetupProgress, Upcoming } from "@/features/overview/Aside"
import { isQuiet, productRows, type Home } from "@/features/overview/data"
import { Headline } from "@/features/overview/Headline"
import { Loading } from "@/features/overview/Loading"
import { ProductTable } from "@/features/overview/ProductTable"
import { useHome, type Period } from "@/features/overview/queries"
import { Sections } from "@/features/overview/Sections"
import { SetupSteps } from "@/features/overview/SetupSteps"
import { Team } from "@/features/overview/Team"
import { Trend } from "@/features/overview/Trend"
import { WaitingNow } from "@/features/overview/WaitingNow"
import { lazy } from "@/lib/lazy"
import { useProducts, type Product } from "@/lib/products"
import { useSession } from "@/lib/session"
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
  if (steps && isQuiet(home))
    return {
      main: (
        <>
          <Headline home={home} fresh />
          <SetupSteps steps={steps} />
        </>
      ),
    }
  return {
    main: (
      <>
        <WaitingNow home={home} products={products} fresh={false} />
        {rows.length > 1 && <ProductTable rows={rows} />}
        <Trend home={home} />
        <Sections home={home} products={products} productId="" inbox={false} />
      </>
    ),
    aside: (
      <>
        <Team home={home} />
        <Upcoming items={home.upcoming} />
        {steps && <SetupProgress steps={steps} />}
        <Suspense fallback={null}>
          <RecentActivity />
        </Suspense>
      </>
    ),
  }
}

const RecentActivity = lazy(() =>
  import("@/features/overview/RecentActivity").then((m) => ({ default: m.RecentActivity }))
)

const PeriodToggle = lazy(() => import("@/features/overview/PeriodToggle").then((m) => ({ default: m.PeriodToggle })))

function PeriodPicker(props: { value: Period; onChange: (p: Period) => void }) {
  return (
    <Suspense fallback={<span aria-hidden className="inline-block h-8 w-48" />}>
      <PeriodToggle {...props} />
    </Suspense>
  )
}

export function OverviewPage() {
  const { t, i18n } = useLingui()
  const [days, setDays] = useState<Period>(14)
  const home = useHome("", days)
  const inboxes = useInboxes()
  const products = useProducts()
  const workspace = useSession().membership.workspace.name
  const today = new Intl.DateTimeFormat(i18n.locale, { weekday: "long", day: "numeric", month: "long" })
  const now = useMinute()
  const error = (!home.data && home.error) || (!products && inboxes.error)
  const loaded = home.data && products ? parts(home.data, products) : undefined
  const count = products?.length ?? 0
  const oldest = home.data?.inbox.waiting_conversations[0]
  return (
    <Page
      title={t`Overview`}
      titleOnPhone={false}
      note={
        <span className="text-sm">
          {today.format(now)} · {workspace}
          {count > 1 && (
            <>
              , <Plural value={count} one="# product" other="# products" />
            </>
          )}
        </span>
      }
      actions={
        <>
          {loaded?.aside && (
            <span className="max-sm:hidden">
              <PeriodPicker value={days} onChange={setDays} />
            </span>
          )}
          {oldest && (
            <LinkButton to={`/inbox/${oldest.id}`}>
              <InboxIcon data-icon="inline-start" />
              <Trans>Open the oldest conversation</Trans>
            </LinkButton>
          )}
        </>
      }
      aside={loaded?.aside}
      asideFirst={false}
    >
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
