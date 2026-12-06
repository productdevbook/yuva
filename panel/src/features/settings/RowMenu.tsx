import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export type RowAction = { label: string; run: () => void; disabled?: boolean; destructive?: boolean }

export function RowMenu({ name, actions }: { name: string; actions: (RowAction | false | undefined)[] }) {
  const { t } = useLingui()
  const shown = actions.filter((a) => !!a)
  if (shown.length === 0) return null
  return (
    <MenuButton
      align="end"
      button={
        <Button variant="ghost" size="icon-sm" aria-label={t`Actions for ${name}`}>
          <EllipsisIcon />
        </Button>
      }
    >
      {shown.map((a) => (
        <DropdownMenuItem
          key={a.label}
          disabled={a.disabled}
          variant={a.destructive ? "destructive" : "default"}
          onClick={a.run}
        >
          {a.label}
        </DropdownMenuItem>
      ))}
    </MenuButton>
  )
}

export function useMoveActions() {
  const { t } = useLingui()
  return (ids: string[], id: string, save: (ids: string[]) => void, busy: boolean): RowAction[] => {
    const at = ids.indexOf(id)
    const move = (to: number) => {
      const next = ids.filter((x) => x !== id)
      next.splice(to, 0, id)
      save(next)
    }
    return [
      { label: t`Move up`, disabled: busy || at <= 0, run: () => move(at - 1) },
      { label: t`Move down`, disabled: busy || at === ids.length - 1, run: () => move(at + 1) },
    ]
  }
}
