import { plural } from "@lingui/core/macro"
import { useMemo } from "react"

import type { ReplyChoice } from "@/features/conversation/composer/choices"
import { useTriggerMenu, type Trigger } from "@/hooks/use-trigger-menu"
import { foldText } from "@/lib/highlight"
import { useSession } from "@/lib/session"
import { memberName, useAssignableMembers, useTeams } from "@/lib/workspace"

export function useTriggers({
  inboxId,
  note,
  value,
  choices,
  take,
  put,
  onMention,
}: {
  inboxId: string
  note: boolean
  value: string
  choices: ReplyChoice[]
  take: (r: ReplyChoice) => string
  put: (text: string, start: number, end: number) => void
  onMention: (id: string, label: string) => void
}) {
  const me = useSession().membership.member_id
  const members = useAssignableMembers(inboxId)
  const teams = useTeams().data
  const triggers = useMemo(() => {
    const visible = new Set(members.map((m) => m.id))
    const handles = (teams ?? []).flatMap((x) => {
      if (!x.handle) return []
      const n = x.member_ids.filter((id) => visible.has(id)).length
      const count = plural(n, { one: "# member", other: "# members" })
      return [{ id: `team:${x.handle}`, label: `@${x.handle}`, keywords: x.name, hint: `${x.name} · ${count}` }]
    })
    const replies: Trigger = {
      char: "/",
      items: choices.map((r) => ({
        id: r.id,
        label: r.title,
        keywords: r.shortcut,
        hint: `/${r.shortcut} ${r.body ?? ""}`,
      })),
    }
    const people: Trigger = {
      char: "@",
      items: members
        .filter((m) => m.id !== me)
        .map((m) => ({ id: m.id, label: memberName(m), keywords: m.email, hint: m.email }))
        .concat(handles),
    }
    return note ? [people, replies] : [replies]
  }, [choices, members, teams, me, note])
  return useTriggerMenu({
    value,
    triggers,
    fold: foldText,
    onPick: ({ id, label }, start, end) => {
      const choice = choices.find((r) => r.id === id)
      if (choice) return put(take(choice), start, end)
      if (id.startsWith("team:")) return put(`${label} `, start, end)
      onMention(id, label)
      put(`@${label} `, start, end)
    },
  })
}
