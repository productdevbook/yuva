import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef, useState } from "react"

import { Facts } from "@/components/Facts"
import { Pill, type PillTone } from "@/components/Pill"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Note } from "@/features/settings/Note"
import { useNumber } from "@/features/broadcasts/numbers"
import { percentOf } from "@/features/migrations/queries"
import { isWaiting } from "@/features/migrations/steps"
import { isHelpdesk, useMigrationText } from "@/features/migrations/text"
import type { Migration, MigrationSkipped } from "@/lib/api"
import { formatDate, formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm text-muted-foreground">
      {steps.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  )
}

export function StateBadge({ m }: { m: Migration }) {
  const { t } = useLingui()
  const text = useMigrationText()
  const percent = percentOf(m)
  return (
    <Badge
      variant="outline"
      className={cn(
        m.state === "needs_attention" && "text-late",
        m.state === "completed" && "text-good",
        isWaiting(m) && "text-warn"
      )}
    >
      {isWaiting(m)
        ? t`Waiting`
        : m.state === "copying" && m.counts.total > 0
          ? t`Copying ${percent}%`
          : text.state[m.state]}
    </Badge>
  )
}

export function StatePill({ m }: { m: Migration }) {
  const { t } = useLingui()
  const text = useMigrationText()
  const percent = percentOf(m)
  const tone: PillTone = isWaiting(m)
    ? "warn"
    : m.state === "needs_attention"
      ? "bad"
      : m.state === "completed"
        ? "good"
        : m.state === "paused"
          ? "warn"
          : m.state === "copying" || m.state === "syncing"
            ? "info"
            : "neutral"
  return (
    <Pill tone={tone}>
      {isWaiting(m)
        ? t`Waiting`
        : m.state === "copying" && m.counts.total > 0
          ? t`Copying ${percent}%`
          : text.state[m.state]}
    </Pill>
  )
}

export function MigrationBar({ m }: { m: Migration }) {
  const { t } = useLingui()
  const num = useNumber()
  const c = m.counts
  const done = num(c.imported + c.duplicate + c.skipped + c.failed)
  const total = num(c.total)
  const percent = percentOf(m)
  const desk = isHelpdesk(m.source)
  const text =
    c.total <= 0
      ? t`Starting`
      : desk
        ? t`${percent}%, ${done} of ${total} conversations`
        : t`${percent}%, ${done} of ${total} messages`
  return (
    <div className="flex flex-col gap-2 text-sm">
      <Progress
        value={c.total > 0 ? percent : null}
        aria-label={desk ? t`Conversations copied` : t`Messages copied`}
        getAriaValueText={() => text}
      />
      <span className="text-muted-foreground tabular-nums">{text}</span>
    </div>
  )
}

export function WaitingLine({ m }: { m: Migration }) {
  const { i18n } = useLingui()
  if (!isWaiting(m) || !m.waiting_until) return null
  const time = formatDateTime(m.waiting_until, i18n.locale)
  return (
    <span className="text-sm text-warn">
      <Trans>Waiting for the provider's limit; continues at {time}.</Trans>
    </span>
  )
}

export function FollowsNotice({ m }: { m: Migration }) {
  const { i18n } = useLingui()
  if (!m.follows_migration_id || !m.options.since) return null
  const date = formatDate(m.options.since, i18n.locale)
  return (
    <Note title={<Trans>Only mail since {date}</Trans>}>
      <Trans>
        Older mail came from the export file you imported, so only newer mail is read here; mail that is in both is not
        imported twice. After the copy, the usual switch follows.
      </Trans>
    </Note>
  )
}

export function FolderWord({ m }: { m: Migration }) {
  switch (m.source) {
    case "zendesk":
      return <Trans>Brands</Trans>
    case "helpscout":
      return <Trans>Mailboxes</Trans>
    case "front":
      return <Trans>Inboxes</Trans>
    case "freshdesk":
      return <Trans>Products</Trans>
    case "crisp":
      return <Trans>Website</Trans>
    default:
      return <Trans>Folders</Trans>
  }
}

export function StateAnnouncement({ items }: { items: Migration[] }) {
  const text = useMigrationText()
  const seen = useRef<Map<string, string> | null>(null)
  const [message, setMessage] = useState("")
  useEffect(() => {
    const before = seen.current
    seen.current = new Map(items.map((m) => [m.id, m.state]))
    const changed = before && items.find((m) => before.has(m.id) && before.get(m.id) !== m.state)
    if (changed) setMessage(`${changed.source_address}: ${text.state[changed.state]}`)
  }, [items, text.state])
  return (
    <p className="sr-only" role="status" aria-live="polite">
      {message}
    </p>
  )
}

export function SkippedList({ skipped }: { skipped: MigrationSkipped }) {
  const { t } = useLingui()
  const num = useNumber()
  const reasons: [keyof MigrationSkipped, string][] = [
    ["already_in_yuva", t`Already in Yuva`],
    ["duplicate_copies", t`Further copies of the same message`],
    ["outside_range", t`Older than the chosen range`],
    ["automatic", t`Threads of only automatic mail`],
    ["internal", t`Threads of only your team's mail`],
    ["spam", t`Spam`],
    ["trash", t`Trash`],
    ["drafts", t`Drafts`],
    ["other_folders", t`Folders not chosen or never read`],
    ["blocked", t`From blocked contacts`],
    ["too_large", t`Larger than this server's limit`],
  ]
  const rows = reasons.filter(([k]) => skipped[k] > 0)
  if (rows.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>Nothing is left out.</Trans>
      </p>
    )
  return <Facts end rows={rows.map(([k, label]) => [label, num(skipped[k])])} />
}
