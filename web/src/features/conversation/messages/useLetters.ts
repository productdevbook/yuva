import { useMemo, useState } from "react"

import { isLetter, middleOf } from "@/features/conversation/messages/rows"
import type { Message } from "@/lib/api"

export function useLetters({
  items,
  enabled,
  allOpen,
  focusId,
  current,
  searching,
}: {
  items: Message[]
  enabled: boolean
  allOpen: boolean
  focusId?: string
  current?: string
  searching: boolean
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const letters = useMemo(() => (enabled ? items.filter(isLetter) : []), [enabled, items])
  const hidden = useMemo(() => {
    if (allOpen || letters.length < 4 || searching) return null
    const ids = middleOf(items, letters)
    return focusId && ids.has(focusId) ? null : ids
  }, [allOpen, letters, items, focusId, searching])
  const lastId = letters.at(-1)?.id
  const isOpen = (m: Message) =>
    opened[m.id] ?? (allOpen || m.id === lastId || m.id === focusId || m.id === current || !!m.delivery?.error)
  return {
    hidden,
    hiddenCount: hidden ? letters.filter((m) => hidden.has(m.id)).length : 0,
    isOpen,
    toggle: (m: Message) => setOpened((o) => ({ ...o, [m.id]: !isOpen(m) })),
  }
}
