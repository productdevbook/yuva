import { Trans } from "@lingui/react/macro"
import { CompassIcon, PlusIcon } from "lucide-react"
import { useNavigate } from "react-router"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { useSignup } from "@/lib/api"
import { useSession } from "@/lib/session"

export function WorkspaceItems() {
  const { me, membership, switchWorkspace, canManage } = useSession()
  const navigate = useNavigate()
  const open = useSignup() === "open"
  const current = membership.workspace
  return (
    <>
      <DropdownMenuRadioGroup
        value={current.id}
        onValueChange={(id) => {
          if (id !== current.id) switchWorkspace(id)
        }}
      >
        {me.memberships.map((m) => (
          <DropdownMenuRadioItem closeOnClick key={m.workspace.id} value={m.workspace.id}>
            <span className="truncate">{m.workspace.name}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {canManage && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void navigate("/setup")}>
              <CompassIcon />
              <Trans>Setup</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
      {open && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void navigate("/workspaces/new")}>
              <PlusIcon />
              <Trans>Create workspace</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
    </>
  )
}
