import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useChange } from "@/features/settings/queries"
import { api, unwrap } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { passkeysSupported, registerPasskey } from "@/lib/passkey"

export function Passkeys() {
  const { t, i18n } = useLingui()
  const [name, setName] = useState("")
  const list = useQuery({
    queryKey: keys.passkeys,
    queryFn: () => unwrap(api.GET("/v1/me/passkeys")).then((r) => r.items),
  })
  const add = useChange(() => registerPasskey(name.trim()), keys.passkeys)
  const remove = useChange(
    (passkeyId: string) => unwrap(api.DELETE("/v1/me/passkeys/{passkeyId}", { params: { path: { passkeyId } } })),
    keys.passkeys,
    keys.sessions
  )
  const when = (at: string) => formatDateTime(at, i18n.locale)
  return (
    <SettingsPart
      title={<Trans>Passkeys</Trans>}
      text={<Trans>Sign in with your device's fingerprint, face or screen lock instead of a code.</Trans>}
    >
      {!!list.data?.length && (
        <SelectList
          label={t`Passkeys`}
          rows={list.data.map((p) => {
            const created = when(p.created_at)
            const used = p.last_used_at && when(p.last_used_at)
            return {
              id: p.id,
              name: p.name,
              text: used ? (
                <Trans>
                  Added {created}, last used {used}
                </Trans>
              ) : (
                <Trans>Added {created}</Trans>
              ),
            }
          })}
          remove={{
            description: (
              <Trans>
                You will no longer be able to sign in with them. This also signs you out on every other device.
              </Trans>
            ),
            run: remove.mutateAsync,
          }}
        />
      )}
      {passkeysSupported() ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            add.mutate(undefined, { onSuccess: () => setName("") })
          }}
        >
          <Input
            value={name}
            maxLength={200}
            placeholder={t`Name, e.g. Work laptop`}
            aria-label={t`Passkey name`}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={add.isPending}>
            <Trans>Add a passkey</Trans>
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Trans>This browser does not support passkeys.</Trans>
        </p>
      )}
      <ErrorAlert error={add.error ? t`The passkey was not added. Try again.` : list.error} />
    </SettingsPart>
  )
}
