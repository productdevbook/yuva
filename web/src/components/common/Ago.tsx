import { useLingui } from "@lingui/react/macro"

import { formatDateTime, formatDuration, formatShort } from "@/components/common/text"
import { useNow } from "@/hooks/use-now"

export function Ago({ iso, className }: { iso: string; className?: string }) {
  const { i18n } = useLingui()
  const now = useNow(60_000)
  const sec = (now - Date.parse(iso)) / 1000
  return (
    <time className={className} dateTime={iso} title={formatDateTime(iso, i18n.locale)}>
      {sec < 7 * 86400 ? formatDuration(Math.max(60, sec), i18n.locale) : formatShort(iso, i18n.locale)}
    </time>
  )
}
