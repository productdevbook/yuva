import { designFields, type DesignPick } from "@/features/conversation/design"
import { api, unwrap } from "@/lib/api"
import { withoutPictures } from "@/lib/mailBody"
import { newId } from "@/lib/utils"

export type Mail = {
  inboxId: string
  channelId?: string
  from: string
  catchAll: boolean
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  body: string
  markdown: boolean
  files: File[]
  unsigned: boolean
  design?: DesignPick
}

export function mailText({ body, markdown }: Pick<Mail, "body" | "markdown">, files: number) {
  return (markdown ? body : withoutPictures(body, files)).trim()
}

export function mailForm(body: Record<string, unknown>, files: File[]) {
  const form = new FormData()
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue
    for (const x of Array.isArray(value) ? value : [value]) form.append(key, String(x))
  }
  for (const f of files) form.append("files", f, f.name)
  return form
}

export function postMail({ files, ...mail }: Mail) {
  const body = {
    inbox_id: mail.inboxId,
    to: mail.to,
    cc: mail.cc,
    bcc: mail.bcc,
    subject: mail.subject.trim(),
    body: mailText(mail, files.length) || undefined,
    format: mail.markdown ? ("markdown" as const) : ("text" as const),
    signature: mail.unsigned ? false : undefined,
    draft: true,
    client_id: newId(),
    channel_id: mail.channelId,
    from_address: mail.from || undefined,
    ...designFields(mail.design),
  }
  if (files.length === 0) return unwrap(api.POST("/v1/conversations/mail", { body }))
  return unwrap(
    api.POST("/v1/conversations/mail", { body: { ...body, files: [] }, bodySerializer: () => mailForm(body, files) })
  )
}
