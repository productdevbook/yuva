import { Plural, useLingui } from "@lingui/react/macro"

import type { Reply } from "@/features/conversation/composer/useReply"

export function ReplySummary({ reply, emailTo }: { reply: Reply; emailTo: string }) {
  const { t } = useLingui()
  const { cc, fields, sender } = reply
  const own = sender.domain ? sender.value : sender.picked
  const people = new Set([emailTo, ...cc, ...fields.bcc]).size
  const files = fields.files.length
  return (
    <p className="me-auto flex min-w-0 flex-1 items-center gap-1 truncate text-xs text-muted-foreground max-sm:hidden">
      {own && <span className="truncate">{t`From ${own}`} ·</span>}
      <Plural value={people} one="# recipient" other="# recipients" />
      {files > 0 && (
        <>
          {" · "}
          <Plural value={files} one="# file" other="# files" />
        </>
      )}
    </p>
  )
}
