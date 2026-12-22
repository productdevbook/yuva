import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { Suspense } from "react"

import { IconButton } from "@/components/IconButton"
import type { usePanel } from "@/features/conversation/details/usePanel"
import type { Open } from "@/features/conversation/open"
import type { Message } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const SheetPage = lazy(() => import("@/components/SheetPage").then((m) => ({ default: m.SheetPage })))
const Details = lazy(() => import("@/features/conversation/details/Details").then((m) => ({ default: m.Details })))

export function Panel({
  panel,
  messages,
  onOpen,
}: {
  panel: ReturnType<typeof usePanel>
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
          <div className="-mx-6 -mb-6 flex flex-col">{body}</div>
        </SheetPage>
      </Suspense>
    )
  return (
    <aside
      aria-label={t`Details`}
      className="flex w-[316px] min-w-0 shrink-0 flex-col overflow-y-auto border-s bg-surface max-xl:w-[280px]"
    >
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b ps-4 pe-2">
        <h2 className="flex-1 text-base leading-[22px] font-semibold">
          <Trans>Details</Trans>
        </h2>
        <IconButton label={t`Close`} onClick={panel.close}>
          <XIcon />
        </IconButton>
      </div>
      {body}
    </aside>
  )
}
