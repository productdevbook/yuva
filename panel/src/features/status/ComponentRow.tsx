import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { StatusBadge } from "@/components/StatusBadge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item"
import { DayBars, usePercent } from "@/features/status/DayBars"
import { useComponentMutations } from "@/features/status/queries"
import { COMPONENT_STATES, useStatusText } from "@/features/status/text"
import type { StatusComponent, StatusComponentStateValue, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatShort } from "@/lib/format"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function ComponentRow({
  page,
  c,
  seen,
  first,
  last,
  onEdit,
  onMove,
}: {
  page: StatusPage
  c: StatusComponent
  seen?: components["schemas"]["PublicStatusComponent"]
  first: boolean
  last: boolean
  onEdit: () => void
  onMove: (by: 1 | -1) => void
}) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const text = useStatusText()
  const percent = usePercent()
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
  const days = page.history_days
  const remove = () =>
    confirm({
      title: <Trans>Delete {name}?</Trans>,
      description: <Trans>Its history is deleted. Incidents that named it no longer do.</Trans>,
      confirm: <Trans>Delete component</Trans>,
      run: () => m.remove.mutate(c.id, { ...fail, onSuccess: () => void toast(t`Component deleted`) }),
    })
  return (
    <Item role="listitem" size="sm" className="flex-nowrap px-0">
      <ItemContent className="min-w-0 flex-none basis-2/5 max-md:flex-1">
        <ItemTitle>
          {name}
          {c.hidden && (
            <span className="font-normal text-muted-foreground">
              <Trans>Hidden</Trans>
            </span>
          )}
        </ItemTitle>
        {why && <ItemDescription className="line-clamp-1">{why}</ItemDescription>}
      </ItemContent>
      <div className="flex min-w-0 flex-1 justify-end max-md:hidden">
        {seen?.days && <DayBars days={seen.days} count={days} label={t`${name}, last ${days} days`} />}
      </div>
      {seen?.uptime !== undefined && (
        <span className="w-16 text-end text-sm text-muted-foreground tabular-nums max-sm:hidden">
          {percent(seen.uptime)}
        </span>
      )}
      <ItemActions className="justify-end lg:w-52">
        <MenuButton
          align="end"
          button={
            <Button variant="ghost" size="sm" aria-label={t`Change the state of ${name}`}>
              <StatusBadge state={c.state} />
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
                <EllipsisIcon />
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
      </ItemActions>
      {dialog}
    </Item>
  )
}
