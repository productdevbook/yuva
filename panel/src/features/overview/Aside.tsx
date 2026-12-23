import { Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, CalendarIcon, MegaphoneIcon, SparklesIcon, WrenchIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Side } from "@/components/Side"
import { Progress } from "@/components/ui/progress"
import type { Home } from "@/features/overview/data"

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

export function SetupProgress({ steps, boxed }: { steps: Step[]; boxed?: boolean }) {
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
      boxed={boxed}
      title={
        <span className="flex items-baseline justify-between gap-2">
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
  return `/status-pages/${u.status_page_id}/incidents/${u.id}`
}

export function Upcoming({ items, boxed }: { items: Home["upcoming"]; boxed?: boolean }) {
  const { i18n } = useLingui()
  if (items.length === 0) return null
  const when = new Intl.DateTimeFormat(i18n.locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Side boxed={boxed} title={<Trans>Coming up</Trans>}>
      <ul className="-mx-2 flex flex-col">
        {items.slice(0, 5).map((u) => {
          const Icon = ICONS[u.kind]
          const recipients = u.recipients === undefined ? undefined : number.format(u.recipients)
          return (
            <li key={`${u.kind}-${u.id}`}>
              <Link to={address(u)} className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
                <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{u.title}</span>
                  {recipients && (
                    <span className="text-xs text-muted-foreground">
                      <Trans>{recipients} recipients</Trans>
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {when.format(new Date(u.at))}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Side>
  )
}
