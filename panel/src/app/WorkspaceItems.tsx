import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CompassIcon, PlusIcon, SettingsIcon, UserPlusIcon } from "lucide-react"
import { useEffect } from "react"
import { useRouter } from "@hamur/adapter-react"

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
import { meKey, useSession } from "@/lib/session"
import { mod } from "@/lib/shortcuts"

export function WorkspaceItems() {
  const { i18n } = useLingui()
  const qc = useQueryClient()
  const { me, membership, switchWorkspace, canManage } = useSession()
  const { navigate } = useRouter()
  const open = useSignup() === "open"
  const { role } = useEnumText()
  const products = useProducts()?.length ?? 0
  const setup = useHome().data?.setup?.items
  const current = membership.workspace
  const done = setup?.filter((s) => s.done).length ?? 0
  const unread = me.memberships.some((m) => m.workspace.id !== current.id && m.unread > 0)
  const number = new Intl.NumberFormat(i18n.locale, { notation: "compact" })
  useEffect(() => void qc.invalidateQueries({ queryKey: meKey }), [qc])
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex items-baseline justify-between">
          <Trans>Workspaces</Trans>
          {unread && (
            <span className="font-normal">
              <Trans>unread</Trans>
            </span>
          )}
        </DropdownMenuLabel>
        {me.memberships.map((m) => {
          const here = m.workspace.id === current.id
          const count = here ? products || m.inbox_count : m.inbox_count
          return (
            <DropdownMenuItem
              key={m.workspace.id}
              className="gap-2.5 py-1.5"
              aria-current={here ? "true" : undefined}
              onClick={() => {
                if (!here) switchWorkspace(m.workspace.id)
              }}
            >
              <WorkspaceMark name={m.workspace.name} logo={m.workspace.logo_url} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{m.workspace.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {role[m.role]}
                  {" · "}
                  <Plural value={count} one="# product" other="# products" />
                  {" · "}
                  <Plural value={m.member_count} one="# person" other="# people" />
                </span>
              </span>
              {here ? (
                <CheckIcon className="text-primary" />
              ) : (
                m.unread > 0 && (
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {number.format(m.unread)}
                  </span>
                )
              )}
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
