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
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const name = inbox.name
  return (
    <>
      {!inbox.mailbox && (
        <>
          <SettingsPart title={<Trans>Webhooks for this product</Trans>}>
            <LinkButton variant="outline" className="self-start" to={`/settings/webhooks?inbox=${inbox.id}`}>
              <Trans>Manage</Trans>
            </LinkButton>
          </SettingsPart>
          <IdentitySecret inbox={inbox} />
        </>
      )}
      <SettingsPart
        title={inbox.mailbox ? <Trans>Delete mailbox</Trans> : <Trans>Delete product</Trans>}
        text={<Trans>Deletes its channels, conversations, messages and attachments. This cannot be undone.</Trans>}
      >
        <Button variant="destructive" className="self-start" onClick={() => setDeleting(true)}>
          <Trans>Delete {name}…</Trans>
        </Button>
      </SettingsPart>
      {deleting && (
        <DeleteProduct
          inbox={inbox}
          onDeleted={() => void navigate("/settings/products", { replace: true })}
          onClose={() => setDeleting(false)}
        />
      )}
    </>
  )
}
