import { useState } from "react"

import type { ReplyChoice } from "@/features/conversation/composer/choices"
import { slashToken, useCannedMatches } from "@/features/conversation/composer/CannedMenu"
import { mentionToken } from "@/features/conversation/composer/MentionMenu"
import type { Member } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useAssignableMembers } from "@/lib/workspace"

function matching(people: Member[], query: string) {
  const q = query.toLocaleLowerCase()
  return people
    .filter(
      (m) =>
        (m.name || m.email)
          .toLocaleLowerCase()
          .split(/\s+/)
          .some((w) => w.startsWith(q)) || m.email.startsWith(q)
    )
    .slice(0, 6)
}

export function useTokens({
  inboxId,
  note,
  body,
  caret,
  onCanned,
  onMention,
}: {
  inboxId: string
  note: boolean
  body: string
  caret: number
  onCanned: (r: ReplyChoice, start: number) => void
  onMention: (m: Member, start: number) => void
}) {
  const me = useSession().membership.member_id
  const people = useAssignableMembers(inboxId).filter((m) => m.id !== me)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState<number | null>(null)
  const at = note ? mentionToken(body, caret) : null
  const members = at && dismissed !== at.start ? matching(people, at.query) : []
  const slash = members.length > 0 ? null : slashToken(body, caret)
  const found = useCannedMatches(slash?.query ?? null)
  const choices = slash && dismissed !== slash.start ? found : []
  const count = members.length || choices.length
  const start = members.length > 0 ? at!.start : (slash?.start ?? 0)
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (count === 0) return false
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + count) % count)
    } else if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey) || e.key === "Tab") {
      const i = Math.min(active, count - 1)
      if (members.length > 0) onMention(members[i], start)
      else onCanned(choices[i], start)
    } else if (e.key === "Escape") setDismissed(start)
    else return false
    e.preventDefault()
    return true
  }
  return { active, members, choices, start, onKeyDown, rewind: () => setActive(0) }
}
