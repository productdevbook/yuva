import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { LinkForm } from "@/features/linking/LinkForm"
import { PickField, TextField } from "@/features/settings/inputs"
import { DeleteProduct } from "@/features/settings/products/DeleteProduct"
import { useSaveInbox } from "@/features/settings/products/inboxQueries"
import { useMailboxOwner } from "@/features/settings/products/mailboxOwner"
import { ProductChoice } from "@/features/settings/products/ProductChoice"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Inbox } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { memberName, useMembers } from "@/lib/workspace"

function HandOver({ inbox, onClose }: { inbox: Inbox; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const [to, setTo] = useState("")
  const name = inbox.name
  const hand = useChange(
    () =>
      unwrap(
        api.POST("/v1/inboxes/{inboxId}/hand-over", {
          params: { path: { inboxId: inbox.id } },
          body: { to_member_id: to },
        })
      ),
    keys.inboxes(ws)
  )
  return (
    <LinkForm
      title={<Trans>Hand over {name}</Trans>}
      description={
        <Trans>The member you pick becomes its owner and reads it from then on. You still do not read it.</Trans>
      }
      submit={<Trans>Hand over</Trans>}
      busy={hand.isPending}
      ready={!!to}
      error={hand.error}
      onSubmit={() =>
        hand.mutate(undefined, {
          onSuccess: () => {
            toast(t`Handed over`)
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      <PickField
        id="hand-over-to"
        label={<Trans>New owner</Trans>}
        placeholder={t`Pick a member`}
        value={to}
        options={members.map((m) => [m.id, memberName(m)] as const)}
        onChange={setTo}
      />
    </LinkForm>
  )
}

function Rename({ inbox, onClose }: { inbox: Inbox; onClose: () => void }) {
  const save = useSaveInbox(inbox)
  const [name, setName] = useState(inbox.name)
  return (
    <LinkForm
      title={<Trans>Rename the mailbox</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!name.trim()}
      error={save.error}
      onSubmit={() => save.mutate({ name: name.trim() }, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextField
        id="rename-mailbox"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={200}
        value={name}
        onChange={setName}
      />
    </LinkForm>
  )
}

export function LockedMailbox({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const ownerOf = useMailboxOwner()
  const save = useSaveInbox(inbox)
  const [dialog, setDialog] = useState<"rename" | "delete" | "hand-over" | null>(null)
  const close = () => setDialog(null)
  const box = inbox.mailbox
  if (!box) return null
  const owner = ownerOf(inbox) ?? t`a member`
  return (
    <>
      <SettingsPart
        title={box.orphaned ? <Trans>No owner</Trans> : <Trans>Personal mailbox of {owner}</Trans>}
        text={<Trans>Only its owner reads it. You can rename it or delete it.</Trans>}
      >
        <Facts
          rows={[
            [t`Addresses`, box.addresses.join(", ") || "–"],
            [t`Conversations`, new Intl.NumberFormat(i18n.locale).format(box.conversations)],
            [t`Size`, formatBytes(box.storage_bytes, i18n.locale)],
          ]}
        />
        <FieldGroup>
          <ProductChoice
            name={inbox.name}
            value={inbox.product_inbox_id}
            disabled={!canManage || save.isPending}
            onChange={(id) => save.mutate({ product_inbox_id: id })}
          />
        </FieldGroup>
        <ErrorAlert error={save.error} />
        <div className="flex flex-wrap gap-2">
          {box.orphaned && (
            <Button onClick={() => setDialog("hand-over")}>
              <Trans>Hand over</Trans>
            </Button>
          )}
          <Button variant="outline" onClick={() => setDialog("rename")}>
            <Trans>Rename</Trans>
          </Button>
          <Button variant="destructive" onClick={() => setDialog("delete")}>
            <Trans>Delete</Trans>
          </Button>
        </div>
      </SettingsPart>
      {dialog === "rename" && <Rename inbox={inbox} onClose={close} />}
      {dialog === "hand-over" && <HandOver inbox={inbox} onClose={close} />}
      {dialog === "delete" && (
        <DeleteProduct inbox={inbox} onDeleted={() => void navigate("/settings/products")} onClose={close} />
      )}
    </>
  )
}
