import { useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, CheckIcon, RotateCcwIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { Facts } from "@/features/conversation/header/Facts"
import { SnoozeMenu } from "@/features/conversation/header/SnoozeMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import type { Open } from "@/features/conversation/open"
import type { PageAction } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"

function DoneButton() {
  const { t } = useLingui()
  const { c, actions } = useCurrent()
  const closed = c.status === "closed"
  const label = closed ? t`Reopen` : t`Done`
  return (
    <Button
      variant="outline"
      onClick={closed ? actions.reopen : actions.close}
      title={`${label} (${SHORTCUTS.close.toUpperCase()})`}
    >
      {closed ? <RotateCcwIcon data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
      {label}
    </Button>
  )
}

export function Header({
  back,
  waiting,
  open,
  onOpen,
  groups,
  keys,
}: {
  back?: string
  waiting?: string
  open: Open
  onOpen: (open: Open) => void
  groups: PageAction[][]
  keys: boolean
}) {
  const { t } = useLingui()
  const { c, name, editable } = useCurrent()
  const takers = useTakers(c.inbox_id)
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const title = subject || name
  return (
    <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3 md:px-6">
      {back && (
        <LinkButton variant="ghost" size="icon" to={back} aria-label={t`Back to the list`}>
          <ArrowLeftIcon className="rtl:rotate-180" />
        </LinkButton>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="truncate text-base font-semibold" title={title} dir="auto">
          {title}
        </h2>
        <Facts titled={!!subject} waiting={waiting} />
      </div>
      <div role="toolbar" aria-label={t`Conversation actions`} className="flex shrink-0 items-center gap-1">
        {editable && (
          <>
            {takers.any && <AssignMenu open={open === "assign"} onOpenChange={(o) => onOpen(o ? "assign" : null)} />}
            <SnoozeMenu open={open === "snooze"} onOpenChange={(o) => onOpen(o ? "snooze" : null)} />
            <DoneButton />
          </>
        )}
        <ActionMenu groups={groups} keys={keys} />
      </div>
    </header>
  )
}
