import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Session } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime, formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { toast } from "@/lib/toast"

export function Sessions() {
  const { t, i18n } = useLingui()
  const [confirm, dialog] = useConfirm()
  const list = useQuery({
    queryKey: keys.sessions,
    queryFn: () => unwrap(api.GET("/v1/me/sessions")).then((r) => r.items),
  })
  const signOut = useChange(() => unwrap(api.DELETE("/v1/me/sessions")), keys.sessions)
  const method: Record<Session["method"], string> = {
    code: t`E-mailed code`,
    passkey: t`Passkey`,
    sso: t`Single sign-on`,
  }
  return (
    <SettingsPart
      title={<Trans>Devices</Trans>}
      text={<Trans>The browsers and devices you are signed in on. Sign out of the rest if you do not know one.</Trans>}
    >
      {list.data && (
        <SelectList
          label={t`Devices`}
          rows={list.data.map((s) => {
            const via = method[s.method]
            const created = formatDateTime(s.created_at, i18n.locale)
            const seen = formatRelative(s.last_seen_at, i18n.locale)
            return {
              id: s.id,
              name: s.device ?? t`Unknown device`,
              text: (
                <Trans>
                  {via}, signed in {created}, last active {seen}
                </Trans>
              ),
              end: s.current && (
                <Badge variant="secondary">
                  <Trans>This device</Trans>
                </Badge>
              ),
            }
          })}
        />
      )}
      {list.data?.some((s) => !s.current) && (
        <Button
          variant="outline"
          className="self-start"
          disabled={signOut.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Sign out everywhere else?</Trans>,
              description: <Trans>Every other browser and device is signed out. This one stays signed in.</Trans>,
              confirm: <Trans>Sign out</Trans>,
              run: () => signOut.mutate(undefined, { onSuccess: () => toast(t`Signed out everywhere else`) }),
            })
          }
        >
          <Trans>Sign out everywhere else</Trans>
        </Button>
      )}
      <ErrorAlert error={list.error ?? signOut.error} />
      {dialog}
    </SettingsPart>
  )
}
