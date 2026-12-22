import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardRow, CardRows } from "@/components/SettingsCard"
import { useMyApps } from "@/features/account/queries"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Session } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime, formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"

export function useSessions() {
  return useQuery({
    queryKey: keys.sessions,
    queryFn: () => unwrap(api.GET("/v1/me/sessions")).then((r) => r.items),
  })
}

export function Sessions() {
  const { t, i18n } = useLingui()
  const [confirm, dialog] = useConfirm()
  const list = useSessions()
  const signOut = useChange(() => unwrap(api.DELETE("/v1/me/sessions")), keys.sessions, keys.myApps)
  const method: Record<Session["method"], string> = {
    code: t`an e-mailed code`,
    passkey: t`a passkey`,
    sso: t`single sign-on`,
  }
  const apps = useMyApps().data?.length ?? 0
  const others = list.data?.some((s) => !s.current || (apps > 0 && s.method !== "sso"))
  return (
    <Card
      title={<Trans>Devices</Trans>}
      text={<Trans>The browsers and devices you are signed in on. Sign out of the rest if you do not know one.</Trans>}
      rows={
        <CardRows label={t`Devices`}>
          {(list.data ?? []).map((s) => {
            const via = method[s.method]
            const created = formatDateTime(s.created_at, i18n.locale)
            const seen = formatRelative(s.last_seen_at, i18n.locale)
            return (
              <CardRow
                key={s.id}
                title={s.device ?? t`Unknown device`}
                text={
                  s.current ? (
                    <Trans>
                      signed in {created} with {via} · active now
                    </Trans>
                  ) : (
                    <Trans>
                      signed in {created} with {via} · last active {seen}
                    </Trans>
                  )
                }
                end={
                  s.current && (
                    <Badge variant="secondary">
                      <Trans>This device</Trans>
                    </Badge>
                  )
                }
              />
            )
          })}
          {(list.error || signOut.error) && (
            <div className="border-t px-4 py-3 sm:px-[18px]">
              <ErrorAlert error={list.error ?? signOut.error} />
            </div>
          )}
          {dialog}
        </CardRows>
      }
      foot={
        <>
          <p>
            <Trans>This device stays signed in.</Trans>
          </p>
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
                  run: () => signOut.mutate(),
                })
              }
            >
              <Trans>Sign out everywhere else…</Trans>
            </Button>
          )}
        </>
      }
    />
  )
}
