import { Trans, useLingui } from "@lingui/react/macro"
import { lazy, Suspense } from "react"

import type { usePanel } from "@/features/conversation/details/usePanel"
import type { Open } from "@/features/conversation/open"
import type { Message } from "@/lib/api"

const SheetPage = lazy(() => import("@/components/SheetPage").then((m) => ({ default: m.SheetPage })))
const Details = lazy(() => import("@/features/conversation/details/Details").then((m) => ({ default: m.Details })))

export function Panel({
  panel,
  messages,
  onOpen,
}: {
  panel: ReturnType<typeof usePanel>[0]
  messages: Message[]
  onOpen: (open: Open) => void
}) {
  const { t } = useLingui()
  if (!panel.open) return null
  const body = (
    <Suspense fallback={null}>
      <Details
        messages={messages}
        onOpen={(open) => {
          if (!panel.inline) panel.close()
          onOpen(open)
        }}
      />
    </Suspense>
  )
  if (!panel.inline)
    return (
      <Suspense fallback={null}>
        <SheetPage title={<Trans>Details</Trans>} onClose={panel.close}>
          {body}
        </SheetPage>
      </Suspense>
    )
  return (
    <aside
      aria-label={t`Details`}
      className="flex w-72 shrink-0 flex-col gap-6 overflow-y-auto border-s bg-sidebar p-5"
    >
      {body}
    </aside>
  )
}
