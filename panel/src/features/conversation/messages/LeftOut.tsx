import { Trans, useLingui } from "@lingui/react/macro"
import { FileXIcon } from "lucide-react"

import { rawMessageUrl, type Message, type SkippedAttachment } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { useSession } from "@/lib/session"

export function useLeftOutText() {
  const { t, i18n } = useLingui()
  const reason: Record<SkippedAttachment["reason"], string> = {
    too_large: t`not kept: the file is too large`,
    type: t`not kept: files of this type are not accepted`,
    too_many: t`not kept: the mail has too many files`,
  }
  return (f: SkippedAttachment) => [f.filename, formatBytes(f.size, i18n.locale), reason[f.reason]].join(" · ")
}

export function LeftOut({ m }: { m: Message }) {
  const { workspaceId } = useSession()
  const text = useLeftOutText()
  const files = m.email?.skipped_attachments ?? []
  if (files.length === 0) return null
  return (
    <div className="flex min-w-0 flex-col items-start gap-1 text-xs text-muted-foreground">
      <ul className="flex min-w-0 flex-col gap-1">
        {files.map((f, i) => (
          <li key={i} className="flex items-start gap-1.5">
            <FileXIcon aria-hidden className="mt-px size-3.5 shrink-0" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]" dir="auto">
              {text(f)}
            </span>
          </li>
        ))}
      </ul>
      {m.email?.raw && (
        <a
          href={rawMessageUrl(m.id, workspaceId)}
          download
          className="underline underline-offset-3 hover:text-foreground"
        >
          <Trans>Download the original e-mail (.eml)</Trans>
        </a>
      )}
    </div>
  )
}
