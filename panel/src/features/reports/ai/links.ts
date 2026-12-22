import { textLink } from "@/features/settings/ai/text"

const TITLE_MOST = 200

function titled(subject: string, more: Record<string, string> = {}) {
  const title = [...subject].slice(0, TITLE_MOST).join("")
  const query = new URLSearchParams({ ...more, ...(title && { title }) }).toString()
  return query && `?${query}`
}

export const articleLink = (centerId: string, subject: string) =>
  `/knowledge/${centerId}${titled(subject, { new: "article" })}`

export const newTextLink = (inboxId: string, subject: string) => `${textLink(inboxId, "new")}${titled(subject)}`
