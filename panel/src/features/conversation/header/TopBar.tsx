import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, CheckIcon, RotateCcwIcon, UserIcon } from "lucide-react"
import { useState } from "react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useCurrent } from "@/features/conversation/current"
import type { usePanel } from "@/features/conversation/details/usePanel"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { Subline } from "@/features/conversation/header/Facts"
import { SnoozeMenu } from "@/features/conversation/header/SnoozeMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import type { Open } from "@/features/conversation/open"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Conversation } from "@/lib/api"
import type { PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

export type ListPlace = { at: number; total: number; prev?: () => void; next?: () => void }

export function conversationTitle(c: Conversation, name: string, opening?: string) {
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const first = opening?.trim().split("\n")[0] ?? ""
  return subject || (first.length > 90 ? `${first.slice(0, 89)}…` : first) || name
}

function Title({ title }: { title: string }) {
  const { t } = useLingui()
  const { c, changes, editable } = useCurrent()
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    const subject = (draft ?? "").trim()
    setDraft(null)
    if (subject && subject !== c.subject.trim()) changes.update({ subject })
  }
  if (draft !== null)
    return (
      <form
        className="flex min-w-0 items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Input
          autoFocus
          aria-label={t`Subject`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
          className="h-8 min-w-0 flex-1"
        />
        <Button type="submit" size="sm">
          {t`Save`}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
          {t`Cancel`}
        </Button>
      </form>
    )
  const edits = editable && c.kind !== "feedback"
  return (
    <h2 className="y-el flex min-w-0" dir="auto">
      {edits ? (
        <button
          type="button"
          title={t`Edit`}
          onClick={() => setDraft(c.subject.trim() || title)}
          className="y-el min-w-0 text-start hover:underline"
        >
          {title}
        </button>
      ) : (
        <span className="y-el">{title}</span>
      )}
    </h2>
  )
}

export function TopBar({
  title,
  back,
  list,
  waiting,
  panel,
  open,
  onOpen,
  groups,
  keys,
}: {
  title: string
  back?: string
  list?: ListPlace
  waiting?: string
  panel: ReturnType<typeof usePanel>
  open: Open
  onOpen: (open: Open) => void
  groups: PageAction[][]
  keys: boolean
}) {
  const { t } = useLingui()
  const { c, editable, actions } = useCurrent()
  const me = useSession().membership.member_id
  const takers = useTakers(c.inbox_id)
  const closed = c.status === "closed"
  useHotkeys(
    {
      ...(list?.next ? { [SHORTCUTS.next]: list.next } : {}),
      ...(list?.prev ? { [SHORTCUTS.previous]: list.prev } : {}),
    },
    keys
  )
  return (
    <div className="y-ibh z-10 shrink-0 bg-(--z) max-sm:top-0 max-sm:pt-[max(0.5rem,env(safe-area-inset-top))]">
      {back && (
        <LinkButton
          variant="ghost"
          size="icon"
          to={back}
          className="y-only-ph shrink-0"
          aria-label={t`Back to the list`}
        >
          <ArrowLeftIcon aria-hidden className="y-i rtl:rotate-180" size={16} />
        </LinkButton>
      )}
      <div className="y-col y-grow min-w-0 max-sm:basis-[calc(100%-52px)]">
        <Title title={title} />
        <Subline waiting={waiting} />
      </div>
      <div
        role="toolbar"
        aria-label={t`Conversation actions`}
        className="y-row shrink-0 max-sm:w-full max-sm:justify-end"
      >
        {editable && (
          <>
            {(takers.any || c.assignee_id !== me) && (
              <AssignMenu open={open === "assign"} onOpenChange={(o) => onOpen(o ? "assign" : null)} />
            )}
            <SnoozeMenu open={open === "snooze"} onOpenChange={(o) => onOpen(o ? "snooze" : null)} />
            <Button
              variant="outline"
              size="sm"
              aria-label={closed ? t`Reopen` : t`Done`}
              title={`${closed ? t`Reopen` : t`Done`} (${SHORTCUTS.close.toUpperCase()})`}
              onClick={() => void (closed ? actions.reopen() : actions.close())}
            >
              {closed ? (
                <RotateCcwIcon aria-hidden className="y-i" size={16} />
              ) : (
                <CheckIcon aria-hidden className="y-i" size={16} />
              )}
              {closed ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}
            </Button>
          </>
        )}
        {(!panel.inline || !panel.open) && (
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t`Details`}
            title={`${t`Details`} (${SHORTCUTS.contact.toUpperCase()})`}
            aria-expanded={panel.open}
            className={cn("y-det-btn", !panel.open && "inline-flex")}
            onClick={() => panel.toggle()}
          >
            <UserIcon aria-hidden className="y-i" size={16} />
          </Button>
        )}
        <ActionMenu groups={groups} keys={keys} />
      </div>
    </div>
  )
}
