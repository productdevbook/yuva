import { CheckIcon } from "lucide-react"
import { Fragment } from "react"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import type { PageAction } from "@/lib/pageActions"
import { keyLabel } from "@/lib/shortcuts"

export function ActionItems({ groups }: { groups: PageAction[][] }) {
  const shown = groups.map((g) => g.filter((a) => !a.quiet)).filter((g) => g.length > 0)
  return shown.map((g, i) => (
    <Fragment key={g[0].id}>
      {i > 0 && <DropdownMenuSeparator />}
      <DropdownMenuGroup>
        {g.map((a) => (
          <DropdownMenuItem key={a.id} variant={a.destructive ? "destructive" : "default"} onClick={() => a.run()}>
            {a.label}
            {a.checked && <CheckIcon aria-hidden />}
            {a.keys && <DropdownMenuShortcut>{keyLabel(a.keys).join("")}</DropdownMenuShortcut>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </Fragment>
  ))
}
