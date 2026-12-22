import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailHtml } from "@/components/mail/MailHtml"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { AiOrigin } from "@/features/conversation/ai/AiFacts"
import { ArticleCards } from "@/features/conversation/messages/ArticleCards"
import { DeliveryState } from "@/features/conversation/messages/Delivery"
import { Files } from "@/features/conversation/messages/Files"
import { LeftOut } from "@/features/conversation/messages/LeftOut"
import { useMessageEmail } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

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
      <LeftOut m={m} />
      <ArticleCards items={m.cards} />
      <Design m={m} />
      <AiOrigin m={m} />
      {m.delivery && (latest || m.delivery.state !== "sent") && <DeliveryState m={m} />}
    </>
  )
}
