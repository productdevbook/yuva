import { Plural, Trans } from "@lingui/react/macro"
import { ArrowRightIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import type { Home } from "@/features/overview/data"
import { useMinute } from "@/lib/sla"

function Longest({ since }: { since: string }) {
  const minutes = Math.max(1, Math.floor((useMinute() - Date.parse(since)) / 60_000))
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days > 0)
    return <Plural value={days} one="The longest has waited # day." other="The longest has waited # days." />
  if (hours > 0)
    return <Plural value={hours} one="The longest has waited # hour." other="The longest has waited # hours." />
  return <Plural value={minutes} one="The longest has waited # minute." other="The longest has waited # minutes." />
}

function Sentence({ children, more }: { children: React.ReactNode; more: React.ReactNode }) {
  return (
    <p className="text-3xl leading-tight font-semibold tracking-tight text-balance md:text-4xl">
      {children}
      <span className="block text-muted-foreground">{more}</span>
    </p>
  )
}

export function Headline({ home, fresh }: { home: Home; fresh: boolean }) {
  const { waiting, oldest_waiting: oldest } = home.inbox
  if (fresh)
    return (
      <Sentence more={<Trans>Their messages then arrive in your inbox.</Trans>}>
        <Trans>Choose how customers reach you.</Trans>
      </Sentence>
    )
  if (!oldest)
    return (
      <Sentence more={<Trans>Everyone has an answer.</Trans>}>
        <Trans>Nobody is waiting.</Trans>
      </Sentence>
    )
  return (
    <div className="flex min-w-0 flex-col items-start gap-5">
      <Sentence more={<Longest since={oldest.since} />}>
        <Plural
          value={waiting}
          one="# person is waiting for your reply."
          other="# people are waiting for your reply."
        />
      </Sentence>
      <LinkButton size="lg" to={`/inbox/${oldest.id}`}>
        <Trans>Start replying</Trans>
        <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
      </LinkButton>
    </div>
  )
}
