import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { lazy, Suspense } from "react"

import { Button } from "@/components/ui/button"
import type { Dialog } from "@/features/conversation/header/menus"
import type { Message } from "@/lib/api"

const Details = lazy(() => import("@/features/conversation/details/Details").then((m) => ({ default: m.Details })))
const DetailsSheet = lazy(() =>
  import("@/features/conversation/details/DetailsSheet").then((m) => ({ default: m.DetailsSheet }))
)

export function DetailsPane({
  inline,
  open,
  onClose,
  messages,
  onDialog,
}: {
  inline: boolean
  open: boolean
  onClose: () => void
  messages: Message[]
  onDialog: (dialog: Dialog) => void
}) {
  const { t } = useLingui()
  if (!open) return null
  const body = (
    <Suspense fallback={null}>
      <Details messages={messages} onDialog={onDialog} />
    </Suspense>
  )
  if (!inline)
    return (
      <Suspense fallback={null}>
        <DetailsSheet onClose={onClose}>{body}</DetailsSheet>
      </Suspense>
    )
  return (
    <aside
      aria-label={t`Details`}
      className="relative w-details shrink-0 overflow-y-auto border-s border-hairline"
      data-testid="details"
    >
      <Button
        variant="plain"
        size="icon-bar"
        className="absolute end-3 top-3.5 z-10"
        onClick={onClose}
        aria-label={t`Close`}
        title={t`Close`}
      >
        <XIcon />
      </Button>
      {body}
    </aside>
  )
}
