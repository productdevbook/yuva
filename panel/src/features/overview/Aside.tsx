import { Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, CalendarIcon, MegaphoneIcon, SparklesIcon, WrenchIcon } from "lucide-react"
import { Link } from "react-router"

import { Side } from "@/components/Side"
import { Progress } from "@/components/ui/progress"
import type { Home } from "@/features/overview/data"
import { formatRelative } from "@/lib/format"
import { useMinute } from "@/lib/sla"

type Step = NonNullable<Home["setup"]>["items"][number]

const ADDRESSES: Record<Step["id"], string> = {
  chat: "/setup/start/chat",
  email: "/setup/start/email",
  mail: "/setup/mail",
  app: "/setup/start/app",
  docs: "/setup/start/docs",
  analytics: "/setup/analytics",
  newsletter: "/setup/newsletter",
}

export function SetupProgress({ steps }: { steps: Step[] }) {
  const { t } = useLingui()
  const names: Record<Step["id"], string> = {
    chat: t`Add chat to your website`,
    email: t`Answer your support address`,
    mail: t`Share a team mailbox`,
    app: t`Add the SDK to your app`,
    docs: t`Collect feedback on your docs`,
    analytics: t`Measure visitors`,
    newsletter: t`Start a newsletter`,
  }
  const done = steps.filter((s) => s.done).length
  const total = steps.length
  return (
    <Side
      title={
        <span className="flex items-baseline justify-between">
          <Trans>Set up Yuva</Trans>
          <span className="font-normal text-muted-foreground tabular-nums">
            {done} / {total}
          </span>
        </span>
      }
    >
      <Progress value={(done / total) * 100} aria-label={t`Setup`} />
      <ul className="flex flex-col">
        {steps
          .filter((s) => !s.done)
          .slice(0, 3)
          .map((s) => (
            <li key={s.id}>
              <Link
                to={ADDRESSES[s.id]}
                state={{ back: "/" }}
                className="-mx-2 flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
              >
                <WrenchIcon aria-hidden className="size-3.5 text-muted-foreground" />
                {names[s.id]}
              </Link>
            </li>
          ))}
      </ul>
      <Link to="/setup" className="text-muted-foreground hover:text-foreground hover:underline">
        <Trans>All setup steps</Trans>
      </Link>
    </Side>
  )
}

const ICONS = { broadcast: MegaphoneIcon, incident: ActivityIcon, maintenance: CalendarIcon, whats_new: SparklesIcon }

function address(u: Home["upcoming"][number]) {
  if (u.kind === "broadcast") return `/broadcasts/${u.id}`
  if (u.kind === "whats_new") return `/updates/${u.changelog_id}/entries/${u.id}`
  return `/status/incidents/${u.status_page_id}/${u.id}`
}

export function Upcoming({ items }: { items: Home["upcoming"] }) {
  const { i18n } = useLingui()
  const now = useMinute()
  if (items.length === 0) return null
  return (
    <Side title={<Trans>Coming up</Trans>}>
      <ul className="flex flex-col">
        {items.slice(0, 5).map((u) => {
          const Icon = ICONS[u.kind]
          return (
            <li key={`${u.kind}-${u.id}`}>
              <Link to={address(u)} className="-mx-2 flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
                <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{u.title}</span>
                <span className="shrink-0 text-muted-foreground">{formatRelative(u.at, i18n.locale, now)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Side>
  )
}
