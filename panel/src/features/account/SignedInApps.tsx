import { Trans, useLingui } from "@lingui/react/macro"
import { SmartphoneIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Card, CardRow, CardRows } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { AccountBox, AccountRow, RowIcon } from "@/features/account/AccountBox"
import { useMyApps, useSignOutApp } from "@/features/account/queries"
import type { MemberApp } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime, formatRelative } from "@/lib/format"
import { toast } from "@/lib/toast"

function AppText({ app }: { app: MemberApp }) {
  const { i18n } = useLingui()
  const created = formatDateTime(app.created_at, i18n.locale)
  const used = app.last_used_at && formatRelative(app.last_used_at, i18n.locale)
  return (
    <>
      {app.device_name !== app.client_name && `${app.client_name} · `}
      {app.workspace_name} · <Trans>signed in {created}</Trans> ·{" "}
      {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
    </>
  )
}

function useSignOutButton() {
  const { t } = useLingui()
  const [confirm, dialog] = useConfirm()
  const signOut = useSignOutApp()
  const button = (app: MemberApp) => {
    const device = app.device_name
    return (
      <Button
        variant="ghost"
        size="sm"
        disabled={signOut.isPending}
        onClick={() =>
          confirm({
            title: <Trans>Sign out of {device}?</Trans>,
            description: <Trans>The app is signed out at once. To use it there again, sign in again.</Trans>,
            confirm: <Trans>Sign out</Trans>,
            run: () => signOut.mutate(app, { onSuccess: () => toast(t`Signed out of ${device}`) }),
          })
        }
      >
        <Trans>Sign out</Trans>
      </Button>
    )
  }
  return { button, dialog, error: signOut.error }
}

function Title() {
  return <Trans>Signed-in apps</Trans>
}

function Intro() {
  return (
    <Trans>
      The apps signed in as you, such as Yuva on your phone, in all your workspaces. Sign out of one you lost or do not
      know.
    </Trans>
  )
}

function Empty() {
  return <Trans>No app is signed in.</Trans>
}

export function SignedInAppsCard() {
  const { t } = useLingui()
  const list = useMyApps()
  const { button, dialog, error } = useSignOutButton()
  return (
    <Card
      title={<Title />}
      text={<Intro />}
      rows={
        <CardRows label={t`Signed-in apps`}>
          {list.isPending && <RowSkeletons count={1} />}
          {list.error && <ListError error={list.error} onRetry={() => void list.refetch()} />}
          {list.data?.length === 0 && (
            <CardRow className="text-muted-foreground">
              <Empty />
            </CardRow>
          )}
          {list.data?.map((app) => (
            <CardRow key={app.id} title={app.device_name} text={<AppText app={app} />} end={button(app)} />
          ))}
          {error && (
            <div className="border-t px-4 py-3 sm:px-[18px]">
              <ErrorAlert error={error} />
            </div>
          )}
          {dialog}
        </CardRows>
      }
    />
  )
}

export function SignedInAppsBox() {
  const list = useMyApps()
  const { button, dialog, error } = useSignOutButton()
  return (
    <AccountBox title={<Title />} text={<Intro />}>
      {list.isPending && (
        <li className="p-4">
          <RowSkeletons count={1} />
        </li>
      )}
      {list.error && (
        <li>
          <ListError error={list.error} onRetry={() => void list.refetch()} />
        </li>
      )}
      {list.data?.length === 0 && (
        <li className="px-4 py-3 text-sm text-muted-foreground sm:px-5">
          <Empty />
        </li>
      )}
      {list.data?.map((app) => (
        <AccountRow
          key={app.id}
          icon={
            <RowIcon>
              <SmartphoneIcon />
            </RowIcon>
          }
          title={<span className="truncate">{app.device_name}</span>}
          text={<AppText app={app} />}
          end={button(app)}
        />
      ))}
      {error && (
        <li className="p-4">
          <ErrorAlert error={error} />
        </li>
      )}
      {dialog}
    </AccountBox>
  )
}
