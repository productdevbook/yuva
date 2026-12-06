import { useLingui } from "@lingui/react/macro"
import { useCallback, useMemo } from "react"

import type { Inbox, InboxFeedbackCategory } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

function categoryName(names: Record<string, string>, locales: string[]) {
  for (const l of locales) {
    const hit = names[l] ?? names[l.split("-")[0]!]
    if (hit) return hit
  }
  return names.en ?? Object.values(names)[0]
}

type CategoryOption = { key: string; name: string; icon: string }

function option(c: InboxFeedbackCategory, inbox: Inbox, locale: string): CategoryOption {
  return { key: c.key, icon: c.icon, name: categoryName(c.names, [locale, inbox.default_locale]) ?? c.key }
}

export function useFeedbackCategories(inboxId?: string) {
  const { i18n } = useLingui()
  const inboxes = useInboxes().data
  const locale = i18n.locale
  const list = useMemo(() => {
    const seen = new Map<string, CategoryOption>()
    for (const inbox of inboxes ?? []) {
      if (inboxId && inbox.id !== inboxId) continue
      for (const c of inbox.feedback_categories) if (!seen.has(c.key)) seen.set(c.key, option(c, inbox, locale))
    }
    return [...seen.values()]
  }, [inboxes, inboxId, locale])
  const find = useCallback(
    (key: string, owner?: string): CategoryOption => {
      const inbox = owner ? inboxes?.find((i) => i.id === owner) : undefined
      const own = inbox?.feedback_categories.find((c) => c.key === key)
      if (inbox && own) return option(own, inbox, locale)
      return list.find((c) => c.key === key) ?? { key, name: key, icon: "tag" }
    },
    [inboxes, list, locale]
  )
  return { list, find }
}
