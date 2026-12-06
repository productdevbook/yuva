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
    <header className="flex shrink-0 flex-col gap-2 border-b px-4 pt-4 pb-4 md:px-6">
      {back && (
        <LinkButton variant="link" to={back} className="h-auto self-start p-0 text-muted-foreground">
          <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
          {t`Back to the list`}
        </LinkButton>
      )}
      <div className="flex min-w-0 flex-wrap items-start gap-3">
        <h1 className="min-w-0 flex-1 text-2xl leading-tight font-normal break-words md:text-[28px]" dir="auto">
          {title}
        </h1>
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
      </div>
      <Facts titled={!!subject} waiting={waiting} />
    </header>
  )
}
