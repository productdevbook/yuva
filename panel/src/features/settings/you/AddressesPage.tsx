import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { SelectList } from "@/components/SelectList"
import { LinkForm } from "@/features/linking/LinkForm"
import { AddressState } from "@/features/settings/AddressState"
import { CodeForm } from "@/features/settings/CodeForm"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange, useMyAddresses } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, ApiError, unwrap, type MemberAddress } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function useAddressError() {
  const { t } = useLingui()
  return (e: unknown) => {
    if (!(e instanceof ApiError)) return e
    if (e.code === "limit_reached") return t`You can keep at most 10 addresses. Remove one first.`
    if (e.code === "address_taken") return t`This address is already used for mail in this workspace.`
    return (e.code === "validation_failed" && e.detail) || e
  }
}

function useAddAddress() {
  const { workspaceId: ws } = useSession()
  return useChange(
    (address: string) => unwrap(api.POST("/v1/me/addresses", { body: { address } })),
    keys.myAddresses(ws)
  )
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const text = useAddressError()
  const add = useAddAddress()
  const [address, setAddress] = useState("")
  return (
    <LinkForm
      title={<Trans>Add an address</Trans>}
      submit={<Trans>Add</Trans>}
      busy={add.isPending}
      ready={address.trim().length > 2}
      error={text(add.error)}
      onSubmit={() =>
        add.mutate(address.trim(), {
          onSuccess: (saved) => {
            toast(saved.verification === "approval" ? t`Waiting for approval` : t`Code sent`)
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      <TextField
        id="address-new"
        label={<Trans>Address</Trans>}
        type="email"
        autoFocus
        maxLength={320}
        placeholder={t`you@example.com`}
        value={address}
        onChange={setAddress}
      />
    </LinkForm>
  )
}

function Verify({ address: a }: { address: MemberAddress }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const text = useAddressError()
  const add = useAddAddress()
  const verify = useChange(
    (code: string) =>
      unwrap(
        api.POST("/v1/me/addresses/{memberAddressId}/verify", {
          params: { path: { memberAddressId: a.id } },
          body: { code },
        })
      ),
    keys.myAddresses(ws)
  )
  return (
    <section className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground">
        <Trans>We mailed a 6-digit code to {a.address}. It is valid for 10 minutes.</Trans>
      </p>
      <CodeForm
        submit={<Trans>Verify</Trans>}
        busy={verify.isPending || add.isPending}
        error={text(verify.error ?? add.error)}
        onCode={(code) => verify.mutate(code, { onSuccess: () => toast(t`Address verified`) })}
        onResend={() => add.mutate(a.address, { onSuccess: () => toast(t`A new code is on its way`) })}
      />
    </section>
  )
}

export function AddressesPage() {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const list = useMyAddresses()
  const [adding, setAdding] = useState(false)
  const remove = useChange(
    (memberAddressId: string) =>
      unwrap(api.DELETE("/v1/me/addresses/{memberAddressId}", { params: { path: { memberAddressId } } })),
    keys.myAddresses(ws)
  )
  const add = (
    <Button onClick={() => setAdding(true)}>
      <Trans>Add an address</Trans>
    </Button>
  )
  return (
    <SettingsPage part="addresses" actions={!!list.data?.length && add}>
      <p className="text-sm text-muted-foreground">
        <Trans>
          Send mail from your own address instead of the inbox's. Verify it with a code, and the inbox's domain must be
          set up to send as it.
        </Trans>
      </p>
      <Loaded query={list} empty={<Trans>No addresses yet</Trans>} action={add}>
        {(rows) => (
          <>
            <SelectList
              label={t`Addresses`}
              rows={rows.map((a) => ({
                id: a.id,
                name: a.address,
                text: a.verification === "approval" && !a.verified && (
                  <span className="whitespace-normal">
                    <Trans>
                      An owner or admin must approve this address, because mail to its domain lands in a shared inbox.
                    </Trans>
                  </span>
                ),
                end: <AddressState address={a} />,
              }))}
              remove={{
                description: <Trans>Mail queued from them fails instead of going out from another address.</Trans>,
                run: remove.mutateAsync,
              }}
            />
            {rows
              .filter((a) => !a.verified && a.verification === "code")
              .map((a) => (
                <Verify key={a.id} address={a} />
              ))}
          </>
        )}
      </Loaded>
      {adding && <AddDialog onClose={() => setAdding(false)} />}
    </SettingsPage>
  )
}
