import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { sameAddress } from "@/features/migrations/mapValues"
import { Note } from "@/features/settings/Note"
import { PickField, TextField } from "@/features/settings/inputs"
import { createInbox } from "@/features/settings/products/createInbox"
import { emailForm, emailInput } from "@/features/settings/products/emailForm"
import { api, ApiError, unwrap, type Channel } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const NEW_INBOX = "__new"

export function useTargetChannel(inboxId: string, address: string) {
  const { workspaceId: ws } = useSession()
  const list = useQuery({
    queryKey: keys.channels(ws, inboxId),
    queryFn: () =>
      unwrap(api.GET("/v1/inboxes/{inboxId}/channels", { params: { path: { inboxId } } })).then((r) => r.items),
    enabled: !!inboxId,
  })
  return {
    known: list.data !== undefined,
    channel: list.data?.find((c) => c.email && sameAddress(c.email.address, address)),
  }
}

export function MapTarget({
  address,
  inboxId,
  disabled,
  onInbox,
}: {
  address: string
  inboxId: string
  disabled: boolean
  onInbox: (id: string) => void
}) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const inboxes = useInboxes().data ?? []
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState("")
  const [key] = useState(newId)
  const inboxName = inboxes.find((i) => i.id === inboxId)?.name ?? ""
  const { known, channel } = useTargetChannel(inboxId, address)
  const channelName = channel?.name ?? ""
  const create = useMutation({
    mutationFn: () => createInbox(key, { name: name.trim() }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: keys.inboxes(ws) })
      setAdding(false)
      setName("")
      onInbox(r.inbox.id)
    },
  })
  const addChannel = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/inboxes/{inboxId}/channels", {
          params: { path: { inboxId } },
          body: { kind: "email", name: inboxName || t`E-mail`, email: emailInput({ ...emailForm(), address }) },
        })
      ),
    onSuccess: (ch: Channel) => {
      qc.setQueryData(keys.channel(ws, ch.id), ch)
      void qc.invalidateQueries({ queryKey: keys.channels(ws, inboxId) })
    },
  })
  const taken = addChannel.error instanceof ApiError && addChannel.error.code === "email_address_taken"
  return (
    <SettingsPart title={<Trans>Inbox</Trans>}>
      <PickField
        id="migration-inbox"
        label={<span className="sr-only">{t`Inbox`}</span>}
        placeholder={t`Pick an inbox`}
        disabled={disabled}
        value={adding ? NEW_INBOX : inboxId}
        options={[...inboxes.map((i) => [i.id, i.name] as const), [NEW_INBOX, t`New inbox…`] as const]}
        onChange={(id) => {
          setAdding(id === NEW_INBOX)
          if (id !== NEW_INBOX) onInbox(id)
        }}
      />
      {adding && (
        <>
          <TextField
            id="migration-inbox-name"
            label={<Trans>Name of the new inbox</Trans>}
            placeholder={t`For example Fieldnote`}
            maxLength={200}
            value={name}
            onChange={setName}
          />
          <ErrorAlert error={create.error} />
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={!name.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            <Trans>Create</Trans>
          </Button>
        </>
      )}
      {!adding &&
        inboxId &&
        known &&
        (channel ? (
          <p className="text-sm text-muted-foreground">
            <Trans>
              Mail goes into the e-mail channel “{channelName}”, which receives {address}.
            </Trans>
          </p>
        ) : (
          <Note>
            <Trans>
              {inboxName} has no e-mail channel for {address} yet. History is stored in that channel, so replies after
              the switch go out from the same address.
            </Trans>
            <ErrorAlert
              error={
                taken
                  ? t`Another channel already receives mail at ${address}, in this workspace or another. Use that channel's inbox, or remove the address there first.`
                  : addChannel.error
              }
            />
            <Button type="button" disabled={disabled || addChannel.isPending} onClick={() => addChannel.mutate()}>
              <Trans>Create the e-mail channel</Trans>
            </Button>
          </Note>
        ))}
    </SettingsPart>
  )
}
