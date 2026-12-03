import { Trans } from "@lingui/react/macro"
import { useNavigate } from "react-router"

import { DeleteAccountButton } from "@/features/auth/DeleteAccountButton"
import { SlackAccount } from "@/features/settings/slack/SlackAccount"
import { Passkeys } from "@/features/settings/profile/Passkeys"
import { Sessions } from "@/features/settings/profile/Sessions"
import { ProfileForm } from "@/features/settings/profile/ProfileForm"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { Rows, Section } from "@/components/common/FormParts"
import { SettingsHeader } from "@/components/common/SettingsShell"
import { useSession, useSignOut } from "@/lib/session"
import { Item } from "@/components/ui/item"

export function ProfilePage() {
  const { me } = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  return (
    <>
      <SettingsHeader title={<Trans>Profile</Trans>} />
      <ProfileForm key={me.person.id} />
      <Passkeys />
      <Sessions />
      <SlackAccount />
      <Section>
        <SettingsGroup flush>
          <Rows>
            <li>
              <Item
                render={<button type="button" />}
                className="min-h-13 rounded-none text-bad [button]:hover:bg-row-hover"
                onClick={async () => {
                  await signOut()
                  navigate("/sign-in", { replace: true })
                }}
              >
                <Trans>Sign out</Trans>
              </Item>
            </li>
            <SettingsRow
              title={<Trans>Delete my account</Trans>}
              description={
                <Trans>
                  Removes you from every workspace. Messages you wrote stay, shown as from a deleted member.
                </Trans>
              }
            >
              <DeleteAccountButton email={me.person.email} size="sm" />
            </SettingsRow>
          </Rows>
        </SettingsGroup>
      </Section>
    </>
  )
}
