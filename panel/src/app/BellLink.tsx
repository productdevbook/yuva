import { useLingui } from "@lingui/react/macro"
import { BellIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { useFeedUnread } from "@/features/notifications/queries"

export function BellLink({ className, size = "size-4" }: { className: string; size?: string }) {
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
      <BellIcon aria-hidden className={size} />
      {unread > 0 && (
        <span className="absolute -end-1.5 -top-1.5 h-[18px] min-w-[18px] rounded-full bg-brand px-1 text-center text-xs leading-[18px] font-semibold text-white tabular-nums">
          {count}
        </span>
      )}
    </Link>
  )
}
