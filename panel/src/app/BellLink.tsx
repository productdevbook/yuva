import { useLingui } from "@lingui/react/macro"
import { BellIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { buttonVariants } from "@/components/ui/button"
import { useFeedUnread } from "@/features/notifications/queries"
import { cn } from "@/lib/utils"

export function BellLink() {
  const { t, i18n } = useLingui()
  const unread = useFeedUnread().data ?? 0
  const count = new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(unread)
  return (
    <Link
      to="/notifications"
      aria-label={unread ? t`Notifications, ${count} unread` : t`Notifications`}
      title={t`Notifications`}
      className={cn(buttonVariants({ variant: "outline" }), "gap-1.5 px-2.5")}
    >
      <BellIcon />
      {unread > 0 && <span className="text-xs font-medium tabular-nums">{count}</span>}
    </Link>
  )
}
