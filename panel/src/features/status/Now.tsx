import { useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon, WrenchIcon } from "lucide-react"

import { useStatusText } from "@/features/status/text"
import type { StatusPage } from "@/lib/api"

export function Now({ page }: { page: StatusPage }) {
  const { t } = useLingui()
  const text = useStatusText()
  const { state } = page
  return (
    <h2 className="flex items-center gap-2 text-xl font-medium">
      {state === "operational" ? (
        <CircleCheckIcon className="size-5 text-good" />
      ) : state === "maintenance" ? (
        <WrenchIcon className="size-5" />
      ) : (
        <TriangleAlertIcon className={state === "degraded" ? "size-5 text-warn" : "size-5 text-late"} />
      )}
      {state === "operational" ? t`Everything works` : text.component[state]}
    </h2>
  )
}
