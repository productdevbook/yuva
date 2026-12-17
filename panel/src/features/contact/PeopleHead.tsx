import { Trans, useLingui } from "@lingui/react/macro"
import { GlobeIcon, UserRoundCheckIcon, UsersIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import type { Directory } from "@/features/contact/directory"
import { cn } from "@/lib/utils"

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
  const { t, i18n } = useLingui()
  const { counts, tab } = directory
  const items = [
    { key: "all", to: at({}), label: t`Everyone`, icon: UsersIcon, n: counts?.total },
    { key: "customers", to: at({ tab: "customers" }), label: t`Customers`, icon: UserRoundCheckIcon, n: counts?.known },
    { key: "visitors", to: at({ tab: "visitors" }), label: t`Visitors`, icon: GlobeIcon, n: counts?.visitor },
  ]
  return (
    <nav aria-label={t`Kinds of people`} className="flex items-center gap-1 border-b bg-band px-2 py-1.5 max-md:hidden">
      {items.map(({ key, to, label, icon: Icon, n }) => {
        const here = tab === key
        const shown = count(n, i18n.locale)
        return (
          <Link
            key={key}
            to={to}
            aria-current={here ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2 rounded-md px-2.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
              here ? "bg-background font-medium shadow-xs" : "text-muted-foreground"
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
            {shown && <span className="rounded-full bg-foreground/5 px-1.5 text-xs tabular-nums">{shown}</span>}
          </Link>
        )
      })}
    </nav>
  )
}

export function PeopleFoot({ directory, total }: { directory: Directory; total?: number }) {
  const { i18n } = useLingui()
  const { query, people } = directory
  if (!query.hasNextPage) return null
  const shown = count(people.length, i18n.locale)
  const all = count(total, i18n.locale)
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 border-t px-4 py-1.5 text-sm text-muted-foreground">
      <span>
        {all ? (
          <Trans>
            {shown} of {all} shown
          </Trans>
        ) : (
          <Trans>First {shown} shown</Trans>
        )}
      </span>
      <span aria-hidden>·</span>
      <Button
        variant="ghost"
        size="sm"
        className="-mx-2 text-foreground"
        disabled={query.isFetchingNextPage}
        onClick={() => void query.fetchNextPage()}
      >
        <Trans>Show more</Trans>
      </Button>
    </div>
  )
}
