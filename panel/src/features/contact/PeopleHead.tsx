import { useLingui } from "@lingui/react/macro"

import { ListTabs, type ListTab } from "@/components/List"
import type { ContactCounts } from "@/features/contact/peopleQueries"
import { usePeopleNames } from "@/features/contact/PeopleNav"

export type PeopleKind = { key: string; to: string; label: string; count?: number }

export function PeopleHead({
  current,
  at,
  counts,
  picked,
}: {
  current: string
  at: (change: Record<string, string>) => string
  counts?: ContactCounts
  picked?: PeopleKind
}) {
  const { t } = useLingui()
  const names = usePeopleNames()
  const tabs: ListTab[] = [
    { key: "all", to: at({}), label: t`All`, count: counts?.total },
    { key: "open", to: at({ open: "1" }), label: names.open, count: counts?.has_open },
    { key: "blocked", to: at({ blocked: "1" }), label: names.blocked },
    ...(picked ? [picked] : []),
  ]
  return <ListTabs label={t`Kinds of people`} current={current} tabs={tabs} />
}
