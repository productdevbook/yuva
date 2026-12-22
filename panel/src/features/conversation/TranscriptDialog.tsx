import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { useContact } from "@/features/contact/queries"
import { useSendTranscript } from "@/features/conversation/queries"
import { useInboxChannels } from "@/features/settings/products/inboxQueries"
import { ApiError, type Conversation } from "@/lib/api"
import { toast } from "@/lib/toast"

function useTranscriptText() {
  const { t } = useLingui()
  return (code: string | undefined) =>
    ({
      no_contact_address: t`This contact has no e-mail address yet.`,
      no_email_channel: t`The product needs an e-mail channel that can send first.`,
      suppressed: t`Mail to this address bounced or was reported as spam, so the transcript was not sent.`,
      rate_limited: t`A conversation’s transcript can be sent 3 times an hour. Try again later.`,
    })[code ?? ""]
}

export function TranscriptDialog({ c, onClose }: { c: Conversation; onClose: () => void }) {
  const { t } = useLingui()
  const text = useTranscriptText()
  const contact = useContact(c.contact_id)
  const channels = useInboxChannels().find((x) => x.inbox.id === c.inbox_id)?.channels
  const send = useSendTranscript(c.id)
  const [picked, setPicked] = useState<string>()
  const emails = contact.data?.emails ?? []
  const bad = (email: string) => !!contact.data?.undeliverable.some((u) => u.email === email)
  const to = picked ?? emails.find((e) => !bad(e)) ?? emails[0]
  const loading = contact.isPending
  const missing =
    contact.data && emails.length === 0
      ? "no_contact_address"
      : channels && !channels.some((ch) => ch.kind === "email" && ch.email?.smtp)
        ? "no_email_channel"
        : undefined
  const error = send.error instanceof ApiError ? (text(send.error.code) ?? send.error) : send.error
  return (
    <PanelDialog
      title={<Trans>E-mail transcript</Trans>}
      description={<Trans>The person gets the latest 200 messages, without notes, drafts and forwards.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!to || missing || send.isPending) return
          send.mutate(to, {
            onSuccess: ({ to: email }) => {
              toast(t`Sent a transcript to ${email}`)
              onClose()
            },
          })
        }}
      >
        {loading ? (
          <Skeleton className="h-10 w-full" />
        ) : missing ? (
          <ErrorAlert error={text(missing)} />
        ) : (
          emails.length > 0 && (
            <RadioGroup
              aria-label={t`Address`}
              value={to}
              onValueChange={(v) => setPicked(v as string)}
              className="max-h-72 gap-3 overflow-y-auto p-0.5"
            >
              {emails.map((email) => (
                <div key={email} className="flex min-w-0 items-center gap-2.5">
                  <RadioGroupItem id={`transcript-${email}`} value={email} />
                  <Label htmlFor={`transcript-${email}`} className="min-w-0 font-normal">
                    <span className="truncate" title={email}>
                      {email}
                    </span>
                  </Label>
                  {bad(email) && (
                    <Badge variant="destructive">
                      <Trans>Undeliverable</Trans>
                    </Badge>
                  )}
                </div>
              ))}
            </RadioGroup>
          )
        )}
        <ErrorAlert error={contact.error} onRetry={() => void contact.refetch()} />
        <ErrorAlert error={error} />
        <SubmitRow
          submit={<Trans>Send</Trans>}
          busy={send.isPending}
          ready={!!to && !missing && !loading}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
