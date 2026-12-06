import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { MailHtml } from "@/components/mail/MailHtml"
import { PickSelect } from "@/components/PickSelect"
import { SaveForm } from "@/components/SaveForm"
import { Button } from "@/components/ui/button"
import { Loaded } from "@/features/settings/Loaded"
import { useChange, useMySignatures } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SignatureField } from "@/features/settings/SignatureField"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap, type Inbox, type MemberSignature } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { useInboxes } from "@/lib/workspace"

function Signature({ inbox, sig }: { inbox: Inbox; sig: MemberSignature }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const path = { inboxId: inbox.id }
  const now = sig.body ?? inbox.signature
  const [draft, setDraft] = useState(now)
  const save = useChange(
    (body: string) => unwrap(api.PUT("/v1/me/signatures/{inboxId}", { params: { path }, body: { body } })),
    keys.signatures(ws)
  )
  const reset = useChange(
    () => unwrap(api.DELETE("/v1/me/signatures/{inboxId}", { params: { path } })),
    keys.signatures(ws)
  )
  const busy = save.isPending || reset.isPending
  const done = { onSuccess: () => toast(t`Saved`) }
  return (
    <>
      <section className="flex flex-col gap-2 text-sm">
        <p className="text-muted-foreground">
          {sig.html ? (
            <Trans>Your replies by e-mail end with</Trans>
          ) : (
            <Trans>Nothing. Replies from this inbox go out without a signature.</Trans>
          )}
        </p>
        {sig.html && <MailHtml html={sig.html} images />}
      </section>
      <SaveForm
        changed={draft !== now}
        saving={busy}
        error={save.error ?? reset.error}
        onSave={() => save.mutate(draft, done)}
      >
        <SignatureField
          id="signature"
          label={<Trans>Your signature</Trans>}
          value={draft}
          disabled={busy}
          placeholder={t`Best regards,`}
          onChange={setDraft}
        />
      </SaveForm>
      <div className="flex flex-wrap gap-2">
        {sig.body !== "" && (
          <Button variant="outline" disabled={busy} onClick={() => save.mutate("", done)}>
            <Trans>No signature</Trans>
          </Button>
        )}
        {sig.body !== undefined && (
          <Button variant="outline" disabled={busy} onClick={() => reset.mutate(undefined, done)}>
            <Trans>Use the inbox default</Trans>
          </Button>
        )}
      </div>
    </>
  )
}

export function SignaturePage() {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const inboxes = useInboxes().data ?? []
  const sigs = useMySignatures()
  return (
    <SettingsPage part="signature">
      <p className="text-sm text-muted-foreground">
        <Trans>What your e-mailed replies end with, per inbox. Chat replies and notes carry none.</Trans>
      </p>
      <Loaded query={sigs}>
        {(data) => {
          const rows = data.flatMap((sig) => {
            const inbox = inboxes.find((i) => i.id === sig.inbox_id)
            return inbox ? [{ sig, inbox }] : []
          })
          const row = rows.find((r) => r.inbox.id === params.get("inbox")) ?? rows[0]
          if (!row) return <EmptyPage title={<Trans>No products yet</Trans>} />
          return (
            <>
              {rows.length > 1 && (
                <PickSelect
                  label={t`Inbox`}
                  value={row.inbox.id}
                  options={rows.map((r) => [r.inbox.id, r.inbox.name])}
                  onChange={(inbox) => set({ inbox })}
                />
              )}
              <Signature key={`${row.inbox.id}:${row.sig.body ?? ""}`} inbox={row.inbox} sig={row.sig} />
            </>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
