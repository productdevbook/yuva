import { useLingui } from "@lingui/react/macro"
import { useNavigate } from "react-router"

import { FilterChips, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader, type Crumb, type PrimaryAction } from "@/components/shell/PageHeader"
import { ProductCrumb } from "@/components/shell/ProductCrumb"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { centerLink, useHelpCenters } from "@/features/help/queries"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { isSupport, useInboxes } from "@/lib/workspace"

export type HelpView = "articles" | "collections" | "discussions" | "report" | "updates" | "docs" | "settings"

function HelpViews({
  current,
  centerId,
  children,
}: {
  current: HelpView | ""
  centerId?: string
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const centers = useHelpCenters().data
  const center = centerId ? centers?.find((c) => c.id === centerId) : undefined
  const link = (v?: string) => (centerId ? centerLink(centerId, v) : `/knowledge${v ? `?tab=${v}` : ""}`)
  const tabs = [
    { key: "articles", label: t`Articles`, to: link(), count: center?.counts.articles, testId: "help-nav-articles" },
    { key: "collections", label: t`Collections`, to: link("collections"), testId: "help-nav-collections" },
    { key: "report", label: t`Search gaps`, to: link("report"), testId: "help-nav-report" },
    { key: "updates", label: t`Updates`, to: "/updates", testId: "help-nav-updates" },
    {
      key: "docs",
      label: t`Docs`,
      to: "/docs",
      title: t`Documentation pages on your own site. Help center articles are written here and hosted by Yuva.`,
      testId: "help-nav-docs",
    },
    { key: "discussions", label: t`Discussions`, to: "/docs/discussions", testId: "help-nav-discussions" },
    ...(canManage ? [{ key: "settings", label: t`Settings`, to: link("settings"), testId: "help-nav-settings" }] : []),
  ]
  return (
    <ViewTabs current={current} label={t`Help center`} tabs={tabs}>
      {children}
    </ViewTabs>
  )
}

export function HelpCenterCrumb({ inboxId, tab }: { inboxId: string; tab?: string }) {
  const navigate = useNavigate()
  const [global] = useInboxFilter()
  const centers = useHelpCenters().data ?? []
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  if (global || inboxes.length < 2) return null
  return (
    <ProductCrumb
      products={inboxes.map((i) => ({ id: i.id, name: i.name, color: i.branding.color ?? "" }))}
      value={inboxId}
      look="chip"
      onChange={(id) => {
        const next = centers.find((c) => c.inbox_id === id)
        navigate(next ? centerLink(next.id, tab) : `/knowledge?inbox=${id}`)
      }}
    />
  )
}

export function HelpShell({
  view,
  centerId,
  product,
  scope,
  crumbs,
  filter,
  actions,
  primary,
  tools,
  chips,
  onClearChips,
  scrollRef,
  testId,
  headTestId = "help-head",
  className,
  children,
}: {
  view: HelpView | ""
  centerId?: string
  product?: React.ReactNode
  scope?: React.ReactNode
  crumbs?: Crumb[]
  filter?: React.ReactNode
  actions?: React.ReactNode
  primary?: PrimaryAction
  tools?: React.ReactNode
  chips?: ActiveFilter[]
  onClearChips?: () => void
  scrollRef?: React.Ref<HTMLDivElement>
  testId?: string
  headTestId?: string
  className?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
      <PageHeader
        product={product}
        crumbs={crumbs ?? [{ label: t`Help center` }]}
        filter={filter}
        actions={actions}
        primary={primary}
        testId={headTestId}
      />
      <HelpViews current={view} centerId={centerId}>
        {scope}
        {tools}
      </HelpViews>
      {chips && <FilterChips filters={chips} onClear={onClearChips} />}
      <div
        ref={scrollRef}
        className={cn("pb-page flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto", className)}
      >
        {children}
      </div>
    </div>
  )
}

export function HelpBody({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-4 px-6 pt-5 phone:px-4 phone:pt-4",
        wide ? "max-w-260" : "max-w-190"
      )}
    >
      {children}
    </div>
  )
}
