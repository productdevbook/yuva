import { Trans, useLingui } from "@lingui/react/macro"
import { MailCheckIcon, MailIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { AddressState } from "@/features/settings/AddressState"
import { Card, CardPreview, CardRow, CardRows, PreviewBox, SaveCard } from "@/components/SettingsCard"
import { CodeForm } from "@/features/settings/CodeForm"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange, useMyAddresses } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import { api, ApiError, unwrap, type MemberAddress } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"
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

function NewAddress({ count, onClose }: { count: number; onClose?: () => void }) {
  const { t } = useLingui()
  const text = useAddressError()
  const add = useAddAddress()
  const [address, setAddress] = useState("")
  return (
    <SaveCard
      title={<Trans>New address</Trans>}
      submit={<Trans>Add address</Trans>}
      note={<Trans>At most 10 addresses; you have {count} now.</Trans>}
      changed={!!address.trim()}
      ready={address.trim().length > 2}
      saving={add.isPending}
      error={add.error ? text(add.error) : undefined}
      onSave={() =>
        add.mutate(address.trim(), {
          onSuccess: () => {
            setAddress("")
            onClose?.()
          },
        })
      }
      onCancel={onClose}
    >
      <div className="max-w-[400px]">
        <TextField
          id="address-new"
          label={<Trans>Address</Trans>}
          hint={<Trans>Only the address, without a display name; a code is sent to it to verify it.</Trans>}
          type="email"
          autoFocus={!!onClose}
          maxLength={320}
          placeholder={t`you@example.com`}
          value={address}
          onChange={setAddress}
        />
      </div>
    </SaveCard>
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
  const name = a.address
  return (
    <Card
      tone="warn"
      icon={<MailCheckIcon />}
      title={<Trans>Verify {name}</Trans>}
      text={<Trans>We mailed a 6-digit code to this address. It is valid for 10 minutes.</Trans>}
      foot={
        <p>
          <Trans>After 5 wrong tries the code stops working.</Trans>
        </p>
      }
    >
      <CodeForm
        submit={<Trans>Verify</Trans>}
        busy={verify.isPending || add.isPending}
        error={text(verify.error ?? add.error)}
        onCode={(code) => verify.mutate(code, { onSuccess: () => toast(t`Address verified`) })}
        onResend={() => add.mutate(a.address, { onSuccess: () => toast(t`A new code is on its way`) })}
      />
    </Card>
  )
}

function AddressRows({ rows }: { rows: MemberAddress[] }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const { me } = useSession()
  const sender = rows.find((a) => a.verified)
  const remove = useChange(
    (memberAddressId: string) =>
      unwrap(api.DELETE("/v1/me/addresses/{memberAddressId}", { params: { path: { memberAddressId } } })),
    keys.myAddresses(ws)
  )
  return (
    <Card
      title={<Trans>Your addresses</Trans>}
      text={
        <Trans>A verified address shows in the From field of a reply, in products that can send from its domain.</Trans>
      }
      rows={
        <CardRows label={t`Addresses`}>
          {rows.map((a) => {
            const name = a.address
            const added = formatDateTime(a.created_at, i18n.locale)
            return (
              <CardRow
                key={a.id}
                title={name}
                text={
                  a.verification === "approval" && !a.verified ? (
                    <Trans>Mail to this domain lands in a shared inbox, so an owner or admin must approve it.</Trans>
                  ) : (
                    <Trans>added {added}</Trans>
                  )
                }
                end={
                  <>
                    <AddressState address={a} />
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t`Remove ${name}`}
                      disabled={remove.isPending}
                      onClick={() =>
                        confirm({
                          title: <Trans>Remove {name}?</Trans>,
                          description: (
                            <Trans>Mail queued from it fails instead of going out from another address.</Trans>
                          ),
                          confirm: <Trans>Remove</Trans>,
                          run: () => remove.mutate(a.id),
                        })
                      }
                    >
                      <Trans>Remove…</Trans>
                    </Button>
                  </>
                }
              />
            )
          })}
          {remove.error && (
            <div className="border-t px-4 py-3 sm:px-[18px]">
              <ErrorAlert error={remove.error} />
            </div>
          )}
          {dialog}
        </CardRows>
      }
      preview={
        sender && (
          <CardPreview icon={<MailIcon />} label={<Trans>How the customer sees it</Trans>}>
            <PreviewBox>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
                <dt className="text-muted-foreground">
                  <Trans>From</Trans>
                </dt>
                <dd>
                  <b>{me.person.name || me.person.email}</b> &lt;{sender.address}&gt;
                </dd>
                <dt className="text-muted-foreground">
                  <Trans>Subject</Trans>
                </dt>
                <dd>
                  <Trans>Re: Ticket e-mail did not arrive</Trans>
                </dd>
              </dl>
            </PreviewBox>
          </CardPreview>
        )
      }
      foot={
        <p>
          <Trans>Mail queued from a removed address is not sent from another one; it fails.</Trans>
        </p>
      }
    />
  )
}

export function AddressesPage() {
  const list = useMyAddresses()
  const { params, set } = useAddress()
  const adding = params.get("new") === "1"
  const rows = list.data ?? []
  return (
    <SettingsPage
      part="addresses"
      intro={<Trans>Send replies from your own address instead of the product's.</Trans>}
      actions={
        rows.length > 0 &&
        !adding && (
          <Button onClick={() => set({ new: "1" })}>
            <Trans>Add an address</Trans>
          </Button>
        )
      }
    >
      <Loaded query={list}>
        {() => (
          <>
            {rows
              .filter((a) => !a.verified && a.verification === "code")
              .map((a) => (
                <Verify key={a.id} address={a} />
              ))}
            {(adding || rows.length === 0) && (
              <NewAddress count={rows.length} onClose={rows.length ? () => set({ new: "" }) : undefined} />
            )}
            {rows.length > 0 && <AddressRows rows={rows} />}
          </>
        )}
      </Loaded>
    </SettingsPage>
  )
}
