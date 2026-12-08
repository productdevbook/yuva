import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronUpIcon, RotateCcwIcon } from "lucide-react"
import { Link } from "react-router"

import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { SnoozeMenu } from "@/features/conversation/header/SnoozeMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import { useWatchers } from "@/features/conversation/header/useWatchers"
import type { Open } from "@/features/conversation/open"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { PageAction } from "@/lib/pageActions"
import { productOf, useProducts } from "@/lib/products"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"
import { useSourceText, sourceOf } from "@/lib/source"

export type ListPlace = { at: number; total: number; prev?: () => void; next?: () => void }

export function StatusPill() {
  const { t } = useLingui()
  const { c } = useCurrent()
  const status = {
    open: [t`Open`, "bg-good"],
    pending: [t`Waiting`, "bg-warn"],
    snoozed: [t({ message: "Snoozed", context: "mail folder" }), "bg-muted-foreground"],
    closed: [t`Done`, "bg-primary"],
  }[c.status]
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-2 text-xs leading-5 font-medium">
      <span aria-hidden className={`size-1.5 rounded-full ${status[1]}`} />
      {status[0]}
    </span>
  )
}

function Watchers() {
  const { t } = useLingui()
  const { c } = useCurrent()
  const w = useWatchers(c.id)[0]
  if (!w) return null
  const who = firstName(w.name)
  return (
    <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground max-lg:hidden">
      <PersonAvatar name={w.name} size="sm" online />
      {w.typing ? t`${who} is replying` : t`${who} is here too`}
    </span>
  )
}

export function TopBar({
  title,
  back,
  place,
  list,
  open,
  onOpen,
  groups,
  keys,
}: {
  title: string
  back?: string
  place?: string
  list?: ListPlace
  open: Open
  onOpen: (open: Open) => void
  groups: PageAction[][]
  keys: boolean
}) {
  const { t, i18n } = useLingui()
  const { c, name, channel, editable, actions } = useCurrent()
  const takers = useTakers(c.inbox_id)
  const sourceText = useSourceText()
  const inbox = productOf(useProducts(), c.inbox_id)?.inbox
  const source = sourceOf(c, channel)
  const closed = c.status === "closed"
  useHotkeys(
    {
      ...(list?.next ? { [SHORTCUTS.next]: list.next } : {}),
      ...(list?.prev ? { [SHORTCUTS.previous]: list.prev } : {}),
    },
    keys
  )
  const n = new Intl.NumberFormat(i18n.locale)
  return (
    <div className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80">
      <div className="flex min-h-12 items-center gap-2 px-2 py-1.5 md:px-4 lg:px-6">
        {back && (
          <LinkButton
            variant="ghost"
            size="icon"
            to={back}
            className="size-10 shrink-0 md:hidden"
            aria-label={t`Back to the list`}
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </LinkButton>
        )}
        <div className="flex min-w-0 flex-1 flex-col md:hidden">
          <span className="truncate font-medium" dir="auto">
            {title}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {inbox && <ProductMark inbox={inbox} size="sm" className="size-4 text-[10px]" />}
            <span className="truncate">{[name, source && sourceText[source]].filter(Boolean).join(" · ")}</span>
          </span>
        </div>
        <nav aria-label={t`Breadcrumb`} className="flex min-w-0 flex-1 items-center gap-2 text-sm max-md:hidden">
          <Link to="/inbox" className="shrink-0 text-muted-foreground hover:text-foreground">
            <Trans>Inbox</Trans>
          </Link>
          {place && back && (
            <>
              <span aria-hidden className="text-muted-foreground/60">
                /
              </span>
              <Link to={back} className="shrink-0 text-muted-foreground hover:text-foreground">
                {place}
              </Link>
            </>
          )}
          <span aria-hidden className="text-muted-foreground/60">
            /
          </span>
          <span aria-current="page" className="min-w-0 truncate font-medium" dir="auto">
            {title}
          </span>
          <StatusPill />
        </nav>
        <Watchers />
        {list && list.total > 0 && list.at >= 0 && (
          <span className="flex items-center gap-1 max-md:hidden">
            <span className="px-1 text-[13px] text-muted-foreground tabular-nums">
              {n.format(list.at + 1)} / {n.format(list.total)}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!list.prev}
              onClick={list.prev}
              aria-label={t`Previous conversation`}
              title={`${t`Previous conversation`} (${keyLabel(SHORTCUTS.previous).join("")})`}
            >
              <ChevronUpIcon />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!list.next}
              onClick={list.next}
              aria-label={t`Next conversation`}
              title={`${t`Next conversation`} (${keyLabel(SHORTCUTS.next).join("")})`}
            >
              <ChevronDownIcon />
            </Button>
          </span>
        )}
        <div role="toolbar" aria-label={t`Conversation actions`} className="flex shrink-0 items-center gap-1">
          {editable && (
            <>
              {takers.any && <AssignMenu open={open === "assign"} onOpenChange={(o) => onOpen(o ? "assign" : null)} />}
              <SnoozeMenu open={open === "snooze"} onOpenChange={(o) => onOpen(o ? "snooze" : null)} />
              <Button
                variant="outline"
                className="max-md:h-10 md:hidden"
                onClick={() => void (closed ? actions.reopen() : actions.close())}
              >
                {closed ? <RotateCcwIcon data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
                {closed ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}
              </Button>
            </>
          )}
          <ActionMenu groups={groups} keys={keys} />
        </div>
      </div>
    </div>
  )
}
