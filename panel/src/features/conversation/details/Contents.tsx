import { Trans, useLingui } from "@lingui/react/macro"
import { Link, useRoute } from "@hamur/adapter-react"

import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { changedSubjects, isLetter } from "@/features/conversation/messages/rows"
import { useQueryParams } from "@/hooks/use-query"
import type { Message } from "@/lib/api"
import { formatShort } from "@/lib/format"

export function Contents({ messages }: { messages: Message[] }) {
  const { i18n } = useLingui()
  const { c } = useCurrent()
  const { path: pathname } = useRoute()
  const params = useQueryParams()
  const subjects = changedSubjects(messages.filter(isLetter), c.subject)
  if (subjects.size === 0) return null
  const to = (id: string) => {
    const next = new URLSearchParams(params)
    next.set("m", id)
    return `${pathname}?${next}`
  }
  return (
    <Section title={<Trans>In this thread</Trans>}>
      {messages.map((m) => {
        const subject = subjects.get(m.id)
        return (
          subject && (
            <Link key={m.id} to={to(m.id)} replace className="flex gap-2 underline-offset-4 hover:underline">
              <span className="min-w-0 flex-1 truncate">{subject}</span>
              <time className="shrink-0 text-muted-foreground" dateTime={m.created_at}>
                {formatShort(m.created_at, i18n.locale)}
              </time>
            </Link>
          )
        )
      })}
    </Section>
  )
}
