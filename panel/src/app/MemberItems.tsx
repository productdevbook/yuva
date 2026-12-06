import { Trans, useLingui } from "@lingui/react/macro"
import { BellIcon, DownloadIcon, KeyboardIcon, LogOutIcon, UserIcon } from "lucide-react"
import { useNavigate } from "react-router"

import { PreferenceItems } from "@/components/PreferenceItems"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { useSetAvailability } from "@/lib/availability"
import { useInstallPrompt } from "@/lib/pwa"
import { useSession, useSignOut } from "@/lib/session"
import { toast } from "@/lib/toast"

export function MemberItems({ onKeys }: { onKeys: () => void }) {
  const { t } = useLingui()
  const { me } = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const install = useInstallPrompt()
  const setAvailability = useSetAvailability()
  const { availability } = me.person
  const go = (to: string) => void navigate(to)
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex flex-col">
          <span className="truncate font-medium text-foreground">{me.person.name || me.person.email}</span>
          {me.person.name && <span className="truncate font-normal">{me.person.email}</span>}
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Your status</Trans>
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={availability === "away" ? "away" : "auto"}
          onValueChange={(v) =>
            setAvailability.mutate(v as "away" | "auto", {
              onError: () => toast(t`The status was not changed. Try again.`),
            })
          }
        >
          <DropdownMenuRadioItem closeOnClick value="auto">
            <Trans>Online</Trans>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem closeOnClick value="away">
            <span className="flex flex-col">
              <Trans>Away</Trans>
              <span className="text-xs text-muted-foreground">
                <Trans>No new conversations are assigned to you</Trans>
              </span>
            </span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => go("/settings/profile")}>
          <UserIcon />
          <Trans>Your profile</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("/settings/notifications")}>
          <BellIcon />
          <Trans>Notification settings</Trans>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <PreferenceItems />
        <DropdownMenuItem onClick={onKeys}>
          <KeyboardIcon />
          <Trans>Keyboard shortcuts</Trans>
        </DropdownMenuItem>
        {install && (
          <DropdownMenuItem onClick={() => void install()}>
            <DownloadIcon />
            <Trans>Install app</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => void signOut().then(() => navigate("/sign-in", { replace: true }))}>
        <LogOutIcon />
        <Trans>Sign out</Trans>
      </DropdownMenuItem>
    </>
  )
}
