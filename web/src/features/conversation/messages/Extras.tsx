import { SignatureHtml } from "@/components/common/SignatureHtml"
import { ArticleCards } from "@/features/conversation/messages/ArticleCards"
import { Attachments } from "@/features/conversation/messages/Attachments"
import { DeliveryState } from "@/features/conversation/messages/DeliveryState"
import { DesignLine } from "@/features/conversation/messages/DesignLine"
import type { Message } from "@/lib/api"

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
    <div className="mt-2 flex flex-col items-start gap-2 empty:hidden">
      {m.signature_html && (
        <div className="opacity-70" data-testid="message-signature">
          <SignatureHtml html={m.signature_html} />
        </div>
      )}
      <Attachments items={files} />
      <ArticleCards items={m.cards} />
      <DesignLine m={m} />
      {m.delivery && (latest || m.delivery.state === "failed") && <DeliveryState d={m.delivery} />}
    </div>
  )
}
