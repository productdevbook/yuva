import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailHtml } from "@/components/mail/MailHtml"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ArticleCards } from "@/features/conversation/messages/ArticleCards"
import { Files } from "@/features/conversation/messages/Files"
import { useMessageEmail } from "@/features/conversation/queries"
import type { Message, MessageDelivery } from "@/lib/api"
import { formatDateTime, useLanguageName } from "@/lib/format"

export function DeliveryState({ d }: { d: MessageDelivery }) {
  const { i18n } = useLingui()
  if (d.state === "failed")
    return (
      <Alert variant="destructive" className="max-w-md">
        <AlertTitle>
          <Trans>Not delivered</Trans>
        </AlertTitle>
        <AlertDescription>
          {d.error} <Trans>Fix the address or the channel's SMTP settings, then send the reply again.</Trans>
        </AlertDescription>
      </Alert>
    )
  return (
    <span className="px-3 text-xs text-muted-foreground" title={formatDateTime(d.updated_at, i18n.locale)}>
      {d.state === "queued" ? <Trans>Sending by e-mail…</Trans> : <Trans>Sent by e-mail</Trans>}
    </span>
  )
}

function Design({ m }: { m: Message }) {
  const { t } = useLingui()
  const language = useLanguageName()
  const [open, setOpen] = useState(false)
  const detail = useMessageEmail(m.id, open)
  const { design } = m
  if (!design) return null
  const title = design.name || t`a deleted design`
  const html = open ? detail.data?.original_html : undefined
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex items-center gap-1 px-3 text-xs text-muted-foreground">
        <span className="truncate">
          <Trans>Design: {title}</Trans>
          {design.locale && ` · ${language(design.locale)}`}
        </span>
        {!m.draft && design.version !== undefined && (
          <Button variant="ghost" size="xs" aria-pressed={open} onClick={() => setOpen((x) => !x)}>
            {open ? <Trans>Hide the mail as sent</Trans> : <Trans>As sent</Trans>}
          </Button>
        )}
      </div>
      {open && <ErrorAlert error={detail.error} />}
      {open && detail.isPending && <Skeleton className="h-60 w-full" />}
      {open && detail.data && !html && (
        <p className="px-3 text-sm text-muted-foreground">
          <Trans>The mail as sent is no longer kept.</Trans>
        </p>
      )}
      {html && <MailHtml html={html} images original heightKey={`${m.id}:design`} initialHeight={240} />}
    </div>
  )
}

export function Extras({
  m,
  latest,
  files = m.attachments,
}: {
  m: Message
  latest: boolean
  files?: Message["attachments"]
}) {
  return (
    <>
      <Files items={files} />
      <ArticleCards items={m.cards} />
      <Design m={m} />
      {m.delivery && (latest || m.delivery.state === "failed") && <DeliveryState d={m.delivery} />}
    </>
  )
}
