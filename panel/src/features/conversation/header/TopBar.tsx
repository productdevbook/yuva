import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronUpIcon, PanelRightIcon, RotateCcwIcon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import type { usePanel } from "@/features/conversation/details/usePanel"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { Subline } from "@/features/conversation/header/Facts"
import { SnoozeMenu } from "@/features/conversation/header/SnoozeMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import { useWatchers } from "@/features/conversation/header/useWatchers"
import type { Open } from "@/features/conversation/open"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Conversation } from "@/lib/api"
import type { PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"

export type ListPlace = { at: number; total: number; prev?: () => void; next?: () => void }

export function conversationTitle(c: Conversation, name: string, opening?: string) {
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const first = opening?.trim().split("\n")[0] ?? ""
  return subject || (first.length > 90 ? `${first.slice(0, 89)}…` : first) || name
}

function Watchers() {
  const { t } = useLingui()
  const { c } = useCurrent()
  const w = useWatchers(c.id)[0]
  if (!w) return null
  const who = firstName(w.name)
  return (
    <span className="flex items-center gap-1.5 text-[13px] text-ink-quiet max-lg:hidden">
      <PersonAvatar name={w.name} size="sm" online />
      {w.typing ? t`${who} is replying` : t`${who} is here too`}
    </span>
  )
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
    <h2 className="flex min-w-0 text-base leading-[22px] font-semibold" dir="auto">
      {edits ? (
        <button
          type="button"
          title={t`Edit`}
          onClick={() => setDraft(c.subject.trim() || title)}
          className="min-w-0 truncate rounded-sm text-start outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </button>
      ) : (
        <span className="truncate">{title}</span>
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
    <div className="z-10 flex min-h-16 shrink-0 flex-wrap items-center gap-2 border-b bg-ground py-2 ps-6 pe-4 max-sm:sticky max-sm:top-0 max-sm:min-h-14 max-sm:flex-nowrap max-sm:px-2 max-sm:pt-[max(0.5rem,env(safe-area-inset-top))]">
      {back && (
        <LinkButton
          variant="ghost"
          size="icon"
          to={back}
          className="size-11 shrink-0 sm:hidden"
          aria-label={t`Back to the list`}
        >
          <ChevronLeftIcon className="size-5 rtl:rotate-180" />
        </LinkButton>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <Title title={title} />
        <Subline waiting={waiting} />
      </div>
      <Watchers />
      {list && list.total > 0 && list.at >= 0 && (
        <span className="flex items-center gap-1 max-sm:hidden xl:hidden">
          <IconButton
            variant="outline"
            label={t`Previous conversation`}
            title={`${t`Previous conversation`} (${keyLabel(SHORTCUTS.previous).join("")})`}
            disabled={!list.prev}
            onClick={list.prev}
          >
            <ChevronUpIcon />
          </IconButton>
          <IconButton
            variant="outline"
            label={t`Next conversation`}
            title={`${t`Next conversation`} (${keyLabel(SHORTCUTS.next).join("")})`}
            disabled={!list.next}
            onClick={list.next}
          >
            <ChevronDownIcon />
          </IconButton>
        </span>
      )}
      <div
        role="toolbar"
        aria-label={t`Conversation actions`}
        className="flex shrink-0 items-center gap-2 max-sm:gap-0"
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
              className="max-sm:size-11 max-sm:px-0"
              aria-label={closed ? t`Reopen` : t`Done`}
              title={`${closed ? t`Reopen` : t`Done`} (${SHORTCUTS.close.toUpperCase()})`}
              onClick={() => void (closed ? actions.reopen() : actions.close())}
            >
              {closed ? <RotateCcwIcon data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
              <span className="max-sm:hidden">{closed ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}</span>
            </Button>
          </>
        )}
        {(!panel.inline || !panel.open) && (
          <IconButton
            variant="outline"
            label={t`Details`}
            title={`${t`Details`} (${SHORTCUTS.contact.toUpperCase()})`}
            aria-expanded={panel.open}
            className="max-sm:size-11 max-sm:border-0 max-sm:bg-transparent"
            onClick={() => panel.toggle()}
          >
            <PanelRightIcon className="rtl:-scale-x-100" />
          </IconButton>
        )}
        <ActionMenu groups={groups} keys={keys} />
      </div>
    </div>
  )
}
