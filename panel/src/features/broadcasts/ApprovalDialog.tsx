import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useRequestApproval } from "@/features/broadcasts/broadcastQueries"

export function ApprovalDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const [website, setWebsite] = useState("")
  const [sender, setSender] = useState("")
  const [consent, setConsent] = useState("")
  const request = useRequestApproval()
  return (
    <PanelDialog
      title={<Trans>Ask for approval</Trans>}
      description={
        <Trans>
          The server’s operator reads this before letting the workspace send. New workspaces start with a small daily
          limit that grows with every clean day.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          request.mutate(
            {
              website: website.trim(),
              sender_description: sender.trim(),
              consent_description: consent.trim(),
            },
            { onSuccess: onClose }
          )
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="approval-website">
              <Trans>Your website</Trans>
            </FieldLabel>
            <Input
              id="approval-website"
              type="url"
              required
              autoFocus
              maxLength={2000}
              placeholder="https://example.com"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="approval-sender">
              <Trans>Who sends, and what about?</Trans>
            </FieldLabel>
            <Textarea
              id="approval-sender"
              required
              rows={3}
              maxLength={2000}
              value={sender}
              onChange={(e) => setSender(e.target.value)}
            />
            <FieldDescription>
              <Trans>For example: a monthly product newsletter from our company to our customers.</Trans>
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="approval-consent">
              <Trans>How did your subscribers agree?</Trans>
            </FieldLabel>
            <Textarea
              id="approval-consent"
              required
              rows={3}
              maxLength={2000}
              placeholder={t`They signed up on our website and confirmed their address.`}
              value={consent}
              onChange={(e) => setConsent(e.target.value)}
            />
            <FieldDescription>
              <Trans>For example: a subscribe form with confirmation on our site, or a checkbox at sign-up.</Trans>
            </FieldDescription>
          </Field>
        </FieldGroup>
        <ErrorAlert error={request.error} />
        <SubmitRow
          submit={<Trans>Ask for approval</Trans>}
          busy={request.isPending}
          ready={!!website.trim() && !!sender.trim() && !!consent.trim()}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
