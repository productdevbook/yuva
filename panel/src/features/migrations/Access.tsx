import { Trans, useLingui } from "@lingui/react/macro"

import { SettingsPart } from "@/components/SettingsPart"
import { useGuides } from "@/features/migrations/guides"
import { Note, OutLink } from "@/features/settings/Note"
import { isHelpdesk, isPersonalMicrosoft } from "@/features/migrations/text"
import type { Migration, MigrationPreset } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

const PERSONAL_APPS = "https://account.microsoft.com/privacy/app-access"
const MY_APPS = "https://myapps.microsoft.com"
const ENTERPRISE_APPS =
  "https://entra.microsoft.com/#view/Microsoft_AAD_IAM/StartboardApplicationsMenuBlade/~/AppAppsPreview"
const REGISTRATIONS = "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade"

function Microsoft({ address, team }: { address: string; team: boolean }) {
  const personal = isPersonalMicrosoft(address)
  return (
    <Note title={<Trans>Remove Yuva's access in Microsoft</Trans>}>
      {personal ? (
        <Trans>
          Yuva deleted its token but cannot revoke it at Microsoft. In your Microsoft account, open Privacy › Apps and
          services, choose Yuva and remove its permissions.
        </Trans>
      ) : (
        <Trans>
          Yuva deleted its token but cannot revoke it at Microsoft. Remove Yuva from your work account in My Apps; an
          admin removes it for everyone in the Microsoft Entra admin center › Enterprise applications.
        </Trans>
      )}
      {team && (
        <Trans>
          The app registration you created for Yuva is not needed any more either: delete it in Microsoft Entra › App
          registrations.
        </Trans>
      )}
      <span className="flex flex-wrap gap-2">
        {personal ? (
          <OutLink href={PERSONAL_APPS}>
            <Trans>Open Apps and services</Trans>
          </OutLink>
        ) : (
          <>
            <OutLink href={MY_APPS}>
              <Trans>Open My Apps</Trans>
            </OutLink>
            <OutLink href={ENTERPRISE_APPS}>
              <Trans>Open Enterprise applications</Trans>
            </OutLink>
          </>
        )}
        {team && (
          <OutLink href={REGISTRATIONS}>
            <Trans>Open App registrations</Trans>
          </OutLink>
        )}
      </span>
    </Note>
  )
}

function useRevoke() {
  const { t } = useLingui()
  return {
    crisp: [
      t`Roll the website token you created for Yuva`,
      t`Yuva deleted its token but cannot revoke it in Crisp. Regenerate the token in Settings › Workspace Settings › Advanced configuration; Yuva does not need it any more.`,
    ],
    zendesk: [
      t`Delete the OAuth client you created for Yuva`,
      t`Yuva deleted its token but cannot revoke it in Zendesk. Delete the client in Admin Center › Apps and integrations › APIs › OAuth clients; Yuva does not need it any more.`,
    ],
    front: [
      t`Delete the API token you created for Yuva`,
      t`Yuva deleted its copy of the token but cannot revoke it in Front. Delete the token in Settings › Developers › API tokens; Yuva does not need it any more.`,
    ],
    freshdesk: [
      t`Reset the API key you gave Yuva`,
      t`Yuva deleted its key but cannot reset it in Freshdesk. Open Profile settings and choose Reset API key; Yuva does not need it any more.`,
    ],
    helpscout: [
      t`Delete the app you created for Yuva`,
      t`Yuva deleted its token but cannot revoke it in Help Scout. Delete the app in Your Profile › My Apps; Yuva does not need it any more.`,
    ],
  } as Partial<Record<Migration["source"], [string, string]>>
}

function Keep({ desk, provider }: { desk: boolean; provider: string }) {
  return (
    <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-muted-foreground">
      <li>
        <Trans>Keep the forwarding, routing or MX as it is: that is how mail reaches Yuva now.</Trans>
      </li>
      <li>
        {desk ? (
          <Trans>Nothing changed in {provider}; keep the account as an archive if you like.</Trans>
        ) : (
          <Trans>The old mailbox is untouched; keep it as an archive if you like.</Trans>
        )}
      </li>
    </ul>
  )
}

export function Access({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { i18n } = useLingui()
  const guide = useGuides()[m.preset]
  const revoke = useRevoke()[m.source]
  const provider = preset.name
  const address = m.source_address
  const desk = isHelpdesk(m.source)
  const deleted = m.credentials_deleted_at ? formatDateTime(m.credentials_deleted_at, i18n.locale) : ""
  const fileDeleted = m.upload?.deleted_at ? formatDateTime(m.upload.deleted_at, i18n.locale) : ""
  if (m.source === "file")
    return (
      <SettingsPart
        title={<Trans>The export file</Trans>}
        text={
          fileDeleted ? (
            <Trans>The uploaded file was deleted {fileDeleted}. Yuva keeps only what it imported.</Trans>
          ) : (
            <Trans>The uploaded file is deleted when the migration ends. Yuva keeps only what it imported.</Trans>
          )
        }
      />
    )
  return (
    <SettingsPart
      title={desk ? <Trans>Access to {provider}</Trans> : <Trans>Access to the mailbox</Trans>}
      text={
        desk ? (
          deleted ? (
            <Trans>
              Yuva deleted its token {deleted} and can no longer read {provider}.
            </Trans>
          ) : (
            <Trans>Yuva deleted its token and can no longer read {provider}.</Trans>
          )
        ) : deleted ? (
          <Trans>
            Credentials deleted {deleted}. Yuva can no longer read {address}.
          </Trans>
        ) : (
          <Trans>Credentials deleted. Yuva can no longer read {address}.</Trans>
        )
      }
    >
      {m.preset === "microsoft" ? (
        <Microsoft address={address} team={preset.team_client === true} />
      ) : (
        <Note title={revoke?.[0] ?? (desk && <Trans>Delete the API token you created for Yuva</Trans>)}>
          {revoke ? (
            revoke[1]
          ) : desk ? null : preset.app_password ? (
            <Trans>Remove the app password you made for Yuva in {provider}; it is not needed any more.</Trans>
          ) : (
            <Trans>If you made a password just for Yuva, remove it in {provider}.</Trans>
          )}
          <OutLink href={guide.link}>{guide.linkLabel}</OutLink>
        </Note>
      )}
      {m.state === "completed" && <Keep desk={desk} provider={provider} />}
    </SettingsPart>
  )
}
