import { Trans, useLingui } from "@lingui/react/macro"
import { lazy } from "react"

import { SlaBadge, useSlaNow } from "@/components/common/SlaBadge"
import { formatDateTime, formatDuration, useEnumText } from "@/components/common/text"
import { useContactPresence } from "@/features/contact/queries"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import type { OpenMenu } from "@/features/conversation/header/menus"
import { PopupButton } from "@/components/common/PopupButton"
import { useWatchers } from "@/features/conversation/header/useWatchers"
import { useNow } from "@/hooks/use-now"
import type { Member } from "@/lib/api"
import { useSession } from "@/lib/session"
import { memberName, useInboxes, useMemberMap } from "@/lib/workspace"

const SlaTargets = lazy(() => import("@/features/conversation/header/SlaTargets"))

function Sla({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLingui()
  const { c } = useCurrent()
  if (!c.sla) return null
  return (
    <PopupButton
      open={open}
      onOpenChange={onOpenChange}
      popup={<SlaTargets sla={c.sla} />}
      popupClassName="p-4"
      variant="link"
      className="text-small no-underline"
      aria-label={t`SLA targets (W)`}
      title={t`SLA targets (W)`}
      data-testid="sla-trigger"
    >
      <SlaBadge sla={c.sla} />
    </PopupButton>
  )
}

function With({ member }: { member: Member }) {
  const name = firstName(memberName(member))
  return (
    <span>
      <Trans>With {name}</Trans>
    </span>
  )
}

function Watcher({ name, typing }: { name: string; typing: boolean }) {
  return (
    <span data-testid="viewer-chip">
      {typing ? <Trans>{name} is typing…</Trans> : <Trans>{name} is looking</Trans>}
    </span>
  )
}

function Waiting({ since }: { since: string }) {
  const { i18n } = useLingui()
  const sec = (useNow(30_000) - Date.parse(since)) / 1000
  const waited = formatDuration(sec, i18n.locale)
  if (sec < 60) return null
  return (
    <span data-testid="header-waiting">
      <Trans>Waiting for {waited}</Trans>
    </span>
  )
}

export function Facts({
  titled,
  waiting,
  menu,
  onMenu,
  onDetails,
}: {
  titled: boolean
  waiting?: string
  menu: OpenMenu
  onMenu: (menu: OpenMenu) => void
  onDetails: () => void
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { c, name, inbox, trashed } = useCurrent()
  const me = useSession().membership.member_id
  const members = useMemberMap()
  const several = (useInboxes().data ?? []).length > 1
  const online = useContactPresence(c.contact_id).data?.online
  const sla = useSlaNow(c.sla).state
  const watchers = useWatchers(c.id)
  const assignee = c.assignee_id && c.assignee_id !== me ? members.get(c.assignee_id) : undefined
  const until = c.status === "snoozed" && c.snooze_until ? formatDateTime(c.snooze_until, i18n.locale) : ""
  const since =
    c.status === "open" && !c.assignee_id && c.assign_waiting_since
      ? formatDateTime(c.assign_waiting_since, i18n.locale)
      : ""
  const slaShown = !trashed && !!c.sla && (sla === "due_soon" || sla === "breached" || menu === "sla")
  return (
    <div
      className="-m-0.5 truncate p-0.5 text-small text-muted-foreground *:me-3 empty:hidden"
      data-testid="header-facts"
    >
      {titled && (
        <button
          type="button"
          onClick={onDetails}
          className="max-w-full truncate rounded-sm align-bottom text-fg2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          title={t`Contact details (C)`}
          data-testid="person-name"
        >
          {name}
        </button>
      )}
      {inbox && several && <span>{inbox.name}</span>}
      {assignee && <With member={assignee} />}
      {since && (
        <span className="text-warning" data-testid="assign-waiting">
          <Trans>Waiting for an available teammate since {since}</Trans>
        </span>
      )}
      {waiting && !since && c.status === "open" && <Waiting since={waiting} />}
      {c.status === "pending" && (
        <span>
          <Trans>Waiting for the customer</Trans>
        </span>
      )}
      {until && (
        <span>
          <Trans>Snoozed until {until}</Trans>
        </span>
      )}
      {(c.priority === "urgent" || c.priority === "high") && (
        <span className={c.priority === "urgent" ? "text-destructive" : "text-warning"} data-testid="header-priority">
          {text.priority[c.priority]}
        </span>
      )}
      {slaShown && <Sla open={menu === "sla"} onOpenChange={(open) => onMenu(open ? "sla" : null)} />}
      {online && (
        <span className="text-success" data-testid="contact-online">
          <Trans>Online now</Trans>
        </span>
      )}
      {watchers.map((w) => (
        <Watcher key={w.id} name={firstName(w.name)} typing={w.typing} />
      ))}
    </div>
  )
}
