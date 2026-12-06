import { useLingui } from "@lingui/react/macro"

import type { DiscussionAuthor } from "@/lib/api"
import { hostPath } from "@/lib/source"

export function useAuthorName() {
  const { t } = useLingui()
  return (a: DiscussionAuthor) => {
    if (a.deleted) return a.kind === "member" ? t`Deleted member` : t`Deleted reader`
    if (a.kind === "anonymous") return t`Anonymous`
    return a.name || (a.kind === "member" ? t`Team` : t`Reader`)
  }
}

export const pageLabel = (page: string, title?: string) => title || hostPath(page)
