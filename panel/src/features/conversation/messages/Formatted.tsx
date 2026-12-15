import { useMemo } from "react"

import { MailHtml } from "@/components/mail/MailHtml"
import { attachmentUrl, type Message } from "@/lib/api"
import { useSession } from "@/lib/session"

const FORMATTED = /<(?:strong|em|a|ul|ol|li|blockquote|code|img)\b/

export function isFormatted(m: Message) {
  return m.format === "markdown" && !!m.html && !m.cards?.length && FORMATTED.test(m.html)
}

export function Formatted({ m }: { m: Message }) {
  const { workspaceId } = useSession()
  const inline = useMemo(
    () => new Map(m.attachments.flatMap((a) => (a.content_id ? [[a.content_id, attachmentUrl(a, workspaceId)]] : []))),
    [m.attachments, workspaceId]
  )
  return (
    <div className="whitespace-normal">
      <MailHtml html={m.html ?? ""} images={false} inline={inline} heightKey={`${m.id}:formatted`} />
    </div>
  )
}
