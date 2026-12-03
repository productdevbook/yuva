import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FingerprintIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, useConfirm } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { formatDateTime } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SettingsGroup } from "@/components/common/SettingsGroup"
import { Row, Rows, RowText, Section } from "@/components/common/FormParts"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { passkeysSupported, registerPasskey } from "@/lib/passkey"

export function Passkeys() {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const [name, setName] = useState("")
  const [confirm, confirmDialog] = useConfirm()
  const list = useQuery({
    queryKey: keys.passkeys,
    queryFn: () => unwrap(api.GET("/v1/me/passkeys")).then((r) => r.items),
  })
  const refresh = () => qc.invalidateQueries({ queryKey: keys.passkeys })
  const add = useMutation({
    mutationFn: () => registerPasskey(name.trim()),
    onSuccess: () => {
      setName("")
      void refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/me/passkeys/{passkeyId}", { params: { path: { passkeyId: id } } })),
    onSuccess: () => {
      void refresh()
      void qc.invalidateQueries({ queryKey: keys.sessions })
    },
  })
  const supported = passkeysSupported()
  return (
    <Section
      title={<Trans>Passkeys</Trans>}
      description={<Trans>Sign in with your device's fingerprint, face or screen lock instead of a code.</Trans>}
    >
      <SettingsGroup
        flush
        footer={
          supported ? (
            <form
              className="flex w-full flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault()
                add.mutate()
              }}
            >
              <Input
                value={name}
                maxLength={200}
                onChange={(e) => setName(e.target.value)}
                placeholder={t`Name, e.g. Work laptop`}
                aria-label={t`Passkey name`}
                className="sm:max-w-64"
              />
              <Button size="bar" type="submit" variant="line" disabled={add.isPending}>
                <Trans>Add a passkey</Trans>
              </Button>
            </form>
          ) : (
            <p className="text-body text-muted-foreground">
              <Trans>This browser does not support passkeys.</Trans>
            </p>
          )
        }
      >
        {list.data && list.data.length > 0 ? (
          <Rows>
            {list.data.map((p) => {
              const created = formatDateTime(p.created_at, i18n.locale)
              const used = p.last_used_at ? formatDateTime(p.last_used_at, i18n.locale) : null
              return (
                <Row key={p.id}>
                  <RowText
                    title={p.name}
                    detail={
                      used ? (
                        <Trans>
                          Added {created}, last used {used}
                        </Trans>
                      ) : (
                        <Trans>Added {created}</Trans>
                      )
                    }
                  />
                  <Button
                    variant="plain"
                    size="icon-bar"
                    aria-label={t`Remove ${p.name}`}
                    onClick={() =>
                      confirm({
                        title: <Trans>Remove this passkey?</Trans>,
                        description: (
                          <>
                            <Trans>You will no longer be able to sign in with it.</Trans>{" "}
                            <Trans>This also signs you out on every other device.</Trans>
                          </>
                        ),
                        confirm: <Trans>Remove</Trans>,
                        run: () => remove.mutate(p.id),
                      })
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </Row>
              )
            })}
          </Rows>
        ) : (
          list.data && (
            <EmptyView
              icon={<FingerprintIcon aria-hidden className="size-6 text-faint" />}
              title={<Trans>No passkeys yet</Trans>}
              text={<Trans>Name one below, then confirm it on this device.</Trans>}
              className="p-6"
              testId="passkeys-empty"
            />
          )
        )}
        {add.error && (
          <p role="alert" className="pb-4 text-body text-bad">
            <Trans>The passkey was not added. Try again.</Trans>
          </p>
        )}
        <ErrorLine error={remove.error} className="pb-4" />
      </SettingsGroup>
      {confirmDialog}
    </Section>
  )
}
