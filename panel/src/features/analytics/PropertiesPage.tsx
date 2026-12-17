import { Trans, useLingui } from "@lingui/react/macro"
import { ChartLineIcon, PlusIcon } from "lucide-react"
import { Link, Navigate, useRouter } from "@hamur/adapter-react"

import { DataTable } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Button } from "@/components/ui/button"
import { AddProperty } from "@/features/analytics/AddProperty"
import { UsageNotice } from "@/features/analytics/UsageNotice"
import { useScopedProperties } from "@/features/analytics/views"
import { ProductPick, ReportPage } from "@/features/reports/ReportPage"
import { useNow } from "@/hooks/use-now"
import { useQueryString } from "@/hooks/use-query"
import { useReplace } from "@/hooks/use-replace"
import { formatRelative } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

export function PropertiesPage({ adding = false }: { adding?: boolean }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { navigate } = useRouter()
  const replace = useReplace()
  const now = useNow(60_000)
  const search = useQueryString()
  const { list, items } = useScopedProperties()
  const add = () => void navigate("/analytics/new")
  usePageActions({
    title: t`Visitors`,
    actions: canManage
      ? [{ id: "property-add", label: t`Add a website or app`, keys: SHORTCUTS.newMail, run: add }]
      : [],
  })
  if (!adding && items.length === 1) return <Navigate to={`/analytics/${items[0].id}${search}`} replace />
  const blank = !!list.data && items.length === 0
  const button = canManage && (
    <Button onClick={add}>
      <PlusIcon data-icon="inline-start" />
      <Trans>Add a website</Trans>
    </Button>
  )
  return (
    <ReportPage
      title={t`Visitors`}
      actions={
        <>
          <ProductPick />
          {!blank && button}
        </>
      }
    >
      <UsageNotice usage={list.data?.usage} />
      {list.error && !list.data ? (
        <ListError error={list.error} onRetry={() => void list.refetch()} />
      ) : blank ? (
        <EmptyPage
          icon={<ChartLineIcon />}
          title={<Trans>Count your website’s visitors</Trans>}
          text={
            canManage ? (
              <Trans>
                Count visitors, pages, sources, places and devices without cookies and without storing IP addresses.
              </Trans>
            ) : undefined
          }
          action={button}
        />
      ) : (
        <DataTable
          label={t`Sites and apps`}
          loading={list.isPending}
          rows={items}
          rowKey={(p) => p.id}
          columns={[
            {
              key: "name",
              head: t`Name`,
              text: true,
              cell: (p) => (
                <Link to={`/analytics/${p.id}${search}`} className="font-medium hover:underline">
                  {p.name}
                </Link>
              ),
            },
            {
              key: "domains",
              head: t`Domains`,
              text: true,
              from: "md",
              cell: (p) => <span dir="ltr">{p.domains.join(", ")}</span>,
            },
            {
              key: "last",
              head: t`Last event`,
              text: true,
              cell: (p) => (
                <span
                  className={cn(
                    (!p.last_event_at || now - Date.parse(p.last_event_at) > 86_400_000) && "font-medium text-warn"
                  )}
                >
                  {p.last_event_at ? formatRelative(p.last_event_at, i18n.locale, now) : t`No events yet`}
                </span>
              ),
            },
            {
              key: "today",
              head: t`Visitors today`,
              cell: (p) => new Intl.NumberFormat(i18n.locale).format(p.visitors_today),
            },
          ]}
        />
      )}
      {adding && canManage && <AddProperty onClose={() => void replace("/analytics")} />}
    </ReportPage>
  )
}
