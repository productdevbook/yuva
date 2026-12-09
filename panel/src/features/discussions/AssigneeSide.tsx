import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { useUpdateDiscussion } from "@/features/discussions/queries"
import { useAltKey } from "@/hooks/use-alt-key"
import type { Discussion } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"
import { alt } from "@/lib/shortcuts"
import { memberName, useAssignableMembers, useMemberMap } from "@/lib/workspace"

export function AssigneeSide({ d }: { d: Discussion }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const update = useUpdateDiscussion(d.id)
  const members = useAssignableMembers(d.inbox_id)
  const assignee = useMemberMap().get(d.assignee_id ?? "")
  const name = assignee ? memberName(assignee) : undefined
  const blocked = !!d.merged_into_id
  const ask = () => !blocked && setOpen(true)
  useAltKey("KeyI", ask)
  usePageActions(
    {
      title: t`Assignee`,
      actions: blocked ? [] : [{ id: "thread-assign", label: t`Assign`, keys: `${alt} i`, run: ask }],
    },
    false
  )
  const pick = (id: string | null) => update.mutate({ assignee_id: id })
  return (
    <Side title={<Trans>Assigned to</Trans>}>
      <MenuButton
        open={open}
        onOpenChange={setOpen}
        align="start"
        button={
          <Button
            variant="outline"
            disabled={blocked || update.isPending}
            className="w-full justify-start"
            title={`${t`Assign`} (${alt} I)`}
            aria-label={name ? t`Assigned to ${name}` : t`Assign`}
          >
            {name ? <PersonAvatar name={name} size="sm" /> : null}
            <span className="flex-1 truncate text-start">{name ?? <Trans>Nobody</Trans>}</span>
            <ChevronDownIcon aria-hidden />
          </Button>
        }
      >
        {members.map((m) => (
          <DropdownMenuItem key={m.id} onClick={() => pick(m.id)}>
            {memberName(m)}
          </DropdownMenuItem>
        ))}
        {assignee && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => pick(null)}>
              <Trans>Nobody</Trans>
            </DropdownMenuItem>
          </>
        )}
      </MenuButton>
      <ErrorAlert error={update.error} />
      <p className="text-xs text-muted-foreground">
        {name ? <Trans>New posts from readers notify {name}.</Trans> : <Trans>Nobody is told about new posts.</Trans>}
      </p>
    </Side>
  )
}
