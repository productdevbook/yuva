import { Trans } from "@lingui/react/macro"

import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import type { Message } from "@/lib/api"
import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

export function People({ messages }: { messages: Message[] }) {
  const { name } = useCurrent()
  const members = useMemberMap()
  const ids = [
    ...new Set(
      messages
        .filter((m) => m.kind === "message" || m.kind === "note")
        .map((m) => (m.sent_by ?? m.author).member_id)
        .filter((id): id is string => !!id)
    ),
  ]
  const team = ids.flatMap((id) => {
    const m = members.get(id)
    return m ? [memberName(m)] : []
  })
  const customer = messages.some((m) => m.direction === "in")
  const people = [...(customer ? [{ name, team: false }] : []), ...team.map((n) => ({ name: n, team: true }))]
  if (people.length === 0) return null
  return (
    <Section title={<Trans>Participants</Trans>}>
      <ul className="flex flex-wrap gap-1.5">
        {people.map((p) => (
          <li
            key={`${p.team}${p.name}`}
            title={p.name}
            className={cn(
              "grid size-7 place-items-center rounded-full text-xs font-medium",
              p.team ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
            )}
          >
            <span aria-hidden>{initials(p.name)}</span>
            <span className="sr-only">{p.name}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}
