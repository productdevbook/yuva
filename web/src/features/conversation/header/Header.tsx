import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { column } from "@/features/conversation/column"
import { useCurrent } from "@/features/conversation/current"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { Facts } from "@/features/conversation/header/Facts"
import type { OpenMenu } from "@/features/conversation/header/menus"
import { SnoozeMenu } from "@/features/conversation/header/SnoozeMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import { cn } from "@/lib/utils"

function DoneButton() {
  const { t } = useLingui()
  const { c, actions } = useCurrent()
  const closed = c.status === "closed"
  return (
    <Button
      variant="line"
      size="bar-tall"
      onClick={closed ? actions.reopen : actions.close}
      title={closed ? t`Reopen (E)` : `${t`Done`} (E)`}
      data-testid={closed ? "reopen-conversation" : "close-conversation"}
    >
      {!closed && <CheckIcon />}
      {closed ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}
    </Button>
  )
}

export function Header({
  waiting,
  menu,
  onMenu,
  onDetails,
  more,
}: {
  waiting?: string
  menu: OpenMenu
  onMenu: (menu: OpenMenu) => void
  onDetails: () => void
  more: React.ReactNode
}) {
  const { t } = useLingui()
  const { c, name, editable } = useCurrent()
  const takers = useTakers(c.inbox_id)
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const title = subject || name
  return (
    <header className="@container shrink-0 border-b border-hairline pe-gutter" data-testid="conversation-header">
      <div className={cn(column, "grid grid-cols-fill-auto items-center gap-x-3 pt-3.5 pb-3")}>
        <h1
          className="m-0 min-w-0 truncate text-heading font-semibold @max-2xl:col-span-2 @max-2xl:line-clamp-2 @max-2xl:whitespace-normal"
          title={title}
          dir="auto"
          data-testid={subject ? "header-subject" : "header-name"}
        >
          {subject ? (
            title
          ) : (
            <button
              type="button"
              onClick={onDetails}
              className="max-w-full truncate rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={t`Contact details (C)`}
            >
              {title}
            </button>
          )}
        </h1>
        <div className="col-start-1 min-w-0 @max-md:col-span-2">
          <Facts titled={!!subject} waiting={waiting} menu={menu} onMenu={onMenu} onDetails={onDetails} />
        </div>
        <div
          role="toolbar"
          aria-label={t`Conversation actions`}
          className="col-start-2 row-span-2 row-start-1 flex shrink-0 items-center gap-1 @max-2xl:row-span-1 @max-2xl:row-start-2 @max-md:col-span-2 @max-md:col-start-1 @max-md:row-start-3 @max-md:-ms-2.5 @max-md:mt-2"
          data-testid="conversation-actions"
        >
          {editable && (
            <>
              {takers.any && (
                <AssignMenu open={menu === "hand"} onOpenChange={(open) => onMenu(open ? "hand" : null)} />
              )}
              <span className="hidden flex-1 @max-md:block" />
              <SnoozeMenu open={menu === "snooze"} onOpenChange={(open) => onMenu(open ? "snooze" : null)} />
              <DoneButton />
            </>
          )}
          {more}
        </div>
      </div>
    </header>
  )
}
