import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardRow, CardRows } from "@/components/SettingsCard"
import { useChange } from "@/features/settings/queries"
import { api, unwrap } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { passkeysSupported, registerPasskey } from "@/lib/passkey"

export function usePasskeys() {
  return useQuery({
    queryKey: keys.passkeys,
    queryFn: () => unwrap(api.GET("/v1/me/passkeys")).then((r) => r.items),
  })
}

export function Passkeys() {
  const { t, i18n } = useLingui()
  const [confirm, dialog] = useConfirm()
  const [name, setName] = useState("")
  const list = usePasskeys()
  const add = useChange(() => registerPasskey(name.trim()), keys.passkeys)
  const remove = useChange(
    (passkeyId: string) => unwrap(api.DELETE("/v1/me/passkeys/{passkeyId}", { params: { path: { passkeyId } } })),
    keys.passkeys,
    keys.sessions,
    keys.myApps
  )
  const when = (at: string) => formatDateTime(at, i18n.locale)
  return (
    <Card
      title={<Trans>Passkeys</Trans>}
      text={<Trans>Sign in with your device's fingerprint, face or screen lock instead of waiting for a code.</Trans>}
      rows={
        <CardRows label={t`Passkeys`}>
          {(list.data ?? []).map((p) => {
            const created = when(p.created_at)
            const used = p.last_used_at && when(p.last_used_at)
            const pn = p.name
            return (
              <CardRow
                key={p.id}
                title={pn}
                text={
                  used ? (
                    <Trans>
                      added {created} · last used {used}
                    </Trans>
                  ) : (
                    <Trans>added {created}</Trans>
                  )
                }
                end={
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t`Remove ${pn}`}
                    disabled={remove.isPending}
                    onClick={() =>
                      confirm({
                        title: <Trans>Remove {pn}?</Trans>,
                        description: (
                          <Trans>
                            You will no longer be able to sign in with it. This also signs you out on every other
                            device.
                          </Trans>
                        ),
                        confirm: <Trans>Remove</Trans>,
                        run: () => remove.mutate(p.id),
                      })
                    }
                  >
                    <Trans>Remove…</Trans>
                  </Button>
                }
              />
            )
          })}
          {passkeysSupported() ? (
            <form
              className="flex flex-wrap gap-2 border-t px-4 py-2.5 sm:px-[18px]"
              onSubmit={(e) => {
                e.preventDefault()
                add.mutate(undefined, { onSuccess: () => setName("") })
              }}
            >
              <Input
                value={name}
                maxLength={200}
                className="max-w-[400px] min-w-0 flex-1"
                placeholder={t`Name, e.g. Work laptop`}
                aria-label={t`Passkey name`}
                onChange={(e) => setName(e.target.value)}
              />
              <Button type="submit" variant="outline" disabled={add.isPending}>
                <Trans>Add a passkey</Trans>
              </Button>
            </form>
          ) : (
            <p className="border-t px-4 py-3 text-[13px] text-muted-foreground sm:px-[18px]">
              <Trans>This browser does not support passkeys.</Trans>
            </p>
          )}
          {(add.error || list.error || remove.error) && (
            <div className="border-t px-4 py-3 sm:px-[18px]">
              <ErrorAlert error={add.error ? t`The passkey was not added. Try again.` : (list.error ?? remove.error)} />
            </div>
          )}
          {dialog}
        </CardRows>
      }
      foot={
        <p>
          <Trans>Removing a passkey also signs you out on your other devices.</Trans>
        </p>
      }
    />
  )
}
