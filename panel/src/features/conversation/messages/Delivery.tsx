import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useCurrent } from "@/features/conversation/current"
import { canRetry } from "@/features/conversation/messages/retry"
import { useRetry } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

function Failed({ m }: { m: Message }) {
  const { c, contact, editable } = useCurrent()
  const retry = useRetry()
  const sentTo = [...(m.email?.to ?? []), ...(m.email?.cc ?? []), ...(m.forward?.to ?? [])].map((a) => a.toLowerCase())
  const refused = contact?.undeliverable.find((u) => sentTo.includes(u.email.toLowerCase()))?.email
  const copied = (m.email?.cc?.length ?? 0) + (m.email?.bcc?.length ?? 0) > 0
  const sendTo = m.email?.to.join(", ") ?? ""
  const offered = editable && canRetry(m, c)
  return (
    <div className="flex w-full max-w-md flex-col gap-2">
      <Alert variant="destructive">
        <AlertTitle>
          <Trans>Not delivered</Trans>
        </AlertTitle>
        <AlertDescription className="break-words">
          {m.delivery?.error}
          {offered && refused && (
            <p>
              <Trans>
                {refused} is marked undeliverable. Clear the mark on the contact first, then send the mail again.
              </Trans>
            </p>
          )}
        </AlertDescription>
      </Alert>
      <ErrorAlert error={retry.error} />
      {offered && copied && (
        <p className="text-xs break-words text-muted-foreground">
          <Trans>
            If the mail bounced, the people in Cc and Bcc already have it and it goes only to {sendTo} again.
          </Trans>
        </p>
      )}
      {offered && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={retry.isPending}
            aria-busy={retry.isPending}
            onClick={() => retry.mutate(m)}
          >
            {retry.isPending && <Spinner data-icon="inline-start" />}
            <Trans>Send again</Trans>
          </Button>
          {refused && (
            <LinkButton variant="ghost" size="sm" to={`/contacts/${c.contact_id}`}>
              <Trans>Open the contact</Trans>
            </LinkButton>
          )}
        </div>
      )}
    </div>
  )
}

export function DeliveryState({ m }: { m: Message }) {
  const { i18n } = useLingui()
  const d = m.delivery
  if (!d) return null
  if (d.state === "failed") return <Failed m={m} />
  return (
    <span className="px-3 text-xs text-muted-foreground" title={formatDateTime(d.updated_at, i18n.locale)}>
      {d.state === "queued" ? <Trans>Sending by e-mail…</Trans> : <Trans>Sent by e-mail</Trans>}
    </span>
  )
}
