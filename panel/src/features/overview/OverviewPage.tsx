import { Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { Asked } from "@/features/overview/Asked"
import { SetupProgress, Upcoming } from "@/features/overview/Aside"
import { ByProduct } from "@/features/overview/ByProduct"
import { Campaigns } from "@/features/overview/Campaigns"
import { isQuiet, productRows, type Home } from "@/features/overview/data"
import { Headline } from "@/features/overview/Headline"
import { Loading } from "@/features/overview/Loading"
import { ProductTable } from "@/features/overview/ProductTable"
import { useHome, type Period } from "@/features/overview/queries"
import { PeopleSection, VisitorsSection } from "@/features/overview/Sections"
import { Published } from "@/features/overview/Published"
import { SetupSteps } from "@/features/overview/SetupSteps"
import { Team } from "@/features/overview/Team"
import { Today } from "@/features/overview/Today"
import { Trend } from "@/features/overview/Trend"
import { WaitingList } from "@/features/overview/WaitingList"
import { lazy } from "@/lib/lazy"
import { useProducts, type Product } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { useInboxes } from "@/lib/workspace"

function parts(
  home: Home,
  products: Product[],
  period: React.ReactNode
): { main: React.ReactNode; rail?: React.ReactNode } {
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
        <WaitingList home={home} products={products} />
        <Today />
        <div className={rows.length > 1 ? "grid gap-4 md:grid-cols-2" : "grid gap-4"}>
          {rows.length > 1 && <ByProduct home={home} products={products} />}
          <Campaigns home={home} products={products} />
        </div>
        <Trend home={home} actions={period} />
        {rows.length > 1 && <ProductTable rows={rows} />}
        <div className="grid gap-4 md:grid-cols-2">
          <PeopleSection home={home} products={products} productId="" />
          <VisitorsSection home={home} products={products} productId="" />
        </div>
      </>
    ),
    rail: (
      <>
        <Asked home={home} products={products} />
        <Team home={home} />
        <Published home={home} />
        <Upcoming items={home.upcoming} boxed />
        {steps && <SetupProgress steps={steps} boxed />}
        <Suspense fallback={null}>
          <RecentActivity boxed />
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
  const today = new Intl.DateTimeFormat(i18n.locale, { dateStyle: "full" })
  const time = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" })
  const now = useMinute()
  const error = (!home.data && home.error) || (!products && inboxes.error)
  const period = (
    <span className="max-sm:hidden">
      <PeriodPicker value={days} onChange={setDays} />
    </span>
  )
  const loaded = home.data && products ? parts(home.data, products, period) : undefined
  const oldest = home.data?.inbox.waiting_conversations[0]
  return (
    <Page
      title={t`Overview`}
      sub={
        <span>
          {today.format(now)}, {time.format(now)}
        </span>
      }
      actions={
        oldest && (
          <LinkButton to={`/inbox/${oldest.id}`}>
            <InboxIcon data-icon="inline-start" />
            <Trans>Open the oldest conversation</Trans>
          </LinkButton>
        )
      }
      rail={loaded?.rail}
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
