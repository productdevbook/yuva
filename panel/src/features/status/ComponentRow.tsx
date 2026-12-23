import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { useComponentMutations } from "@/features/status/queries"
import { COMPONENT_STATES, useStatusText } from "@/features/status/text"
import type { StatusComponent, StatusComponentStateValue, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const DOT: Record<StatusComponentStateValue, string> = {
  operational: "",
  degraded: "y-wa",
  partial_outage: "y-wa",
  major_outage: "y-ba",
  maintenance: "y-in",
}

export function ComponentRow({
  page,
  c,
  first,
  last,
  onEdit,
  onMove,
}: {
  page: StatusPage
  c: StatusComponent
  first: boolean
  last: boolean
  onEdit: () => void
  onMove: (by: 1 | -1) => void
}) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const text = useStatusText()
  const errorText = useErrorText()
  const m = useComponentMutations(page.id)
  const [confirm, dialog] = useConfirm()
  const { name } = c
  const fail = { onError: (e: unknown) => void toast(errorText(e)) }
  const since = formatShort(c.state_since, i18n.locale)
  const why =
    c.state === "operational"
      ? c.description
      : c.state_source === "incident"
        ? t`Held by an incident since ${since}`
        : c.state_source === "monitor"
          ? t`Set by a monitor since ${since}`
          : t`Since ${since}`
  const remove = () =>
    confirm({
      title: <Trans>Delete {name}?</Trans>,
      description: <Trans>Its history is deleted. Incidents that named it no longer do.</Trans>,
      confirm: <Trans>Delete component</Trans>,
      run: () => m.remove.mutate(c.id, { ...fail, onSuccess: () => void toast(t`Component deleted`) }),
    })
  return (
    <div role="listitem" className="y-cst">
      <span aria-hidden className={cn("y-dot", DOT[c.state])} />
      <span className="y-grow y-b5" dir="auto">
        {name}
        {c.hidden && (
          <span className="y-q y-s13">
            {" · "}
            <Trans>Hidden</Trans>
          </span>
        )}
      </span>
      <MenuButton
        align="end"
        button={
          <Button
            variant="ghost"
            size="sm"
            title={why || undefined}
            aria-label={t`Change the state of ${name}`}
            className={cn("y-s13", c.state === "operational" ? "y-q" : "y-b6")}
          >
            {text.component[c.state]}
          </Button>
        }
      >
        <DropdownMenuRadioGroup
          value={c.state}
          onValueChange={(state: StatusComponentStateValue) => m.setState.mutate({ id: c.id, state }, fail)}
        >
          {COMPONENT_STATES.map((s) => (
            <DropdownMenuRadioItem key={s} value={s}>
              {text.component[s]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </MenuButton>
      {canManage && (
        <MenuButton
          align="end"
          button={
            <Button variant="ghost" size="icon-sm" aria-label={t`More for ${name}`}>
              <EllipsisIcon aria-hidden className="y-i" size={16} />
            </Button>
          }
        >
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={onEdit}>
              <Trans>Edit</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={first} onClick={() => onMove(-1)}>
              <Trans>Move up</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={last} onClick={() => onMove(1)}>
              <Trans>Move down</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => m.update.mutate({ id: c.id, hidden: !c.hidden }, fail)}>
              {c.hidden ? <Trans>Show on the page</Trans> : <Trans>Hide from the page</Trans>}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onClick={remove}>
              <Trans>Delete</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </MenuButton>
      )}
      {dialog}
    </div>
  )
}
