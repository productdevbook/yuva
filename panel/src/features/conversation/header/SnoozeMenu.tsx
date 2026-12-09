import { Trans, useLingui } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { formatWhen } from "@/lib/format"
import { lazy } from "@/lib/lazy"
import { SHORTCUTS } from "@/lib/shortcuts"

const PickTimeDialog = lazy(() => import("@/components/SendLater").then((m) => ({ default: m.PickTimeDialog })))
const SnoozeItems = lazy(() =>
  import("@/features/conversation/header/SnoozeItems").then((m) => ({ default: m.SnoozeItems }))
)

export function SnoozeMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, i18n } = useLingui()
  const { actions } = useCurrent()
  const [custom, setCustom] = useState(false)
  return (
    <>
      <MenuButton
        open={open}
        onOpenChange={onOpenChange}
        align="end"
        className="w-64"
        button={
          <Button
            variant="outline"
            className="max-md:size-10 max-md:border-0 max-md:bg-transparent max-md:px-0"
            aria-label={t`Snooze`}
            title={`${t`Snooze`} (${SHORTCUTS.snooze.toUpperCase()})`}
          >
            <ClockIcon data-icon="inline-start" />
            <span className="max-md:hidden">
              <Trans>Snooze</Trans>
            </span>
          </Button>
        }
      >
        <SnoozeItems onCustom={() => setCustom(true)} />
      </MenuButton>
      {custom && (
        <Suspense fallback={null}>
          <PickTimeDialog
            title={<Trans>Snooze</Trans>}
            confirm={<Trans>Snooze</Trans>}
            onPick={(at) => void actions.snooze(at, formatWhen(at, i18n.locale))}
            onClose={() => setCustom(false)}
          />
        </Suspense>
      )}
    </>
  )
}
