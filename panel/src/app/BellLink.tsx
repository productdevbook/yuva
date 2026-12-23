import { useLingui } from "@lingui/react/macro"
import { BellIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { useFeedUnread } from "@/features/notifications/queries"

export function BellLink({ className, size = 16 }: { className?: string; size?: number }) {
  const { t, i18n } = useLingui()
  const unread = useFeedUnread().data ?? 0
  const count = new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(unread)
  return (
    <Link
      to="/notifications"
      aria-label={unread ? t`Notifications, ${count} unread` : t`Notifications`}
      title={t`Notifications`}
      className={className}
    >
      <BellIcon aria-hidden className="y-i" size={size} />
      {unread > 0 && <span className="y-cnt">{count}</span>}
    </Link>
  )
}
