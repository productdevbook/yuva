import { Trans } from "@lingui/react/macro"
import { CheckIcon, CompassIcon, PlusIcon, SettingsIcon, UserPlusIcon } from "lucide-react"
import { useNavigate } from "react-router"

import { WorkspaceMark } from "@/app/WorkspaceMenu"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { useHome } from "@/features/overview/queries"
import { useSignup } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { mod } from "@/lib/shortcuts"

export function WorkspaceItems() {
  const { me, membership, switchWorkspace, canManage } = useSession()
  const navigate = useNavigate()
  const open = useSignup() === "open"
  const { role } = useEnumText()
  const products = useProducts()?.length ?? 0
  const setup = useHome().data?.setup?.items
  const current = membership.workspace
  const done = setup?.filter((s) => s.done).length ?? 0
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Workspaces</Trans>
        </DropdownMenuLabel>
        {me.memberships.map((m) => {
          const here = m.workspace.id === current.id
          return (
            <DropdownMenuItem
              key={m.workspace.id}
              className="gap-2.5 py-1.5"
              aria-current={here ? "true" : undefined}
              onClick={() => {
                if (!here) switchWorkspace(m.workspace.id)
              }}
            >
              <WorkspaceMark name={m.workspace.name} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{m.workspace.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {role[m.role]}
                  {here && products > 0 && (
                    <>
                      {" · "}
                      <Trans>{products} products</Trans>
                    </>
                  )}
                </span>
              </span>
              {here && <CheckIcon className="text-primary" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {canManage && (
          <DropdownMenuItem onClick={() => void navigate("/setup")}>
            <CompassIcon />
            <Trans>Setup</Trans>
            {setup && (
              <DropdownMenuShortcut className="tracking-normal tabular-nums">
                {done} / {setup.length}
              </DropdownMenuShortcut>
            )}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void navigate("/settings")}>
          <SettingsIcon />
          <Trans>Settings</Trans>
          <DropdownMenuShortcut>{mod} ,</DropdownMenuShortcut>
        </DropdownMenuItem>
        {canManage && (
          <DropdownMenuItem onClick={() => void navigate("/team/invites")}>
            <UserPlusIcon />
            <Trans>Invite your team</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      {open && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void navigate("/workspaces/new")}>
            <PlusIcon />
            <Trans>Create workspace</Trans>
          </DropdownMenuItem>
        </>
      )}
    </>
  )
}
