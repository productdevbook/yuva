import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { STATUS_VIEWS, type InboxAddress } from "@/features/inbox/address"
import { useCounts } from "@/features/inbox/queries"
import { useViewNames } from "@/features/inbox/viewNames"
import { cn } from "@/lib/utils"

export function StatusTabs({ address }: { address: InboxAddress }) {
  const { t, i18n } = useLingui()
  const names = useViewNames()
  const counts = useCounts(undefined, null, address.product).data
  const number = new Intl.NumberFormat(i18n.locale)
  const count = { todo: counts?.all, waiting: counts?.pending, snoozed: counts?.snoozed, done: undefined }
  return (
    <nav aria-label={t`Status`} className="flex min-w-0 items-center gap-4 overflow-x-auto [scrollbar-width:none]">
      {STATUS_VIEWS.map((v) => {
        const here = address.view === v && !address.saved
        const n = count[v]
        return (
          <Link
            key={v}
            to={address.href({ view: v })}
            aria-current={here ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 whitespace-nowrap",
              here ? "font-medium" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {names[v]}
            {!!n && (
              <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium text-foreground tabular-nums">
                {number.format(n)}
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
