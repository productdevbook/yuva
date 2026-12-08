import { Plural, Trans } from "@lingui/react/macro"
import { ArrowRightIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { OverTarget } from "@/features/overview/OverTarget"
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
    <p className="text-[1.7rem] leading-tight font-medium tracking-tight text-balance md:text-3xl">
      {children}
      <span className="block text-muted-foreground">{more}</span>
    </p>
  )
}

export function Headline({ home, fresh, children }: { home: Home; fresh: boolean; children?: React.ReactNode }) {
  const { waiting, oldest_waiting: oldest, sla_breached: over } = home.inbox
  if (fresh)
    return (
      <Sentence more={<Trans>Their messages then arrive in your inbox.</Trans>}>
        <Trans>Choose how customers reach you.</Trans>
      </Sentence>
    )
  if (!oldest)
    return (
      <div className="flex min-w-0 flex-col items-start gap-3">
        <Sentence more={<Trans>Everyone has an answer.</Trans>}>
          <Trans>Nobody is waiting.</Trans>
        </Sentence>
        <OverTarget count={over} />
      </div>
    )
  return (
    <div className="flex min-w-0 flex-col items-start gap-4">
      <Sentence more={<Longest since={oldest.since} />}>
        <Plural
          value={waiting}
          one="# person is waiting for your reply."
          other="# people are waiting for your reply."
        />
      </Sentence>
      <OverTarget count={over} />
      {children}
      <LinkButton size="lg" to={`/inbox/${oldest.id}`} className="max-sm:h-11 max-sm:w-full">
        <Trans>Start replying</Trans>
        <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
      </LinkButton>
    </div>
  )
}
