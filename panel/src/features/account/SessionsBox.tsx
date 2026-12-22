import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { MonitorIcon, SmartphoneIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { AccountBox, AccountRow, RowIcon } from "@/features/account/AccountBox"
import { useEndSession, useMyApps } from "@/features/account/queries"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Session } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate, formatDateTime, formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { toast } from "@/lib/toast"

const PHONE = /iphone|ipad|ios|android|mobile/i

export function SessionsBox() {
  const { t, i18n } = useLingui()
  const [confirm, dialog] = useConfirm()
  const list = useQuery({
    queryKey: keys.sessions,
    queryFn: () => unwrap(api.GET("/v1/me/sessions")).then((r) => r.items),
  })
  const signOut = useChange(() => unwrap(api.DELETE("/v1/me/sessions")), keys.sessions, keys.myApps)
  const end = useEndSession()
  const method: Record<Session["method"], string> = {
    code: t`with an e-mailed code`,
    passkey: t`with a passkey`,
    sso: t`with single sign-on`,
  }
  const apps = useMyApps().data?.length ?? 0
  const others = list.data?.some((s) => !s.current || (apps > 0 && s.method !== "sso"))
  return (
    <AccountBox
      title={<Trans>Sessions</Trans>}
      text={
        <Trans>
          The browsers and devices you are signed in on, valid in all your workspaces. Sign out of the rest if you do
          not know one.
        </Trans>
      }
      foot={
        <>
          <span className="min-w-0 flex-1">
            <Trans>A session ends 30 days after it opened. The session on this device stays signed in.</Trans>
          </span>
          {others && (
            <Button
              variant="outline"
              size="sm"
              disabled={signOut.isPending}
              onClick={() =>
                confirm({
                  title: <Trans>Sign out everywhere else?</Trans>,
                  description: (
                    <Trans>
                      Every other browser and device is signed out, and so are your signed-in apps in every workspace.
                      This one stays signed in.
                    </Trans>
                  ),
                  confirm: <Trans>Sign out</Trans>,
                  run: () => signOut.mutate(undefined, { onSuccess: () => toast(t`Signed out everywhere else`) }),
                })
              }
            >
              <Trans>Sign out everywhere else…</Trans>
            </Button>
          )}
          {dialog}
        </>
      }
    >
      {list.isPending && (
        <li className="p-4">
          <RowSkeletons count={2} />
        </li>
      )}
      {(list.error || signOut.error || end.error) && (
        <li className="p-4">
          <ErrorAlert error={list.error ?? signOut.error ?? end.error} />
        </li>
      )}
      {list.data?.map((s) => {
        const via = method[s.method]
        const created = formatDateTime(s.created_at, i18n.locale)
        const seen = formatRelative(s.last_seen_at, i18n.locale)
        const until = formatDateTime(s.expires_at, i18n.locale)
        const closes = formatDate(s.expires_at, i18n.locale)
        const device = s.device ?? t`Unknown device`
        return (
          <AccountRow
            key={s.id}
            icon={<RowIcon>{PHONE.test(s.device ?? "") ? <SmartphoneIcon /> : <MonitorIcon />}</RowIcon>}
            title={
              <>
                <span className="truncate">{device}</span>
                {s.current && (
                  <Badge variant="outline" className="border-good/30 bg-good/10 text-good">
                    <Trans>This device</Trans>
                  </Badge>
                )}
              </>
            }
            text={
              s.current ? (
                <Trans>
                  Signed in {created} {via} · open until {until}
                </Trans>
              ) : (
                <Trans>
                  Signed in {created} {via} · last active {seen} · closes by itself on {closes}
                </Trans>
              )
            }
            end={
              !s.current && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={end.isPending}
                  onClick={() =>
                    confirm({
                      title: <Trans>Sign out of {device}?</Trans>,
                      description: (
                        <Trans>
                          That browser or device is signed out within a minute and stops getting notifications.
                        </Trans>
                      ),
                      confirm: <Trans>Sign out</Trans>,
                      run: () => end.mutate(s.id, { onSuccess: () => toast(t`Signed out of ${device}`) }),
                    })
                  }
                >
                  <Trans>Sign out</Trans>
                </Button>
              )
            }
          />
        )
      })}
    </AccountBox>
  )
}
