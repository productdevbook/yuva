import { Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon } from "lucide-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { Asked } from "@/features/overview/Asked"
import { ByProduct } from "@/features/overview/ByProduct"
import { Campaigns } from "@/features/overview/Campaigns"
import { isQuiet, productRows, type Home } from "@/features/overview/data"
import { Headline } from "@/features/overview/Headline"
import { Loading } from "@/features/overview/Loading"
import { useHome } from "@/features/overview/queries"
import { Published } from "@/features/overview/Published"
import { SetupSteps } from "@/features/overview/SetupSteps"
import { Team } from "@/features/overview/Team"
import { Today } from "@/features/overview/Today"
import { WaitingList } from "@/features/overview/WaitingList"
import { useProducts, type Product } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

function parts(home: Home, products: Product[]): React.ReactNode {
  if (products.length === 0 && !home.setup)
    return (
      <EmptyPage
        title={<Trans>No inbox is open to you yet</Trans>}
        text={<Trans>An owner or admin of the workspace can give you access.</Trans>}
      />
    )
  const rows = productRows(home, products)
  const steps = home.setup?.items.some((s) => !s.done) ? home.setup.items : undefined
  if (steps && isQuiet(home))
    return (
      <>
        <Headline home={home} fresh />
        <SetupSteps steps={steps} />
      </>
    )
  return (
    <div className="y-ovg">
      <div className="y-stack min-w-0">
        <WaitingList home={home} products={products} />
        <Today />
        <div className={cn("y-mt16", rows.length > 1 ? "y-grid2" : "grid")}>
          {rows.length > 1 && <ByProduct home={home} products={products} />}
          <Campaigns home={home} products={products} />
        </div>
      </div>
      <aside className="y-stack min-w-0">
        <Asked home={home} products={products} />
        <Team home={home} />
        <Published home={home} />
      </aside>
    </div>
  )
}

export function OverviewPage() {
  const { t, i18n } = useLingui()
  const home = useHome("", 14)
  const inboxes = useInboxes()
  const products = useProducts()
  const today = new Intl.DateTimeFormat(i18n.locale, { dateStyle: "full" })
  const time = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" })
  const now = useMinute()
  const error = (!home.data && home.error) || (!products && inboxes.error)
  const loaded = home.data && products ? parts(home.data, products) : undefined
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
            <InboxIcon aria-hidden className="y-i" size={16} />
            <Trans>Open the oldest conversation</Trans>
          </LinkButton>
        )
      }
      page="Overview"
    >
      {loaded ? (
        loaded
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
