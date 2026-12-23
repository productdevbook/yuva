import { useLingui } from "@lingui/react/macro"

import { Pill } from "@/components/Pill"
import type { ConversationSla } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useSlaNow, useSlaText } from "@/lib/useSla"

export function SlaBadge({ sla }: { sla: ConversationSla }) {
  const { i18n } = useLingui()
  const text = useSlaText()
  const { now, state } = useSlaNow(sla)
  if (state !== "due_soon" && state !== "breached") return null
  return (
    <span title={text[state]} className="contents">
      <Pill tone={state === "breached" ? "bad" : "warn"}>
        {sla.due_at ? formatRelative(sla.due_at, i18n.locale, now) : text[state]}
      </Pill>
    </span>
  )
}
