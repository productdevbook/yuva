import { useLingui } from "@lingui/react/macro"
import { AlarmClockIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { ConversationSla } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useSlaNow, useSlaText } from "@/lib/useSla"

export function SlaBadge({ sla }: { sla: ConversationSla }) {
  const { i18n } = useLingui()
  const text = useSlaText()
  const { now, state } = useSlaNow(sla)
  if (state !== "due_soon" && state !== "breached") return null
  return (
    <Badge variant={state === "breached" ? "destructive" : "outline"} title={text[state]}>
      <AlarmClockIcon data-icon="inline-start" />
      {sla.due_at ? formatRelative(sla.due_at, i18n.locale, now) : text[state]}
    </Badge>
  )
}
