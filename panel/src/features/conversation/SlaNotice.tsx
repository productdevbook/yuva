import { Trans, useLingui } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"

import { useCurrent } from "@/features/conversation/current"
import { formatRelative } from "@/lib/format"
import { useSlaNow } from "@/lib/useSla"
import { cn } from "@/lib/utils"

export function SlaNotice() {
  const { t, i18n } = useLingui()
  const { c, trashed } = useCurrent()
  const { now, policy, state } = useSlaNow(c.sla)
  if (trashed || c.status !== "open" || !c.sla?.due_at || (state !== "breached" && state !== "due_soon")) return null
  const at = formatRelative(c.sla.due_at, i18n.locale, now)
  const late = state === "breached"
  const name = policy?.name
  return (
    <div role="status" className={cn("y-note mx-6 mt-3 shrink-0 rounded-lg max-sm:mx-4", late && "y-ba")}>
      <ClockIcon aria-hidden className="y-i shrink-0" size={16} />
      <p className="y-s13">
        <b>{late ? <Trans>Reply time is up.</Trans> : <Trans>Reply time is almost up.</Trans>}</b>{" "}
        {late ? t`Was due ${at}` : t`Due ${at}`}
        {name && ` · ${t`Policy: ${name}`}`}
      </p>
    </div>
  )
}
