import { Trans, useLingui } from "@lingui/react/macro"

import { ListFoot, ListTabs } from "@/components/List"
import { Button } from "@/components/ui/button"
import type { Directory } from "@/features/contact/directory"

function count(n: number | undefined, locale: string) {
  return n === undefined ? undefined : new Intl.NumberFormat(locale).format(n)
}

export function PeopleHead({
  directory,
  at,
}: {
  directory: Directory
  at: (change: Record<string, string>) => string
}) {
  const { t } = useLingui()
  const { counts, tab } = directory
  const items = [
    { key: "all", to: at({}), label: t`Everyone`, n: counts?.total },
    { key: "customers", to: at({ tab: "customers" }), label: t`Customers`, n: counts?.known },
    { key: "visitors", to: at({ tab: "visitors" }), label: t`Visitors`, n: counts?.visitor },
  ]
  return (
    <ListTabs
      label={t`Kinds of people`}
      current={tab}
      tabs={items.map(({ key, to, label, n }) => ({ key, to, label, count: n }))}
    />
  )
}

export function PeopleFoot({ directory, total }: { directory: Directory; total?: number }) {
  const { i18n } = useLingui()
  const { query, people } = directory
  if (!query.hasNextPage) return null
  const shown = count(people.length, i18n.locale)
  const all = count(total, i18n.locale)
  return (
    <ListFoot
      range={
        all ? (
          <Trans>
            {shown} of {all} shown
          </Trans>
        ) : (
          <Trans>First {shown} shown</Trans>
        )
      }
      page={
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          <Trans>Show more</Trans>
        </Button>
      }
    />
  )
}
