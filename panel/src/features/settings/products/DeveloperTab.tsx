import { Trans } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { DeleteProduct } from "@/features/settings/products/DeleteProduct"
import { useChange } from "@/features/settings/queries"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { api, unwrap, type Inbox } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

function IdentitySecret({ inbox }: { inbox: Inbox }) {
  const [confirm, dialog] = useConfirm()
  const [secret, setSecret] = useState<string | null>(null)
  const rotate = useChange(() =>
    unwrap(api.POST("/v1/inboxes/{inboxId}/identity-secret", { params: { path: { inboxId: inbox.id } } }))
  )
  return (
    <SettingsPart
      title={<Trans>Identity secret</Trans>}
      text={
        <Trans>
          Your backend signs identity tokens with this secret so Yuva knows who your signed-in users are. It is shown
          only when created or rotated.
        </Trans>
      }
    >
      <Button
        variant="outline"
        className="self-start"
        disabled={rotate.isPending}
        onClick={() =>
          confirm({
            title: <Trans>Rotate the identity secret?</Trans>,
            description: <Trans>Tokens signed with the current secret stop working at once.</Trans>,
            confirm: <Trans>Rotate</Trans>,
            run: () =>
              rotate.mutate(undefined, {
                onSuccess: (r) => {
                  setSecret(r.identity_secret)
                  rotate.reset()
                },
              }),
          })
        }
      >
        <Trans>Rotate secret</Trans>
      </Button>
      <ErrorAlert error={rotate.error} />
      {dialog}
      {secret && (
        <SecretDialog
          title={<Trans>New identity secret</Trans>}
          description={<Trans>Copy it now and update your backend; it is not shown again.</Trans>}
          secret={secret}
          onClose={() => setSecret(null)}
        />
      )}
    </SettingsPart>
  )
}

export function DeveloperParts({ inbox }: { inbox: Inbox }) {
  if (inbox.mailbox) return null
  return (
    <>
      <SettingsPart title={<Trans>Webhooks for this product</Trans>}>
        <LinkButton variant="outline" className="self-start" to={`/settings/webhooks?inbox=${inbox.id}`}>
          <Trans>Manage</Trans>
        </LinkButton>
      </SettingsPart>
      <IdentitySecret inbox={inbox} />
    </>
  )
}

export function DangerZone({ inbox }: { inbox: Inbox }) {
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const name = inbox.name
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">
        <Trans>Danger zone</Trans>
      </h2>
      <div className="flex flex-wrap items-center gap-4 rounded-lg border border-destructive/40 p-4">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <span className="text-sm font-medium">
            {inbox.mailbox ? <Trans>Delete mailbox</Trans> : <Trans>Delete product</Trans>}
          </span>
          <span className="text-sm text-muted-foreground">
            <Trans>Deletes its channels, conversations, messages and attachments. This cannot be undone.</Trans>
          </span>
        </div>
        <Button variant="outline" className="text-destructive" onClick={() => setDeleting(true)}>
          <Trans>Delete {name}…</Trans>
        </Button>
      </div>
      {deleting && (
        <DeleteProduct
          inbox={inbox}
          onDeleted={() => void navigate("/settings/products", { replace: true })}
          onClose={() => setDeleting(false)}
        />
      )}
    </section>
  )
}
