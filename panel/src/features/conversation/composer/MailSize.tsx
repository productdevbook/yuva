import { useLingui } from "@lingui/react/macro"

import { formatBytes } from "@/lib/format"
import { MAX_MAIL_BYTES, type MailFile, type MailProblem } from "@/lib/mailBody"

export function useMailProblemText() {
  const { t, i18n } = useLingui()
  const max = formatBytes(MAX_MAIL_BYTES, i18n.locale)
  return (problem: MailProblem | undefined) => {
    if (!problem) return ""
    if (problem.kind === "size")
      return t`The files are larger than the ${max} a mail can carry. Remove some of them to send it.`
    const mark = `attachment:${problem.index}`
    return t`The text shows a picture (${mark}) that is not attached. Remove it from the text or add the picture again.`
  }
}

export function MailSize({ files }: { files: MailFile[] }) {
  const { t, i18n } = useLingui()
  if (files.length === 0) return null
  const bytes = files.reduce((sum, f) => sum + f.size, 0)
  const total = formatBytes(bytes, i18n.locale)
  const max = formatBytes(MAX_MAIL_BYTES, i18n.locale)
  return (
    <span className={bytes > MAX_MAIL_BYTES ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
      {t`${total} of ${max}`}
    </span>
  )
}
