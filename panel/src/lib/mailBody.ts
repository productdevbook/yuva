import { mailMarkdownHtml } from "@/lib/mailMarkdown"

export const MAX_MAIL_BYTES = 20 * 1024 * 1024

export type MailFile = { name: string; type: string; size: number }

type Stored = { filename: string; content_type: string; size: number }

export const storedFile = (a: Stored): MailFile => ({ name: a.filename, type: a.content_type, size: a.size })

export const isPicture = (type: string) => type.startsWith("image/") && type !== "image/svg+xml"

const MARK = /!\[[^\]\n]*\]\(attachment:(\d+)\)/g

export function pictureMark(name: string, index: number) {
  const alt = name
    .replace(/[[\]\\`*_<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return `![${alt}](attachment:${index})`
}

export function withoutPicture(body: string, index: number) {
  return body.replace(MARK, (mark, n: string) => {
    const at = Number(n)
    return at === index ? "" : at > index ? mark.replace(/\d+\)$/, `${at - 1})`) : mark
  })
}

export function withoutPictures(body: string, files: number) {
  return body.replace(MARK, (mark, n: string) => (Number(n) < files ? "" : mark))
}

export function picturesIn(html: string) {
  return [...html.matchAll(/<img src="cid:(\d+)"/g)].map((m) => Number(m[1]))
}

export type MailProblem = { kind: "size" } | { kind: "picture"; index: number }

export function mailProblem(body: string, files: MailFile[], markdown: boolean): MailProblem | undefined {
  const bytes = files.reduce((sum, f) => sum + f.size, 0)
  if (bytes > MAX_MAIL_BYTES) return { kind: "size" }
  if (!markdown || !body.includes("attachment:")) return undefined
  const html = mailMarkdownHtml(
    body,
    files.map((f) => f.name)
  )
  const index = picturesIn(html).find((n) => !files[n] || !isPicture(files[n].type))
  return index === undefined ? undefined : { kind: "picture", index }
}
