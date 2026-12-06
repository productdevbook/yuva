import { Trans, useLingui } from "@lingui/react/macro"
import { Link, useLocation, useSearchParams } from "react-router"

import { formatShort } from "@/components/common/text"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/parts"
import { changedSubjects } from "@/features/conversation/messages/rows"
import { useAuthorLabel } from "@/features/inbox/authors"
import type { Message } from "@/lib/api"

export function Contents({ letters }: { letters: Message[] }) {
  const { i18n } = useLingui()
  const { c, name } = useCurrent()
  const authorLabel = useAuthorLabel()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const to = (id: string) => {
    const next = new URLSearchParams(params)
    next.set("m", id)
    return `${pathname}?${next}`
  }
  const subjects = changedSubjects(letters, c.subject)
  if (subjects.size === 0) return null
  return (
    <Section title={<Trans>In this thread</Trans>} className="gap-1" testId="mail-toc">
      {letters.map((m) => (
        <Link
          key={m.id}
          to={to(m.id)}
          replace
          className="flex min-w-0 items-baseline gap-2 rounded-sm py-0.5 text-fg2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1 truncate">
            {subjects.get(m.id) ?? (m.direction === "out" ? authorLabel(m.author) : name)}
          </span>
          <time className="shrink-0 text-caption text-muted-foreground" dateTime={m.created_at}>
            {formatShort(m.created_at, i18n.locale)}
          </time>
        </Link>
      ))}
    </Section>
  )
}
