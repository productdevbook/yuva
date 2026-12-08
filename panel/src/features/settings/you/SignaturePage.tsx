import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { MailHtml } from "@/components/mail/MailHtml"
import { Button } from "@/components/ui/button"
import { CardPreview, PreviewBox, SaveCard } from "@/components/SettingsCard"
import { Lead, Segments } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { useChange, useMySignatures } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SignatureField } from "@/features/settings/SignatureField"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap, type Inbox, type MemberSignature } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

function Signature({ inbox, sig, picker }: { inbox: Inbox; sig: MemberSignature; picker: React.ReactNode }) {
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
  const name = inbox.name
  return (
    <SaveCard
      title={<Trans>Your signature</Trans>}
      text={
        sig.body === undefined ? (
          <Trans>Replies from {name} end with its default signature until you write your own.</Trans>
        ) : (
          <Trans>Your e-mailed replies from {name} end with this, instead of its default signature.</Trans>
        )
      }
      changed={draft !== now}
      saving={busy}
      error={save.error ?? reset.error}
      onSave={() => save.mutate(draft)}
      onCancel={draft !== now ? () => setDraft(now) : undefined}
      extra={
        <>
          {sig.body !== "" && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => save.mutate("")}>
              <Trans>No signature</Trans>
            </Button>
          )}
          {sig.body !== undefined && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => reset.mutate()}>
              <Trans>Use the product's default</Trans>
            </Button>
          )}
        </>
      }
      preview={
        <CardPreview label={<Trans>What the customer sees</Trans>}>
          <PreviewBox>
            {sig.html ? (
              <MailHtml html={sig.html} images />
            ) : (
              <p className="text-muted-foreground">
                <Trans>Nothing. Replies from this product go out without a signature.</Trans>
              </p>
            )}
          </PreviewBox>
        </CardPreview>
      }
    >
      {picker}
      <SignatureField
        id="signature"
        label={<Trans>Signature</Trans>}
        value={draft}
        disabled={busy}
        placeholder={t`Best regards,`}
        onChange={setDraft}
      />
    </SaveCard>
  )
}

export function SignaturePage() {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const inboxes = useInboxes().data ?? []
  const sigs = useMySignatures()
  return (
    <SettingsPage
      part="signature"
      intro={<Trans>Added to the end of your e-mailed replies, per product. Chat replies and notes carry none.</Trans>}
    >
      <Loaded query={sigs}>
        {(data) => {
          const rows = data.flatMap((sig) => {
            const inbox = inboxes.find((i) => i.id === sig.inbox_id)
            return inbox ? [{ sig, inbox }] : []
          })
          const row = rows.find((r) => r.inbox.id === params.get("inbox")) ?? rows[0]
          if (!row) return <EmptyPage title={<Trans>No products yet</Trans>} />
          const own = rows.filter((r) => r.sig.body !== undefined).length
          const total = rows.length
          return (
            <>
              {total > 1 && (
                <Lead>
                  <Trans>
                    You have your own signature in {own} of {total} products; the others use the product's default.
                  </Trans>
                </Lead>
              )}
              <Signature
                key={`${row.inbox.id}:${row.sig.body ?? ""}`}
                inbox={row.inbox}
                sig={row.sig}
                picker={
                  total > 1 && (
                    <div className="flex flex-col gap-1 overflow-x-auto">
                      <span className="text-[13px] font-medium">
                        <Trans>Product</Trans>
                      </span>
                      <Segments<string>
                        label={t`Product`}
                        value={row.inbox.id}
                        options={rows.map((r): [string, React.ReactNode] => [r.inbox.id, r.inbox.name])}
                        onChange={(inbox) => set({ inbox })}
                      />
                    </div>
                  )
                }
              />
            </>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
